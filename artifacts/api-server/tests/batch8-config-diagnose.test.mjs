import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  coachConfigurationErrorCategory,
  coachProviderLogFields,
  coachRequestFailureLogFields,
  CoachProviderError,
  generateCoachReply,
  readCoachSettings,
} from "../src/lib/coach-provider.ts";
import { readAIProviderConfigShape } from "../src/lib/ai-provider-config.ts";

test("provider config shape logs only key classes and normalized host/path classes", () => {
  const settings = readAIProviderConfigShape({
    NODE_ENV: "production",
    COACH_API_KEY: ` 'sk-${"x".repeat(45)}' `,
    COACH_API_BASE_URL: "https://api.openai.com/v1/chat/completions/",
    OPENAI_MODEL: " ",
  });

  assert.deepEqual(settings, {
    key_present: true,
    key_length_class: "medium",
    key_prefix_sk: true,
    base_host_class: "openai",
    base_path_class: "chat_completions",
    model_name: "gpt-4o-mini",
  });
});

test("config shape never includes key, host, or custom path values", () => {
  const privateKey = `private-key-${randomUUID()}`;
  const privateHost = `${randomUUID()}.private.example`;
  const privatePath = `/private/${randomUUID()}`;
  const shape = readAIProviderConfigShape({
    NODE_ENV: "production",
    COACH_API_KEY: privateKey,
    COACH_API_BASE_URL: `https://${privateHost}${privatePath}`,
  });
  const serialized = JSON.stringify(shape);

  assert.deepEqual(shape, {
    key_present: true,
    key_length_class: "medium",
    key_prefix_sk: false,
    base_host_class: "other",
    base_path_class: "custom",
    model_name: "gpt-4o-mini",
  });
  assert.equal(serialized.includes(privateKey), false);
  assert.equal(serialized.includes(privateHost), false);
  assert.equal(serialized.includes(privatePath), false);

  const invalidShape = readAIProviderConfigShape({
    NODE_ENV: "production",
    COACH_API_KEY: "  ",
    COACH_API_BASE_URL: "not a URL",
  });
  assert.deepEqual(invalidShape, {
    key_present: false,
    key_length_class: "empty",
    key_prefix_sk: false,
    base_host_class: "invalid",
    base_path_class: "invalid",
    model_name: "gpt-4o-mini",
  });
});

test("config failures map to allowlisted reason codes and include safe config shape", () => {
  const env = {
    NODE_ENV: "production",
    COACH_API_KEY: `bad-key-${randomUUID()}-é`,
    COACH_API_BASE_URL: "https://provider.private.example/custom",
  };
  const settings = readCoachSettings(env);
  const category = coachConfigurationErrorCategory(settings.configurationError);
  const fields = coachRequestFailureLogFields(
    new CoachProviderError(category, { errorType: "CoachConfigurationError" }),
    env,
  );

  assert.equal(category, "invalid_api_key");
  assert.equal(fields.reason_code, "config_invalid_api_key");
  assert.deepEqual(fields.config_shape, {
    key_present: true,
    key_length_class: "medium",
    key_prefix_sk: false,
    base_host_class: "other",
    base_path_class: "custom",
    model_name: "gpt-4o-mini",
  });

  const invalidUrlEnv = {
    NODE_ENV: "production",
    COACH_API_KEY: "fake-key",
    COACH_API_BASE_URL: "not a URL",
  };
  const invalidUrlSettings = readCoachSettings(invalidUrlEnv);
  const invalidUrlFields = coachRequestFailureLogFields(
    new CoachProviderError(
      coachConfigurationErrorCategory(invalidUrlSettings.configurationError),
      { errorType: "CoachConfigurationError" },
    ),
    invalidUrlEnv,
  );
  assert.equal(invalidUrlFields.category, "invalid_configuration");
  assert.equal(invalidUrlFields.reason_code, "config_invalid_base_url");
  assert.deepEqual(invalidUrlFields.config_shape, {
    key_present: true,
    key_length_class: "short",
    key_prefix_sk: false,
    base_host_class: "invalid",
    base_path_class: "invalid",
    model_name: "gpt-4o-mini",
  });
});

test("network diagnostics contain allowlisted reason and cause codes, never request or config values", async () => {
  const privateMarker = `private-content-${randomUUID()}`;
  const privateKey = `private-key-${randomUUID()}`;
  const env = {
    NODE_ENV: "production",
    COACH_API_KEY: privateKey,
    COACH_API_BASE_URL: `https://${randomUUID()}.private.example/private/path`,
  };
  const settings = readCoachSettings(env);
  const error = new TypeError(privateMarker, {
    cause: Object.assign(new Error(privateMarker), { code: "ECONNRESET" }),
  });

  await assert.rejects(
    generateCoachReply(privateMarker, [], settings, {
      fetch: async () => { throw error; },
    }),
    (providerError) => {
      const fields = coachRequestFailureLogFields(providerError, env);
      assert.equal(fields.category, "provider_unavailable");
      assert.equal(fields.reason_code, "provider_network_error");
      assert.equal(fields.cause_code, "ECONNRESET");
      const serialized = JSON.stringify(fields);
      assert.equal(serialized.includes(privateMarker), false);
      assert.equal(serialized.includes(privateKey), false);
      assert.equal(serialized.includes(env.COACH_API_BASE_URL), false);
      return true;
    },
  );
});

test("unexpected reason codes are replaced by a fixed allowlisted value", () => {
  const privateMarker = `private-${randomUUID()}`;
  const fields = coachProviderLogFields(
    new CoachProviderError("provider_unavailable", {
      reasonCode: privateMarker,
    }),
  );

  assert.equal(fields.reason_code, "provider_network_error");
  assert.equal(JSON.stringify(fields).includes(privateMarker), false);
});
