import { Router, type IRouter } from "express";
import { GetControlRoomResponse } from "@workspace/api-zod";
import { getControlRoomSnapshot } from "../lib/control-room";
import {
  forbidden,
  isAdministrator,
  requireAuthentication,
} from "../middlewares/authorization";
import { adminAccessIdentity, isAdminAccessSession } from "../lib/admin-access";
import { checkCoachProviderStatus } from "../lib/coach-provider";
import { GetAdminCoachStatusResponse } from "@workspace/api-zod";
import {
  checkCoachNetworkHealth,
  type CoachNetworkHealth,
} from "../lib/coach-network-health";

type ControlRoomRouteDependencies = {
  checkNetworkHealth: () => Promise<CoachNetworkHealth>;
  getSnapshot?: typeof getControlRoomSnapshot;
};

export function createControlRoomRouter(
  dependencies: ControlRoomRouteDependencies = {
    checkNetworkHealth: checkCoachNetworkHealth,
    getSnapshot: getControlRoomSnapshot,
  },
): IRouter {
  const router: IRouter = Router();
  const getSnapshot = dependencies.getSnapshot ?? getControlRoomSnapshot;

  router.get(
    "/admin/control-room",
    async (req, res): Promise<void> => {
      const sessionAdmin = isAdminAccessSession(req);
      if (!req.dbUser && !sessionAdmin) {
        requireAuthentication(req, res, () => undefined);
        return;
      }
      if (!sessionAdmin && !isAdministrator(req)) {
        forbidden(res);
        return;
      }

      const tenantId = sessionAdmin ? adminAccessIdentity().tenantId : req.dbUser!.tenantId;
      const response = await getSnapshot(tenantId);
      res.json(GetControlRoomResponse.parse(response));
    },
  );

  router.get("/admin/coach/status", async (req, res): Promise<void> => {
    const sessionAdmin = isAdminAccessSession(req);
    if (!req.dbUser && !sessionAdmin) {
      requireAuthentication(req, res, () => undefined);
      return;
    }
    if (!sessionAdmin && !isAdministrator(req)) {
      forbidden(res);
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(GetAdminCoachStatusResponse.parse(await checkCoachProviderStatus()));
  });

  router.get("/admin/coach/network-health", async (req, res): Promise<void> => {
    const sessionAdmin = isAdminAccessSession(req);
    if (!req.dbUser && !sessionAdmin) {
      requireAuthentication(req, res, () => undefined);
      return;
    }
    if (!sessionAdmin && !isAdministrator(req)) {
      forbidden(res);
      return;
    }

    res.setHeader("Cache-Control", "no-store");
    const health = await dependencies.checkNetworkHealth();
    const failedSteps = Object.entries(health)
      .filter(([step, result]) =>
        step !== "totalDurationMs" &&
        typeof result === "object" &&
        result !== null &&
        result.status === "error",
      );
    for (const [step, result] of failedSteps) {
      const code = (result as { code?: string }).code;
      req.log?.warn({
        category: "coach_network_probe_failed",
        step,
        ...(code ? { code } : {}),
      }, "Model coach network health check failed");
    }
    res.json(health);
  });

  return router;
}

export default createControlRoomRouter();
