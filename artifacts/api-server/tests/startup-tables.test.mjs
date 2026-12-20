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
    "leads",
    "newsfeed_posts",
    "homepage_catch_of_the_day",
    "community_posts",
    "campaign_drafts",
    "business_settings",
  ]) {
    assert.ok(
      statements.some((statement) => statement.includes(`"${table}"`) && statement.includes("IF NOT EXISTS")),
      `missing idempotent table creation for ${table}`,
    );
  }
  const catchColumnStatements = pool.queries.filter((query) =>
    query.includes('ALTER TABLE "homepage_catch_of_the_day"') &&
    query.includes('ADD COLUMN IF NOT EXISTS "offering_type"'),
  );
  assert.equal(catchColumnStatements.length, 2);
  for (const column of [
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
  assert.ok(
    pool.queries.some((query) =>
      query.includes("homepage_catch_offering_type_check"),
    ),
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
