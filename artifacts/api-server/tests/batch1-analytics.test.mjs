import assert from "node:assert/strict";
import { test } from "node:test";
import { aggregateTrafficInsights, parseConsentTrafficEvent, TRAFFIC_EVENT_NAMES } from "../src/lib/traffic-events.ts";
import { trafficRetentionCutoff } from "../src/routes/sales.ts";

const common = {
  consent: true,
  sessionId: "session-1234",
  pageUrl: "/calculators",
};

test("all required analytics event names validate without accepting content", () => {
  const events = [
    "page_view",
    "calculator_completed",
    "coach_opened",
    "coach_message",
  ];
  for (const eventType of events) {
    assert.ok(TRAFFIC_EVENT_NAMES.includes(eventType));
    const parsed = parseConsentTrafficEvent({
      ...common,
      eventType,
      content: "This private question must not be stored",
    });
    assert.equal(parsed?.eventType, eventType);
    assert.equal("content" in parsed, false);
  }
});

test("contribution clicks require and retain the RealEstateX platform label", () => {
  assert.equal(parseConsentTrafficEvent({ ...common, eventType: "contribution_click" }), undefined);
  const parsed = parseConsentTrafficEvent({
    ...common,
    eventType: "contribution_click",
    platform: "realestatex",
  });
  assert.equal(parsed?.platform, "realestatex");
});

test("analytics rejects missing consent and unknown event types", () => {
  assert.equal(parseConsentTrafficEvent({ ...common, consent: false, eventType: "page_view" }), undefined);
  assert.equal(parseConsentTrafficEvent({ ...common, eventType: "unknown" }), undefined);
  assert.equal(parseConsentTrafficEvent({ ...common, eventType: "coach_message", platform: "realestatex" }), undefined);
});

test("analytics retention cutoff is approximately thirteen calendar months", () => {
  assert.equal(
    trafficRetentionCutoff(new Date("2026-12-16T12:00:00.000Z")).toISOString(),
    "2025-11-16T12:00:00.000Z",
  );
});

test("Control Room analytics aggregate page views and only RealEstateX contribution clicks", () => {
  assert.deepEqual(
    aggregateTrafficInsights([
      { eventType: "page_view", platform: null, count: 4 },
      { eventType: "calculator_completed", platform: null, count: 2 },
      { eventType: "coach_opened", platform: null, count: 1 },
      { eventType: "coach_message", platform: null, count: 3 },
      { eventType: "contribution_click", platform: "realestatex", count: 5 },
      { eventType: "contribution_click", platform: "other", count: 7 },
    ]),
    {
      pageViews: 4,
      calculatorCompletions: 2,
      coachOpened: 1,
      coachMessages: 3,
      contributionClicks: 5,
    },
  );
});
