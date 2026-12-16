import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";

const savedEnv = Object.fromEntries(
  ["ADMIN_PIN", "SESSION_SECRET", "NODE_ENV", "COACH_API_KEY", "COACH_API_BASE_URL", "OPENAI_MODEL"]
    .map((key) => [key, process.env[key]]),
);
process.env.ADMIN_PIN = "7351";
process.env.SESSION_SECRET = "coach-status-test-secret-at-least-32-chars";
process.env.NODE_ENV = "test";
delete process.env.COACH_API_KEY;
delete process.env.COACH_API_BASE_URL;
delete process.env.OPENAI_MODEL;

const { default: adminAccessRouter } = await import("../src/routes/admin-access.ts");
const { default: controlRoomRouter } = await import("../src/routes/control-room.ts");
const app = express();
app.use(express.json());
app.use("/api", adminAccessRouter);
app.use("/api", controlRoomRouter);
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
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("coach status is PIN-protected and exposes only boolean readiness flags", async () => {
  const unauthorized = await fetch(`${baseUrl}/admin/coach/status`);
  assert.equal(unauthorized.status, 401);

  const login = await fetch(`${baseUrl}/admin/pin-login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "7351" }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  const response = await fetch(`${baseUrl}/admin/coach/status/`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    configured: false,
    reachable: false,
    modelAvailable: false,
  });
});
