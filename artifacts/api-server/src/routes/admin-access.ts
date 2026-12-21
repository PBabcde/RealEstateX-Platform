import { Router, type IRouter } from "express";
import {
  clearAdminAccessSession,
  createAdminPinSession,
  isAdminAccessSession,
} from "../lib/admin-access";

const router: IRouter = Router();

router.post("/admin/pin-login", async (req, res): Promise<void> => {
  await createAdminPinSession(req, res);
});

router.get("/admin-access/session", (req, res): void => {
  res.setHeader("Cache-Control", "no-store");
  const authenticated = isAdminAccessSession(req);
  res.json({
    authenticated,
    ...(authenticated
      ? { identity: res.locals.adminAccessIdentity ?? "pin-session" }
      : {}),
  });
});

router.delete("/admin-access/session", (_req, res): void => {
  clearAdminAccessSession(res);
  res.status(204).end();
});

export default router;
