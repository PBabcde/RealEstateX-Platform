import assert from "node:assert/strict";
import test from "node:test";
import { createPropertyEnrichmentLookup } from "../src/lib/property-enrichment.ts";

const LANGENDIJK_TEST_FIXTURE = {
  query: "Langendijk 15 Gorinchem",
  expectedPrivateListingFacts: {
    askingPriceEur: 525000,
    energyLabel: "F",
    floorAreaSqm: 147,
    buildYear: 1915,
    wozValueEur: 473000,
    wozAsOf: "2025-01-01",
    sourceUrl: "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/",
  },
};

const retrievedAt = "2026-12-25T12:00:00.000Z";
const bagFeature = {
  type: "Feature",
  id: "test-vbo",
  properties: {
    identificatie: "0512010000016309",
    oppervlakte: LANGENDIJK_TEST_FIXTURE.expectedPrivateListingFacts.floorAreaSqm,
    gebruiksdoel: "woonfunctie",
    status: "Verblijfsobject in gebruik",
    "pand.href": ["https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items/11111111-1111-4111-8111-111111111111"],
  },
};

function fixtureFetcher(options = {}) {
  const calls = [];
  const fetcher = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.hostname === "api.pdok.nl" && url.pathname.endsWith("/search/v3_1/free")) {
      return Response.json({
        response: {
          docs: [{
            id: "adr-test-langendijk-15",
            weergavenaam: "Langendijk 15, 4201CG Gorinchem",
            gemeentenaam: "Gorinchem",
    nummeraanduiding_id: "0512200000034921",
    adresseerbaarobject_id: "0512010000016309",
          }, ...(options.additionalLocations ?? [])],
        },
      });
    }
    if (url.pathname.endsWith("/collections/verblijfsobject/items")) {
      if (options.vboFailure) return new Response("unavailable", { status: 503 });
      if (options.noVbo) return Response.json({ features: [] });
      return Response.json({
        features: [{
          ...bagFeature,
          properties: { ...bagFeature.properties, "pand.href": [
            `https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items/${options.pandId ?? "11111111-1111-4111-8111-111111111111"}`,
          ] },
        }],
      });
    }
    if (url.pathname.endsWith(`/collections/pand/items/${options.pandId ?? "11111111-1111-4111-8111-111111111111"}`)) {
      if (options.pandFailure) return new Response("unavailable", { status: 503 });
      return Response.json({
        type: "Feature",
        id: "test-pand",
        properties: {
          aantal_verblijfsobjecten: options.multipleVbos ? 2 : 1,
          bouwjaar: LANGENDIJK_TEST_FIXTURE.expectedPrivateListingFacts.buildYear,
          status: "Pand in gebruik",
        },
      });
    }
    return new Response("not found", { status: 404 });
  };
  return { fetcher, calls };
}

test("Langendijk fixture returns BAG evidence and does not invent listing, energy-label, or WOZ values", async () => {
  const { fetcher, calls } = fixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup(LANGENDIJK_TEST_FIXTURE.query);

  assert.equal(result.status, "matched");
  assert.equal(result.results.length, 1);
  const [item] = result.results;
  assert.equal(item.address, "Langendijk 15, 4201CG Gorinchem");
  assert.equal(item.municipality, "Gorinchem");
  assert.equal(item.floorAreaSqm, 147);
  assert.equal(item.buildYear, 1915);
  assert.deepEqual(item.usePurposes, ["woonfunctie"]);
  assert.equal(item.askingPriceEur, null);
  assert.equal(item.energyLabel, null);
  assert.equal(item.wozValueEur, null);
  assert.equal(item.score.positivePoints, 0);
  assert.equal(item.score.knownCriteria, 1);
  assert.equal(item.criteria.find((criterion) => criterion.key === "floor_area")?.status, "mismatch");
  assert.equal(item.criteria.find((criterion) => criterion.key === "energy_label")?.status, "unknown");
  assert.equal(item.evidence.floorAreaSqm?.sourceName, "BAG · PDOK OGC API");
  assert.equal(item.evidence.floorAreaSqm?.retrievedAt, retrievedAt);
  assert.equal(item.evidence.buildYear?.sourceName, "BAG · PDOK OGC API");
  assert.equal(new URL(item.evidence.address?.sourceUrl).searchParams.get("id"), "adr-test-langendijk-15");
  assert.equal(calls.length, 3);
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /525000|473000|80056722|https:\/\/www\.funda\.nl/u);
});

