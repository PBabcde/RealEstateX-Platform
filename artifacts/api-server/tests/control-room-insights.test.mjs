import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";
import { GetControlRoomResponse } from "@workspace/api-zod";
import {
  campaignDraftsTable,
  newsfeedPostsTable,
  trafficEventsTable,
  usersTable,
} from "@workspace/db";
import {
  aggregateControlRoomInsights,
  countValue,
} from "../src/lib/control-room-insights.ts";
import { safeErrorDiagnosticFields } from "../src/lib/safe-error-diagnostics.ts";

const tenantId = "00000000-0000-0000-0000-000000000001";
const emptySources = {
  eventCounts: [],
  newAccounts: 0,
  newsCounts: { published: 0, drafts: 0 },
  promotionCounts: [],
};

function snapshotWithInsights(insights, accountCount = 0) {
  return {
    generatedAt: "2026-12-18T00:00:00.000Z",
    platform: {
      status: "active",
      environment: "test",
      runtime: "Node.js test",
      uptimeSeconds: 0,
      build: "unknown",
      tests: "unknown",
      deployment: "unknown",
      alerts: [],
    },
    api: { status: "active", health: "active", services: [] },
    database: {
      status: "active",
      connection: "PostgreSQL-verbinding actief",
      accountCount: countValue([{ count: accountCount }]),
      propertyCount: 0,
    },
    authentication: {
      status: "active",
      provider: "Clerk",
      login: "active",
      activeSessions: null,
      detail: "Sessies worden niet als meetbron gebruikt.",
    },
    ai: {
      status: "available",
      assistant: "active",
      rag: "active",
      externalProvider: "available",
      detail: "Testfixture.",
    },
    modules: [],
    events: [],
    accounts: { total: countValue([{ count: accountCount }]), activeUsers: null, recent: [] },
    sourceStatus: {
      accountCount: "available",
      propertyCount: "available",
      leads: "available",
      traffic: "available",
      recentAccounts: "available",
      syncedProperties: "available",
      deals: "available",
      contacts: "available",
      insightTraffic: "available",
      insightNewAccounts: "available",
      insightNews: "available",
      insightPromotions: "available",
    },
    salesCrm: {
      status: "active",
      leads: 0,
      deals: 0,
      contacts: 0,
      pageViews24h: 0,
      sessions24h: 0,
    },
    energyx: {
      status: "available",
      syncedProperties: 0,
      detail: "Testfixture.",
    },
    realEstateX: {
      status: "active",
      properties: 0,
      reports: "available",
      calculators: "available",
      transformations: "available",
    },
    insights: { periodHours: 24, ...insights },
  };
}

const { createControlRoomRouter } = await import("../src/routes/control-room.ts");
const { loadControlRoomInsights, loadControlRoomInsightsWithStatus } = await import("../src/lib/control-room.ts");
let responseSnapshot = snapshotWithInsights(aggregateControlRoomInsights(emptySources));
let snapshotFailure = null;
const routeDiagnostics = [];
const app = express();
app.use((req, _res, next) => {
  req.dbUser = { id: "test-admin", role: "admin", tenantId };
  req.log = { warn: (fields, message) => routeDiagnostics.push({ fields, message }) };
  next();
});
app.use("/api", createControlRoomRouter({
  getSnapshot: async (requestedTenantId) => {
    assert.equal(requestedTenantId, tenantId);
    if (snapshotFailure) throw snapshotFailure;
    return responseSnapshot;
  },
  checkNetworkHealth: async () => ({
    dns: { status: "ok", durationMs: 0 },
    tls: { status: "ok", durationMs: 0 },
    https: { status: "ok", durationMs: 0 },
    totalDurationMs: 0,
  }),
}));

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const endpoint = `http://127.0.0.1:${server.address().port}/api/admin/control-room`;

