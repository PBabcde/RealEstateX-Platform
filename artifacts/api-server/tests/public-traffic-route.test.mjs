import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import express from "express";
import { createPublicTrafficHandler } from "../src/routes/sales.ts";
import { isIndependentAccessRequest } from "../src/lib/admin-access.ts";

const originalSessionSecret = process.env.SESSION_SECRET;
delete process.env.SESSION_SECRET;

const savedEvents = [];
let trafficAllowed = true;
const app = express();
app.use(express.json());
app.post(
  "/api/public/traffic",
  createPublicTrafficHandler({
    allow: () => trafficAllowed,
    persist: async (event) => savedEvents.push(event),
  }),
);
let server;
let baseUrl;

before(async () => {
  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/public/traffic`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSessionSecret;
});

async function post(body) {
  return fetch(baseUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("consented page-view events persist a path-only record without IP or user-agent data", async () => {
  const sessionId = "visitor-session-0001";
  const response = await post({
    consent: true,
    sessionId,
    eventType: "page_view",
    pageUrl: "https://realestatex.example/properties?token=not-stored#top",
    referrer: "https://search.example/results?q=not-stored",
  });

  assert.equal(response.status, 204);
  assert.deepEqual(savedEvents, [{
    tenantId: "00000000-0000-0000-0000-000000000001",
    sessionId,
    pageUrl: "/properties",
    referrer: "search.example",
    eventType: "page_view",
    platform: null,
  }]);
  assert.equal("ipHash" in savedEvents[0], false);
  assert.equal("userAgent" in savedEvents[0], false);
});

test("public traffic route remains independent of authentication and rejects missing consent", async () => {
  assert.equal(
    isIndependentAccessRequest({ method: "POST", path: "/api/public/traffic" }),
    true,
  );
  const response = await post({
    consent: false,
    sessionId: "visitor-session-0002",
    eventType: "page_view",
    pageUrl: "/",
  });

  assert.equal(response.status, 400);
  assert.equal(savedEvents.length, 1);
});

test("traffic rate limiting rejects an event without persisting it", async () => {
  trafficAllowed = false;
  const response = await post({
    consent: true,
    sessionId: "visitor-session-0003",
    eventType: "page_view",
    pageUrl: "/",
  });

  assert.equal(response.status, 429);
  assert.equal(savedEvents.length, 1);
});
