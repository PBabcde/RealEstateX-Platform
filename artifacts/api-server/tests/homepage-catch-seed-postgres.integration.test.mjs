import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { test } from "node:test";

const disposableUrl = process.env.FIRST_CATCH_SEED_TEST_DATABASE_URL;

test("approved first Catch seed is idempotent, source-backed, public, and preserves legacy rows", {
  skip: !disposableUrl,
}, async () => {
  const parsedUrl = new URL(disposableUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname),
    "first Catch seed integration requires loopback-only disposable PostgreSQL",
  );

  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = disposableUrl;
  let pool;
  let legacyPool;
  let legacySchema;
  let server;
  try {
    const [
      { initializeStartupTables, pool: databasePool },
      { seedApprovedLangendijkFirstCatch, seedBoerenstraat24Draft, BOERENSTRAAT_24_CONCEPT_ID },
      { default: homepageRouter },
    ] =
      await Promise.all([
        import("@workspace/db"),
        import("../src/lib/homepage-catch-seed.ts"),
        import("../src/routes/homepage.ts"),
      ]);
    pool = databasePool;
    assert.ok(pool);

    const before = await pool.query(
      "SELECT to_regclass('public.homepage_catch_of_the_day') AS catches, to_regclass('public.catch_scan_sources') AS sources",
    );
    assert.deepEqual(before.rows[0], { catches: null, sources: null });

    await initializeStartupTables(pool);
    const empty = await pool.query("SELECT count(*)::int AS count FROM homepage_catch_of_the_day");
    assert.equal(empty.rows[0]?.count, 0);
    assert.equal(await seedApprovedLangendijkFirstCatch(pool), "created");
    assert.equal(await seedApprovedLangendijkFirstCatch(pool), "already-exists");
    assert.equal(await seedBoerenstraat24Draft(pool), "created");
    assert.equal(await seedBoerenstraat24Draft(pool), "already-exists");

    const seeded = await pool.query(
      `SELECT id, title, address, summary, location, search_ring, property_type,
              asking_price::int AS asking_price, energy_label, offering_type,
              floor_area_sqm::int AS floor_area_sqm, monthly_rent, wws_points,
              permit_status, renovation_cost, source_label, source_url, detail_url,
              is_active, published_at, feature_evidence
       FROM homepage_catch_of_the_day
       WHERE source_url = $1`,
      ["https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/"],
    );
    assert.equal(seeded.rowCount, 1);
    const item = seeded.rows[0];
    assert.equal(item.title, "Langendijk 15, Gorinchem");
    assert.equal(item.address, "Langendijk 15");
    assert.equal(item.location, "Gorinchem");
    assert.equal(item.search_ring, "ring1");
    assert.equal(item.property_type, "Woon-/winkelpand");
    assert.equal(item.asking_price, 525000);
    assert.equal(item.energy_label, "F");
    assert.equal(item.offering_type, "koop");
    assert.equal(item.floor_area_sqm, 147);
    assert.equal(item.monthly_rent, null);
    assert.equal(item.wws_points, null);
    assert.equal(item.permit_status, null);
    assert.equal(item.renovation_cost, null);
    assert.equal(item.source_label, "Funda · handmatig door Eli aangeleverd; pagina niet opgehaald");
    assert.equal(item.detail_url, item.source_url);
    assert.equal(item.is_active, true);
    assert.ok(item.published_at);
    assert.match(item.summary, /BAG\/PDOK: 133 m² met woonfunctie en winkelfunctie/u);
    assert.match(item.summary, /WOZ €473\.000 per 1 januari 2025/u);
    assert.match(item.summary, /Geen top-Catch-claim/u);
    assert.match(item.feature_evidence.floor_area.value, /BAG: 133 m².*listing: 147 m²/u);
    assert.match(item.feature_evidence.build_year.value, /1915/u);

    const conceptResult = await pool.query(
      `SELECT id, title, address, summary, location, asking_price::int AS asking_price,
              floor_area_sqm::int AS floor_area_sqm, source_label, source_url, detail_url,
              is_active, published_at, feature_evidence
       FROM homepage_catch_of_the_day
       WHERE id = $1`,
      [BOERENSTRAAT_24_CONCEPT_ID],
    );
    assert.equal(conceptResult.rowCount, 1);
    const concept = conceptResult.rows[0];
    assert.equal(concept.title, "Boerenstraat 24, Gorinchem");
    assert.equal(concept.address, "Boerenstraat 24");
    assert.equal(concept.location, "Gorinchem");
    assert.equal(concept.asking_price, 650000);
    assert.equal(concept.floor_area_sqm, 290);
    assert.equal(concept.source_label, "Pararius · door Eli opgegeven; bron-URL ontbreekt");
    assert.equal(concept.source_url, null);
    assert.equal(concept.detail_url, null);
    assert.equal(concept.is_active, false);
    assert.equal(concept.published_at, null);
    assert.match(concept.summary, /Score 55\/100 zoals door Eli opgegeven/u);
    assert.match(concept.summary, /geen foto of bevestiging van fotorechten/u);
    assert.equal(concept.feature_evidence.parking.value, "Onbekend");
    assert.equal(concept.feature_evidence.energy_label.value, "Onbekend");
    assert.equal(concept.feature_evidence.split_and_permit.value, "Onbekend");
    assert.equal(concept.feature_evidence.eli_score.value, "55/100 (door Eli opgegeven; niet opnieuw berekend)");

    const source = await pool.query(
      `SELECT name, source_type, permission_status, target_ids
       FROM catch_scan_sources
       WHERE url = $1 AND tenant_id = '00000000-0000-0000-0000-000000000001'`,
      ["https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/"],
    );
    assert.equal(source.rowCount, 1);
    assert.equal(source.rows[0]?.source_type, "manual");
    assert.equal(source.rows[0]?.permission_status, "owner_confirmed");
    assert.deepEqual(source.rows[0]?.target_ids, ["ring1"]);

    const app = express();
    app.use("/api", homepageRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
    const catchesResponse = await fetch(`${baseUrl}/homepage/catches`);
    assert.equal(catchesResponse.status, 200);
    const catches = await catchesResponse.json();
    assert.equal(catches.length, 1);
    assert.equal(catches[0].id, item.id);
    assert.equal(catches[0].sourceUrl, item.source_url);
    assert.equal(catches[0].isActive, true);
    assert.equal(catches.some((catchItem) => catchItem.id === BOERENSTRAAT_24_CONCEPT_ID), false);

    const dailyResponse = await fetch(`${baseUrl}/homepage/catch-of-the-day`);
    assert.equal(dailyResponse.status, 200);
    const daily = await dailyResponse.json();
    assert.equal(daily.id, item.id);
    assert.equal(daily.sourceUrl, item.source_url);

    const unrelatedSourceUrl = `https://legacy-${randomUUID()}.invalid/catalog`;
    const unrelatedSourceId = randomUUID();
    const unrelatedCatchId = randomUUID();
    await pool.query(
      `INSERT INTO catch_scan_sources (id, name, url, source_type, permission_status)
       VALUES ($1, 'Existing unrelated source', $2, 'manual', 'needs_permission')`,
      [unrelatedSourceId, unrelatedSourceUrl],
    );
    await pool.query(
      `INSERT INTO homepage_catch_of_the_day
         (id, title, address, summary, location, source_label, source_url, is_active)
       VALUES ($1, 'Existing private draft', 'Other address', 'Unchanged draft.', 'Gorinchem',
               'Existing source', $2, false)`,
      [unrelatedCatchId, unrelatedSourceUrl],
    );
    await initializeStartupTables(pool);
    assert.equal(await seedApprovedLangendijkFirstCatch(pool), "already-exists");
    const preservedDraft = await pool.query(
      "SELECT title, summary, is_active FROM homepage_catch_of_the_day WHERE id = $1",
      [unrelatedCatchId],
    );
    assert.deepEqual(preservedDraft.rows[0], {
      title: "Existing private draft",
      summary: "Unchanged draft.",
      is_active: false,
    });
    const repeatedSeedCount = await pool.query(
      `SELECT count(*)::int AS count FROM homepage_catch_of_the_day
       WHERE source_url = $1`,
      ["https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/"],
    );
    assert.equal(repeatedSeedCount.rows[0]?.count, 1);
    const repeatedConceptCount = await pool.query(
      `SELECT count(*)::int AS count FROM homepage_catch_of_the_day
       WHERE lower(btrim(address)) = 'boerenstraat 24'
         AND lower(btrim(location)) = 'gorinchem'`,
    );
    assert.equal(repeatedConceptCount.rows[0]?.count, 1);

    legacySchema = `first_catch_legacy_${randomUUID().replaceAll("-", "")}`;
    await pool.query(`CREATE SCHEMA "${legacySchema}"`);
    const PoolConstructor = pool.constructor;
    legacyPool = new PoolConstructor({
      connectionString: disposableUrl,
      options: `-c search_path=${legacySchema}`,
    });
    const legacySourceId = randomUUID();
    const legacyCatchId = randomUUID();
    await legacyPool.query(`
      CREATE TABLE catch_scan_sources (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(160) NOT NULL,
        url text NOT NULL
      )
    `);
    await legacyPool.query(
      "INSERT INTO catch_scan_sources (id, name, url) VALUES ($1, 'Legacy source', 'https://legacy.invalid/catalog')",
      [legacySourceId],
    );
    await legacyPool.query(`
      CREATE TABLE homepage_catch_of_the_day (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        title varchar(180) NOT NULL,
        summary varchar(1200) NOT NULL,
        location varchar(160) NOT NULL,
        property_type varchar(100),
        asking_price numeric(15, 2),
        gross_yield_percent numeric(6, 2),
        energy_label varchar(10),
        detail_url text,
        is_active boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        created_by text
      )
    `);
    await legacyPool.query(
      `INSERT INTO homepage_catch_of_the_day
         (id, title, summary, location, property_type, asking_price, energy_label, detail_url, is_active)
       VALUES ($1, 'Legacy private draft', 'Bestaande data behouden.', 'Gorinchem',
               'Woonhuis', 250000, 'D', 'https://legacy.invalid/draft', false)`,
      [legacyCatchId],
    );

    await initializeStartupTables(legacyPool);
    assert.equal(await seedApprovedLangendijkFirstCatch(legacyPool), "created");
    await initializeStartupTables(legacyPool);
    assert.equal(await seedApprovedLangendijkFirstCatch(legacyPool), "already-exists");
    const preservedLegacy = await legacyPool.query(
      "SELECT title, summary, is_active FROM homepage_catch_of_the_day WHERE id = $1",
      [legacyCatchId],
    );
    assert.deepEqual(preservedLegacy.rows[0], {
      title: "Legacy private draft",
      summary: "Bestaande data behouden.",
      is_active: false,
    });
    const legacySeedCount = await legacyPool.query(
      `SELECT count(*)::int AS count FROM homepage_catch_of_the_day
       WHERE source_url = $1`,
      ["https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/"],
    );
    assert.equal(legacySeedCount.rows[0]?.count, 1);
    const preservedLegacySource = await legacyPool.query(
      "SELECT id, name, url FROM catch_scan_sources WHERE id = $1",
      [legacySourceId],
    );
    assert.deepEqual(preservedLegacySource.rows[0], {
      id: legacySourceId,
      name: "Legacy source",
      url: "https://legacy.invalid/catalog",
    });
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (legacyPool) await legacyPool.end();
    if (legacySchema && pool) {
      await pool.query(`DROP SCHEMA IF EXISTS "${legacySchema}" CASCADE`);
    }
    if (pool) await pool.end();
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  }
});
