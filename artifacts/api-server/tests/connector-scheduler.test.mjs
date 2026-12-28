import assert from "node:assert/strict";
import test from "node:test";
import { getConnectorSchedulerStatus } from "../src/lib/connector-scheduler.ts";

test("nightly connector scheduling is disabled safely by default", () => {
  const status = getConnectorSchedulerStatus({});
  assert.deepEqual(status, {
    enabled: false,
    configuredTime: "02:00",
    timeZone: "Europe/Amsterdam",
    tokenConfigured: false,
    state: "disabled",
    reason: "De nachtverwerking staat veilig uit; zet CATCH_CONNECTOR_CRON_ENABLED=true om de externe planning te activeren.",
  });
});

test("enabled scheduling reports missing credentials or invalid time without exposing values", () => {
  const missingToken = getConnectorSchedulerStatus({
    CATCH_CONNECTOR_CRON_ENABLED: "true",
    CATCH_CONNECTOR_CRON_TIME: "02:00",
  });
  assert.equal(missingToken.state, "misconfigured");
  assert.equal(missingToken.enabled, true);
  assert.equal(missingToken.tokenConfigured, false);

  const invalidTime = getConnectorSchedulerStatus({
    CATCH_CONNECTOR_CRON_ENABLED: "true",
    CATCH_CONNECTOR_CRON_TIME: "25:75",
    CATCH_CONNECTOR_CRON_TOKEN: "",
  });
  assert.equal(invalidTime.state, "misconfigured");
  assert.equal(invalidTime.configuredTime, "02:00");
  assert.equal(JSON.stringify(invalidTime).includes("CATCH_CONNECTOR_CRON_TOKEN="), false);
});

test("an explicitly disabled schedule ignores a supplied token state", () => {
  const status = getConnectorSchedulerStatus({
    CATCH_CONNECTOR_CRON_ENABLED: "false",
    CATCH_CONNECTOR_CRON_TIME: "01:30",
  });
  assert.equal(status.state, "disabled");
  assert.equal(status.configuredTime, "01:30");
  assert.equal(status.timeZone, "Europe/Amsterdam");
});
