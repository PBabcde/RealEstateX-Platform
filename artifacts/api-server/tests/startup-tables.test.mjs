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
