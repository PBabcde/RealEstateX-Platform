import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const disposableDatabaseUrl = process.env.CATCH_SCANNER_STARTUP_TEST_DATABASE_URL;

test("Catch scanner startup upgrades empty and partial schemas without losing rows", {
  skip: !disposableDatabaseUrl,
}, async () => {
  const parsedUrl = new URL(disposableDatabaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname),
    "Catch scanner startup integration tests require loopback-only disposable PostgreSQL",
  );

  process.env.DATABASE_URL = disposableDatabaseUrl;
  let pool;
  let legacyPool;
  let migrationPool;
  let legacySchemaName;
  let migrationSchemaName;
  try {
    const { initializeStartupTables, pool: databasePool } = await import("@workspace/db");
    const { seedOfficialPublicConnectorSources, PUBLIC_CONNECTOR_SOURCES } =
      await import("../src/lib/public-source-registry.ts");
    pool = databasePool;
    assert.ok(pool);

    const before = await pool.query(`
      SELECT to_regclass('public.catch_scan_sources') AS sources,
             to_regclass('public.catch_scan_candidates') AS candidates,
             to_regclass('public.homepage_catch_of_the_day') AS homepage_catch
    `);
    assert.deepEqual(before.rows[0], { sources: null, candidates: null, homepage_catch: null });
    await initializeStartupTables(pool);
    await initializeStartupTables(pool);
    const afterEmptyStartup = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM catch_scan_sources) AS sources,
        (SELECT count(*)::int FROM catch_scan_candidates) AS candidates,
        (SELECT count(*)::int FROM homepage_catch_of_the_day) AS catches,
        (SELECT count(*)::int FROM catch_connector_runs) AS connector_runs,
        (SELECT count(*)::int FROM catch_connector_source_runs) AS connector_source_runs
    `);
    assert.deepEqual(afterEmptyStartup.rows[0], {
      sources: 0,
      candidates: 0,
      catches: 0,
      connector_runs: 0,
      connector_source_runs: 0,
    });
    const seededPublicSources = await seedOfficialPublicConnectorSources(pool);
    const repeatedPublicSourceSeed = await seedOfficialPublicConnectorSources(pool);
    assert.deepEqual(seededPublicSources, { status: "seeded", inserted: 2 });
    assert.deepEqual(repeatedPublicSourceSeed, { status: "seeded", inserted: 0 });
    const publicSourceRows = await pool.query(`
      SELECT url, permission_status, source_type, connector_kind, license_terms_url
      FROM catch_scan_sources
      WHERE name IN ('Officiële bekendmakingen · Omgevingsvergunningen', 'RVO · openbare subsidieregelingen')
      ORDER BY url
    `);
    assert.equal(publicSourceRows.rowCount, PUBLIC_CONNECTOR_SOURCES.length);
    assert.ok(publicSourceRows.rows.every((row) =>
      row.permission_status === "open_public_data" &&
      row.source_type === "open_data" &&
      row.connector_kind === "json_api" &&
      row.license_terms_url,
    ));
    const autonomyColumns = await pool.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('catch_scan_sources', 'catch_scan_candidates')
        AND column_name IN (
          'permission_requested_at', 'license_terms_url', 'photo_rights_status',
          'score_cap', 'score_cap_reason', 'score_version', 'daily_selection_day_key', 'selection_why',
          'risk_notes', 'next_step', 'review_status', 'reviewed_at', 'reviewed_by'
        )
      ORDER BY table_name, column_name
    `);
    assert.equal(autonomyColumns.rowCount, 13);

    const sourceId = randomUUID();
    const candidateId = randomUUID();
    const sourceUrl = `https://source-${randomUUID()}.invalid/listing/1`;
    const evidence = {
      ring_region: {
        value: "Gorinchem",
        sourceUrl,
        citationExcerpt: "De openbare objectomschrijving vermeldt Gorinchem als plaats.",
      },
      floor_area: {
        value: "260 m²",
        sourceUrl,
        citationExcerpt: "De openbare objectomschrijving vermeldt 260 m² woonoppervlak.",
      },
      permit_renovation: {
        value: "Vergunningbereidheid is bevestigd",
        sourceUrl,
        citationExcerpt: "De bron noemt dat vergunningbereidheid voor verbouw aanwezig is.",
      },
    };
    await pool.query(`
      INSERT INTO catch_scan_sources
        (id, name, url, source_type, permission_status, target_ids)
      VALUES ($1, $2, $3, 'manual', 'owner_confirmed', ARRAY['ring1'])
    `, [sourceId, "Disposable test source", "https://source.invalid/listings"]);
    await pool.query(`
      INSERT INTO catch_scan_candidates
        (id, source_id, target_id, day_key, source_name, source_url, source_url_key,
         title, location, citation_excerpt, feature_evidence, status)
      VALUES ($1, $2, 'ring1', '2026-12-23', 'Disposable test source', $3, $3,
              'Disposable candidate', 'Gorinchem', 'De openbare objectomschrijving vermeldt Gorinchem als plaats.',
              $4::jsonb, 'concept')
    `, [candidateId, sourceId, sourceUrl, JSON.stringify(evidence)]);
    await pool.query(`
      INSERT INTO homepage_catch_of_the_day
        (title, address, summary, location, search_ring, ring3_region, feature_evidence,
         source_label, source_url, is_active)
      VALUES ('Disposable unpublished Catch', '', 'Alleen een databasefixture.', 'Gorinchem',
              'ring1', NULL, $1::jsonb, 'Disposable test source', $2, false)
    `, [JSON.stringify(evidence), sourceUrl]);

    await initializeStartupTables(pool);
    const preservedCandidate = await pool.query(`
       SELECT id, source_id, feature_evidence, status, intake_type, score_cap,
              score_cap_reason, score_version,
              review_status, daily_selection_day_key, selection_why, risk_notes, next_step
      FROM catch_scan_candidates WHERE id = $1
    `, [candidateId]);
    assert.equal(preservedCandidate.rowCount, 1);
    assert.deepEqual(preservedCandidate.rows[0].feature_evidence, evidence);
    assert.equal(preservedCandidate.rows[0].status, "concept");
    assert.equal(preservedCandidate.rows[0].intake_type, "scanner");
    assert.equal(preservedCandidate.rows[0].score_version, null);
    assert.equal(preservedCandidate.rows[0].score_cap, null);
    assert.equal(preservedCandidate.rows[0].score_cap_reason, null);
    assert.equal(preservedCandidate.rows[0].review_status, "not_selected");
    assert.equal(preservedCandidate.rows[0].daily_selection_day_key, null);
    assert.equal(preservedCandidate.rows[0].selection_why, null);
    assert.deepEqual(preservedCandidate.rows[0].risk_notes, []);
    assert.equal(preservedCandidate.rows[0].next_step, null);
    const preservedCatch = await pool.query(`
      SELECT feature_evidence, is_active
      FROM homepage_catch_of_the_day
      WHERE title = 'Disposable unpublished Catch'
    `);
    assert.equal(preservedCatch.rowCount, 1);
    assert.deepEqual(preservedCatch.rows[0].feature_evidence, evidence);
    assert.equal(preservedCatch.rows[0].is_active, false);

    legacySchemaName = `scanner_legacy_${randomUUID().replaceAll("-", "")}`;
    await pool.query(`CREATE SCHEMA "${legacySchemaName}"`);
    const PoolConstructor = pool.constructor;
    legacyPool = new PoolConstructor({
      connectionString: disposableDatabaseUrl,
      options: `-c search_path=${legacySchemaName}`,
    });
    const legacySourceId = randomUUID();
    const legacyCandidateId = randomUUID();
    await legacyPool.query(`
      CREATE TABLE catch_scan_sources (
        id uuid PRIMARY KEY,
        name varchar(160) NOT NULL,
        url text NOT NULL
      )
    `);
    await legacyPool.query(`
      INSERT INTO catch_scan_sources (id, name, url)
      VALUES ($1, 'Legacy source row', 'https://legacy.invalid/catalog')
    `, [legacySourceId]);
    await legacyPool.query(`
      CREATE TABLE catch_scan_candidates (
        id uuid PRIMARY KEY,
        source_id uuid,
        source_url text NOT NULL,
        source_url_key text NOT NULL,
        title varchar(180) NOT NULL
      )
    `);
    await legacyPool.query(`
      INSERT INTO catch_scan_candidates (id, source_id, source_url, source_url_key, title)
      VALUES ($1, $2, 'https://legacy.invalid/property/1', 'https://legacy.invalid/property/1', 'Legacy candidate row')
    `, [legacyCandidateId, legacySourceId]);
    await initializeStartupTables(legacyPool);
    await initializeStartupTables(legacyPool);
    const legacySeed = await seedOfficialPublicConnectorSources(legacyPool);
    const legacySeedRepeat = await seedOfficialPublicConnectorSources(legacyPool);
    assert.deepEqual(legacySeed, { status: "seeded", inserted: 2 });
    assert.deepEqual(legacySeedRepeat, { status: "seeded", inserted: 0 });
    const legacySource = await legacyPool.query(`
        SELECT id, name, url, source_type, connector_kind, credential_env_name,
               permission_evidence_url, permission_status, permission_requested_at,
               license_terms_url, photo_rights_status, target_ids,
              last_run_status, tenant_id
      FROM catch_scan_sources WHERE id = $1
    `, [legacySourceId]);
    assert.equal(legacySource.rowCount, 1);
    assert.equal(legacySource.rows[0].id, legacySourceId);
    assert.equal(legacySource.rows[0].name, "Legacy source row");
    assert.equal(legacySource.rows[0].url, "https://legacy.invalid/catalog");
    assert.equal(legacySource.rows[0].source_type, "manual");
    assert.equal(legacySource.rows[0].connector_kind, "manual");
    assert.equal(legacySource.rows[0].credential_env_name, null);
    assert.equal(legacySource.rows[0].permission_evidence_url, null);
    assert.equal(legacySource.rows[0].permission_status, "needs_permission");
    assert.equal(legacySource.rows[0].permission_requested_at, null);
    assert.equal(legacySource.rows[0].license_terms_url, null);
    assert.equal(legacySource.rows[0].photo_rights_status, "unknown");
    assert.deepEqual(legacySource.rows[0].target_ids, []);
    assert.equal(legacySource.rows[0].last_run_status, null);
    const legacyCandidate = await legacyPool.query(`
       SELECT id, source_id, source_url, title, status, feature_evidence,
              connector_run_id, score_cap, score_cap_reason, score_version, review_status, daily_selection_day_key,
              selection_why, risk_notes, next_step,
              enrichment_evidence, external_id, intake_type
      FROM catch_scan_candidates WHERE id = $1
    `, [legacyCandidateId]);
    assert.equal(legacyCandidate.rowCount, 1);
    assert.equal(legacyCandidate.rows[0].id, legacyCandidateId);
    assert.equal(legacyCandidate.rows[0].source_id, legacySourceId);
    assert.equal(legacyCandidate.rows[0].source_url, "https://legacy.invalid/property/1");
    assert.equal(legacyCandidate.rows[0].title, "Legacy candidate row");
    assert.equal(legacyCandidate.rows[0].status, "concept");
    assert.deepEqual(legacyCandidate.rows[0].feature_evidence, {});
    assert.equal(legacyCandidate.rows[0].connector_run_id, null);
    assert.deepEqual(legacyCandidate.rows[0].enrichment_evidence, {});
    assert.equal(legacyCandidate.rows[0].external_id, null);
    assert.equal(legacyCandidate.rows[0].intake_type, "scanner");
    assert.equal(legacyCandidate.rows[0].score_version, null);
    assert.equal(legacyCandidate.rows[0].score_cap, null);
    assert.equal(legacyCandidate.rows[0].score_cap_reason, null);
    assert.equal(legacyCandidate.rows[0].review_status, "not_selected");
    assert.equal(legacyCandidate.rows[0].daily_selection_day_key, null);
    assert.equal(legacyCandidate.rows[0].selection_why, null);
    assert.deepEqual(legacyCandidate.rows[0].risk_notes, []);
    assert.equal(legacyCandidate.rows[0].next_step, null);
    const legacyIndex = await legacyPool.query(`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = current_schema() AND tablename = 'catch_scan_sources'
    `);
    assert.ok(legacyIndex.rows.some((row) => row.indexname === "catch_scan_sources_tenant_url_key"));

    migrationSchemaName = `scanner_migration_${randomUUID().replaceAll("-", "")}`;
    await pool.query(`CREATE SCHEMA "${migrationSchemaName}"`);
    migrationPool = new PoolConstructor({
      connectionString: disposableDatabaseUrl,
      options: `-c search_path=${migrationSchemaName}`,
    });
    await migrationPool.query(`
      CREATE TABLE catch_scan_sources (
        permission_status text NOT NULL,
        CONSTRAINT catch_scan_sources_permission_check
          CHECK (permission_status IN ('needs_permission', 'permission_requested', 'owner_confirmed', 'revoked'))
      )
    `);
    await migrationPool.query(`
      INSERT INTO catch_scan_sources (permission_status) VALUES ('owner_confirmed')
    `);
    const forwardMigration = await readFile(
      new URL("../../../lib/db/drizzle/0024_official_public_source_permission.sql", import.meta.url),
      "utf8",
    );
    await migrationPool.query(forwardMigration);
    await migrationPool.query(forwardMigration);
    const migratedLegacyRow = await migrationPool.query(`
      SELECT permission_status FROM catch_scan_sources
    `);
    assert.deepEqual(migratedLegacyRow.rows, [{ permission_status: "owner_confirmed" }]);
    const migratedConstraint = await migrationPool.query(`
      SELECT pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conname = 'catch_scan_sources_permission_check'
        AND connamespace = current_schema()::regnamespace
    `);
    assert.equal(migratedConstraint.rowCount, 1);
    assert.match(migratedConstraint.rows[0].definition, /open_public_data/u);
  } finally {
    if (migrationPool) await migrationPool.end();
    if (legacyPool) await legacyPool.end();
    if (migrationSchemaName && pool) {
      await pool.query(`DROP SCHEMA IF EXISTS "${migrationSchemaName}" CASCADE`);
    }
    if (legacySchemaName && pool) {
      await pool.query(`DROP SCHEMA IF EXISTS "${legacySchemaName}" CASCADE`);
    }
    if (pool) await pool.end();
  }
});
