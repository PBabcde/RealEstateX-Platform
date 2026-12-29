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
  expectedBagFacts: {
    floorAreaSqm: 133,
    usePurposes: ["woonfunctie", "winkelfunctie"],
  },
};

const retrievedAt = "2026-12-25T12:00:00.000Z";
const bagFeature = {
  type: "Feature",
  id: "test-vbo",
  properties: {
    identificatie: "0512010000016309",
    oppervlakte: LANGENDIJK_TEST_FIXTURE.expectedBagFacts.floorAreaSqm,
    gebruiksdoel: "woonfunctie,winkelfunctie",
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
            buurtcode: "BU05120102",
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
          properties: {
            ...bagFeature.properties,
            ...(options.mixedUse ? { gebruiksdoel: "woonfunctie,winkelfunctie" } : {}),
            "pand.href": [
            `https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items/${options.pandId ?? "11111111-1111-4111-8111-111111111111"}`,
            ],
          },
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
    if (url.hostname === "opendata.cbs.nl") {
      return Response.json({
        value: [{
          WijkenEnBuurten: "BU05120102",
          SoortRegio_2: "Buurt",
          Gemeentenaam_1: "Gorinchem",
          AantalInwoners_5: 2100,
          Woningvoorraad_35: 1040,
          GemiddeldeWOZWaardeVanWoningen_39: 370,
          PercentageMeergezinswoning_45: 43,
          MateVanStedelijkheid_120: 2,
        }],
      });
    }
    return new Response("not found", { status: 404 });
  };
  return { fetcher, calls };
}

function areaFixtureFetcher() {
  const calls = [];
  const fetcher = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    const query = url.searchParams.get("q");
    const type = url.searchParams.get("fq")?.replace("type:", "");
    const records = {
      woonplaats: {
        Gorinchem: [
          { id: "woonplaats-gorinchem", weergavenaam: "Gorinchem, Gorinchem, Zuid-Holland", woonplaatsnaam: "Gorinchem", gemeentenaam: "Gorinchem", provincienaam: "Zuid-Holland" },
          { id: "woonplaats-dalem", weergavenaam: "Dalem, Gorinchem, Zuid-Holland", woonplaatsnaam: "Dalem", gemeentenaam: "Gorinchem", provincienaam: "Zuid-Holland" },
        ],
        "Zuid-Holland": [
          { id: "woonplaats-hoek-van-holland", weergavenaam: "Hoek van Holland, Rotterdam, Zuid-Holland", woonplaatsnaam: "Hoek van Holland", gemeentenaam: "Rotterdam", provincienaam: "Zuid-Holland" },
        ],
      },
      gemeente: {
        Gorinchem: [{ id: "gemeente-gorinchem", weergavenaam: "Gemeente Gorinchem", gemeentenaam: "Gorinchem", provincienaam: "Zuid-Holland" }],
      },
      provincie: {
        "Zuid-Holland": [
          { id: "provincie-zuid-holland", weergavenaam: "Provincie Zuid-Holland", provincienaam: "Zuid-Holland" },
          { id: "provincie-noord-holland", weergavenaam: "Provincie Noord-Holland", provincienaam: "Noord-Holland" },
        ],
      },
      weg: {
        "Langendijk Gorinchem": [
          { id: "weg-langendijk-gorinchem", weergavenaam: "Langendijk, Gorinchem", straatnaam: "Langendijk", gemeentenaam: "Gorinchem", provincienaam: "Zuid-Holland" },
        ],
        "Het Gooi": [
          { id: "weg-gooi-hollum", weergavenaam: "Gooi Visserstraat, Hollum", straatnaam: "Gooi Visserstraat", gemeentenaam: "Ameland", provincienaam: "Fryslân" },
        ],
      },
    };
    return Response.json({ response: { docs: records[type]?.[query] ?? [] } });
  };
  return { fetcher, calls };
}

