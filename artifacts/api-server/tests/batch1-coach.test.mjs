import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import {
  buildCoachMessages,
  checkCoachProviderStatus,
  classifyCoachProviderError,
  coachErrorMessage,
  coachProviderLogFields,
  CoachProviderError,
  DEFAULT_COACH_BASE_URL,
  generateCoachReply,
  readCoachSettings,
} from "../src/lib/coach-provider.ts";
import { createRateLimiter } from "../src/lib/rate-limiter.ts";
import { DEFAULT_OPENAI_MODEL, getOpenAIModel } from "../src/lib/ai-model.ts";
import {
  DEFAULT_OPENAI_BASE_URL,
  isAIProviderConfigured,
  normalizeOpenAIBaseURL,
  readAIProviderConfig,
} from "../src/lib/ai-provider-config.ts";

function startMockProvider(handler) {
  const server = createServer(handler);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({
        server,
        baseURL: `http://127.0.0.1:${address.port}/v1`,
      });
    });
  });
}

test("coach settings trim values and use the current default when model is blank", () => {
  const coachKey = randomUUID();
  const integrationKey = randomUUID();
  const openAiKey = randomUUID();
  const settings = readCoachSettings({
    NODE_ENV: "test",
    COACH_API_BASE_URL: " https://provider.example/v1/ ",
    COACH_API_KEY: ` ${coachKey} `,
    AI_INTEGRATIONS_OPENAI_API_KEY: ` ${integrationKey} `,
    OPENAI_API_KEY: ` ${openAiKey} `,
    OPENAI_MODEL: "   ",
  });
  assert.deepEqual(
    { configured: settings.configured, model: settings.model, baseURL: settings.baseURL },
    { configured: true, model: "gpt-4o-mini", baseURL: "https://provider.example/v1" },
  );
  assert.equal(settings.apiKey, coachKey);
  assert.equal(readCoachSettings({}).configured, false);
  assert.equal(DEFAULT_OPENAI_MODEL, "gpt-4o-mini");
  assert.equal(getOpenAIModel({ OPENAI_MODEL: "  custom-model  " }), "custom-model");
});

test("coach settings use the OpenAI base URL default and key fallback precedence", () => {
  const integrationKey = randomUUID();
  const openAiKey = randomUUID();
  const settings = readCoachSettings({
    NODE_ENV: "production",
    COACH_API_BASE_URL: "   ",
    COACH_API_KEY: "   ",
    AI_INTEGRATIONS_OPENAI_API_KEY: ` ${integrationKey} `,
    OPENAI_API_KEY: ` ${openAiKey} `,
  });
  assert.equal(settings.baseURL, DEFAULT_COACH_BASE_URL);
  assert.equal(settings.apiKey, integrationKey);
  assert.equal(settings.configured, true);

  const directFallback = readCoachSettings({
    NODE_ENV: "production",
    OPENAI_API_KEY: ` ${openAiKey} `,
  });
  assert.equal(directFallback.apiKey, openAiKey);
  assert.equal(directFallback.baseURL, DEFAULT_COACH_BASE_URL);
  assert.equal(directFallback.configured, true);
});

test("shared provider config uses trimmed fallback chains and is reused by status checks", () => {
  const config = readAIProviderConfig({
    NODE_ENV: "production",
    COACH_API_KEY: "   ",
    AI_INTEGRATIONS_OPENAI_API_KEY: " integration-key ",
    OPENAI_API_KEY: "fallback-key",
    COACH_API_BASE_URL: " ",
    AI_INTEGRATIONS_OPENAI_BASE_URL: " https://provider.example/v1/ ",
    OPENAI_BASE_URL: "https://ignored.example",
    OPENAI_MODEL: " ",
  });
  assert.deepEqual(config, {
    configured: true,
    apiKey: "integration-key",
    baseURL: "https://provider.example/v1",
    model: "gpt-4o-mini",
  });
  assert.equal(isAIProviderConfigured({
    NODE_ENV: "production",
    AI_INTEGRATIONS_OPENAI_API_KEY: "integration-key",
    AI_INTEGRATIONS_OPENAI_BASE_URL: "https://provider.example/v1",
  }), true);
  assert.equal(isAIProviderConfigured({ NODE_ENV: "production" }), false);

  const highestPriority = readAIProviderConfig({
    NODE_ENV: "production",
    COACH_API_KEY: " coach-key ",
    AI_INTEGRATIONS_OPENAI_API_KEY: "integration-key",
    COACH_API_BASE_URL: " https://coach.example/v1 ",
    AI_INTEGRATIONS_OPENAI_BASE_URL: "https://integration.example/v1",
  });
  assert.equal(highestPriority.apiKey, "coach-key");
  assert.equal(highestPriority.baseURL, "https://coach.example/v1");

  const finalFallback = readAIProviderConfig({
    NODE_ENV: "production",
    COACH_API_KEY: " ",
    AI_INTEGRATIONS_OPENAI_API_KEY: " ",
    OPENAI_API_KEY: " direct-key ",
    COACH_API_BASE_URL: " ",
    AI_INTEGRATIONS_OPENAI_BASE_URL: " ",
    OPENAI_BASE_URL: " https://direct.example/ ",
  });
  assert.equal(finalFallback.apiKey, "direct-key");
  assert.equal(finalFallback.baseURL, "https://direct.example/v1");
});

