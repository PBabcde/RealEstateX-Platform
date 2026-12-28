import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import { db, DEFAULT_TENANT_ID, usersTable, type User } from "@workspace/db";
import { eq } from "drizzle-orm";
import { safeErrorDiagnosticFields } from "./safe-error-diagnostics";

const SESSION_LIFETIME_SECONDS = 8 * 60 * 60;
const COOKIE_NAME = "realestatex_admin_session";
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const failedLoginAttempts = new Map<string, { startedAt: number; count: number }>();

function configuredSecret(): string | undefined {
  return process.env.SESSION_SECRET?.trim() || undefined;
}

function configuredPin(): string | undefined {
  return process.env.ADMIN_PIN?.trim() || undefined;
}

function cookieHeader(req: Request): string | undefined {
  const prefix = `${COOKIE_NAME}=`;
  const item = (req.headers?.cookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return item?.slice(prefix.length);
}

function signature(expiresAt: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`realestatex-admin:${configuredPin() ?? ""}:${expiresAt}`)
    .digest("hex");
}

export function isAdminAccessSession(req: Request): boolean {
  const secret = configuredSecret();
  const pin = configuredPin();
  const token = cookieHeader(req);
  if (!secret || !pin || !/^\d{4,6}$/u.test(pin) || !token) return false;

  const [rawExpiry, suppliedSignature, extra] = token.split(".");
  if (
    extra !== undefined ||
    !rawExpiry ||
    !/^\d{10,13}$/u.test(rawExpiry) ||
    !suppliedSignature ||
    !/^[0-9a-f]{64}$/iu.test(suppliedSignature)
  ) {
    return false;
  }

  const expiresAt = Number(rawExpiry);
  const now = Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= now ||
    expiresAt > now + SESSION_LIFETIME_SECONDS + 60
  ) {
    return false;
  }

  const expected = Buffer.from(signature(rawExpiry, secret), "hex");
  const supplied = Buffer.from(suppliedSignature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function failedAttemptState(address: string, now = Date.now()) {
  const current = failedLoginAttempts.get(address);
  if (!current || now - current.startedAt >= ATTEMPT_WINDOW_MS) {
    failedLoginAttempts.delete(address);
    return undefined;
  }
  return current;
}

function isLoginRateLimited(address: string): boolean {
  return (failedAttemptState(address)?.count ?? 0) >= MAX_FAILED_ATTEMPTS;
}

function recordFailedLoginAttempt(address: string, now = Date.now()): void {
  const current = failedAttemptState(address, now);
  if (!current) {
    failedLoginAttempts.set(address, { startedAt: now, count: 1 });
  } else {
    current.count += 1;
  }
  if (failedLoginAttempts.size > 5_000) {
    for (const [key, value] of failedLoginAttempts) {
      if (now - value.startedAt >= ATTEMPT_WINDOW_MS) failedLoginAttempts.delete(key);
    }
  }
}

function resetFailedLoginAttempts(address: string): void {
  failedLoginAttempts.delete(address);
}

function suppliedPinMatches(value: string, expected: string): boolean {
  const expectedDigest = createHash("sha256").update(expected).digest();
  const suppliedDigest = createHash("sha256").update(value).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_LIFETIME_SECONDS * 1000,
  });
}

export function adminAccessIdentity() {
  return {
    actorId: "admin-access",
    tenantId: DEFAULT_TENANT_ID,
  };
}

export function createAdminAccessUser(): User {
  const now = new Date();
  return {
    id: "admin-access",
    email: null,
    firstName: "Beheerder",
    lastName: null,
    profileImageUrl: null,
    role: "owner",
    tenantId: DEFAULT_TENANT_ID,
    createdAt: now,
    updatedAt: now,
  };
}

export type AdminAccessIdentityState =
  | "pin-session"
  | "pin-session-degraded-db"
  | "anonymous";

export type AdminAccessUserResolution = {
  user: User | null;
  identity: AdminAccessIdentityState;
};

function isOwnerIdentity(user: User | undefined): user is User {
  return Boolean(
    user &&
      user.tenantId === DEFAULT_TENANT_ID &&
      user.role === "owner",
  );
}

export async function resolveAdminAccessUserForRequest(
  req: Request,
  database: typeof db = db,
): Promise<AdminAccessUserResolution> {
  if (!isAdminAccessSession(req)) return { user: null, identity: "anonymous" };

  const startedAt = performance.now();
  if (!database) {
    return {
      user: createAdminAccessUser(),
      identity: "pin-session-degraded-db",
    };
  }

  try {
    let [user] = await database
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, "admin-access"))
      .limit(1);
    if (!user) {
      await database.insert(usersTable).values({
        id: "admin-access",
        firstName: "Beheerder",
        role: "owner",
        tenantId: DEFAULT_TENANT_ID,
      }).onConflictDoNothing();
      [user] = await database
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, "admin-access"))
        .limit(1);
    }
    if (!isOwnerIdentity(user)) {
      throw new Error("Admin access identity is unavailable.");
    }
    return { user, identity: "pin-session" };
  } catch (error) {
    req.log?.warn(
      safeErrorDiagnosticFields(error, {
        stage: "auth.pin_identity.provision",
        durationMs: performance.now() - startedAt,
        tenantPresent: true,
      }),
      "PIN session is using a synthetic admin identity",
    );
    return {
      user: createAdminAccessUser(),
      identity: "pin-session-degraded-db",
    };
  }
}

