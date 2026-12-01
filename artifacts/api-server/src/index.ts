import app from "./app";
import { logger } from "./lib/logger";
import { initialiseEnterpriseCore } from "./lib/enterprise-core";
import { initializeStartupTables, pool } from "@workspace/db";

const rawPort = process.env["PORT"] ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

void initializeStartupTables(pool)
  .then(() => initialiseEnterpriseCore())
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
