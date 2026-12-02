import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";

const previousPin = process.env.ADMIN_PIN;
const previousSecret = process.env.SESSION_SECRET;
process.env.ADMIN_PIN = "7315";
process.env.SESSION_SECRET = "campaign-drafts-pin-test-session-secret-minimum-32";

const [{ default: adminAccessRouter }, { salesRouter }] = await Promise.all([
  import("../src/routes/admin-access.ts"),
  import("../src/routes/sales.ts"),
]);
const { publicSalesRouter } = await import("../src/routes/sales.ts");
const app = express();
app.use(express.json());
app.use("/api", adminAccessRouter);
app.use("/api", publicSalesRouter);
app.use("/api", salesRouter);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  if (previousPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = previousPin;
  if (previousSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSecret;
});

test("campaign draft routes require a PIN session and accept it for manual review", async () => {
  assert.equal((await fetch(`${baseUrl}/sales/campaign-drafts`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/sales/campaign-drafts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  })).status, 401);
  assert.equal((await fetch(`${baseUrl}/sales/promotion-drafts/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetType: "newsfeed", focusCircle: "splitsen", language: "nl" }),
  })).status, 401);

  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "7315" }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  const invalidPromotion = await fetch(`${baseUrl}/sales/promotion-drafts/generate`, {
    method: "POST",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(invalidPromotion.status, 400, "promotion generation validates its explicit choices");

  const listDrafts = await fetch(`${baseUrl}/sales/campaign-drafts`, {
    headers: { Cookie: cookie },
  });
  assert.ok([200, 503].includes(listDrafts.status));
  if (listDrafts.status === 503) {
    const body = await listDrafts.json();
    assert.equal(body.code, "DATABASE_OPERATION_FAILED");
    assert.match(body.error, /PostgreSQL-verbinding/u);
  }

  const invalidDraft = await fetch(`${baseUrl}/sales/campaign-drafts`, {
    method: "POST",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(invalidDraft.status, 400, "PIN-authenticated requests reach campaign draft validation");

  const invalidUpdate = await fetch(`${baseUrl}/sales/campaign-drafts/not-a-uuid`, {
    method: "PATCH",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ status: "approved" }),
  });
  assert.equal(invalidUpdate.status, 400, "PIN-authenticated requests reach draft status validation");
});

test("contactless X Innovation intake requires consent and returns a deterministic honeypot response", async () => {
  const missingConsent = await fetch(`${baseUrl}/public/innovation-intake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "particulier", focusCircle: "splitsen" }),
  });
  assert.equal(missingConsent.status, 400);

  const honeypot = await fetch(`${baseUrl}/public/innovation-intake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "particulier",
      focusCircle: "splitsen",
      consent: true,
      website: "spam",
    }),
  });
  assert.equal(honeypot.status, 201);
  const body = await honeypot.json();
  assert.equal(body.ok, true);
  assert.equal(body.recommendation.nextSteps.length, 3);
});
