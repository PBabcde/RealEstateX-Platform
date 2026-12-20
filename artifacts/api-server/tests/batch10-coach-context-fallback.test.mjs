import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  addCoachContextUnavailableNotice,
  buildCoachMessages,
  coachCitationLogFields,
  coachContextLogFields,
  generateWithOptionalCoachContext,
  generateCoachReply,
  readCoachSettings,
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
    storage_locator: "module_data",
    tenant_present: false,
    owner_present: false,
    database_url_configured: true,
    index_loaded: true,
    document_count: null,
    active_document_count: null,
    candidate_passage_count: null,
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
    storage_locator: "tenant_aware_json_fallback",
    tenant_present: false,
    owner_present: false,
    database_url_configured: false,
    index_loaded: true,
    document_count: null,
    active_document_count: null,
    candidate_passage_count: null,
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
    storage_locator: "module_data",
    tenant_present: false,
    owner_present: false,
    database_url_configured: true,
    index_loaded: false,
    document_count: null,
    active_document_count: null,
    candidate_passage_count: null,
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
    storage_locator: "module_data",
    tenant_present: false,
    owner_present: false,
    database_url_configured: true,
    index_loaded: false,
    document_count: null,
    active_document_count: null,
    candidate_passage_count: null,
    source_count: 0,
    duration_ms: context.durationMs,
  });
  assert.doesNotMatch(JSON.stringify(fields), /PrivateErrorType|private diagnostic|private-code/iu);
});

test("retrieval diagnostics distinguish an empty index from no matching documents", async () => {
  const context = await retrieveCoachContext(async () => ({
    passages: [],
    metrics: {
      indexLoaded: true,
      documentCount: 0,
      activeDocumentCount: 0,
      candidatePassageCount: 0,
      retrievedDocumentCount: 0,
    },
  }));
  const fields = coachContextLogFields(context, "postgres", {
    tenantPresent: true,
    ownerPresent: true,
    databaseUrlConfigured: true,
  });

  assert.equal(fields.category, "empty_index");
  assert.equal(fields.index_loaded, true);
  assert.equal(fields.document_count, 0);
  assert.equal(fields.active_document_count, 0);
  assert.equal(fields.source_count, 0);
  assert.equal(fields.tenant_present, true);
  assert.equal(fields.owner_present, true);
  assert.equal(fields.database_url_configured, true);
});

test("retrieval diagnostics report indexed but filtered-out sources separately", async () => {
  const context = await retrieveCoachContext(async () => ({
    passages: [],
    metrics: {
      indexLoaded: true,
      documentCount: 3,
      activeDocumentCount: 2,
      candidatePassageCount: 0,
      retrievedDocumentCount: 0,
    },
  }));
  const fields = coachContextLogFields(context, "postgres");

  assert.equal(fields.category, "no_relevant_sources");
  assert.equal(fields.index_loaded, true);
  assert.equal(fields.document_count, 3);
  assert.equal(fields.active_document_count, 2);
  assert.equal(fields.candidate_passage_count, 0);
});

test("citation diagnostics report counts only and separate empty/error states", async () => {
  const empty = await retrieveCoachContext(async () => []);
  const fields = coachCitationLogFields(empty, 0, {
    tenantPresent: true,
    ownerPresent: true,
    databaseUrlConfigured: true,
  });

  assert.deepEqual(fields, {
    stage: "citation_mapping",
    category: "no_sources_to_map",
    tenant_present: true,
    owner_present: true,
    database_url_configured: true,
    source_count: 0,
    citation_count: 0,
    duration_ms: empty.durationMs,
  });
  assert.doesNotMatch(JSON.stringify(fields), /vraag|document|secret/iu);
});

test("coach prompt states when document retrieval was unavailable", () => {
  const [system] = buildCoachMessages("Wat kan ik doen?", [], "unavailable");

  assert.match(system.content, /documentophaling is mislukt/iu);
  assert.match(system.content, /wek niet de indruk dat je ze hebt geraadpleegd/iu);
  assert.doesNotMatch(system.content, /Geen relevante documentfragmenten gevonden/iu);
});

test("context warning is explicit and stays within the response limit", () => {
  const answer = addCoachContextUnavailableNotice("A".repeat(6_000), "unavailable");

  assert.match(answer, /^De documentbronnen konden niet worden opgehaald/iu);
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
  assert.match(answer, /^Ik vond geen relevante interne documentfragmenten/iu);
  assert.match(answer, /algemene, indicatieve informatie/iu);
  assert.doesNotMatch(answer, /tijdelijk niet beschikbaar|tijdelijk niet ophalen|niet kunnen ophalen/iu);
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
  assert.match(answer, /^De documentbronnen konden niet worden opgehaald/iu);
  assert.match(answer, /Algemeen antwoord/u);
});

test("coach only returns citations that refer to retrieved passages", async () => {
  const settings = readCoachSettings({
    NODE_ENV: "test",
    COACH_API_KEY: randomUUID(),
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  const passages = [
    { citationId: "S1", documentId: "doc-1", filename: "gemeente.txt", text: "Controleer de lokale vergunningvoorwaarden." },
    { citationId: "S2", documentId: "doc-2", filename: "beleid.txt", text: "Het beleid kan per gemeente verschillen." },
  ];
  let prompt = "";
  const reply = await generateCoachReply(
    "Wat controleer ik?",
    passages,
    settings,
    {
      fetch: async (_url, init) => {
        prompt = JSON.parse(init.body).messages[0].content;
        return new Response(JSON.stringify({
          choices: [{ message: { content: "Controleer de lokale regels [S1]. Een niet-opgehaalde bron [S9] zegt iets anders." } }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
  );

  assert.match(prompt, /Controleer de lokale vergunningvoorwaarden/u);
  assert.match(prompt, /Het beleid kan per gemeente verschillen/u);
  assert.match(reply.answer, /\[S1\]/u);
  assert.doesNotMatch(reply.answer, /\[S9\]/u);
  assert.deepEqual(reply.sources, [{
    citationId: "S1",
    documentId: "doc-1",
    filename: "gemeente.txt",
  }]);
});

test("coach removes invented citation markers when no passages were retrieved", async () => {
  const settings = readCoachSettings({
    NODE_ENV: "test",
    COACH_API_KEY: randomUUID(),
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  const reply = await generateCoachReply(
    "Wat controleer ik?",
    [],
    settings,
    {
      fetch: async () => new Response(JSON.stringify({
        choices: [{ message: { content: "Controleer de lokale regels [S1]." } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    },
    "empty",
  );

  assert.equal(reply.answer, "Controleer de lokale regels.");
  assert.deepEqual(reply.sources, []);
});

test("coach does not cite sources when retrieval failed", async () => {
  const settings = readCoachSettings({
    NODE_ENV: "test",
    COACH_API_KEY: randomUUID(),
    COACH_API_BASE_URL: "https://provider.example/v1",
  });
  const reply = await generateCoachReply(
    "Wat controleer ik?",
    [],
    settings,
    {
      fetch: async () => new Response(JSON.stringify({
        choices: [{ message: { content: "Controleer de lokale regels [S1]." } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    },
    "unavailable",
  );

  assert.equal(reply.answer, "Controleer de lokale regels.");
  assert.deepEqual(reply.sources, []);
});
