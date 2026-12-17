import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  coachRequestFailureLogFields,
  CoachProviderError,
  generateCoachReply,
  readCoachSettings,
} from "../src/lib/coach-provider.ts";

test("C0 and C1 control characters are stripped from pasted provider keys before fetch", async () => {
  const expectedKey = `sk-${randomUUID()}`;
  const controlCharacterPosition = 6;
  const keyWithControls = `${expectedKey.slice(0, controlCharacterPosition)}\u0000${expectedKey.slice(controlCharacterPosition)}\u007f`;
  const rawKey = ` '${keyWithControls}' \r\n `;
  const settings = readCoachSettings({
    NODE_ENV: "production",
    COACH_API_KEY: rawKey,
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  let authorization;

  assert.equal(settings.configured, true);
  assert.equal(settings.apiKey, expectedKey);
  const reply = await generateCoachReply("Testvraag", [], settings, {
    fetch: async (_url, init) => {
      authorization = init.headers.Authorization;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Antwoord." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  assert.equal(authorization, `Bearer ${expectedKey}`);
  assert.equal(reply.answer, "Antwoord.");
});

test("synchronous header construction errors are caught before fetch and safely logged", async () => {
  const privateKey = `sk-${randomUUID()}`;
  const privateQuestion = `private question ${randomUUID()}`;
  const settings = {
    configured: true,
    apiKey: `${privateKey}\u0000`,
    baseURL: "https://provider.example/v1",
    model: "gpt-4o-mini",
  };
  let fetchCalled = false;

  await assert.rejects(
    generateCoachReply(privateQuestion, [], settings, {
      fetch: () => {
        fetchCalled = true;
        throw new Error("fetch should not run");
      },
    }),
    (error) => {
      const fields = coachRequestFailureLogFields(error, {
        NODE_ENV: "production",
        COACH_API_KEY: privateKey,
        COACH_API_BASE_URL: "https://provider.example/v1",
      }, [privateQuestion]);
      assert.equal(error.category, "invalid_api_key");
      assert.equal(fields.reason_code, "request_invalid_header");
      assert.equal(fields.error_type, "TypeError");
      assert.ok(fields.safe_message);
      assert.ok(fields.safe_message.length <= 180);
      const serialized = JSON.stringify({ fields, diagnostics: error.diagnostics });
      assert.equal(serialized.includes(privateKey), false);
      assert.equal(serialized.includes(privateQuestion), false);
      assert.equal(serialized.includes("sk-"), false);
      return true;
    },
  );
  assert.equal(fetchCalled, false);
});

test("synchronous fetch errors preserve sanitized detail without prompt or key", async () => {
  const privateKey = `sk-${randomUUID()}`;
  const privateQuestion = `private question ${randomUUID()}`;
  const settings = readCoachSettings({
    NODE_ENV: "production",
    COACH_API_KEY: privateKey,
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  const error = new TypeError(
    `fetch failed for https://provider.example/v1 with Bearer ${privateKey} ${privateQuestion}`,
  );

  await assert.rejects(
    generateCoachReply(privateQuestion, [], settings, {
      fetch: () => { throw error; },
    }),
    (providerError) => {
      const fields = coachRequestFailureLogFields(
        providerError,
        {
          NODE_ENV: "production",
          COACH_API_KEY: privateKey,
          COACH_API_BASE_URL: "https://provider.example/v1",
        },
        [privateQuestion],
      );
      assert.equal(fields.category, "provider_unavailable");
      assert.equal(fields.reason_code, "provider_network_error");
      assert.equal(fields.error_type, "TypeError");
      assert.ok(fields.safe_message);
      assert.ok(fields.safe_message.length <= 180);
      const serialized = JSON.stringify({ fields, diagnostics: providerError.diagnostics });
      assert.equal(serialized.includes(privateKey), false);
      assert.equal(serialized.includes(privateQuestion), false);
      assert.equal(serialized.includes("https://provider.example"), false);
      return true;
    },
  );
});

test("unclassified and response-body-like error messages are omitted from logs", () => {
  const privateBody = `private response body ${randomUUID()}`;
  const fields = coachRequestFailureLogFields(
    new CoachProviderError("provider_unavailable", {
      safeMessage: privateBody,
    }),
    { NODE_ENV: "production" },
  );

  assert.equal("safe_message" in fields, false);
  assert.equal(JSON.stringify(fields).includes(privateBody), false);
});

test("route-level raw fetch errors retain only sanitized allowlisted detail", () => {
  const privateKey = `sk-${randomUUID()}`;
  const privateQuestion = `private question ${randomUUID()}`;
  const rawError = new Error(
    `fetch failed for https://provider.example/v1 with Bearer ${privateKey} ${privateQuestion}`,
  );
  const fields = coachRequestFailureLogFields(
    rawError,
    {
      NODE_ENV: "production",
      COACH_API_KEY: privateKey,
      COACH_API_BASE_URL: "https://provider.example/v1",
    },
    [privateQuestion],
  );
  const serialized = JSON.stringify(fields);

  assert.ok(fields.safe_message);
  assert.ok(fields.safe_message.length <= 180);
  assert.equal(serialized.includes(privateKey), false);
  assert.equal(serialized.includes(privateQuestion), false);
  assert.equal(serialized.includes("https://provider.example"), false);
});
