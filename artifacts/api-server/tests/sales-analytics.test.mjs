import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSalesAnalytics } from "../src/lib/sales-analytics.ts";

test("one failed Sales source stays unavailable while successful sources retain real values", async () => {
  const diagnostics = [];
  const result = await loadSalesAnalytics({
    last24h: async () => ({ pageViews: 8, sessions: 3 }),
    activeSessions: async () => {
      throw new Error("raw database operation details are not diagnostic fields");
    },
    eventCounts: async () => [],
    topPages: async () => [{ page: "/market", views: 4 }],
    recent: async () => [],
  }, {
    tenantPresent: true,
    logFailure: (fields) => diagnostics.push(fields),
  });

  assert.deepEqual(result.last24h, { pageViews: 8, sessions: 3 });
  assert.equal(result.activeSessions, null);
  assert.deepEqual(result.eventCounts, []);
  assert.equal(result.contributionClicks, 0);
  assert.deepEqual(result.topPages, [{ page: "/market", views: 4 }]);
  assert.deepEqual(result.recent, []);
  assert.deepEqual(result.sourceStatus, {
    last24h: "available",
    activeSessions: "unavailable",
    eventCounts: "available",
    contributionClicks: "available",
    topPages: "available",
    tools: "available",
    recent: "available",
  });
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].stage, "sales_analytics.activeSessions");
  assert.equal(diagnostics[0].tenantPresent, true);
  assert.equal(JSON.stringify(diagnostics).includes("raw database operation details"), false);
});

test("successful empty Sales sources remain measured zeros and empty lists", async () => {
  const result = await loadSalesAnalytics({
    last24h: async () => ({ pageViews: 0, sessions: 0 }),
    activeSessions: async () => 0,
    eventCounts: async () => [],
    topPages: async () => [],
    recent: async () => [],
  }, { tenantPresent: true });

  assert.deepEqual(result.last24h, { pageViews: 0, sessions: 0 });
  assert.equal(result.activeSessions, 0);
  assert.deepEqual(result.eventCounts, []);
  assert.equal(result.contributionClicks, 0);
  assert.deepEqual(result.topPages, []);
  assert.deepEqual(result.tools, []);
  assert.deepEqual(result.recent, []);
  assert.ok(Object.values(result.sourceStatus).every((status) => status === "available"));
});
