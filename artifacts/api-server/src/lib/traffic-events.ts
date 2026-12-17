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
