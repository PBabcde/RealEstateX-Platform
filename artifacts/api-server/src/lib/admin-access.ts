import { createHmac, createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { db, DEFAULT_TENANT_ID, usersTable, type User } from "@workspace/db";
import { eq } from "drizzle-orm";

const SESSION_LIFETIME_SECONDS = 8 * 60 * 60;
const COOKIE_NAME = "realestatex_admin_session";
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 10;
const loginAttempts = new Map<string, { startedAt: number; count: number }>();

function sessionSecret(): string | undefined {
  return process.env.SESSION_SECRET || undefined;
}

function adminPin(): string | undefined {
  return process.env.ADMIN_PIN || undefined;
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
    .update(`realestatex-admin:${adminPin() ?? ""}:${expiresAt}`)
    .digest("hex");
}

export function isAdminAccessSession(req: Request): boolean {
  const secret = sessionSecret();
  const pin = adminPin();
  const token = cookieHeader(req);
  if (!secret || !pin || !/^\d{4,6}$/u.test(pin) || !token) return false;

  const [rawExpiry, suppliedSignature, extra] = token.split(".");
  if (extra !== undefined || !rawExpiry || !/^\d{10,13}$/u.test(rawExpiry) ||
      !suppliedSignature || !/^[0-9a-f]{64}$/iu.test(suppliedSignature)) {
    return false;
  }

  const expiresAt = Number(rawExpiry);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + SESSION_LIFETIME_SECONDS + 60) {
    return false;
  }

  const expected = Buffer.from(signature(rawExpiry, secret), "hex");
  const supplied = Buffer.from(suppliedSignature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function allowLoginAttempt(address: string): boolean {
  const now = Date.now();
  const current = loginAttempts.get(address);
  if (!current || now - current.startedAt >= ATTEMPT_WINDOW_MS) {
    loginAttempts.set(address, { startedAt: now, count: 1 });
    if (loginAttempts.size > 5_000) {
      for (const [key, value] of loginAttempts) {
        if (now - value.startedAt >= ATTEMPT_WINDOW_MS) loginAttempts.delete(key);
      }
    }
    return true;
  }
  current.count += 1;
  return current.count <= MAX_ATTEMPTS_PER_WINDOW;
}

function suppliedPinMatches(value: unknown, expected: string): boolean {
  if (typeof value !== "string" || value.length > 1024) return false;
  const expectedDigest = createHash("sha256").update(expected).digest();
  const suppliedDigest = createHash("sha256").update(value).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

function setSessionCookie(res: Response, token: string, maxAge: number): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: maxAge * 1000,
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

export async function adminAccessUserForRequest(
  req: Request,
  database: typeof db = db,
): Promise<User | null> {
  if (!isAdminAccessSession(req)) return null;
  if (!database) return createAdminAccessUser();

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
  if (!user || user.tenantId !== DEFAULT_TENANT_ID || user.role !== "owner") {
    throw new Error("Admin access identity is unavailable.");
  }
  return user;
}

export function isIndependentAccessRequest(req: Request): boolean {
  const path = req.path.replace(/\/+$/u, "") || "/";
  if (path === "/api/admin/pin-login" || path === "/api/admin-access/session") return true;
  if (
    isAdminAccessSession(req) &&
    (path === "/api" || path.startsWith("/api/"))
  ) return true;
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

export async function createAdminPinSession(
  req: Request,
  res: Response,
): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  if (req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: "Open admin-toegang vanaf deze website." });
    return;
  }
  // Only Express's configured proxy policy may decide which address is trusted.
  // Do not accept a caller-supplied X-Forwarded-For as a fresh login budget.
  const address = req.ip || req.socket.remoteAddress || "unknown";
  if (!allowLoginAttempt(address)) {
    res.status(429).json({ error: "Te veel pogingen. Probeer het later opnieuw." });
    return;
  }

  const expectedPin = adminPin();
  const secret = sessionSecret();
  if (!expectedPin || !/^\d{4,6}$/u.test(expectedPin) || !secret || secret.length < 32) {
    res.status(503).json({ error: "Admin-toegang is niet geconfigureerd." });
    return;
  }

  const pin = req.body && typeof req.body === "object" ? req.body.pin : undefined;
  if (typeof pin !== "string" || !/^\d{4,6}$/u.test(pin)) {
    res.status(400).json({ error: "Voer een pincode van 4 tot 6 cijfers in." });
    return;
  }
  if (!suppliedPinMatches(pin, expectedPin)) {
    res.status(401).json({ error: "De pincode is onjuist." });
    return;
  }

  const expiresAt = String(Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS);
  setSessionCookie(res, `${expiresAt}.${signature(expiresAt, secret)}`, SESSION_LIFETIME_SECONDS);
  res.status(201).json({ authenticated: true, expiresInSeconds: SESSION_LIFETIME_SECONDS });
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
