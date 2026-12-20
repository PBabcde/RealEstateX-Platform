import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  coachProviderLogFields,
  CoachProviderError,
  generateCoachReply,
  readCoachSettings,
} from "../src/lib/coach-provider.ts";

function settings() {
  return readCoachSettings({
    NODE_ENV: "production",
    COACH_API_KEY: randomUUID(),
    COACH_API_BASE_URL: "https://provider.example/v1/",
    OPENAI_MODEL: " ",
  });
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("coach uses direct fetch for the compatible chat-completions endpoint", async () => {
  const providerSettings = settings();
  const passage = {
    citationId: "S1",
    documentId: "doc-1",
    filename: "beleid.pdf",
    text: "Controleer altijd de lokale regels.",
  };
  let request;
  const reply = await generateCoachReply(
    "Wat moet ik controleren?",
    [passage],
    providerSettings,
    {
      fetch: async (url, init) => {
        request = { url, init, body: JSON.parse(init.body) };
        return jsonResponse({
          choices: [{ message: { content: "Controleer de lokale regels [S1]." } }],
        });
      },
    },
  );

  assert.equal(request.url, "https://provider.example/v1/chat/completions");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.Authorization, `Bearer ${providerSettings.apiKey}`);
  assert.equal(request.init.headers["Content-Type"], "application/json");
  assert.equal(request.init.signal instanceof AbortSignal, true);
  assert.equal(request.body.model, "gpt-4o-mini");
  assert.equal(request.body.max_completion_tokens, 1_200);
  assert.equal(request.body.messages[1].content, "Wat moet ik controleren?");
  assert.match(request.body.messages[0].content, /Controleer altijd de lokale regels/u);
  assert.deepEqual(reply, {
    answer: "Controleer de lokale regels [S1].",
    sources: [{
      citationId: "S1",
      documentId: "doc-1",
      filename: "beleid.pdf",
    }],
  });
});

test("coach maps HTTP authentication, model, quota, and provider failures without reading bodies", async () => {
  const cases = [
    [401, "key_rejected"],
    [403, "key_rejected"],
    [404, "model_not_found"],
    [429, "rate_limited"],
    [502, "provider_unavailable"],
  ];

  for (const [status, expectedCategory] of cases) {
    let response;
    await assert.rejects(
      generateCoachReply("Testvraag", [], settings(), {
        fetch: async () => {
          response = jsonResponse({ error: { message: "private response data" } }, status);
          return response;
        },
      }),
      (error) => {
        assert.ok(error instanceof CoachProviderError);
        assert.equal(error.category, expectedCategory);
        assert.equal(error.diagnostics.upstreamStatus, status);
        assert.equal(error.diagnostics.errorType, "HTTPError");
        assert.equal(JSON.stringify(coachProviderLogFields(error)).includes("private response data"), false);
        return true;
      },
    );
    assert.equal(response.bodyUsed, false);
  }
});

test("coach aborts direct fetch on timeout and returns the existing timeout category", async () => {
  let signal;
  await assert.rejects(
    generateCoachReply("Testvraag", [], settings(), {
      timeoutMs: 15,
      fetch: async (_url, init) => {
        signal = init.signal;
        return new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("request interrupted", "AbortError")),
            { once: true },
          );
        });
      },
    }),
    (error) => {
      assert.ok(error instanceof CoachProviderError);
      assert.equal(error.category, "timeout");
      assert.equal(error.diagnostics.errorType, "AbortError");
      return true;
    },
  );
  assert.equal(signal.aborted, true);
});

test("coach maps network fetch failures to provider unavailable and logs only safe diagnostics", async () => {
  const providerSettings = settings();
  const privateMarker = `user-content-${randomUUID()}`;
  const error = new TypeError(privateMarker, {
    cause: Object.assign(new Error(privateMarker), { code: "ECONNRESET" }),
  });

  await assert.rejects(
    generateCoachReply(privateMarker, [], providerSettings, {
      fetch: async () => {
        throw error;
      },
    }),
    (providerError) => {
      assert.ok(providerError instanceof CoachProviderError);
      assert.equal(providerError.category, "provider_unavailable");
      const fields = coachProviderLogFields(providerError);
      assert.equal(fields.category, "provider_unavailable");
      assert.equal(fields.reason_code, "provider_network_error");
      assert.equal(fields.error_type, "TypeError");
      assert.equal(fields.cause_code, "ECONNRESET");
      const serialized = JSON.stringify({ fields, diagnostics: providerError.diagnostics });
      assert.equal(serialized.includes(privateMarker), false);
      assert.equal(serialized.includes(providerSettings.apiKey), false);
      return true;
    },
  );
});

test("coach rejects malformed or empty completion payloads as invalid responses", async () => {
  await assert.rejects(
    generateCoachReply("Testvraag", [], settings(), {
      fetch: async () => new Response("{", { status: 200 }),
    }),
    (error) => error instanceof CoachProviderError && error.category === "invalid_response",
  );

  await assert.rejects(
    generateCoachReply("Testvraag", [], settings(), {
      fetch: async () => jsonResponse({ choices: [{ message: { content: "  " } }] }),
    }),
    (error) => error instanceof CoachProviderError && error.category === "invalid_response",
  );
});
