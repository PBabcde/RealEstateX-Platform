import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";
import { readFile } from "node:fs/promises";

const originalPin = process.env.ADMIN_PIN;
const originalSecret = process.env.SESSION_SECRET;
const originalNodeEnv = process.env.NODE_ENV;
const originalCoachKey = process.env.COACH_API_KEY;
const originalCoachBaseUrl = process.env.COACH_API_BASE_URL;
const originalOpenAiModel = process.env.OPENAI_MODEL;
const originalIntegrationOpenAiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
const originalOpenAiKey = process.env.OPENAI_API_KEY;
function restoreEnv(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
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
  adminAccessIdentityMiddleware,
  adminAccessUserForRequest,
  createAdminAccessUser,
  createAdminPinSession,
  isIndependentAccessRequest,
} = await import("../src/lib/admin-access.ts");
const app = express();
app.set("trust proxy", 1);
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
    identity: "pin-session",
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
    isIndependentAccessRequest({ method: "GET", path: "/api/homepage/catches/archive/" }),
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
  assert.deepEqual(await status.json(), {
    authenticated: true,
    identity: "pin-session",
  });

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
  assert.equal((await response.json()).code, "pin_config_missing");
  process.env.SESSION_SECRET = "admin-pin-test-session-secret-at-least-32";
});

