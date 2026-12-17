import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";
import {
  OpenAIAPIConnectionError,
  OpenAIAPIConnectionTimeoutError,
} from "@workspace/integrations-openai-ai-server/direct";
import { coachProviderLogFields, classifyCoachProviderError } from "../src/lib/coach-provider.ts";
import {
  checkCoachNetworkHealth,
  COACH_NETWORK_HEALTH_HOST,
} from "../src/lib/coach-network-health.ts";

const originalPin = process.env.ADMIN_PIN;
const originalSecret = process.env.SESSION_SECRET;
const originalNodeEnv = process.env.NODE_ENV;
process.env.ADMIN_PIN = "4816";
process.env.SESSION_SECRET = "batch-three-test-session-secret-long-enough";
process.env.NODE_ENV = "production";

const { default: adminAccessRouter } = await import("../src/routes/admin-access.ts");
const { createControlRoomRouter } = await import("../src/routes/control-room.ts");
const { isIndependentAccessRequest } = await import("../src/lib/admin-access.ts");

let checkedNetwork = 0;
const expectedHealth = {
  dns: { status: "ok", durationMs: 2 },
  tls: { status: "ok", durationMs: 3 },
  https: { status: "ok", durationMs: 4, httpStatus: 401 },
  totalDurationMs: 9,
};
const app = express();
app.use(express.json());
app.use("/api", adminAccessRouter);
app.use("/api", createControlRoomRouter({
  checkNetworkHealth: async () => {
    checkedNetwork += 1;
    return expectedHealth;
  },
}));
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (originalPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = originalPin;
  if (originalSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSecret;
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
});

test("provider error mapping recognizes SDK connection errors even when name is Error", () => {
  const sdkError = new OpenAIAPIConnectionError({
    cause: Object.assign(new Error("DNS lookup failed"), { code: "ENOTFOUND" }),
  });
  assert.equal(sdkError.name, "Error");
  assert.equal(classifyCoachProviderError(sdkError), "provider_unavailable");
  assert.equal(classifyCoachProviderError(new OpenAIAPIConnectionTimeoutError()), "timeout");
  assert.equal(classifyCoachProviderError({ status: 401 }), "key_rejected");
  assert.equal(classifyCoachProviderError({ status: 403 }), "key_rejected");
  assert.equal(classifyCoachProviderError({ status: 429 }), "rate_limited");
  assert.equal(classifyCoachProviderError({ status: 404 }), "model_not_found");
  assert.equal(classifyCoachProviderError(new Error("unexpected format")), "invalid_response");
  const FakeAPIConnectionError = class APIConnectionError extends Error {};
  assert.equal(
    classifyCoachProviderError(new FakeAPIConnectionError()),
    "provider_unavailable",
  );
});

test("cause logging includes a nested allowlisted code but excludes message and input data", () => {
  const systemError = Object.assign(new Error("private-value user-question-content"), {
    code: "ENOTFOUND",
  });
  const sdkError = new OpenAIAPIConnectionError({
    message: "private-value user-question-content",
    cause: new Error("private-value wrapper", { cause: systemError }),
  });
  const payload = coachProviderLogFields(sdkError);
  assert.deepEqual(payload, {
    category: "provider_unavailable",
    reason_code: "provider_network_error",
    error_type: "Error",
    cause_code: "ENOTFOUND",
    cause_name: "Error",
  });
  assert.equal(JSON.stringify(payload).includes("private-value"), false);
  assert.equal(JSON.stringify(payload).includes("user-question-content"), false);
});

test("cause logging omits a non-allowlisted code and all error message content", () => {
  const unsafeMarker = "fake-secret-and-private-prompt";
  const error = new Error(unsafeMarker, {
    cause: Object.assign(new Error(unsafeMarker), { code: unsafeMarker }),
  });
  const payload = coachProviderLogFields(error);
  assert.deepEqual(payload, {
    category: "invalid_response",
    reason_code: "upstream_invalid_response",
    error_type: "Error",
    cause_name: "Error",
  });
  assert.equal(JSON.stringify(payload).includes(unsafeMarker), false);
});

