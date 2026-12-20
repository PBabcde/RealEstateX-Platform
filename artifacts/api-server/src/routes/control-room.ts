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
import { safeErrorDiagnosticFields } from "../lib/safe-error-diagnostics";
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
      try {
        const response = await getSnapshot(tenantId);
        const parsed = GetControlRoomResponse.safeParse(response);
        if (!parsed.success) {
          req.log?.warn(
            safeErrorDiagnosticFields(parsed.error, {
              stage: "control_room.response_validation",
              tenantPresent: Boolean(tenantId),
            }),
            "Control Room response validation failed",
          );
          res.status(503).json({
            error: "De Control Room-momentopname is tijdelijk niet beschikbaar.",
            code: "CONTROL_ROOM_UNAVAILABLE",
          });
          return;
        }

        const sourceStates = Object.values(parsed.data.sourceStatus);
        if (sourceStates.length > 0 && sourceStates.every((state) => state === "unavailable")) {
          res.status(503).json({
            error: "De Control Room-bronnen zijn tijdelijk niet beschikbaar.",
            code: "CONTROL_ROOM_SOURCES_UNAVAILABLE",
          });
          return;
        }
        res.json(parsed.data);
      } catch (error) {
        req.log?.warn(
          safeErrorDiagnosticFields(error, {
            stage: "control_room.snapshot",
            tenantPresent: Boolean(tenantId),
          }),
          "Control Room snapshot unavailable",
        );
        res.status(503).json({
          error: "De Control Room-momentopname is tijdelijk niet beschikbaar.",
          code: "CONTROL_ROOM_UNAVAILABLE",
        });
      }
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
