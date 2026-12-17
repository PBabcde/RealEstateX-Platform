import { Router, type IRouter } from "express";
import { scenarioPageHandler } from "../lib/scenario-pages";

const router: IRouter = Router();

router.get("/scenarios/:slug", scenarioPageHandler);

export default router;
