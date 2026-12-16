import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import {
  buildCoachMessages,
  checkCoachProviderStatus,
  classifyCoachProviderError,
  coachErrorMessage,
  CoachProviderError,
  generateCoachReply,
  readCoachSettings,
} from "../src/lib/coach-provider.ts";
import { createRateLimiter } from "../src/lib/rate-limiter.ts";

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
  const settings = readCoachSettings({
    NODE_ENV: "test",
    COACH_API_BASE_URL: " https://provider.example/v1/ ",
    COACH_API_KEY: ` ${randomUUID()} `,
    OPENAI_MODEL: "   ",
  });
  assert.deepEqual(
    { configured: settings.configured, model: settings.model, baseURL: settings.baseURL },
    { configured: true, model: "gpt-6-luna", baseURL: "https://provider.example/v1" },
  );
  assert.equal(readCoachSettings({}).configured, false);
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
    [{ status: 502 }, "geen geldig antwoord"],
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

test("coach status and answer use a local OpenAI-compatible mock only", async (t) => {
  const mock = await startMockProvider((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v1/models") {
      res.end(JSON.stringify({ data: [{ id: "gpt-6-luna" }] }));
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
    COACH_API_BASE_URL: mock.baseURL,
    COACH_API_KEY: randomUUID(),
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
