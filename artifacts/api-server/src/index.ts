import app from "./app";
import { logger } from "./lib/logger";
import { initialiseEnterpriseCore } from "./lib/enterprise-core";
import { initializeStartupTables, pool } from "@workspace/db";
import {
  seedApprovedLangendijkFirstCatch,
  seedBoerenstraat24Draft,
} from "./lib/homepage-catch-seed";
import { getConnectorSchedulerStatus } from "./lib/connector-scheduler";
import { seedOfficialPublicConnectorSources } from "./lib/public-source-registry";

const rawPort = process.env["PORT"] ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

void initializeStartupTables(pool)
  .then(async () => {
    const publicSources = await seedOfficialPublicConnectorSources(pool);
    if (publicSources.status === "no-database") {
      logger.warn({ status: publicSources.status }, "Public connector catalog was not seeded because PostgreSQL is unavailable");
    } else {
      logger.info({ inserted: publicSources.inserted }, "Official public connector catalog checked");
    }
    if (process.env.NODE_ENV !== "production") return;
    const result = await seedApprovedLangendijkFirstCatch(pool);
    if (result !== "created" && result !== "already-exists") {
      logger.warn({ result }, "Approved first Catch seed was not applied");
    }
    const conceptResult = await seedBoerenstraat24Draft(pool);
    logger.info({ result: conceptResult }, "Boerenstraat 24 unpublished Catch concept checked");
  })
  .then(() => {
    const scheduler = getConnectorSchedulerStatus();
    logger.info({
      schedulerState: scheduler.state,
      enabled: scheduler.enabled,
      configuredTime: scheduler.configuredTime,
      timeZone: scheduler.timeZone,
      tokenConfigured: scheduler.tokenConfigured,
      reason: scheduler.reason,
    }, "Catch connector scheduler configuration");
    return initialiseEnterpriseCore();
  })
  .then(() => {
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }

      logger.info({ port }, "Server listening");
    });
  })
  .catch((error: unknown) => {
    logger.error({ err: error }, "Database startup initialization failed");
    process.exit(1);
  });
