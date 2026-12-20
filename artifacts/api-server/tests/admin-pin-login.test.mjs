import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";

const originalPin = process.env.ADMIN_PIN;
const originalSecret = process.env.SESSION_SECRET;
const originalNodeEnv = process.env.NODE_ENV;
const originalCoachKey = process.env.COACH_API_KEY;
const originalCoachBaseUrl = process.env.COACH_API_BASE_URL;
const originalOpenAiModel = process.env.OPENAI_MODEL;
const originalIntegrationOpenAiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
const originalOpenAiKey = process.env.OPENAI_API_KEY;
process.env.ADMIN_PIN = "4816";
process.env.SESSION_SECRET = "admin-pin-test-session-secret-at-least-32";
process.env.NODE_ENV = "production";
delete process.env.COACH_API_KEY;
delete process.env.COACH_API_BASE_URL;
delete process.env.OPENAI_MODEL;
delete process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY;

const { default: adminAccessRouter } = await import("../src/routes/admin-access.ts");
const { default: controlRoomRouter } = await import("../src/routes/control-room.ts");
const {
  adminAccessUserForRequest,
  createAdminAccessUser,
  isIndependentAccessRequest,
} = await import("../src/lib/admin-access.ts");
const app = express();
app.use(express.json());
app.use("/api", adminAccessRouter);
app.use("/api", controlRoomRouter);

const server = app.listen(0);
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
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalCoachKey === undefined) delete process.env.COACH_API_KEY;
  else process.env.COACH_API_KEY = originalCoachKey;
  if (originalCoachBaseUrl === undefined) delete process.env.COACH_API_BASE_URL;
  else process.env.COACH_API_BASE_URL = originalCoachBaseUrl;
  if (originalOpenAiModel === undefined) delete process.env.OPENAI_MODEL;
  else process.env.OPENAI_MODEL = originalOpenAiModel;
  if (originalIntegrationOpenAiKey === undefined) delete process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  else process.env.AI_INTEGRATIONS_OPENAI_API_KEY = originalIntegrationOpenAiKey;
  if (originalOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalOpenAiKey;
});

