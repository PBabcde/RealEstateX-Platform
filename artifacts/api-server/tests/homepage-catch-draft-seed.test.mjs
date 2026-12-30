import assert from "node:assert/strict";
import { test } from "node:test";

test("Boerenstraat seed creates one inactive concept and leaves repeats untouched", async () => {
  const { BOERENSTRAAT_24_CONCEPT_ID, seedBoerenstraat24Draft } = await import(
    "../src/lib/homepage-catch-seed.ts"
  );
  let inserted = false;
  const inserts = [];
  const databasePool = {
    async connect() {
      return {
        async query(statement, values = []) {
          if (statement.includes("SELECT id") && statement.includes("homepage_catch_of_the_day")) {
            return inserted
              ? { rows: [{ id: BOERENSTRAAT_24_CONCEPT_ID }], rowCount: 1 }
              : { rows: [], rowCount: 0 };
          }
          if (statement.includes("INSERT INTO homepage_catch_of_the_day")) {
            inserts.push({ statement, values });
            inserted = true;
            return { rows: [], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
  };

  assert.equal(await seedBoerenstraat24Draft(databasePool), "created");
  assert.equal(await seedBoerenstraat24Draft(databasePool), "already-exists");
  assert.equal(inserts.length, 1);

  const { statement, values } = inserts[0];
  assert.match(statement, /false, NULL/u);
  assert.equal(values[0], BOERENSTRAAT_24_CONCEPT_ID);
  assert.equal(values[1], "Boerenstraat 24, Gorinchem");
  assert.equal(values[2], "Boerenstraat 24");
  assert.equal(values[4], "Gorinchem");
  assert.equal(values[7], 650000);
  assert.equal(values[8], 290);
  assert.equal(values[9], "Pararius · door Eli opgegeven; bron-URL ontbreekt");

  const evidence = JSON.parse(values[5]);
  assert.equal(evidence.eli_score.value, "55/100 (door Eli opgegeven; niet opnieuw berekend)");
  assert.equal(evidence.parking.value, "Onbekend");
  assert.equal(evidence.energy_label.value, "Onbekend");
  assert.equal(evidence.split_and_permit.value, "Onbekend");
  assert.equal(evidence.photo_rights.value, "Geen foto; fotorechten onbekend");
  assert.equal(evidence.source_observation.sourceUrl, null);
});
