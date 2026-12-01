import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";

const originalPin = process.env.ADMIN_PIN;
const originalSecret = process.env.SESSION_SECRET;
process.env.ADMIN_PIN = "4816";
process.env.SESSION_SECRET = "homepage-management-test-session-secret-at-least-32";

const [{ default: adminAccessRouter }, { default: homepageRouter, isValidIban }] = await Promise.all([
  import("../src/routes/admin-access.ts"),
  import("../src/routes/homepage.ts"),
]);
const app = express();
app.use(express.json());
app.use("/api", adminAccessRouter);
app.use("/api", homepageRouter);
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
  if (originalPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = originalPin;
  if (originalSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSecret;
});

test("homepage management and bank settings require the admin PIN session", async () => {
  const protectedRequests = [
    { path: "/admin/homepage/catch-of-the-day", method: "GET" },
    { path: "/admin/homepage/newsfeed", method: "GET" },
    { path: "/admin/community/posts", method: "GET" },
    { path: "/admin/business-settings", method: "GET" },
    { path: "/admin/homepage/catch-of-the-day", method: "POST", body: {} },
    { path: "/admin/homepage/catch-of-the-day/not-a-uuid", method: "PATCH", body: {} },
    { path: "/admin/homepage/catch-of-the-day/not-a-uuid", method: "DELETE" },
    { path: "/admin/homepage/newsfeed", method: "POST", body: {} },
    { path: "/admin/homepage/newsfeed/not-a-uuid", method: "PATCH", body: {} },
    { path: "/admin/homepage/newsfeed/not-a-uuid", method: "DELETE" },
    { path: "/admin/community/posts/not-a-uuid", method: "PATCH", body: {} },
    { path: "/admin/community/posts/not-a-uuid", method: "DELETE" },
    { path: "/admin/business-settings", method: "PUT", body: {} },
  ];
  for (const request of protectedRequests) {
    const response = await fetch(`${baseUrl}${request.path}`, {
      method: request.method,
      headers: request.body ? { "Content-Type": "application/json" } : {},
      ...(request.body ? { body: JSON.stringify(request.body) } : {}),
    });
    assert.equal(response.status, 403, `${request.method} ${request.path} must reject an anonymous visitor`);
  }

  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "4816" }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  // Reads may be unavailable in a workspace without DATABASE_URL, but a valid
  // PIN session must pass authorization and reach the database-backed handler.
  for (const path of [
    "/admin/homepage/catch-of-the-day",
    "/admin/homepage/newsfeed",
    "/admin/community/posts",
    "/admin/business-settings",
  ]) {
    const response = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie } });
    assert.notEqual(response.status, 403, `${path} must accept the PIN session`);
    assert.ok([200, 503].includes(response.status), `${path} returned an unexpected status ${response.status}`);
    if (response.status === 503) {
      const body = await response.json();
      assert.equal(body.code, "DATABASE_OPERATION_FAILED");
      assert.match(body.error, /PostgreSQL-verbinding/u);
    }
  }
});

test("community submission rejects invalid content before attempting storage", async () => {
  const response = await fetch(`${baseUrl}/community/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ authorName: "A", message: "x" }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /naam en bericht/iu);
});

test("manual invoice IBAN validation checks the normalized checksum", () => {
  assert.equal(isValidIban("NL91ABNA0417164300"), true);
  assert.equal(isValidIban("NL91 ABNA 0417 1643 00"), true);
  assert.equal(isValidIban("NL91ABNA0417164301"), false);
  assert.equal(isValidIban("NL00BANK0123456789"), false);
});