test("Langendijk fixture keeps the 147 m2 listing separate from 133 m2 mixed-use BAG evidence", async () => {
  const { fetcher, calls } = fixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup(LANGENDIJK_TEST_FIXTURE.query);

  assert.equal(result.status, "matched");
  assert.equal(result.results.length, 1);
  const [item] = result.results;
  assert.equal(item.address, "Langendijk 15, 4201CG Gorinchem");
  assert.equal(item.municipality, "Gorinchem");
  assert.equal(item.floorAreaSqm, 133);
  assert.equal(item.buildYear, 1915);
  assert.deepEqual(item.usePurposes, ["woonfunctie", "winkelfunctie"]);
  assert.equal(item.askingPriceEur, null);
  assert.equal(item.energyLabel, null);
  assert.equal(item.wozValueEur, null);
  assert.equal(item.score.positivePoints, 0);
  assert.equal(item.score.knownCriteria, 1);
  assert.equal(item.criteria.find((criterion) => criterion.key === "floor_area")?.status, "mismatch");
  assert.equal(item.criteria.find((criterion) => criterion.key === "energy_label")?.status, "unknown");
  assert.equal(item.evidence.floorAreaSqm?.sourceName, "BAG · PDOK OGC API");
  assert.equal(item.evidence.floorAreaSqm?.value, "133 m²");
  assert.equal(item.evidence.floorAreaSqm?.retrievedAt, retrievedAt);
  assert.equal(item.evidence.buildYear?.sourceName, "BAG · PDOK OGC API");
  assert.match(item.evidence.cbsAreaContext?.value ?? "", /CBS-buurtgemiddelde WOZ/u);
  assert.match(item.evidence.cbsAreaContext?.citationExcerpt ?? "", /geen taxatie of individuele objectwaarde/u);
  assert.equal(item.evidence.cbsAreaContext?.sourceName, "CBS StatLine · Kerncijfers wijken en buurten 2025");
  assert.equal(result.sourceStates.find((state) => state.provider === "CBS StatLine")?.status, "active");
  assert.equal(new URL(item.evidence.address?.sourceUrl).searchParams.get("id"), "adr-test-langendijk-15");
  assert.equal(calls.length, 4);
  assert.equal(calls.some((url) => url.hostname === "opendata.cbs.nl"), true);
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /525000|473000|80056722|https:\/\/www\.funda\.nl/u);
});

test("EP-Online without a configured key stays unknown and makes no EP-Online request", async () => {
  const { fetcher, calls } = fixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({
    fetcher,
    now: () => new Date(retrievedAt),
    epOnlineApiKey: null,
  });
  const result = await lookup(LANGENDIJK_TEST_FIXTURE.query);
  const item = result.results[0];
  const epState = result.sourceStates.find((state) => state.provider === "EP-Online");

  assert.equal(item?.energyLabel, null);
  assert.equal(item?.evidence.energyLabel, undefined);
  assert.equal(item?.criteria.find((criterion) => criterion.key === "energy_label")?.status, "unknown");
  assert.equal(item?.score.positivePoints, 0);
  assert.equal(epState?.status, "not_configured");
  assert.match(epState?.message ?? "", /EP_ONLINE_API_KEY ontbreekt/u);
  assert.equal(calls.some((url) => url.hostname === "public.ep-online.nl"), false);
});

test("CBS area context is unknown when PDOK does not provide a buurtcode", async () => {
  const { fetcher } = fixtureFetcher({
    additionalLocations: [{
      id: "adr-no-buurtcode",
      weergavenaam: "Langendijk 17, 4201CG Gorinchem",
      gemeentenaam: "Gorinchem",
      nummeraanduiding_id: "0512200000034922",
      adresseerbaarobject_id: "0512010000016310",
    }],
  });
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk 17 Gorinchem");
  assert.equal(result.sourceStates.find((state) => state.provider === "CBS StatLine")?.status, "not_checked");
  assert.equal(result.results[0]?.evidence.cbsAreaContext, undefined);
});

test("EP-Online with a configured key enriches only the mocked label with source evidence", async () => {
  const { fetcher: bagFetcher } = fixtureFetcher();
  const fetcher = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === "public.ep-online.nl") {
      assert.equal(new Headers(init?.headers).get("Authorization"), "fixture-key");
      return Response.json([{ Energieklasse: "F", Geldig_tot: "2027-01-01" }]);
    }
    return bagFetcher(input, init);
  };
  const lookup = createPropertyEnrichmentLookup({
    fetcher,
    now: () => new Date(retrievedAt),
    epOnlineApiKey: "fixture-key",
  });

  const result = await lookup(LANGENDIJK_TEST_FIXTURE.query);
  const item = result.results[0];
  const epState = result.sourceStates.find((state) => state.provider === "EP-Online");

  assert.equal(item?.energyLabel, "F");
  assert.equal(item?.evidence.energyLabel?.sourceName, "EP-Online");
  assert.equal(item?.criteria.find((criterion) => criterion.key === "energy_label")?.status, "mismatch");
  assert.equal(item?.score.positivePoints, 0);
  assert.equal(item?.score.knownCriteria, 2);
  assert.equal(epState?.status, "active");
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
  assert.equal(item?.floorAreaSqm, 133);
  assert.equal(item?.buildYear, null);
  assert.equal(item?.evidence.buildYear, undefined);
  assert.equal(result.sourceStates[1]?.status, "partial");
});