test("configuration rejects missing or invalid PIN configuration with a safe code", async () => {
  const original = process.env.ADMIN_PIN;
  for (const invalid of [undefined, "letters"]) {
    if (invalid === undefined) delete process.env.ADMIN_PIN;
    else process.env.ADMIN_PIN = invalid;
    const response = await fetch(`${baseUrl}/admin/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "4816" }),
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "pin_config_missing");
  }
  restoreEnv("ADMIN_PIN", original);
});

test("PIN and session configuration trim surrounding spaces and newlines", async () => {
  const originalPinValue = process.env.ADMIN_PIN;
  const originalSecretValue = process.env.SESSION_SECRET;
  process.env.ADMIN_PIN = ` \n4816\t `;
  process.env.SESSION_SECRET = " \nadmin-pin-test-session-secret-at-least-32\n ";
  const response = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": "198.51.100.41",
    },
    body: JSON.stringify({ pin: "4816" }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const status = await fetch(`${baseUrl}/admin-access/session`, {
    headers: { Cookie: cookie },
  });
  assert.equal(status.status, 200);
  assert.equal((await status.json()).authenticated, true);
  restoreEnv("ADMIN_PIN", originalPinValue);
  restoreEnv("SESSION_SECRET", originalSecretValue);
});

test("malformed PINs do not count; only failed valid-format attempts are limited and success resets", async () => {
  const ip = "198.51.100.42";
  const postPin = (pin, clientIp = ip) => fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": clientIp,
    },
    body: JSON.stringify({ pin }),
  });
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const malformed = await postPin("bad");
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).code, "pin_validation");
  }
  for (let attempt = 0; attempt < 9; attempt += 1) {
    const failure = await postPin("4815");
    assert.equal(failure.status, 401);
    assert.equal((await failure.json()).code, "pin_invalid");
  }
  const success = await postPin("4816");
  assert.equal(success.status, 201);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const failure = await postPin("4815");
    assert.equal(failure.status, 401);
  }
  const limited = await postPin("4815");
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, "pin_rate_limited");
  assert.equal((await postPin("4816", "198.51.100.44")).status, 201);
});

test("a database identity failure degrades to the PIN-session identity for session, user fields, and Golden guard", async () => {
  const warningFields = [];
  let failAt = "select";
  const failingDatabase = {
    select() {
      return {
        from() {
          return {
            where() {
              return {
                limit: async () => {
                  if (failAt === "select") {
                    const error = new Error("Database details must not be logged");
                    error.name = "PostgresError";
                    error.code = "42P01";
                    throw error;
                  }
                  return [];
                },
              };
            },
          };
        },
      };
    },
    insert() {
      return {
        values() {
          return {
            onConflictDoNothing: async () => {
              const error = new Error("Database insert details must not be logged");
              error.name = "PostgresError";
              error.code = "42P01";
              throw error;
            },
          };
        },
      };
    },
  };
  const degradedApp = express();
  degradedApp.set("trust proxy", 1);
  degradedApp.use(express.json());
  degradedApp.use((req, _res, next) => {
    req.log = { warn: (fields) => warningFields.push(fields) };
    next();
  });
  degradedApp.use(adminAccessIdentityMiddleware(failingDatabase));
  degradedApp.use("/api", adminAccessRouter);
  const guardedResponse = (req, res) => {
    res.json({
      allowed: req.dbUser?.role === "owner",
      identity: res.locals.adminAccessIdentity,
    });
  };
  degradedApp.get("/api/protected-user-fields", guardedResponse);
  degradedApp.get("/api/control-room/golden-members", guardedResponse);
  const degradedServer = degradedApp.listen(0);
  await new Promise((resolve, reject) => {
    degradedServer.once("listening", resolve);
    degradedServer.once("error", reject);
  });
  try {
    const degradedBase = `http://127.0.0.1:${degradedServer.address().port}/api`;
    const anonymousStatus = await fetch(`${degradedBase}/admin-access/session`);
    assert.deepEqual(await anonymousStatus.json(), { authenticated: false });
    assert.equal(warningFields.length, 0, "anonymous session checks do not query or log database failures");
    const login = await fetch(`${degradedBase}/admin/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "4816" }),
    });
    assert.equal(login.status, 201);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);

    const repeatedLogin = await fetch(`${degradedBase}/admin/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ pin: "4816" }),
    });
    assert.equal(repeatedLogin.status, 201);

    const session = await fetch(`${degradedBase}/admin-access/session`, {
      headers: { Cookie: cookie },
    });
    assert.deepEqual(await session.json(), {
      authenticated: true,
      identity: "pin-session-degraded-db",
    });
    failAt = "insert";
    for (const path of ["/protected-user-fields", "/control-room/golden-members"]) {
      const response = await fetch(`${degradedBase}${path}`, {
        headers: { Cookie: cookie },
      });
      assert.deepEqual(await response.json(), {
        allowed: true,
        identity: "pin-session-degraded-db",
      });
    }
    assert.ok(warningFields.length >= 4);
    for (const fields of warningFields) {
      const serialized = JSON.stringify(fields);
      assert.match(serialized, /auth\.pin_identity\.provision/u);
      assert.match(serialized, /schema/u);
      assert.doesNotMatch(serialized, /Database details|4816|session-secret/u);
    }
  } finally {
    await new Promise((resolve, reject) => {
      degradedServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("unexpected PIN session setup failures return pin_server_error with a safe stage", async () => {
  let statusCode;
  let payload;
  let loggedFields;
  const response = {
    headersSent: false,
    locals: {},
    setHeader() { return this; },
    status(status) { statusCode = status; return this; },
    json(body) { payload = body; return this; },
    cookie() { throw new Error("cookie transport failure"); },
  };
  await createAdminPinSession({
    get: () => undefined,
    body: { pin: "4816" },
    ip: "198.51.100.43",
    socket: { remoteAddress: "127.0.0.1" },
    log: { error: (fields) => { loggedFields = fields; } },
  }, response);
  assert.equal(statusCode, 500);
  assert.equal(payload.code, "pin_server_error");
  assert.equal(payload.stage, "pin.session.cookie");
  assert.equal(loggedFields.stage, "pin.session.cookie");
  assert.doesNotMatch(JSON.stringify(loggedFields), /cookie transport failure|4816|session-secret/u);
});

test("the API config trusts exactly one Coolify/Traefik proxy hop", async () => {
  assert.equal(app.get("trust proxy"), 1);
  const apiSource = await readFile(new URL("../src/app.ts", import.meta.url), "utf8");
  assert.match(apiSource, /app\.set\("trust proxy", 1\)/u);
});
