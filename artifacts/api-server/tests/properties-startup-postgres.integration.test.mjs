import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const disposableDatabaseUrl = process.env.PROPERTIES_STARTUP_TEST_DATABASE_URL;

test("startup initializes and preserves the property and owner schema in disposable PostgreSQL", {
  skip: !disposableDatabaseUrl,
}, async () => {
  const parsedUrl = new URL(disposableDatabaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname),
    "property startup integration tests require a loopback-only disposable PostgreSQL URL",
  );

  process.env.DATABASE_URL = disposableDatabaseUrl;
  let pool;
  let legacyPool;
  let legacySchemaName;
  let server;

  try {
    const { DEFAULT_TENANT_ID, initializeStartupTables, pool: databasePool, db } =
      await import("@workspace/db");
    pool = databasePool;
    const { propertiesTable, usersTable } = await import("@workspace/db/schema");
    const { loadPropertiesForTenant } = await import(
      "../src/lib/realestatex-storage.ts"
    );
    const { buildDashboardSummary } = await import(
      "../src/lib/realestatex-modules.ts"
    );
    const { default: express } = await import("express");
    const { default: realestatexRouter } = await import(
      "../src/routes/realestatex.ts"
    );
    assert.ok(pool);
    assert.ok(db);

    const existingSchema = await pool.query(
      `SELECT to_regclass('public.properties') AS properties,
              to_regclass('public.users') AS users,
              to_regclass('public.tenants') AS tenants`,
    );
    assert.deepEqual(existingSchema.rows[0], {
      properties: null,
      users: null,
      tenants: null,
    }, "test database must be disposable and initially empty");
    await initializeStartupTables(pool);
    await initializeStartupTables(pool);

    assert.deepEqual(
      await loadPropertiesForTenant(DEFAULT_TENANT_ID),
      {},
      "a successful empty properties table must return an empty list",
    );
    assert.deepEqual(buildDashboardSummary([]).propertyCount, 0);

    const ownerId = `schema-test-owner-${randomUUID()}`;
    const propertyId = `schema-test-property-${randomUUID()}`;
    await db.insert(usersTable).values({
      id: ownerId,
      role: "owner",
      tenantId: DEFAULT_TENANT_ID,
    });

    const app = express();
    app.use((req, _res, next) => {
      req.dbUser = {
        id: ownerId,
        email: null,
        firstName: null,
        lastName: null,
        profileImageUrl: null,
        role: "owner",
        tenantId: DEFAULT_TENANT_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      next();
    });
    app.use("/api", realestatexRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const apiBase = `http://127.0.0.1:${server.address().port}/api`;
    const emptyListResponse = await fetch(`${apiBase}/properties`);
    assert.equal(emptyListResponse.status, 200);
    assert.deepEqual(await emptyListResponse.json(), []);
    const emptyOverviewResponse = await fetch(`${apiBase}/dashboard/summary`);
    assert.equal(emptyOverviewResponse.status, 200);
    assert.equal((await emptyOverviewResponse.json()).propertyCount, 0);

    await db.insert(propertiesTable).values({
      propertyId,
      ownerId,
      adres: "Schema-teststraat 1",
      type: "Testwoning",
      bouwjaar: 2000,
      woonoppervlak: 74,
      energielabel: "Onbekend",
    });

    const firstLoad = await loadPropertiesForTenant(DEFAULT_TENANT_ID);
    assert.equal(Object.keys(firstLoad).length, 1);
    assert.equal(firstLoad[propertyId]?.adres, "Schema-teststraat 1");
    assert.equal(buildDashboardSummary(Object.values(firstLoad)).propertyCount, 1);
    assert.equal(buildDashboardSummary(Object.values(firstLoad)).totalArea, 74);
    const populatedListResponse = await fetch(`${apiBase}/properties`);
    assert.equal(populatedListResponse.status, 200);
    const listedProperties = await populatedListResponse.json();
    assert.equal(listedProperties.length, 1);
    assert.equal(listedProperties[0].propertyId, propertyId);
    const populatedOverviewResponse = await fetch(`${apiBase}/dashboard/summary`);
    assert.equal(populatedOverviewResponse.status, 200);
    const populatedOverview = await populatedOverviewResponse.json();
    assert.equal(populatedOverview.propertyCount, 1);
    assert.equal(populatedOverview.totalArea, 74);

    await initializeStartupTables(pool);
    const repeatedLoad = await loadPropertiesForTenant(DEFAULT_TENANT_ID);
    assert.deepEqual(repeatedLoad, firstLoad, "repeat startup must preserve existing property rows");
    const repeatedUser = await db
      .select({ id: usersTable.id, tenantId: usersTable.tenantId })
      .from(usersTable);
    assert.ok(repeatedUser.some((user) => user.id === ownerId));

    legacySchemaName = `property_legacy_test_${randomUUID().replaceAll("-", "")}`;
    await pool.query(`CREATE SCHEMA "${legacySchemaName}"`);
    const PoolConstructor = pool.constructor;
    legacyPool = new PoolConstructor({
      connectionString: disposableDatabaseUrl,
      options: `-c search_path=${legacySchemaName}`,
    });
    await legacyPool.query(`
      CREATE TABLE users (
        id varchar PRIMARY KEY,
        email varchar
      );
      CREATE TABLE properties (
        property_id text PRIMARY KEY,
        owner_id text NOT NULL,
        adres text NOT NULL
      );
      INSERT INTO users (id, email) VALUES ('legacy-schema-owner', 'legacy@example.test');
      INSERT INTO properties (property_id, owner_id, adres)
      VALUES ('legacy-schema-property', 'legacy-schema-owner', 'Bestaand adres 2');
    `);
    await initializeStartupTables(legacyPool);
    await initializeStartupTables(legacyPool);

    const legacyProperty = await legacyPool.query(
      `SELECT property_id, owner_id, adres, type, bouwjaar, woonoppervlak, energielabel
       FROM properties WHERE property_id = 'legacy-schema-property'`,
    );
    assert.equal(legacyProperty.rowCount, 1);
    assert.deepEqual(legacyProperty.rows[0], {
      property_id: "legacy-schema-property",
      owner_id: "legacy-schema-owner",
      adres: "Bestaand adres 2",
      type: "Onbekend",
      bouwjaar: 0,
      woonoppervlak: 0,
      energielabel: "Onbekend",
    });
    const legacyOwner = await legacyPool.query(
      `SELECT id, tenant_id, role FROM users WHERE id = 'legacy-schema-owner'`,
    );
    assert.equal(legacyOwner.rowCount, 1);
    assert.equal(legacyOwner.rows[0].tenant_id, DEFAULT_TENANT_ID);
    assert.equal(legacyOwner.rows[0].role, "owner");

    const propertyIndexes = await pool.query(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = current_schema() AND tablename = 'properties'`,
    );
    for (const indexName of [
      "properties_property_id_unique_idx",
      "properties_adres_idx",
      "properties_owner_id_idx",
    ]) {
      assert.ok(
        propertyIndexes.rows.some((row) => row.indexname === indexName) ||
          indexName === "properties_property_id_unique_idx" &&
            propertyIndexes.rows.some((row) => row.indexname === "properties_pkey"),
        `missing property lookup index ${indexName}`,
      );
    }

  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (legacyPool) await legacyPool.end();
    if (legacySchemaName && pool) {
      await pool.query(`DROP SCHEMA IF EXISTS "${legacySchemaName}" CASCADE`);
    }
    if (pool) await pool.end();
  }
});