test("a missing address result is distinct from a provider failure", async () => {
  const emptyLookup = createPropertyEnrichmentLookup({
    fetcher: async () => Response.json({ response: { docs: [] } }),
    now: () => new Date(retrievedAt),
  });
  const empty = await emptyLookup("geen bestaand adres");
  assert.equal(empty.status, "empty");
  assert.equal(empty.sourceStates[0]?.status, "empty");
  assert.equal(empty.sourceStates[1]?.status, "not_checked");

  const unavailableLookup = createPropertyEnrichmentLookup({
    fetcher: async () => new Response("upstream unavailable", { status: 503 }),
    now: () => new Date(retrievedAt),
  });
  const unavailable = await unavailableLookup("Gorinchem");
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.sourceStates[0]?.status, "unavailable");
  assert.equal(unavailable.sourceStates[1]?.status, "not_checked");
});

test("an exact address lookup enriches only the exact PDOK match", async () => {
  const { fetcher, calls } = fixtureFetcher({
    additionalLocations: [{
      id: "adr-other-property",
      weergavenaam: "Langendijk 17, 4201CG Gorinchem",
      gemeentenaam: "Gorinchem",
      nummeraanduiding_id: "0512200000034922",
      adresseerbaarobject_id: "0512010000016310",
    }],
  });
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk 15 Gorinchem");
  assert.equal(result.status, "matched");
  assert.equal(result.results.length, 1);
  assert.match(result.results[0]?.address ?? "", /Langendijk 15/u);
  assert.equal(calls.filter((url) => url.pathname.endsWith("/collections/verblijfsobject/items")).length, 1);
});

test("a failed BAG detail call does not erase the resolved address or pretend the field is empty", async () => {
  const { fetcher } = fixtureFetcher({ pandFailure: true });
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk 15 Gorinchem");
  const item = result.results[0];
  assert.equal(result.status, "matched");
  assert.equal(item?.floorAreaSqm, 147);
  assert.equal(item?.buildYear, null);
  assert.equal(item?.evidence.buildYear, undefined);
  assert.equal(result.sourceStates[1]?.status, "partial");
});

test("a single-unit area is scored only when BAG confirms one residential unit", async () => {
  const { fetcher } = fixtureFetcher({ multipleVbos: true });
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk 15 Gorinchem");
  const item = result.results[0];
  assert.equal(item?.floorAreaSqm, 147);
  assert.equal(item?.criteria.find((criterion) => criterion.key === "floor_area")?.status, "unknown");
  assert.equal(item?.score.positivePoints, 0);
  assert.equal(item?.score.knownCriteria, 0);
});

test("a pasted web URL is never requested or treated as a live listing", async () => {
  let calls = 0;
  const lookup = createPropertyEnrichmentLookup({
    fetcher: async () => { calls += 1; throw new Error("must not fetch"); },
    now: () => new Date(retrievedAt),
  });
  const result = await lookup("https://example.org/property/1");
  assert.equal(result.status, "unsupported");
  assert.equal(result.results.length, 0);
  assert.equal(calls, 0);
});

test("the short cache keys normalized input without repeating provider calls", async () => {
  const { fetcher, calls } = fixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({
    fetcher,
    now: () => new Date(retrievedAt),
    cacheTtlMs: 10_000,
  });
  await lookup("Langendijk 15 Gorinchem");
  await lookup("  LANGENDIJK 15   GORINCHEM ");
  assert.equal(calls.length, 3);
});
