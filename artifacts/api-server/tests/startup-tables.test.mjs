import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeStartupTables } from "@workspace/db";

function createFakePool({ failOn } = {}) {
  const queries = [];
  let released = false;
  return {
    queries,
    get released() {
      return released;
    },
    async connect() {
      return {
        async query(text) {
          queries.push(text);
          if (failOn && text.includes(failOn)) throw new Error("simulated database failure");
          return { rows: [] };
        },
        release() {
          released = true;
        },
      };
    },
  };
}

test("startup creates the application tables using repeatable DDL in one transaction", async () => {
  const pool = createFakePool();
  await initializeStartupTables(pool);
  await initializeStartupTables(pool);

  const statements = pool.queries.filter((query) => query.startsWith("CREATE TABLE"));
  for (const table of [
    "users",
    "properties",
    "trust_metadata",
    "module_data",
    "leads",
    "newsfeed_posts",
    "homepage_catch_of_the_day",
    "catch_scan_settings",
    "catch_scan_sources",
    "catch_scan_runs",
    "catch_scan_source_runs",
    "catch_scan_candidates",
    "community_posts",
    "campaign_drafts",
    "business_settings",
  ]) {
    assert.ok(
      statements.some((statement) => statement.includes(`"${table}"`) && statement.includes("IF NOT EXISTS")),
      `missing idempotent table creation for ${table}`,
    );
  }
  const moduleDataCreate = statements.filter((statement) =>
    statement.includes('"module_data"'),
  );
  assert.equal(moduleDataCreate.length, 2);
  for (const column of [
    "tenant_id",
    "module_name",
    "data_key",
    "data",
    "source_file",
    "updated_at",
  ]) {
    assert.ok(
      moduleDataCreate.every((statement) =>
        statement.includes(`"${column}"`),
      ),
      `missing module_data column ${column}`,
    );
  }
  assert.ok(
    pool.queries.some((query) =>
      query.includes('ADD COLUMN IF NOT EXISTS "tenant_id"'),
    ),
    "missing additive tenant column upgrade for legacy module_data",
  );
  for (const column of ["source_file", "updated_at"]) {
    assert.ok(
      pool.queries.some((query) =>
        query.includes(`ADD COLUMN IF NOT EXISTS "${column}"`),
      ),
      `missing additive module_data column upgrade for ${column}`,
    );
  }
  const primaryKeyMigration = pool.queries.find((query) =>
    query.includes("pg_get_constraintdef(oid)") &&
    query.includes("module_data"),
  );
  assert.ok(primaryKeyMigration, "missing tenant-scoped module_data primary key");
  assert.match(primaryKeyMigration, /pg_get_constraintdef\(oid\)/u);
  assert.match(primaryKeyMigration, /PRIMARY KEY \(module_name, data_key\)/u);
  assert.match(primaryKeyMigration, /PRIMARY KEY \(tenant_id, module_name, data_key\)/u);
  assert.match(primaryKeyMigration, /DROP CONSTRAINT "module_data_module_name_data_key_pk"/u);
  assert.doesNotMatch(primaryKeyMigration, /DROP TABLE|DELETE FROM|TRUNCATE/iu);
  assert.ok(
    pool.queries.some((query) =>
      query.includes('CREATE INDEX IF NOT EXISTS "module_data_tenant_updated_idx"'),
    ),
    "missing module_data tenant index",
  );
  assert.ok(
    pool.queries.some((query) =>
      query.includes('CREATE INDEX IF NOT EXISTS "trust_metadata_boundary_idx"') &&
      query.includes('"tenant_id", "source_boundary"'),
    ),
    "missing tenant-scoped trust metadata index required by document ingestion",
  );
  assert.ok(
    pool.queries.some((query) =>
      query.includes("trust_metadata_tenant_id_entity_type_entity_id_pk") &&
      query.includes("pg_get_constraintdef(oid)"),
    ),
    "missing tenant-scoped trust metadata primary key",
  );
  assert.ok(
    pool.queries.every((query) =>
      !/\b(?:DROP TABLE|DELETE FROM|TRUNCATE)\b/iu.test(query),
    ),
    "startup schema setup must not delete application data",
  );
  const catchColumnStatements = pool.queries.filter((query) =>
    query.includes('ALTER TABLE "homepage_catch_of_the_day"') &&
    query.includes('ADD COLUMN IF NOT EXISTS "offering_type"'),
  );
  assert.equal(catchColumnStatements.length, 2);
  for (const column of [
    "address",
    "search_ring",
    "ring3_region",
    "source_url",
    "transformation_potential",
    "observed_at",
    "remainder_use",
    "offering_type",
    "floor_area_sqm",
    "unit_count",
    "owner_use_area_sqm",
    "monthly_rent",
    "wws_points",
    "permit_status",
    "renovation_cost",
    "monument_status",
    "vacancy_status",
    "availability_timing",
    "source_label",
    "published_at",
    "feature_evidence",
  ]) {
    assert.ok(
      catchColumnStatements.every((statement) =>
        statement.includes(`ADD COLUMN IF NOT EXISTS "${column}"`),
      ),
      `missing repeatable Catch column ${column}`,
    );
  }
  assert.ok(
    pool.queries.some((query) =>
      query.includes("SET \"published_at\" = \"updated_at\""),
    ),
  );
  for (const table of [
    "catch_scan_settings",
    "catch_scan_sources",
    "catch_scan_runs",
    "catch_scan_source_runs",
    "catch_scan_candidates",
  ]) {
    assert.ok(
      statements.some((statement) => statement.includes(`"${table}"`) && statement.includes("IF NOT EXISTS")),
      `missing idempotent scanner table ${table}`,
    );
  }
  for (const column of ["name", "url", "source_type", "permission_status", "target_ids", "last_run_at", "last_result_count", "last_error_category"]) {
    assert.ok(
      pool.queries.some((query) => query.includes('ALTER TABLE "catch_scan_sources"') && query.includes(`ADD COLUMN IF NOT EXISTS "${column}"`)),
      `missing additive source-register column ${column}`,
    );
  }
  assert.ok(pool.queries.some((query) =>
    query.includes('ALTER TABLE "catch_scan_candidates"') &&
    query.includes('ADD COLUMN IF NOT EXISTS "feature_evidence"') &&
    query.includes('ADD COLUMN IF NOT EXISTS "intake_type"'),
  ));
  assert.ok(pool.queries.some((query) =>
    query.includes("catch_scan_candidates_intake_type_check") &&
    query.includes("'permitted_feed'"),
  ));
  assert.ok(pool.queries.some((query) => query.includes("'spain'") && query.includes("homepage_catch_ring3_region_check")));
  assert.ok(
    pool.queries.some((query) =>
      query.includes("homepage_catch_offering_type_check"),
    ),
  );
  for (const constraint of [
    "homepage_catch_search_ring_check",
    "homepage_catch_ring3_region_check",
    "homepage_catch_ring3_pair_check",
  ]) {
    assert.ok(
      pool.queries.some((query) => query.includes(constraint)),
      `missing idempotent Catch constraint ${constraint}`,
    );
  }
  assert.ok(
    pool.queries.some((query) =>
      query.includes('CREATE INDEX IF NOT EXISTS "homepage_catch_ring_active_updated_idx"'),
    ),
    "missing index for ring-filtered published Catch records",
  );
  assert.ok(
    pool.queries.some((query) =>
      query.includes("homepage_catch_timing_check"),
    ),
  );
  assert.equal(pool.queries.filter((query) => query === "BEGIN").length, 2);
  assert.equal(pool.queries.filter((query) => query === "COMMIT").length, 2);
  assert.equal(pool.queries.filter((query) => query === "ROLLBACK").length, 0);
  assert.ok(pool.queries.some((query) => query.includes('"email" DROP NOT NULL')));
  assert.ok(pool.queries.some((query) => query.includes('"target_type"')));
  assert.ok(pool.queries.some((query) => query.includes('"focus_circle"')));
  assert.ok(pool.queries.some((query) => query.includes('"summary"')));
  assert.ok(pool.queries.some((query) => query.includes('ALTER TABLE IF EXISTS "traffic_events"') && query.includes('"platform"')));
  assert.ok(pool.queries.some((query) => query.includes('CREATE TABLE IF NOT EXISTS "traffic_events"')));
  assert.ok(
    pool.queries.some((query) =>
      query.includes('ALTER TABLE "users"') &&
      query.includes('ADD COLUMN IF NOT EXISTS "tenant_id"'),
    ),
    "missing additive users tenant column upgrade",
  );
  assert.ok(
    pool.queries.some((query) =>
      query.includes("users_tenant_id_tenants_id_fk") &&
      query.includes("NOT VALID"),
    ),
    "missing non-destructive users-to-tenant compatibility constraint",
  );
  for (const column of [
    "property_id",
    "owner_id",
    "naam",
    "postcode",
    "plaats",
    "huurprijs",
    "marktwaarde",
    "adres",
    "type",
    "bouwjaar",
    "woonoppervlak",
    "perceel",
    "energielabel",
    "kenmerken",
    "created_at",
    "updated_at",
  ]) {
    assert.ok(
      pool.queries.some((query) =>
        query.includes('ALTER TABLE "properties"') &&
        query.includes(`ADD COLUMN IF NOT EXISTS "${column}"`),
      ),
      `missing additive properties column upgrade for ${column}`,
    );
  }
  for (const indexName of [
    "properties_adres_idx",
    "properties_owner_id_idx",
    "users_tenant_id_idx",
  ]) {
    assert.ok(
      pool.queries.some((query) =>
        query.includes(`CREATE INDEX IF NOT EXISTS "${indexName}"`),
      ),
      `missing repeatable lookup index ${indexName}`,
    );
  }
  assert.ok(
    pool.queries.some((query) =>
      query.includes("properties_property_id_unique_idx"),
    ),
    "missing unique property identifier constraint/index",
  );
  assert.ok(
    pool.queries.every((query) =>
      !/\b(?:DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE)\b/iu.test(query),
    ),
    "property and user startup setup must preserve existing data",
  );
  assert.equal(pool.released, true);
});

test("startup rolls back and releases the connection if schema initialization fails", async () => {
  const pool = createFakePool({ failOn: 'CREATE TABLE IF NOT EXISTS "newsfeed_posts" (' });
  await assert.rejects(initializeStartupTables(pool), /simulated database failure/u);
  assert.ok(pool.queries.includes("ROLLBACK"));
  assert.equal(pool.released, true);
});

test("startup skips database initialization when PostgreSQL is not configured", async () => {
  await assert.doesNotReject(initializeStartupTables(undefined));
});
