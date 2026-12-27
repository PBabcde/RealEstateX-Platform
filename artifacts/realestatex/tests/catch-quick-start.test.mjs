import assert from "node:assert/strict";
import test from "node:test";
import {
  createPrivateQuickCatchResult,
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

const citedPublishedCatchFixture = {
  id: "published-test-catch",
  title: "Testobject met bronbewijs",
  isActive: true,
  address: "Voorbeeldstraat 1, Gorinchem",
  location: "Gorinchem",
  sourceLabel: "Testbron",
  sourceUrl: "https://example.org/property/1",
  askingPrice: 425000,
  searchRing: "ring1",
  featureEvidence: {
    ring_region: {
      value: "Gorinchem",
      sourceUrl: "https://example.org/property/1",
      citationExcerpt: "De testbron noemt Gorinchem als plaats van het testobject.",
    },
    asking_price: {
      value: "€ 425.000",
      sourceUrl: "https://example.org/property/1",
      citationExcerpt: "De testbron vermeldt een vraagprijs van € 425.000.",
    },
    energy_label: {
      value: "A",
      sourceUrl: "https://example.org/property/1",
      citationExcerpt: "De testbron vermeldt energielabel A voor het testobject.",
    },
    floor_area: {
      value: "260 m²",
      sourceUrl: "https://example.org/property/1",
      citationExcerpt: "De testbron vermeldt 260 m² woonoppervlak voor het testobject.",
    },
    parking: {
      value: "Eigen parkeerplaats aanwezig",
      sourceUrl: "https://example.org/property/1",
      citationExcerpt: "De testbron noemt een eigen parkeerplaats bij het testobject.",
    },
  },
};

test("quick input accepts a location or clean HTTPS link without fetching the URL", () => {
  assert.deepEqual(validateQuickCatchInput("Langendijk 15, Gorinchem"), {
    ok: true,
    input: { value: "Langendijk 15, Gorinchem", kind: "location", sourceUrl: null },
  });
  assert.deepEqual(validateQuickCatchInput("omgeving Gorinchem"), {
    ok: true,
    input: { value: "omgeving Gorinchem", kind: "location", sourceUrl: null },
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

test("a matching active published item displays only facts cited by its own source", () => {
  const result = createPrivateQuickCatchResult(
    citedPublishedCatchFixture.address,
    [citedPublishedCatchFixture],
    createDefaultGoldenProfile(),
    "2026-12-24T12:00:00.000Z",
  );
  assert.ok(result?.match);
  assert.equal(result.match.location, "Gorinchem");
  assert.equal(result.match.address, "Voorbeeldstraat 1, Gorinchem");
  assert.equal(result.match.askingPrice, 425000);
  assert.equal(result.match.floorAreaSqm, 260);
  assert.equal(result.match.energyLabel, "A");
  assert.equal(result.match.golden.score, 40);
  assert.equal(result.match.golden.earnedPoints, 40);
  assert.equal(result.match.golden.profileCriteria.find((item) => item.key === "location")?.status, "match");
  assert.equal(result.match.golden.profileCriteria.find((item) => item.key === "strategy")?.status, "unknown");
  assert.equal(result.match.eliCriteria.positiveCount, 3);
  assert.equal(result.match.eliCriteria.knownCount, 3);
  assert.equal(result.match.eliCriteria.criteria.length, 11);
  assert.equal(result.match.eliCriteria.criteria.find((item) => item.key === "energy_label")?.status, "match");
  assert.equal(result.match.eliCriteria.criteria.find((item) => item.key === "floor_area")?.status, "match");
  assert.equal(result.match.eliCriteria.criteria.find((item) => item.key === "historic")?.status, "unknown");
});

test("street, place, and surrounding-area searches match only published address or cited region text", () => {
  for (const search of [
    "Voorbeeldstraat",
    "Gorinchem",
    "omgeving Gorinchem",
    "Gorinchem e.o.",
  ]) {
    const result = createPrivateQuickCatchResult(search, [citedPublishedCatchFixture]);
    assert.equal(result?.match?.id, citedPublishedCatchFixture.id, search);
  }
  const idea = createPrivateQuickCatchResult("luxe penthouse aan zee", [citedPublishedCatchFixture]);
  assert.equal(idea?.match, null);
});

test("uncited address attributes remain unknown even when the Catch itself is source-backed", () => {
  const result = createPrivateQuickCatchResult(
    citedPublishedCatchFixture.address,
    [{
      ...citedPublishedCatchFixture,
      featureEvidence: { ring_region: citedPublishedCatchFixture.featureEvidence.ring_region },
    }],
  );
  assert.equal(result?.match?.askingPrice, null);
  assert.equal(result?.match?.floorAreaSqm, null);
  assert.equal(result?.match?.energyLabel, null);
  assert.ok(result?.match?.eliCriteria.criteria.every(
    (criterion) => criterion.key === "ring_region" || criterion.status === "unknown",
  ));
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

test("quick lookup rejects text longer than the API accepts", () => {
  assert.equal(validateQuickCatchInput("x".repeat(240)).ok, true);
  assert.equal(validateQuickCatchInput("x".repeat(241)).ok, false);
});
