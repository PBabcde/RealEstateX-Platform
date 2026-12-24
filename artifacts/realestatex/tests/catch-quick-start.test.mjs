import assert from "node:assert/strict";
import test from "node:test";
import {
  createPrivateQuickCatchResult,
  clearPrivateQuickCatchResult,
  QUICK_CATCH_STORAGE_KEY,
  readPrivateQuickCatchResult,
  savePrivateQuickCatchResult,
  validateQuickCatchInput,
} from "../src/lib/catch-quick-start.ts";
import {
  createDefaultGoldenProfile,
} from "../src/lib/catch-golden.ts";

const langendijkFixture = {
  input: "Langendijk 15, Gorinchem",
  expected: {
    askingPrice: 525000,
    floorAreaSqm: 147,
    energyLabel: "F",
    buildYear: 1915,
    wozValue: 473000,
    wozDate: "2025-01-01",
    sourceUrl: "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/",
  },
};

test("quick input accepts an address, idea, or clean HTTPS link and does not fetch it", () => {
  assert.deepEqual(validateQuickCatchInput("Langendijk 15, Gorinchem"), {
    ok: true,
    input: { value: "Langendijk 15, Gorinchem", kind: "address_or_idea", sourceUrl: null },
  });
  assert.deepEqual(validateQuickCatchInput("Splits een groot pand"), {
    ok: true,
    input: { value: "Splits een groot pand", kind: "address_or_idea", sourceUrl: null },
  });
  assert.equal(validateQuickCatchInput("https://example.org/property").ok, true);
  assert.equal(validateQuickCatchInput("http://example.org/property").ok, false);
  assert.equal(validateQuickCatchInput("https://user:pass@example.org/property").ok, false);
  assert.equal(validateQuickCatchInput("https://example.org/property?token=hidden").ok, false);
  assert.equal(validateQuickCatchInput(" ").ok, false);
});

test("Langendijk fixture stays unknown without a matching published source-backed Catch", () => {
  const result = createPrivateQuickCatchResult(
    langendijkFixture.input,
    [],
    createDefaultGoldenProfile(),
    "2026-12-24T12:00:00.000Z",
  );
  assert.ok(result);
  assert.equal(result.match, null);
  assert.equal(result.sourceUrl, null);
  assert.match(result.scoreExplanation, /alle kenmerken blijven onbekend/u);
  assert.doesNotMatch(JSON.stringify(result), /525000|147|1915|473000|label.*F/iu);
});

test("only an exact active published item with a matching source can enrich a private result", () => {
  const published = [{
    id: "published-1",
    title: "Geciteerde Catch",
    isActive: true,
    address: "Langendijk 15, Gorinchem",
    location: "Gorinchem",
    sourceLabel: "Geverifieerde openbare bron",
    sourceUrl: langendijkFixture.expected.sourceUrl,
    askingPrice: langendijkFixture.expected.askingPrice,
    searchRing: "ring1",
    featureEvidence: {
      ring_region: {
        value: "Gorinchem",
        sourceUrl: langendijkFixture.expected.sourceUrl,
        citationExcerpt: "De bron noemt Gorinchem als plaats van het aangeboden object.",
      },
      asking_price: {
        value: "€ 525.000",
        sourceUrl: langendijkFixture.expected.sourceUrl,
        citationExcerpt: "De bron vermeldt een vraagprijs van € 525.000.",
      },
      energy_label: {
        value: "A",
        sourceUrl: langendijkFixture.expected.sourceUrl,
        citationExcerpt: "Het energielabel dat in de bron wordt vermeld is A.",
      },
      floor_area: {
        value: "260 m²",
        sourceUrl: langendijkFixture.expected.sourceUrl,
        citationExcerpt: "De woning heeft volgens de bron 260 m² woonoppervlak.",
      },
      parking: {
        value: "Eigen parkeerplaats aanwezig",
        sourceUrl: langendijkFixture.expected.sourceUrl,
        citationExcerpt: "De bron noemt een eigen parkeerplaats bij de woning.",
      },
    },
  }];
  const result = createPrivateQuickCatchResult(
    langendijkFixture.input,
    published,
    createDefaultGoldenProfile(),
    "2026-12-24T12:00:00.000Z",
  );
  assert.ok(result?.match);
  assert.equal(result.match.location, "Gorinchem");
  assert.equal(result.match.askingPrice, 525000);
  assert.equal(result.match.golden.criteria.find((item) => item.key === "location")?.status, "match");
  assert.equal(result.match.golden.criteria.find((item) => item.key === "budget")?.status, "match");
  assert.equal(result.match.golden.criteria.find((item) => item.key === "strategy")?.status, "unknown");
  assert.equal(result.match.golden.criteria.find((item) => item.key === "energy")?.status, "data_available");
  assert.equal(result.match.eliCriteria.positiveCount, 3);
  assert.equal(result.match.eliCriteria.knownCount, 3);
  assert.equal(result.match.eliCriteria.criteria.length, 11);
  assert.equal(result.match.eliCriteria.criteria.find((item) => item.key === "energy_label")?.status, "match");
  assert.equal(result.match.eliCriteria.criteria.find((item) => item.key === "floor_area")?.status, "match");
  assert.equal(result.match.eliCriteria.criteria.find((item) => item.key === "historic")?.status, "unknown");
});

test("a URL or an address without an exact published match does not invent facts", () => {
  const result = createPrivateQuickCatchResult(
    langendijkFixture.expected.sourceUrl,
    [{
      id: "draft",
      title: "Niet gepubliceerd",
      isActive: false,
      sourceLabel: "Bron",
      sourceUrl: langendijkFixture.expected.sourceUrl,
      askingPrice: langendijkFixture.expected.askingPrice,
    }],
  );
  assert.equal(result?.match, null);
  assert.equal(result?.sourceUrl, langendijkFixture.expected.sourceUrl);
  assert.match(result?.scoreExplanation ?? "", /niets opgehaald/u);
});

test("the private result is saved and cleared only in the supplied browser storage", () => {
  const entries = new Map();
  const storage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
  const result = createPrivateQuickCatchResult("Gorinchem, nieuw idee", []);
  assert.ok(result);
  assert.equal(savePrivateQuickCatchResult(result, storage), true);
  assert.deepEqual(readPrivateQuickCatchResult(storage), result);
  assert.ok(entries.has(QUICK_CATCH_STORAGE_KEY));
  clearPrivateQuickCatchResult(storage);
  assert.equal(readPrivateQuickCatchResult(storage), null);
});
