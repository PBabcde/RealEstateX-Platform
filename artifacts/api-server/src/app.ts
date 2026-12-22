import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { enterpriseRecoveryGuard } from "./lib/enterprise-core-middleware";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { resolveLocalUser } from "./middlewares/localUser";
import { attachEnterpriseContext } from "./lib/enterprise-core-access";
import { recordControlRoomError } from "./lib/control-room";
import paymentHoldRouter from "./routes/payment-hold";
import apiDocsRouter from "./routes/api-docs";
import {
  adminAccessIdentityMiddleware,
  isIndependentAccessRequest,
} from "./lib/admin-access";
import { createRateLimiter } from "./lib/rate-limiter";
import { frontendShellFallback } from "./lib/frontend-routes";
import scenarioPagesRouter from "./routes/scenario-pages";
import { safeErrorDiagnosticFields } from "./lib/safe-error-diagnostics";

const app: Express = express();
// Coolify exposes the app through one Traefik proxy hop; trust only that hop
// so Express resolves req.ip from the forwarded client address safely.
app.set("trust proxy", 1);
const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use((_req, res, next) => {
  res.locals.requestStartedAt = performance.now();
  next();
});
app.disable("x-powered-by");
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use((req, res, next) => {
  // Browser POSTs may carry Origin even when frontend and API share a host.
  // Allow that host without requiring a redundant CORS_ORIGINS entry in Coolify.
  const host = (req.get("x-forwarded-host") ?? req.get("host") ?? "").split(",")[0]!.trim();
  const protocol = (req.get("x-forwarded-proto") ?? req.protocol).split(",")[0]!.trim();
  const sameOrigin = `${protocol}://${host}`;
  cors({
    credentials: true,
    origin: (origin, callback) => {
      if (!origin || origin === sameOrigin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      if (process.env.NODE_ENV !== "production" && allowedOrigins.length === 0) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin not allowed"));
    },
  })(req, res, next);
});
app.use("/api", paymentHoldRouter);
app.use("/api", apiDocsRouter);
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT ?? "1mb" }));
app.use(express.urlencoded({ extended: true, limit: process.env.JSON_BODY_LIMIT ?? "1mb" }));
const allowGeneralApiRequest = createRateLimiter(300, 60_000);
app.use("/api", (req, res, next) => {
  if (!allowGeneralApiRequest(req.ip || req.socket.remoteAddress || "unknown")) {
    const path = req.path.replace(/\/+$/u, "");
    if (path === "/admin/pin-login" || path === "/admin-access/session") {
      res.status(429).json({
        error: "Te veel pogingen. Probeer het later opnieuw.",
        code: "pin_rate_limited",
        stage: "pin.api_rate_limit",
      });
      return;
    }
    res.status(429).json({ error: "Er zijn te veel verzoeken. Probeer het straks opnieuw." });
    return;
  }
  next();
});
const authenticateWithClerk = clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  }));
app.use((req, res, next) => {
  if (isIndependentAccessRequest(req)) { next(); return; }
  authenticateWithClerk(req, res, next);
});
app.use((req, res, next) => {
  if (isIndependentAccessRequest(req)) { next(); return; }
  void resolveLocalUser(req, res, next);
});
app.use(adminAccessIdentityMiddleware());
app.use("/api/core", attachEnterpriseContext, enterpriseRecoveryGuard);

app.use("/api", router);
app.use(scenarioPagesRouter);

const frontendDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../realestatex/dist/public",
);
const frontendIndex = path.join(frontendDirectory, "index.html");
const frontendNotFound = path.join(frontendDirectory, "404.html");
if (existsSync(frontendIndex)) {
  const serveFrontendFiles = express.static(frontendDirectory, {
    index: false,
    setHeaders(res, filePath) {
      if (path.basename(filePath) === "index.html") {
        res.setHeader("Cache-Control", "no-store, max-age=0");
        res.setHeader("Pragma", "no-cache");
      }
    },
  });
  app.use((req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/")) {
      next();
      return;
    }
    serveFrontendFiles(req, res, next);
  });
  app.get("/{*splat}", frontendShellFallback(frontendIndex, frontendNotFound));
}

app.use(
  (
    error: unknown,
    req: Request,
    res: Response,
    _next: NextFunction,
  ): void => {
    const normalizedPath = req.path.replace(/\/+$/u, "");
    const pinLoginRequest = req.method === "POST" && normalizedPath === "/api/admin/pin-login";
    const pinSessionRequest =
      (req.method === "POST" && normalizedPath === "/api/admin/pin-login") ||
      (req.method === "GET" && normalizedPath === "/api/admin-access/session");
    if (
      error !== null &&
      typeof error === "object" &&
      "type" in error &&
      error.type === "entity.too.large"
    ) {
      if (pinLoginRequest) {
        res.status(413).json({
          error: "De aanvraag is te groot.",
          code: "pin_validation",
          stage: "pin.body_parse",
        });
        return;
      }
      res.status(413).json({ error: "Request body is too large." });
      return;
    }
    if (error instanceof SyntaxError) {
      if (pinLoginRequest) {
        res.status(400).json({
          error: "De aanvraag bevat geen geldige JSON.",
          code: "pin_validation",
          stage: "pin.body_parse",
        });
        return;
      }
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }
    if (error instanceof Error && error.message === "Origin not allowed") {
      if (pinSessionRequest) {
        res.status(403).json({
          error: "Aanvraag vanaf deze website geweigerd.",
          code: "pin_origin_rejected",
          stage: "pin.cors",
        });
        return;
      }
      res.status(403).json({ error: "Origin not allowed" });
      return;
    }
    recordControlRoomError();
    const startedAt = res.locals.requestStartedAt;
    const isRealEstateDataPath =
      req.path === "/api/properties" ||
      req.path.startsWith("/api/properties/") ||
      req.path === "/api/dashboard/summary" ||
      req.path === "/api/market/trends";
    const diagnosticStage = isRealEstateDataPath
      ? req.dbUser?.tenantId
        ? "realestate.data"
        : "auth.identity_or_tenant"
      : "http.unhandled";
    const diagnostic = safeErrorDiagnosticFields(error, {
      stage: diagnosticStage,
      durationMs: typeof startedAt === "number" ? performance.now() - startedAt : 0,
      tenantPresent: Boolean(req.dbUser?.tenantId),
    });
    req.log?.error(diagnostic, "Unhandled API request failure");
    if (pinSessionRequest) {
      res.status(500).json({
        error: "PIN-toegang kon niet worden verwerkt.",
        code: "pin_server_error",
        stage: "pin.middleware",
      });
      return;
    }
    res.status(500).json({
      error: "De aanvraag kon niet worden verwerkt. Probeer het later opnieuw.",
      code: "INTERNAL_ERROR",
      stage: diagnosticStage,
      diagnostic: { category: diagnostic.category },
    });
  },
);

export default app;