function fakeDatabase(queryResults) {
  return {
    select() {
      return {
        from(table) {
          const result = queryResults.get(table) ?? [];
          const query = {
            where() {
              return query;
            },
            groupBy() {
              return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
            },
            then(resolve, reject) {
              const promise = result instanceof Error
                ? Promise.reject(result)
                : Promise.resolve(result);
              return promise.then(resolve, reject);
            },
          };
          return query;
        },
      };
    },
  };
}

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("empty database aggregates return zero in the Control Room API response", async () => {
  const insights = aggregateControlRoomInsights(emptySources);
  const parsed = GetControlRoomResponse.parse(snapshotWithInsights(insights));
  assert.deepEqual(parsed.insights, {
    periodHours: 24,
    pageViews: 0,
    calculatorCompletions: 0,
    coachOpened: 0,
    coachMessages: 0,
    contributionClicks: 0,
    newAccounts: 0,
    publishedNews: 0,
    draftNews: 0,
    promotionDrafts: 0,
    approvedPromotions: 0,
    archivedPromotions: 0,
  });
  assert.equal(parsed.accounts.total, 0);
  assert.equal(parsed.database.accountCount, 0);

  responseSnapshot = parsed;
  const response = await fetch(endpoint);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.insights.pageViews, 0);
  assert.equal(body.insights.promotionDrafts, 0);
  assert.equal(body.accounts.total, 0);
});

test("populated database results aggregate each Control Room total accurately", async () => {
  const insights = aggregateControlRoomInsights({
    eventCounts: [
      { eventType: "page_view", platform: null, count: 7 },
      { eventType: "calculator_completed", platform: null, count: 2 },
      { eventType: "coach_opened", platform: null, count: 3 },
      { eventType: "coach_message", platform: null, count: 5 },
      { eventType: "contribution_click", platform: "realestatex", count: 4 },
      { eventType: "contribution_click", platform: "other", count: 9 },
    ],
    newAccounts: 2,
    newsCounts: { published: 6, drafts: 1 },
    promotionCounts: [
      { status: "draft", count: 3 },
      { status: "approved", count: 2 },
      { status: "archived", count: 1 },
    ],
  });
  const parsed = GetControlRoomResponse.parse(snapshotWithInsights(insights, 17));
  assert.deepEqual(parsed.insights, {
    periodHours: 24,
    pageViews: 7,
    calculatorCompletions: 2,
    coachOpened: 3,
    coachMessages: 5,
    contributionClicks: 4,
    newAccounts: 2,
    publishedNews: 6,
    draftNews: 1,
    promotionDrafts: 3,
    approvedPromotions: 2,
    archivedPromotions: 1,
  });
  assert.equal(parsed.accounts.total, 17);
  assert.equal(parsed.database.accountCount, 17);

  responseSnapshot = parsed;
  const response = await fetch(endpoint);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).insights, parsed.insights);
});

test("one unavailable table does not hide successful totals from other sources", () => {
  assert.deepEqual(aggregateControlRoomInsights({
    eventCounts: [],
    newAccounts: 0,
    newsCounts: null,
    promotionCounts: [],
  }), {
    pageViews: 0,
    calculatorCompletions: 0,
    coachOpened: 0,
    coachMessages: 0,
    contributionClicks: 0,
    newAccounts: 0,
    publishedNews: null,
    draftNews: null,
    promotionDrafts: 0,
    approvedPromotions: 0,
    archivedPromotions: 0,
  });
});

test("count aggregates preserve a real zero and distinguish an unavailable query", () => {
  assert.equal(countValue([{ count: 0 }]), 0);
  assert.equal(countValue(null), null);
});

test("empty PostgreSQL aggregate results map to zero through the query loader", async () => {
  const database = fakeDatabase(new Map([
    [trafficEventsTable, []],
    [usersTable, [{ count: 0 }]],
    [newsfeedPostsTable, [{ published: 0, drafts: 0 }]],
    [campaignDraftsTable, []],
  ]));

  assert.deepEqual(await loadControlRoomInsights(database, tenantId), aggregateControlRoomInsights(emptySources));
});