test("admin PIN login validates the PIN and protects admin routes with an HTTP-only session", async () => {
  const missingPin = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "12" }),
  });
  assert.equal(missingPin.status, 400);

  const wrongPin = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "4815" }),
  });
  assert.equal(wrongPin.status, 401);
  assert.equal(wrongPin.headers.get("set-cookie"), null);

  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "4816" }),
  });
  assert.equal(login.status, 201);
  assert.deepEqual(await login.json(), {
    authenticated: true,
    expiresInSeconds: 8 * 60 * 60,
  });
  const cookieHeader = login.headers.get("set-cookie");
  assert.match(cookieHeader ?? "", /HttpOnly/iu);
  assert.match(cookieHeader ?? "", /Secure/iu);
  assert.match(cookieHeader ?? "", /SameSite=Strict/iu);

  const cookie = cookieHeader?.split(";")[0];
  assert.ok(cookie);
  const protectedUserRoutes = [
    ["GET", "/api/account"],
    ["GET", "/api/properties"],
    ["GET", "/api/market"],
    ["GET", "/api/phase2/modules"],
    ["GET", "/api/dealing-room"],
    ["GET", "/api/training"],
    ["GET", "/api/opportunity-engine"],
    ["POST", "/api/property-transformations/declutter"],
    ["GET", "/api/v1/energyx/status/example"],
  ];
  for (const [method, path] of protectedUserRoutes) {
    assert.equal(
      isIndependentAccessRequest({ method, path, headers: { cookie } }),
      true,
      `${method} ${path} should accept the existing PIN session`,
    );
  }
  const pinOwner = createAdminAccessUser();
  assert.equal(pinOwner.id, "admin-access");
  assert.equal(pinOwner.role, "owner");
  assert.equal(pinOwner.tenantId, "00000000-0000-0000-0000-000000000001");
  assert.equal((await adminAccessUserForRequest({ headers: { cookie } }, null)).id, "admin-access");
  assert.equal(await adminAccessUserForRequest({ headers: {} }, null), null);
  const storedUsers = [];
  let insertAttempts = 0;
  const fakeDatabase = {
    select() {
      return {
        from() {
          return {
            where() {
              return { limit: async () => storedUsers.filter((user) => user.id === "admin-access") };
            },
          };
        },
      };
    },
    insert() {
      return {
        values(value) {
          return {
            onConflictDoNothing: async () => {
              insertAttempts += 1;
              if (!storedUsers.some((user) => user.id === value.id)) {
                storedUsers.push({
                  ...value,
                  email: null,
                  lastName: null,
                  profileImageUrl: null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                });
              }
            },
          };
        },
      };
    },
  };
  const persistedPinOwner = await adminAccessUserForRequest({ headers: { cookie } }, fakeDatabase);
  const repeatedPinOwner = await adminAccessUserForRequest({ headers: { cookie } }, fakeDatabase);
  assert.equal(persistedPinOwner.id, "admin-access");
  assert.equal(repeatedPinOwner.id, "admin-access");
  assert.equal(insertAttempts, 1, "the PIN owner record should be created once without overwriting");
  assert.equal(
    isIndependentAccessRequest({ method: "POST", path: "/api/admin/pin-login/" }),
    true,
  );
  assert.equal(
    isIndependentAccessRequest({ method: "GET", path: "/api/admin/coach/status/", headers: { cookie } }),
    true,
  );
  assert.equal(
    isIndependentAccessRequest({ method: "POST", path: "/api/assistant/coach/", headers: { cookie } }),
    true,
  );
  assert.equal(
    isIndependentAccessRequest({ method: "POST", path: "/api/assistant/retrieve/", headers: { cookie } }),
    true,
  );
  assert.equal(
    isIndependentAccessRequest({ method: "GET", path: "/api/homepage/catches/" }),
    true,
  );
  assert.equal(
    isIndependentAccessRequest({ method: "POST", path: "/api/assistant/retrieve/", headers: {} }),
    false,
  );
  assert.equal(
    isIndependentAccessRequest({ method: "GET", path: "/api/admin/coach/status/", headers: {} }),
    false,
  );
  const unauthorizedCoachStatus = await fetch(`${baseUrl}/admin/coach/status/`);
  assert.equal(unauthorizedCoachStatus.status, 401);
  const coachStatus = await fetch(`${baseUrl}/admin/coach/status/`, {
    headers: { Cookie: cookie },
  });
  assert.equal(coachStatus.status, 200);
  assert.deepEqual(await coachStatus.json(), {
    configured: false,
    reachable: false,
    modelAvailable: false,
  });
  const trailingSlashLogin = await fetch(`${baseUrl}/admin/pin-login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "4816" }),
  });
  assert.equal(trailingSlashLogin.status, 201);

  const status = await fetch(`${baseUrl}/admin-access/session`, {
    headers: { Cookie: cookie },
  });
  assert.deepEqual(await status.json(), { authenticated: true });

  const denied = await fetch(`${baseUrl}/admin/control-room`);
  assert.equal(denied.status, 401);
  const allowed = await fetch(`${baseUrl}/admin/control-room`, {
    headers: { Cookie: cookie },
  });
  assert.equal(allowed.status, 200);
  const controlRoom = await allowed.json();
  assert.equal(controlRoom.insights.periodHours, 24);
  for (const [name, value] of Object.entries(controlRoom.insights)) {
    if (name === "periodHours") continue;
    assert.ok(value === null || (Number.isInteger(value) && value >= 0), `${name} must be a real count or unavailable`);
  }
  assert.ok(["available", "unavailable", "development", "unknown"].includes(controlRoom.ai.externalProvider));

  process.env.ADMIN_PIN = "9371";
  const invalidated = await fetch(`${baseUrl}/admin-access/session`, {
    headers: { Cookie: cookie },
  });
  assert.deepEqual(await invalidated.json(), { authenticated: false });
  process.env.ADMIN_PIN = "4816";
});

test("PIN login fails closed if the session secret is missing", async () => {
  delete process.env.SESSION_SECRET;
  const response = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "4816" }),
  });
  assert.equal(response.status, 503);
  process.env.SESSION_SECRET = "admin-pin-test-session-secret-at-least-32";
});

test("existing failed-login rate limit still blocks attempts after its budget", async () => {
  let blocked = false;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const response = await fetch(`${baseUrl}/admin/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "invalid" }),
    });
    if (response.status === 429) {
      blocked = true;
      break;
    }
    assert.equal(response.status, 400);
  }
  assert.equal(blocked, true, "the configured failed-login budget should return 429");
});