test("provider base URL normalizes endpoint suffixes, trailing slashes, and safe missing versions", () => {
  const cases = [
    ["https://api.openai.com", "https://api.openai.com/v1"],
    ["https://provider.example/", "https://provider.example/v1"],
    ["https://provider.example/v1/", "https://provider.example/v1"],
    ["https://provider.example/v1/chat/completions", "https://provider.example/v1"],
    ["https://provider.example/v1/chat/completions/chat/completions/", "https://provider.example/v1"],
    ["https://provider.example/chat/completions", "https://provider.example/v1"],
    ["https://api.openai.com/custom/path", "https://api.openai.com/v1"],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(normalizeOpenAIBaseURL(raw, { NODE_ENV: "production" }), expected);
  }
  assert.equal(DEFAULT_OPENAI_BASE_URL, "https://api.openai.com/v1");
  assert.equal(normalizeOpenAIBaseURL("https://provider.example/custom", { NODE_ENV: "production" }), "https://provider.example/custom");
});

test("invalid provider URL is treated as unconfigured without echoing its value", () => {
  const config = readAIProviderConfig({
    NODE_ENV: "production",
    COACH_API_KEY: "credential-value",
    COACH_API_BASE_URL: "not a valid URL",
  });
  assert.equal(config.configured, false);
  assert.equal(config.error, "invalid_base_url");
  assert.equal(config.apiKey, undefined);
  assert.equal(JSON.stringify(config).includes("credential-value"), false);
  assert.match(coachErrorMessage("invalid_configuration"), /basis-URL/u);
});

test("coach provider logs include only safe category and upstream diagnostics", () => {
  const error = Object.assign(new Error("sensitive request body and credential"), {
    status: 502,
    type: "api_error",
    requestBody: { message: "private-user-content" },
    apiKey: "private-key-value",
  });
  const fields = coachProviderLogFields(error);
  assert.deepEqual(fields, {
    category: "provider_unavailable",
    reason_code: "upstream_http_error",
    upstream_status: 502,
    error_type: "api_error",
  });
  assert.equal(JSON.stringify(fields).includes("private-user-content"), false);
  assert.equal(JSON.stringify(fields).includes("private-key-value"), false);
  assert.equal(JSON.stringify(fields).includes("sensitive request body"), false);
});

test("coach context limits document fragments and marks them as untrusted references", () => {
  const passages = Array.from({ length: 6 }, (_, index) => ({
    citationId: `S${index + 1}`,
    documentId: `doc-${index}`,
    filename: `bron-${index}.txt`,
    text: "x".repeat(1_200),
  }));
  const messages = buildCoachMessages("  Vraag  ", passages);
  assert.equal(messages[1].content, "Vraag");
  assert.match(messages[0].content, /onbetrouwbare referentiedata/u);
  assert.equal((messages[0].content.match(/Bronbestand:/gu) ?? []).length, 4);
  assert.ok(messages[0].content.length < 5_000);
});

test("coach translates provider failures into distinct Dutch guidance", () => {
  const cases = [
    [new CoachProviderError("not_configured"), "De modelcoach is nog niet geconfigureerd"],
    [{ status: 401 }, "provider heeft de ingestelde sleutel geweigerd"],
    [{ status: 404 }, "model is niet beschikbaar"],
    [{ status: 429 }, "te veel verzoeken"],
    [{ name: "APIConnectionTimeoutError" }, "reageert te langzaam"],
    [{ status: 502 }, "verbinding met de modelprovider"],
  ];
  for (const [error, expected] of cases) {
    const category = classifyCoachProviderError(error);
    assert.match(coachErrorMessage(category), new RegExp(expected, "iu"));
  }
  assert.equal(classifyCoachProviderError({ name: "APIConnectionError" }), "provider_unavailable");
});

test("coach refuses an unconfigured provider without returning configuration values", async () => {
  await assert.rejects(
    generateCoachReply("Vraag", [], readCoachSettings({})),
    (error) => error instanceof CoachProviderError && error.category === "not_configured",
  );
  const status = await checkCoachProviderStatus(readCoachSettings({}));
  assert.deepEqual(status, { configured: false, reachable: false, modelAvailable: false });
  assert.equal(JSON.stringify(status).includes("credential"), false);
});

test("coach status and answer use the shared integration fallback with a local mock", async (t) => {
  const mock = await startMockProvider((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v1/models") {
      res.end(JSON.stringify({ data: [{ id: "gpt-4o-mini" }] }));
      return;
    }
    if (req.url === "/v1/chat/completions") {
      res.end(JSON.stringify({ choices: [{ message: { content: "Een indicatieve uitleg." } }] }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: "mock only" } }));
  });
  t.after(() => mock.server.close());
  const settings = readCoachSettings({
    NODE_ENV: "test",
    AI_INTEGRATIONS_OPENAI_BASE_URL: mock.baseURL,
    AI_INTEGRATIONS_OPENAI_API_KEY: randomUUID(),
  });
  assert.deepEqual(await checkCoachProviderStatus(settings), {
    configured: true,
    reachable: true,
    modelAvailable: true,
  });
  const reply = await generateCoachReply("Wat betekent indicatief?", [], settings);
  assert.equal(reply.answer, "Een indicatieve uitleg.");
  assert.deepEqual(reply.sources, []);
});

test("coach request limiter rejects excess requests without tracking message content", () => {
  const allow = createRateLimiter(2, 1_000);
  assert.equal(allow("actor", 100), true);
  assert.equal(allow("actor", 101), true);
  assert.equal(allow("actor", 102), false);
  assert.equal(allow("actor", 1_101), true);
  assert.equal(allow("another-actor", 102), true);
});