test("a BAG area below 250 m2 remains a known mismatch regardless of VBO count", async () => {
  const { fetcher } = fixtureFetcher({ multipleVbos: true });
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk 15 Gorinchem");
  const item = result.results[0];
  assert.equal(item?.floorAreaSqm, 133);
  assert.equal(item?.criteria.find((criterion) => criterion.key === "floor_area")?.status, "mismatch");
  assert.equal(item?.score.positivePoints, 0);
  assert.equal(item?.score.knownCriteria, 1);
});

test("mixed-use BAG area below 250 m2 gives no positive floor-area points", async () => {
  const { fetcher } = fixtureFetcher({ mixedUse: true });
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk 15 Gorinchem");
  const item = result.results[0];

  assert.equal(item?.floorAreaSqm, 133);
  assert.deepEqual(item?.usePurposes, ["woonfunctie", "winkelfunctie"]);
  assert.equal(item?.criteria.find((criterion) => criterion.key === "floor_area")?.status, "mismatch");
  assert.equal(item?.score.positivePoints, 0);
  assert.equal(item?.score.knownCriteria, 1);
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
  assert.equal(calls.length, 4);
});

test("city and centre searches return only an exact official area summary, not sample properties", async () => {
  const { fetcher, calls } = areaFixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const city = await lookup("Gorinchem");
  const centre = await lookup("centrum Gorinchem");

  assert.equal(city.status, "matched");
  assert.equal(city.searchScope, "area");
  assert.equal(city.areaSummaries.length, 1);
  assert.equal(city.areaSummaries[0]?.kind, "place");
  assert.equal(city.areaSummaries[0]?.name, "Gorinchem");
  assert.equal(city.results.length, 0);
  assert.equal(city.sourceStates[1]?.status, "not_checked");
  assert.equal(centre.areaSummaries[0]?.name, "Gorinchem");
  assert.equal(calls.find((url) => url.searchParams.get("q") === "Gorinchem")?.searchParams.get("fq"), "type:weg");
  assert.equal(calls.some((url) => url.pathname.includes("/collections/")), false);
});

test("a province search excludes fuzzy neighbouring names and cites the exact PDOK record", async () => {
  const { fetcher } = areaFixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Zuid-Holland");

  assert.equal(result.searchScope, "area");
  assert.equal(result.status, "matched");
  assert.deepEqual(result.areaSummaries.map((summary) => summary.name), ["Zuid-Holland"]);
  assert.equal(result.areaSummaries[0]?.kind, "province");
  assert.equal(result.areaSummaries[0]?.sourceName, "PDOK Locatieserver");
  assert.equal(result.areaSummaries[0]?.retrievedAt, retrievedAt);
  assert.match(result.areaSummaries[0]?.citationExcerpt ?? "", /Zuid-Holland/u);
  assert.equal(result.results.length, 0);
});

test("a street query returns cited street records without inventing building facts", async () => {
  const { fetcher } = areaFixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Langendijk Gorinchem");

  assert.equal(result.status, "matched");
  assert.equal(result.searchScope, "street");
  assert.equal(result.areaSummaries[0]?.kind, "street");
  assert.equal(result.areaSummaries[0]?.name, "Langendijk");
  assert.equal(result.areaSummaries[0]?.municipality, "Gorinchem");
  assert.equal(result.results.length, 0);
  assert.match(result.message, /geen panden/u);
});

test("a regional name without an exact Dutch PDOK match stays empty instead of becoming a similarly named street", async () => {
  const { fetcher } = areaFixtureFetcher();
  const lookup = createPropertyEnrichmentLookup({ fetcher, now: () => new Date(retrievedAt) });
  const result = await lookup("Het Gooi");

  assert.equal(result.status, "empty");
  assert.equal(result.searchScope, "area");
  assert.deepEqual(result.areaSummaries, []);
  assert.deepEqual(result.results, []);
  assert.equal(result.sourceStates[0]?.status, "empty");
  assert.match(result.message, /geen voorbeeldobjecten/u);
});
