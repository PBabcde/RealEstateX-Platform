import { RecordPublicTrafficEventBody } from "@workspace/api-zod";

export const TRAFFIC_EVENT_NAMES = [
  "page_view",
  "tool_open",
  "calculator_completed",
  "coach_opened",
  "coach_message",
  "contribution_click",
  "scenario_action",
] as const;

export function parseConsentTrafficEvent(input: unknown) {
  const parsed = RecordPublicTrafficEventBody.safeParse(input);
  if (!parsed.success) return undefined;
  if (
    (parsed.data.eventType === "contribution_click" &&
      parsed.data.platform !== "realestatex") ||
    (parsed.data.eventType !== "contribution_click" && parsed.data.platform !== undefined)
  ) {
    return undefined;
  }
  return parsed.data;
}

export type TrafficEventCount = {
  eventType: string;
  platform: string | null;
  count: number;
};

export function aggregateTrafficInsights(
  eventCounts: readonly TrafficEventCount[],
): {
  pageViews: number;
  calculatorCompletions: number;
  coachOpened: number;
  coachMessages: number;
  contributionClicks: number;
} {
  const count = (eventType: string) =>
    eventCounts
      .filter((row) => row.eventType === eventType)
      .reduce((total, row) => total + row.count, 0);

  return {
    pageViews: count("page_view"),
    calculatorCompletions: count("calculator_completed"),
    coachOpened: count("coach_opened"),
    coachMessages: count("coach_message"),
    contributionClicks: eventCounts
      .filter((row) =>
        row.eventType === "contribution_click" && row.platform === "realestatex",
      )
      .reduce((total, row) => total + row.count, 0),
  };
}