export async function adminAccessUserForRequest(
  req: Request,
  database: typeof db = db,
): Promise<User | null> {
  return (await resolveAdminAccessUserForRequest(req, database)).user;
}

export function adminAccessIdentityMiddleware(database: typeof db = db): RequestHandler {
  return (req, res, next) => {
    if (req.dbUser || !(req.path === "/api" || req.path.startsWith("/api/"))) {
      next();
      return;
    }
    void resolveAdminAccessUserForRequest(req, database)
      .then(({ user, identity }) => {
        if (user) req.dbUser = user;
        if (identity !== "anonymous") res.locals.adminAccessIdentity = identity;
        next();
      })
      .catch(next);
  };
}

export function isIndependentAccessRequest(req: Request): boolean {
  const path = req.path.replace(/\/+$/u, "") || "/";
  if (path === "/api/admin/pin-login" || path === "/api/admin-access/session") return true;
  if (req.method === "POST" && path === "/api/admin/catch-scanner/engine/run") return true;
  if (isAdminAccessSession(req) && (path === "/api" || path.startsWith("/api/"))) return true;
  if (req.method === "POST" && [
    "/api/public/leads",
    "/api/public/innovation-intake",
    "/api/public/traffic",
    "/api/community/posts",
    "/api/valuations/calculate",
    "/api/rentals/overview",
    "/api/mortgages/calculate",
  ].includes(path)) return true;
  if (req.method === "GET" && [
    "/api/public/contribution-links",
    "/api/homepage/catch-of-the-day",
    "/api/homepage/catches",
    "/api/homepage/catches/archive",
    "/api/homepage/newsfeed",
    "/api/community/posts",
    "/api/public/manual-invoice-details",
  ].includes(path)) return true;
  if (req.method === "GET" && [
    "/scenarios/huis-splitsen-kosten-vergunning",
    "/scenarios/wws-punten-berekenen",
    "/scenarios/overwaarde-benutten",
  ].includes(path)) return true;
  return false;
}

function sendPinError(
  res: Response,
  status: number,
  code: string,
  stage: string,
  error: string,
): void {
  res.status(status).json({ error, code, stage });
}

function validConfiguration(): { pin: string; secret: string } | null {
  const pin = configuredPin();
  const secret = configuredSecret();
  if (!pin || !/^\d{4,6}$/u.test(pin) || !secret || secret.length < 32) return null;
  return { pin, secret };
}

export async function createAdminPinSession(req: Request, res: Response): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  let stage = "pin.origin";
  try {
    if (req.get("sec-fetch-site") === "cross-site") {
      sendPinError(res, 403, "pin_origin_rejected", stage, "Open admin-toegang vanaf deze website.");
      return;
    }

    stage = "pin.config";
    const config = validConfiguration();
    if (!config) {
      sendPinError(res, 503, "pin_config_missing", stage, "Admin-toegang is niet geconfigureerd.");
      return;
    }

    stage = "pin.validation";
    const pin = req.body && typeof req.body === "object" ? req.body.pin : undefined;
    if (typeof pin !== "string" || !/^\d{4,6}$/u.test(pin)) {
      sendPinError(res, 400, "pin_validation", stage, "Voer een pincode van 4 tot 6 cijfers in.");
      return;
    }

    stage = "pin.rate_limit";
    // Express derives req.ip from the configured one-hop Coolify/Traefik proxy.
    const address = req.ip || req.socket.remoteAddress || "unknown";
    if (isLoginRateLimited(address)) {
      sendPinError(res, 429, "pin_rate_limited", stage, "Te veel pogingen. Probeer het later opnieuw.");
      return;
    }

    stage = "pin.compare";
    if (!suppliedPinMatches(pin, config.pin)) {
      recordFailedLoginAttempt(address);
      sendPinError(res, 401, "pin_invalid", stage, "De pincode is onjuist.");
      return;
    }
    resetFailedLoginAttempts(address);

    stage = "pin.session.sign";
    const expiresAt = String(Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS);
    const token = `${expiresAt}.${createHmac("sha256", config.secret)
      .update(`realestatex-admin:${config.pin}:${expiresAt}`)
      .digest("hex")}`;
    stage = "pin.session.cookie";
    setSessionCookie(res, token);
    res.status(201).json({
      authenticated: true,
      expiresInSeconds: SESSION_LIFETIME_SECONDS,
      identity: "pin-session",
    });
  } catch (error) {
    req.log?.error(
      safeErrorDiagnosticFields(error, {
        stage,
        durationMs: typeof res.locals.requestStartedAt === "number"
          ? performance.now() - res.locals.requestStartedAt
          : 0,
        tenantPresent: Boolean(req.dbUser?.tenantId),
      }),
      "Admin PIN request failed",
    );
    if (!res.headersSent) {
      sendPinError(res, 500, "pin_server_error", stage, "PIN-toegang kon niet worden verwerkt.");
    }
  }
}

export function clearAdminAccessSession(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

export function newAdminAccessCorrelationId(): string {
  return randomUUID();
}
