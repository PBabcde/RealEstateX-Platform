import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const testDatabaseUrl = process.env.RAG_STARTUP_TEST_DATABASE_URL;

test("startup upgrades legacy RAG storage idempotently and keeps tenant data isolated", {
  skip: !testDatabaseUrl,
}, async () => {
  const parsedUrl = new URL(testDatabaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname),
    "RAG startup integration tests require a loopback-only disposable PostgreSQL URL",
  );

  let databasePool;
  try {
    process.env.DATABASE_URL = testDatabaseUrl;
    const { initializeStartupTables, pool } = await import("@workspace/db");
    assert.ok(pool, "isolated PostgreSQL pool should be configured");
    databasePool = pool;

    await pool.query(`
      CREATE TABLE module_data (
        module_name text NOT NULL,
        data_key text NOT NULL,
        data jsonb NOT NULL,
        CONSTRAINT module_data_module_name_data_key_pk
          PRIMARY KEY (module_name, data_key)
      )
    `);
    await pool.query(
      `INSERT INTO module_data (module_name, data_key, data)
       VALUES ('RealEstateX', 'ragDocuments-legacy-owner', '{"version":1,"documents":{}}')`,
    );
    await pool.query(`
      CREATE TABLE trust_metadata (
        entity_type text NOT NULL,
        entity_id text NOT NULL,
        source_class text NOT NULL,
        source_boundary text NOT NULL,
        CONSTRAINT trust_metadata_entity_type_entity_id_pk
          PRIMARY KEY (entity_type, entity_id),
        CONSTRAINT trust_metadata_source_class_check
          CHECK (source_class IN ('CANONICAL', 'SHADOW', 'PAPER', 'LIVE'))
      )
    `);
    await pool.query(
      `CREATE INDEX trust_metadata_boundary_idx
       ON trust_metadata (source_boundary)`,
    );
    await pool.query(
      `INSERT INTO trust_metadata
         (entity_type, entity_id, source_class, source_boundary)
       VALUES ('module_data', 'legacy-row', 'CANONICAL', 'module:RealEstateX')`,
    );
    await pool.query(`
      CREATE TABLE IF NOT EXISTS homepage_catch_of_the_day (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        is_active boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await initializeStartupTables(pool);
    await initializeStartupTables(pool);

    const catchColumns = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = 'homepage_catch_of_the_day'`,
    );
    const catchColumnNames = new Set(catchColumns.rows.map((row) => row.column_name));
    for (const column of ["search_ring", "ring3_region", "source_url"]) {
      assert.ok(catchColumnNames.has(column), `startup must add ${column} to a legacy Catch table`);
    }
    const catchConstraints = await pool.query(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'homepage_catch_of_the_day'::regclass`,
    );
    for (const constraint of [
      "homepage_catch_search_ring_check",
      "homepage_catch_ring3_region_check",
      "homepage_catch_ring3_pair_check",
    ]) {
      assert.ok(catchConstraints.rows.some((row) => row.conname === constraint));
    }
    const catchIndex = await pool.query(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = current_schema()
         AND tablename = 'homepage_catch_of_the_day'`,
    );
    assert.ok(catchIndex.rows.some((row) => row.indexname === "homepage_catch_ring_active_updated_idx"));

    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'module_data'`,
    );
    assert.deepEqual(
      new Set(columns.rows.map((row) => row.column_name)),
      new Set([
        "tenant_id",
        "module_name",
        "data_key",
        "data",
        "source_file",
        "updated_at",
      ]),
    );

    const primaryKey = await pool.query(
      `SELECT pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
       WHERE conrelid = 'module_data'::regclass AND contype = 'p'`,
    );
    assert.deepEqual(primaryKey.rows.map((row) => row.definition), [
      "PRIMARY KEY (tenant_id, module_name, data_key)",
    ]);
    const indexes = await pool.query(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = current_schema() AND tablename = 'module_data'`,
    );
    assert.ok(
      indexes.rows.some((row) => row.indexname === "module_data_tenant_updated_idx"),
    );

    const legacyRow = await pool.query(
      `SELECT tenant_id, data->>'version' AS version,
              data->'documents' AS documents, source_file, updated_at
       FROM module_data WHERE data_key = 'ragDocuments-legacy-owner'`,
    );
    assert.equal(legacyRow.rowCount, 1);
    assert.equal(legacyRow.rows[0].tenant_id, "00000000-0000-0000-0000-000000000001");
    assert.equal(legacyRow.rows[0].version, "1");
    assert.deepEqual(legacyRow.rows[0].documents, {});
    assert.equal(legacyRow.rows[0].source_file, null);
    assert.ok(legacyRow.rows[0].updated_at);

    const legacyTrustRow = await pool.query(
      `SELECT tenant_id, source_reference, metadata
       FROM trust_metadata WHERE entity_id = 'legacy-row'`,
    );
    assert.equal(legacyTrustRow.rowCount, 1);
    assert.equal(legacyTrustRow.rows[0].tenant_id, "00000000-0000-0000-0000-000000000001");
    assert.equal(legacyTrustRow.rows[0].source_reference, null);
    assert.deepEqual(legacyTrustRow.rows[0].metadata, {});
    const trustIndex = await pool.query(
      `SELECT pg_get_indexdef(indexrelid) AS definition
       FROM pg_index
       WHERE indexrelid = 'trust_metadata_boundary_idx'::regclass`,
    );
    assert.match(trustIndex.rows[0].definition, /\(tenant_id, source_boundary\)/u);

    const tenantA = randomUUID();
    const tenantB = randomUUID();
    await pool.query(
      `INSERT INTO tenants (id, name, is_personal)
       VALUES ($1, 'RAG test A', true), ($2, 'RAG test B', true)`,
      [tenantA, tenantB],
    );

    const {
      citationsFor,
      ingestDocument,
      retrieveDocuments,
      retrieveDocumentsWithMetrics,
    } = await import(
      "../src/lib/rag-storage.ts"
    );
    const {
      coachContextLogFields,
      retrieveCoachContext,
    } = await import("../src/lib/coach-provider.ts");
    const ownerId = `shared-owner-${randomUUID()}`;
    const query = "gemeentelijke vergunningvoorwaarden woningsplitsing";
    await ingestDocument({
      ownerId,
      tenantId: tenantA,
      filename: "tenant-a.txt",
      content: "Tenant A: controleer de gemeentelijke vergunningvoorwaarden voor woningsplitsing.",
    });
    await ingestDocument({
      ownerId,
      tenantId: tenantB,
      filename: "tenant-b.txt",
      content: "Tenant B: controleer de gemeentelijke vergunningvoorwaarden voor woningsplitsing.",
    });

    const [passagesA, passagesB] = await Promise.all([
      retrieveDocuments(ownerId, query, tenantA),
      retrieveDocuments(ownerId, query, tenantB),
    ]);
    assert.deepEqual(passagesA.map(({ filename }) => filename), ["tenant-a.txt"]);
    assert.deepEqual(passagesB.map(({ filename }) => filename), ["tenant-b.txt"]);

    await pool.query("DROP TABLE module_data");
    const failedQueryContext = await retrieveCoachContext(() =>
      retrieveDocumentsWithMetrics(ownerId, query, tenantA),
    );
    const failedQueryFields = coachContextLogFields(
      failedQueryContext,
      "postgres",
      {
        tenantPresent: true,
        ownerPresent: true,
        databaseUrlConfigured: true,
      },
    );
    assert.equal(failedQueryContext.availability, "unavailable");
    assert.equal(failedQueryFields.stage, "index_read");
    assert.equal(failedQueryFields.category, "storage_read_failed");
    assert.equal(failedQueryFields.error_code, "42P01");
    assert.deepEqual(citationsFor(failedQueryContext.passages), []);

    await initializeStartupTables(pool);
    const recreatedEmptyContext = await retrieveCoachContext(() =>
      retrieveDocumentsWithMetrics(ownerId, query, tenantA),
    );
    assert.equal(recreatedEmptyContext.availability, "empty");
    assert.equal(recreatedEmptyContext.retrievalMetrics?.documentCount, 0);
    assert.deepEqual(citationsFor(recreatedEmptyContext.passages), []);
  } finally {
    if (databasePool) await databasePool.end();
    delete process.env.DATABASE_URL;
  }
});
