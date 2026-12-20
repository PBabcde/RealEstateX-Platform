import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addCoachContextUnavailableNotice,
  buildCoachMessages,
  coachContextLogFields,
  generateWithOptionalCoachContext,
  retrieveCoachContext,
} from "../src/lib/coach-provider.ts";

test("coach still generates an answer when document retrieval fails", async () => {
  const retrievalError = new Error("private storage detail");
  let generatedWith;
  const result = await generateWithOptionalCoachContext(
    async () => {
      throw retrievalError;
    },
    async (passages, availability) => {
      generatedWith = { passages, availability };
      return { answer: "Een voorzichtige algemene uitleg.", sources: [] };
    },
  );

  assert.deepEqual(generatedWith, {
    passages: [],
    availability: "unavailable",
  });
  assert.equal(result.availability, "unavailable");
  assert.equal(result.contextError, retrievalError);
  assert.equal(result.result.answer, "Een voorzichtige algemene uitleg.");
});

test("successful empty retrieval remains distinct from retrieval failure", async () => {
  const result = await generateWithOptionalCoachContext(
    async () => [],
    async (_passages, availability) => availability,
  );

  assert.equal(result.availability, "empty");
  assert.equal(result.result, "empty");
  assert.equal("contextError" in result, false);
});

test("retrieval diagnostics identify found sources without exposing document content", async () => {
  const passages = [{ filename: "private-name.txt", text: "private document content" }];
  const context = await retrieveCoachContext(async () => passages);
  const fields = coachContextLogFields(context, "postgres");

  assert.deepEqual(fields, {
    stage: "document_retrieval",
    category: "sources_found",
    storage_backend: "postgres",
    source_count: 1,
    duration_ms: context.durationMs,
  });
  assert.doesNotMatch(JSON.stringify(fields), /private-name|private document content/iu);
});

test("retrieval diagnostics distinguish a successful empty index from a failure", async () => {
  const context = await retrieveCoachContext(async () => []);

  assert.equal(context.availability, "empty");
  assert.deepEqual(coachContextLogFields(context, "json"), {
    stage: "document_retrieval",
    category: "no_relevant_sources",
    storage_backend: "json",
    source_count: 0,
    duration_ms: context.durationMs,
  });
});

test("retrieval diagnostics keep only allowlisted failure details", async () => {
  const context = await retrieveCoachContext(async () => {
    throw Object.assign(
      new Error("private path and document content"),
      {
        name: "RagStorageError",
        stage: "index_read",
        category: "storage_read_failed",
        cause: Object.assign(new Error("private database details"), { code: "42P01" }),
      },
    );
  });
  const fields = coachContextLogFields(context, "postgres");

  assert.deepEqual(fields, {
    stage: "index_read",
    category: "storage_read_failed",
    storage_backend: "postgres",
    source_count: 0,
    duration_ms: context.durationMs,
    error_name: "RagStorageError",
    error_code: "42P01",
  });
  assert.doesNotMatch(JSON.stringify(fields), /private path|private document|private database/iu);
});

test("retrieval diagnostics omit unknown error names and codes", async () => {
  const context = await retrieveCoachContext(async () => {
    throw Object.assign(
      new Error("private diagnostic values"),
      {
        name: "PrivateErrorType",
        stage: "unexpected_stage",
        category: "private_category",
        code: "private-code",
      },
    );
  });
  const fields = coachContextLogFields(context, "postgres");

  assert.deepEqual(fields, {
    stage: "document_retrieval",
    category: "retrieval_failed",
    storage_backend: "postgres",
    source_count: 0,
    duration_ms: context.durationMs,
  });
  assert.doesNotMatch(JSON.stringify(fields), /PrivateErrorType|private diagnostic|private-code/iu);
});

test("coach prompt states when document retrieval was unavailable", () => {
  const [system] = buildCoachMessages("Wat kan ik doen?", [], "unavailable");

  assert.match(system.content, /documentophaling is mislukt/iu);
  assert.match(system.content, /wek niet de indruk dat je ze hebt geraadpleegd/iu);
  assert.doesNotMatch(system.content, /Geen relevante documentfragmenten gevonden/iu);
});

test("context warning is explicit and stays within the response limit", () => {
  const answer = addCoachContextUnavailableNotice("A".repeat(6_000), "unavailable");

  assert.match(answer, /^Ik kon de documentbronnen tijdelijk niet ophalen/iu);
  assert.ok(answer.length <= 6_000);
});

test("found document sources do not show a retrieval failure notice", async () => {
  const passages = [{ filename: "guide.txt", text: "Documentcontext" }];
  const generated = await generateWithOptionalCoachContext(
    async () => passages,
    async (_retrieved, availability) => ({ answer: "Bronnen zijn beschikbaar.", availability }),
  );

  assert.equal(generated.availability, "available");
  assert.equal(
    addCoachContextUnavailableNotice(generated.result.answer, generated.availability),
    "Bronnen zijn beschikbaar.",
  );
});

test("successful empty retrieval does not show a retrieval failure notice", async () => {
  const generated = await generateWithOptionalCoachContext(
    async () => [],
    async (_retrieved, availability) => ({ answer: "Geen relevante bronnen gevonden.", availability }),
  );

  assert.equal(generated.availability, "empty");
  const answer = addCoachContextUnavailableNotice(
    generated.result.answer,
    generated.availability,
  );
  assert.match(answer, /^Ik vond geen relevante interne documenten/iu);
  assert.match(answer, /algemene, indicatieve informatie/iu);
  assert.doesNotMatch(answer, /tijdelijk niet beschikbaar|tijdelijk niet ophalen/iu);
  const [system] = buildCoachMessages("Wat zijn de opties?", [], "empty");
  assert.match(system.content, /alleen algemene, indicatieve informatie/iu);
  assert.match(system.content, /beweer niet dat je interne documenten hebt geraadpleegd/iu);
  assert.doesNotMatch(system.content, /Bronbestand:\s*[^;\n]+|\n\[S\d+\]/u);
});

test("failed retrieval shows a notice while keeping the generated answer", async () => {
  const generated = await generateWithOptionalCoachContext(
    async () => {
      throw new Error("private retrieval failure");
    },
    async (_retrieved, availability) => ({ answer: "Algemeen antwoord.", availability }),
  );

  assert.equal(generated.availability, "unavailable");
  const answer = addCoachContextUnavailableNotice(generated.result.answer, generated.availability);
  assert.match(answer, /^Ik kon de documentbronnen tijdelijk niet ophalen/iu);
  assert.match(answer, /Algemeen antwoord/u);
});
