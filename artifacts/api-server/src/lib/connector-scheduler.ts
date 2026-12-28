export type ConnectorSchedulerState = "disabled" | "misconfigured" | "ready";

export type ConnectorSchedulerStatus = {
  enabled: boolean;
  configuredTime: string;
  timeZone: "Europe/Amsterdam";
  tokenConfigured: boolean;
  state: ConnectorSchedulerState;
  reason: string;
};

function validClockTime(value: string): boolean {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(value);
  return Boolean(match);
}

export function getConnectorSchedulerStatus(
  env: Record<string, string | undefined> = process.env,
): ConnectorSchedulerStatus {
  const requestedTime = env.CATCH_CONNECTOR_CRON_TIME?.trim() || "02:00";
  const timeValid = validClockTime(requestedTime);
  const configuredTime = timeValid ? requestedTime : "02:00";
  const enabled = env.CATCH_CONNECTOR_CRON_ENABLED?.trim().toLocaleLowerCase("en-US") === "true";
  const tokenConfigured = Boolean(env.CATCH_CONNECTOR_CRON_TOKEN?.trim());

  if (!enabled) {
    return {
      enabled: false,
      configuredTime,
      timeZone: "Europe/Amsterdam",
      tokenConfigured,
      state: "disabled",
      reason: "De nachtverwerking staat veilig uit; zet CATCH_CONNECTOR_CRON_ENABLED=true om de externe planning te activeren.",
    };
  }
  if (!timeValid) {
    return {
      enabled,
      configuredTime,
      timeZone: "Europe/Amsterdam",
      tokenConfigured,
      state: "misconfigured",
      reason: "CATCH_CONNECTOR_CRON_TIME moet HH:MM zijn in 24-uursnotatie.",
    };
  }
  if (!tokenConfigured) {
    return {
      enabled,
      configuredTime,
      timeZone: "Europe/Amsterdam",
      tokenConfigured,
      state: "misconfigured",
      reason: "De planning staat aan maar de vereiste cron-authenticatie is niet geconfigureerd.",
    };
  }
  return {
    enabled,
    configuredTime,
    timeZone: "Europe/Amsterdam",
    tokenConfigured,
    state: "ready",
    reason: `Externe cron is gereed voor ${configuredTime} Europe/Amsterdam; deze API start zelf geen achtergrondtimer.`,
  };
}
