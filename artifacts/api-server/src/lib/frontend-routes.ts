import type { Request, RequestHandler } from "express";

const KNOWN_FRONTEND_PATHS = new Set([
  "/",
  "/admin-access",
  "/calculators",
  "/cirkel-1",
  "/cirkel-1/preview",
  "/control-room",
  "/control-room/content-autopilot",
  "/control-room/homepage",
  "/dashboard",
  "/dealing-room",
  "/innovation-center",
  "/market",
  "/opportunity-engine",
  "/properties",
  "/property-transformer",
  "/sales",
  "/suite",
  "/training-room",
]);

function normalizedPath(pathname: string): string {
  const withoutTrailingSlash = pathname.replace(/\/+$/u, "");
  return withoutTrailingSlash || "/";
}

export function isKnownFrontendPath(pathname: string): boolean {
  const path = normalizedPath(pathname);
  return (
    KNOWN_FRONTEND_PATHS.has(path) ||
    path === "/sign-in" ||
    path.startsWith("/sign-in/") ||
    path === "/sign-up" ||
    path.startsWith("/sign-up/")
  );
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function setNoCacheHeaders(res: Parameters<RequestHandler>[1]): void {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
}

export function frontendShellFallback(
  frontendIndex: string,
  notFoundPage?: string,
): RequestHandler {
  return (req: Request, res, next): void => {
    if (isApiPath(req.path) || !req.accepts("html")) {
      next();
      return;
    }
    setNoCacheHeaders(res);
    if (!isKnownFrontendPath(req.path)) {
      if (!notFoundPage) {
        res.status(404).send("Pagina niet gevonden.");
        return;
      }
      res.status(404).sendFile(notFoundPage, (error) => {
        if (error) next(error);
      });
      return;
    }
    res.sendFile(frontendIndex, (error) => {
      if (error) next(error);
    });
  };
}
