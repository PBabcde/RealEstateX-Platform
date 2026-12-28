import { Router, type IRouter } from "express";
import healthRouter from "./health";
import adminAccessRouter from "./admin-access";
import publicCalculatorsRouter from "./public-calculators";
import { isAdminAccessSession } from "../lib/admin-access";
import realEstateRouter from "./realestatex";
import phase2Router from "./phase2";
import assistantChatRouter from "./assistant-chat";
import enterpriseCoreRouter from "./enterprise-core";
import accountRouter from "./account";
import dealsRouter from "./deals";
import investorsRouter from "./investors";
import crmRouter from "./crm";
import enterpriseRouter from "./enterprise";
import trainingRouter from "./training";
import intelligenceRouter from "./intelligence";
import { publicSalesRouter, salesRouter } from "./sales";
import propertyTransformationsRouter from "./property-transformations";
import energyxRouter from "./energyx";
import controlRoomRouter from "./control-room";
import homepageRouter from "./homepage";
import catchScannerRouter from "./catch-scanner";
import catchConnectorEngineRouter from "./catch-connector-engine";
import propertyEnrichmentRouter from "./property-enrichment";

const router: IRouter = Router();

router.use(healthRouter);
router.use(publicSalesRouter);
router.use(adminAccessRouter);
router.use(publicCalculatorsRouter);
router.use(homepageRouter);
router.use(catchScannerRouter);
router.use(catchConnectorEngineRouter);
router.use(propertyEnrichmentRouter);
router.use(accountRouter);
// Legacy domain routers have router-wide auth guards. Dispatch only the
// explicitly allowed administrator surfaces before those guards.
router.use((req, res, next) => {
  if (!isAdminAccessSession(req)) { next(); return; }
  const routePath = req.path.replace(/\/+$/u, "") || "/";
  if (routePath === "/admin/control-room" || routePath === "/admin/coach/status" ||
      routePath === "/admin/coach/network-health") { controlRoomRouter(req, res, next); return; }
  if (routePath.startsWith("/admin/homepage/") || routePath.startsWith("/admin/community/") ||
      routePath.startsWith("/admin/business-settings")) { homepageRouter(req, res, next); return; }
  if (routePath.startsWith("/sales/")) { salesRouter(req, res, next); return; }
  if (routePath === "/crm/contacts" || routePath.startsWith("/crm/contacts/")) { crmRouter(req, res, next); return; }
  if (req.method === "GET" && routePath === "/visitor-intent/summary") { intelligenceRouter(req, res, next); return; }
  if ((req.method === "POST" && ["/assistant/coach", "/assistant/retrieve", "/assistant/documents"].includes(routePath)) ||
      (req.method === "GET" && routePath === "/assistant/documents") ||
      (req.method === "DELETE" && routePath.startsWith("/assistant/documents/"))) {
    assistantChatRouter(req, res, next); return;
  }
  next();
});
router.use(realEstateRouter);
router.use(phase2Router);
router.use(assistantChatRouter);
router.use(enterpriseCoreRouter);
router.use(dealsRouter);
router.use(investorsRouter);
router.use(salesRouter);
router.use(crmRouter);
router.use(enterpriseRouter);
router.use(trainingRouter);
router.use(intelligenceRouter);
router.use(propertyTransformationsRouter);
router.use(energyxRouter);
router.use(controlRoomRouter);

export default router;
