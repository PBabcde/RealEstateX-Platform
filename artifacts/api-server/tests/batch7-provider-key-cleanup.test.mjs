import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  coachConfigurationErrorCategory,
  coachErrorMessage,
  coachProviderLogFields,
  CoachProviderError,
  generateCoachReply,
  readCoachSettings,
} from "../src/lib/coach-provider.ts";
import { readAIProviderConfig } from "../src/lib/ai-provider-config.ts";

test("shared provider config strips wrapping quotes and whitespace before direct fetch", async () => {
  const cleanedKey = randomUUID();
  const pastedKey = ` \t\n '"${cleanedKey}" '\r\n `;
  const settings = readCoachSettings({
    NODE_ENV: "production",
    COACH_API_KEY: pastedKey,
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  assert.equal(settings.configured, true);
  assert.equal(settings.apiKey, cleanedKey);

  let authorization;
  const reply = await generateCoachReply("Testvraag", [], settings, {
    fetch: async (_url, init) => {
      authorization = init.headers.Authorization;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Antwoord." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });
  assert.equal(authorization, `Bearer ${cleanedKey}`);
  assert.deepEqual(reply, { answer: "Antwoord.", sources: [] });
});

test("header-unsafe provider keys produce a targeted category without exposing the value", async () => {
  const invalidKey = `key-${randomUUID()}-é`;
  const config = readAIProviderConfig({
    NODE_ENV: "production",
    COACH_API_KEY: invalidKey,
    AI_INTEGRATIONS_OPENAI_API_KEY: randomUUID(),
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  assert.deepEqual(config, {
    configured: false,
    model: "gpt-4o-mini",
    error: "invalid_api_key",
  });
  assert.equal(JSON.stringify(config).includes(invalidKey), false);

  const settings = readCoachSettings({
    NODE_ENV: "production",
    COACH_API_KEY: invalidKey,
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  assert.equal(settings.configurationError, "invalid_api_key");
  assert.equal(coachConfigurationErrorCategory(settings.configurationError), "invalid_api_key");
  assert.match(coachErrorMessage("invalid_api_key"), /ongeldig formaat/u);
  await assert.rejects(
    generateCoachReply("Testvraag", [], settings),
    (error) => error instanceof CoachProviderError && error.category === "invalid_api_key",
  );
});

test("coach failure logs always contain a safe error name and category", () => {
  const fields = coachProviderLogFields(
    new CoachProviderError("key_rejected", { upstreamStatus: 401 }),
  );
  assert.deepEqual(fields, {
    category: "key_rejected",
    reason_code: "upstream_auth_rejected",
    upstream_status: 401,
    error_type: "CoachProviderError",
  });

  const marker = `private-message-${randomUUID()}`;
  const rawErrorFields = coachProviderLogFields(
    Object.assign(new TypeError(marker), { name: marker }),
  );
  assert.equal(rawErrorFields.category, "invalid_response");
  assert.equal(rawErrorFields.reason_code, "upstream_invalid_response");
  assert.equal(rawErrorFields.error_type, "TypeError");
  assert.equal(JSON.stringify(rawErrorFields).includes(marker), false);
  assert.equal(coachProviderLogFields(marker).error_type, "UnknownError");
});