test("network health probe uses mocked DNS, TLS and HTTPS without authorization", async () => {
  const calls = [];
  const result = await checkCoachNetworkHealth({
    async resolveHost(host) {
      calls.push(["dns", host]);
    },
    async checkTls(host) {
      calls.push(["tls", host]);
    },
    async checkHttps(request) {
      calls.push(["https", request]);
      return 401;
    },
  });

  assert.deepEqual(calls.map(([step]) => step), ["dns", "tls", "https"]);
  assert.equal(calls[0][1], COACH_NETWORK_HEALTH_HOST);
  assert.equal(calls[1][1], COACH_NETWORK_HEALTH_HOST);
  const request = calls[2][1];
  assert.deepEqual(request, {
    host: COACH_NETWORK_HEALTH_HOST,
    path: "/v1/models",
    method: "GET",
    headers: {},
  });
  assert.equal(Object.keys(request.headers).some((key) => key.toLowerCase() === "authorization"), false);
  assert.equal(JSON.stringify(request).includes("apiKey"), false);
  assert.equal(result.dns.status, "ok");
  assert.equal(result.tls.status, "ok");
  assert.deepEqual(result.https, { status: "ok", httpStatus: 401, durationMs: result.https.durationMs });
  assert.equal(typeof result.totalDurationMs, "number");
  assert.equal(JSON.stringify(result).includes("headers"), false);
  assert.equal(JSON.stringify(result).includes("body"), false);
});

test("network health probe bounds timeout and skips later network steps", async () => {
  let tlsCalled = false;
  const startedAt = Date.now();
  const result = await checkCoachNetworkHealth({
    resolveHost: () => new Promise(() => {}),
    async checkTls() {
      tlsCalled = true;
    },
    async checkHttps() {
      throw new Error("must not run after DNS timeout");
    },
  }, 30);

  assert.ok(Date.now() - startedAt < 1_000);
  assert.deepEqual(result.dns, {
    status: "error",
    durationMs: result.dns.durationMs,
    code: "ETIMEDOUT",
  });
  assert.deepEqual(result.tls, { status: "skipped", durationMs: 0 });
  assert.deepEqual(result.https, { status: "skipped", durationMs: 0 });
  assert.equal(tlsCalled, false);
});

test("network health failure response retains only allowlisted code and timing", async () => {
  const result = await checkCoachNetworkHealth({
    async resolveHost() {
      throw new Error("sensitive resolver message", {
        cause: Object.assign(new Error("private detail"), { code: "ENOTFOUND" }),
      });
    },
    async checkTls() {
      throw new Error("must not run after DNS failure");
    },
    async checkHttps() {
      throw new Error("must not run after DNS failure");
    },
  });

  assert.equal(result.dns.status, "error");
  assert.equal(result.dns.code, "ENOTFOUND");
  assert.equal(result.tls.status, "skipped");
  assert.equal(result.https.status, "skipped");
  assert.equal(JSON.stringify(result).includes("sensitive resolver message"), false);
  assert.equal(JSON.stringify(result).includes("private detail"), false);
});

test("network health endpoint rejects requests without PIN admin session", async () => {
  const before = checkedNetwork;
  const response = await fetch(`${baseUrl}/admin/coach/network-health`);
  assert.equal(response.status, 401);
  assert.equal(checkedNetwork, before);
});

test("network health endpoint returns only mocked diagnostics for an authorized PIN session", async () => {
  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "4816" }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  const response = await fetch(`${baseUrl}/admin/coach/network-health`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), expectedHealth);
  assert.equal(checkedNetwork, 1);
  assert.equal(
    isIndependentAccessRequest({
      method: "GET",
      path: "/api/admin/coach/network-health/",
      headers: { cookie },
    }),
    true,
  );
});