test("a failed table query only marks metrics from that source unavailable", async () => {
  const database = fakeDatabase(new Map([
    [trafficEventsTable, []],
    [usersTable, [{ count: 0 }]],
    [newsfeedPostsTable, new Error("undefined table")],
    [campaignDraftsTable, []],
  ]));

  assert.deepEqual(await loadControlRoomInsights(database, tenantId), {
    pageViews: 0,
    calculatorCompletions: 0,
    coachOpened: 0,
    coachMessages: 0,
    contributionClicks: 0,
    newAccounts: 0,
    publishedNews: null,
    draftNews: null,
    promotionDrafts: 0,
    approvedPromotions: 0,
    archivedPromotions: 0,
  });
});

test("source loader returns independent source states and logs redacted safe diagnostics", async () => {
  const diagnostics = [];
  const database = fakeDatabase(new Map([
    [trafficEventsTable, []],
    [usersTable, [{ count: 0 }]],
    [newsfeedPostsTable, new Error("sensitive query text must not be logged")],
    [campaignDraftsTable, []],
  ]));

  const result = await loadControlRoomInsightsWithStatus(
    database,
    tenantId,
    (fields, message) => diagnostics.push({ fields, message }),
  );
  assert.deepEqual(result.sourceStatus, {
    insightTraffic: "available",
    insightNewAccounts: "available",
    insightNews: "unavailable",
    insightPromotions: "available",
  });
  assert.equal(result.insights.pageViews, 0);
  assert.equal(result.insights.newAccounts, 0);
  assert.equal(result.insights.publishedNews, null);
  assert.equal(result.insights.promotionDrafts, 0);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].fields.stage, "control_room.insight_news");
  assert.equal(diagnostics[0].fields.category, "internal");
  assert.equal(diagnostics[0].fields.tenantPresent, true);
  assert.equal(JSON.stringify(diagnostics).includes("sensitive query text"), false);
});

test("diagnostics expose only allowlisted error details and fixed safe messages", () => {
  const fields = safeErrorDiagnosticFields(
    Object.assign(new Error("private query with PIN 1234"), { code: "42P01" }),
    { stage: "control_room.recent_accounts", durationMs: 17, tenantPresent: true },
  );
  assert.equal(fields.stage, "control_room.recent_accounts");
  assert.equal(fields.category, "schema");
  assert.equal(fields.errorName, "Error");
  assert.equal(fields.code, "42P01");
  assert.equal(fields.durationMs, 17);
  assert.equal(fields.tenantPresent, true);
  assert.equal(JSON.stringify(fields).includes("private query"), false);
  assert.equal(JSON.stringify(fields).includes("1234"), false);
});

test("the Control Room returns partial data and only uses 503 when all sources fail", async () => {
  const partial = snapshotWithInsights(aggregateControlRoomInsights(emptySources));
  partial.sourceStatus.recentAccounts = "unavailable";
  responseSnapshot = partial;
  const partialResponse = await fetch(endpoint);
  assert.equal(partialResponse.status, 200);
  assert.equal((await partialResponse.json()).sourceStatus.recentAccounts, "unavailable");

  responseSnapshot = {
    ...partial,
    sourceStatus: Object.fromEntries(
      Object.keys(partial.sourceStatus).map((key) => [key, "unavailable"]),
    ),
  };
  const unavailableResponse = await fetch(endpoint);
  assert.equal(unavailableResponse.status, 503);
  assert.deepEqual(await unavailableResponse.json(), {
    error: "De Control Room-bronnen zijn tijdelijk niet beschikbaar.",
    code: "CONTROL_ROOM_SOURCES_UNAVAILABLE",
  });
});

test("snapshot exceptions return a safe 503 without raw error details", async () => {
  routeDiagnostics.length = 0;
  snapshotFailure = new Error("sensitive database URL and request content");
  try {
    const response = await fetch(endpoint);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "CONTROL_ROOM_UNAVAILABLE");
    assert.equal(JSON.stringify(body).includes("sensitive database URL"), false);
    assert.equal(routeDiagnostics.length, 1);
    assert.equal(routeDiagnostics[0].fields.stage, "control_room.snapshot");
    assert.equal(JSON.stringify(routeDiagnostics).includes("sensitive database URL"), false);
  } finally {
    snapshotFailure = null;
  }
});
