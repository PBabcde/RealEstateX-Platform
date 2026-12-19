import assert from "node:assert/strict";
import test from "node:test";
import {
  createDefaultGoldenProfile,
  GOLDEN_PROFILE_STORAGE_KEY,
  parseGoldenProfile,
  saveGoldenProfile,
  scoreGoldenMatch,
} from "../src/lib/catch-golden.ts";

test("default Golden profile names only the approved cities and approximate budget", () => {
  const profile = createDefaultGoldenProfile();
  assert.deepEqual(profile.preferredLocations, ["Gorinchem", "Alphen aan den Rijn"]);
  assert.equal(profile.maxBudget, 600000);
  assert.equal(profile.minAreaSqm, null);
  assert.equal(profile.minimumGrossYieldPercent, null);
  assert.equal(profile.timing, null);
});

test("known location, budget, transformation cues, and label produce transparent criteria", () => {
  const result = scoreGoldenMatch(createDefaultGoldenProfile(), {
    location: "Gorinchem",
    askingPrice: 590000,
    propertyType: "Groot pand voor transformatie",
    energyLabel: "G",
  });
  assert.equal(result.score, 100);
  assert.deepEqual(
    result.criteria.filter((item) => ["location", "budget", "strategy", "energy"].includes(item.key)).map((item) => item.status),
    ["match", "match", "match", "data_available"],
  );
});

test("unknown candidate facts never count as positive and are shown as unknown", () => {
  const profile = createDefaultGoldenProfile();
  profile.minimumGrossYieldPercent = 7.5;
  const result = scoreGoldenMatch(profile, { location: "Gorinchem" });
  assert.equal(result.criteria.find((item) => item.key === "budget")?.status, "unknown");
  assert.equal(result.criteria.find((item) => item.key === "gross-yield")?.status, "unknown");
  assert.equal(result.criteria.find((item) => item.key === "budget")?.points, 0);
  assert.equal(result.criteria.find((item) => item.key === "minimum-area")?.status, "not_configured");
  assert.ok((result.score ?? 100) < 100);
});

test("known mismatch scores zero for that configured criterion", () => {
  const profile = createDefaultGoldenProfile();
  const result = scoreGoldenMatch(profile, {
    location: "Utrecht",
    askingPrice: 700000,
    propertyType: "Appartement",
    energyLabel: "A",
  });
  assert.equal(result.criteria.find((item) => item.key === "location")?.status, "mismatch");
  assert.equal(result.criteria.find((item) => item.key === "budget")?.status, "mismatch");
  assert.equal(result.criteria.find((item) => item.key === "strategy")?.status, "unknown");
  assert.equal(result.criteria.find((item) => item.key === "budget")?.points, 0);
});

test("profile persistence requires explicit consent and malformed saved values are ignored", () => {
  let storedValue = null;
  const storage = {
    setItem: (key, value) => { assert.equal(key, GOLDEN_PROFILE_STORAGE_KEY); storedValue = value; },
  };
  const profile = createDefaultGoldenProfile();
  assert.equal(saveGoldenProfile(profile, false, storage), false);
  assert.equal(storedValue, null);
  assert.equal(saveGoldenProfile(profile, true, storage), true);
  assert.deepEqual(parseGoldenProfile(storedValue), profile);
  assert.equal(parseGoldenProfile("{broken"), null);
});
