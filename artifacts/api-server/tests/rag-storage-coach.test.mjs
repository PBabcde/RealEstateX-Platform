import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

delete process.env.DATABASE_URL;
const originalCwd = process.cwd();
const testRoot = await mkdtemp(path.join(tmpdir(), "realestatex-rag-coach-"));
process.chdir(testRoot);

const { ingestDocument, retrieveDocuments } = await import("../src/lib/rag-storage.ts");
const {
  addCoachContextUnavailableNotice,
  coachContextLogFields,
  generateCoachReply,
  readCoachSettings,
  retrieveCoachContext,
} = await import("../src/lib/coach-provider.ts");

after(async () => {
  process.chdir(originalCwd);
  await rm(testRoot, { recursive: true, force: true });
});

test("tenant-scoped JSON retrieval supplies real passages and only their cited source", async () => {
  const ownerId = `test-owner-${randomUUID()}`;
  const tenantId = `test-tenant-${randomUUID()}`;
  const query = "gemeentelijke vergunningvoorwaarden woningsplitsing";
  const content = "Controleer de actuele vergunningvoorwaarden voor woningsplitsing bij de gemeente.";

  await ingestDocument({
    ownerId,
    tenantId,
    filename: "splitsingscheck.txt",
    content,
    documentType: "testfixture",
  });
  const context = await retrieveCoachContext(() =>
    retrieveDocuments(ownerId, query, tenantId, 4),
  );
  assert.equal(context.availability, "available");
  assert.equal(context.passages.length, 1);
  assert.equal(context.passages[0].text, content);

  let providerPrompt = "";
  const reply = await generateCoachReply(
    query,
    context.passages,
    readCoachSettings({
      NODE_ENV: "test",
      COACH_API_KEY: randomUUID(),
      COACH_API_BASE_URL: "https://provider.example/v1",
    }),
    {
      fetch: async (_url, init) => {
        providerPrompt = JSON.parse(init.body).messages[0].content;
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: "Controleer de voorwaarden bij de gemeente [S1].",
            },
          }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
    context.availability,
  );

  assert.ok(providerPrompt.includes(content));
  assert.match(reply.answer, /\[S1\]/u);
  assert.deepEqual(reply.sources, [{
    citationId: context.passages[0].citationId,
    documentId: context.passages[0].documentId,
    filename: "splitsingscheck.txt",
  }]);
});

test("an empty but readable tenant index is not reported as a retrieval failure", async () => {
  const ownerId = `empty-owner-${randomUUID()}`;
  const tenantId = `empty-tenant-${randomUUID()}`;
  const context = await retrieveCoachContext(() =>
    retrieveDocuments(ownerId, "geen passende documentbron", tenantId),
  );

  assert.equal(context.availability, "empty");
  const fields = coachContextLogFields(context, "json");
  assert.equal(fields.stage, "document_retrieval");
  assert.equal(fields.category, "no_relevant_sources");
  assert.equal(fields.storage_locator, "tenant_aware_json_fallback");
  assert.equal(fields.source_count, 0);
  assert.match(
    addCoachContextUnavailableNotice("Algemene uitleg.", context.availability),
    /algemene, indicatieve informatie en gebruikt geen interne bron/u,
  );
  assert.doesNotMatch(
    addCoachContextUnavailableNotice("Algemene uitleg.", context.availability),
    /niet beschikbaar|opgehaald|ophalen/u,
  );
});

test("a broken JSON index is an honest retrieval error with safe diagnostics", async () => {
  const ownerId = `broken-owner-${randomUUID()}`;
  const tenantId = `broken-tenant-${randomUUID()}`;
  const ownerHash = createHash("sha256").update(ownerId).digest("hex").slice(0, 24);
  const tenantHash = createHash("sha256").update(tenantId).digest("hex").slice(0, 24);
  const filename = `ragDocuments-${ownerHash}.tenant-${tenantHash}.json`;
  const storageDirectory = path.join(testRoot, "storage", "realestateX");
  await mkdir(storageDirectory, { recursive: true });
  await writeFile(path.join(storageDirectory, filename), "{ invalid json", "utf8");

  const context = await retrieveCoachContext(() =>
    retrieveDocuments(ownerId, "vraag zonder inhoud in logs", tenantId),
  );
  const fields = coachContextLogFields(context, "json");
  const safeLog = JSON.stringify(fields);
  const userFacingNotice = addCoachContextUnavailableNotice(
    "Algemene uitleg.",
    context.availability,
  );

  assert.equal(context.availability, "unavailable");
  assert.equal(fields.stage, "index_read");
  assert.equal(fields.category, "storage_read_failed");
  assert.equal(fields.storage_locator, "tenant_aware_json_fallback");
  assert.equal(fields.source_count, 0);
  assert.equal(typeof fields.duration_ms, "number");
  assert.doesNotMatch(safeLog, /invalid json|vraag zonder inhoud/u);
  assert.match(userFacingNotice, /niet kunnen controleren/u);
  assert.match(userFacingNotice, /algemene, indicatieve informatie/u);
});
