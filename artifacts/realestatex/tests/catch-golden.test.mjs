import assert from "node:assert/strict";
import test from "node:test";
import {
  createDefaultGoldenProfile,
  canContactOrOffer,
  createEmptyCatchListFilters,
  createEmptyGoldenMatchFilters,
  filterHomepageCatches,
  filterCatchRecords,
  filterGoldenMatches,
  filterGoldenCatches,
  GOLDEN_OFFER_GUARDRAIL,
  GOLDEN_PROFILE_STORAGE_KEY,
  hasCompleteCatchSource,
  mapRagDisplayState,
  parseGoldenProfile,
  getTransformSplitSignal,
  rankGoldenCatches,
  searchCatchRecords,
  saveGoldenProfile,
  scoreGoldenMatch,
  scoreEliCriteria,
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
    ownerUseAreaSqm: 40,
    remainderUse: "rent_or_sell",
  });
  assert.equal(result.profileScore, 100);
  assert.equal(result.score, 0);
  assert.deepEqual(
    result.profileCriteria.filter((item) => ["location", "budget", "strategy"].includes(item.key)).map((item) => item.status),
    ["match", "match", "match"],
  );
});

test("unknown candidate facts never count as positive and are shown as unknown", () => {
  const profile = createDefaultGoldenProfile();
  profile.minimumGrossYieldPercent = 7.5;
  const result = scoreGoldenMatch(profile, { location: "Gorinchem" });
  assert.equal(result.profileCriteria.find((item) => item.key === "budget")?.status, "unknown");
  assert.equal(result.profileCriteria.find((item) => item.key === "gross-yield")?.status, "unknown");
  assert.equal(result.profileCriteria.find((item) => item.key === "budget")?.points, 0);
  assert.equal(result.profileCriteria.find((item) => item.key === "minimum-area")?.status, "not_configured");
  assert.ok((result.score ?? 100) < 100);
});

test("Langendijk fixture scores label F and a 147 m2 listing as zero with per-criterion reasons", () => {
  const result = scoreEliCriteria({
    sourceUrl: "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/",
    featureEvidence: {
      energy_label: {
        value: "F",
        sourceName: "Testfixture · listing",
        sourceUrl: "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "Testfixture: Langendijk listing noemt energielabel F.",
      },
      floor_area: {
        value: "147 m² listing-oppervlak",
        sourceName: "Testfixture · listing",
        sourceUrl: "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "Testfixture: listing-oppervlak van Langendijk bedraagt 147 m².",
      },
    },
  });

  assert.equal(result.score, 0);
  assert.equal(result.earnedPoints, 0);
  assert.equal(result.possiblePoints, 100);
  assert.equal(result.criteria.length, 8);
  assert.equal(result.criteria.find((item) => item.key === "energy_label")?.status, "mismatch");
  assert.equal(result.criteria.find((item) => item.key === "floor_area")?.status, "mismatch");
  for (const criterion of result.criteria) {
    assert.ok(criterion.detail.length > 0, `${criterion.key} has an explanation`);
    if (criterion.key !== "energy_label" && criterion.key !== "floor_area") {
      assert.equal(criterion.status, "unknown");
      assert.equal(criterion.points, 0);
    }
  }
});

test("known mismatch scores zero for that configured criterion", () => {
  const profile = createDefaultGoldenProfile();
  const result = scoreGoldenMatch(profile, {
    location: "Utrecht",
    askingPrice: 700000,
    propertyType: "Appartement",
    energyLabel: "A",
  });
  assert.equal(result.profileCriteria.find((item) => item.key === "location")?.status, "mismatch");
  assert.equal(result.profileCriteria.find((item) => item.key === "budget")?.status, "mismatch");
  assert.equal(result.profileCriteria.find((item) => item.key === "strategy")?.status, "unknown");
  assert.equal(result.profileCriteria.find((item) => item.key === "budget")?.points, 0);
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

test("published catch ranking and filters are deterministic and exclude drafts", () => {
  const profile = createDefaultGoldenProfile();
  const catches = [
    { id: "b", title: "Gorinchem pand", summary: "Transformatie mogelijk", location: "Gorinchem", askingPrice: 580000, energyLabel: "D", isActive: true, publishedAt: "2025-01-02T00:00:00Z" },
    { id: "a", title: "Alphen object", summary: "Splitsing mogelijk", location: "Alphen aan den Rijn", askingPrice: 590000, energyLabel: "D", isActive: true, publishedAt: "2025-01-02T00:00:00Z" },
    { id: "c", title: "Extra candidate", summary: "Transformation", location: "Alphen aan den Rijn", askingPrice: 599000, energyLabel: "D", isActive: true, publishedAt: "2025-01-02T00:00:00Z" },
    { id: "d", title: "Fourth candidate", summary: "Transformation", location: "Alphen aan den Rijn", askingPrice: 599000, energyLabel: "D", isActive: true, publishedAt: "2025-01-02T00:00:00Z" },
    { id: "draft", title: "Gorinchem draft", summary: "Draft", location: "Gorinchem", askingPrice: 500000, isActive: false, publishedAt: null },
  ];
  const ranked = rankGoldenCatches(catches, profile);
  assert.deepEqual(ranked.map(({ candidate }) => candidate.id), ["a", "b", "c"]);
  assert.equal(ranked.length, 3);
  assert.deepEqual(rankGoldenCatches(catches, profile).map(({ candidate }) => candidate.id), ["a", "b", "c"]);
  assert.deepEqual(filterGoldenCatches(ranked, "gorin", "all").map(({ candidate }) => candidate.id), ["b"]);
  assert.deepEqual(filterGoldenCatches(ranked, "gorin", "matches"), []);
  assert.deepEqual(filterGoldenCatches(ranked, "gorin", "review").map(({ candidate }) => candidate.id), ["b"]);
  assert.deepEqual(filterGoldenCatches(ranked, "Alphen", "review").map(({ candidate }) => candidate.id), ["a", "c"]);
  assert.deepEqual(searchCatchRecords(catches, "draft").map((candidate) => candidate.id), ["draft"]);
});

test("unknown values stay review-only and do not add points in multi-catch ranking", () => {
  const profile = createDefaultGoldenProfile();
  const [unknown] = rankGoldenCatches([
    { id: "unknown", title: "Gorinchem", summary: "", location: "Gorinchem", isActive: true },
  ], profile);
  assert.equal(unknown.match.profileCriteria.find((item) => item.key === "budget")?.status, "unknown");
  assert.equal(unknown.match.profileCriteria.find((item) => item.key === "budget")?.points, 0);
  assert.equal(unknown.match.profileCriteria.find((item) => item.key === "own-use-area")?.status, "unknown");
  assert.equal(unknown.match.profileCriteria.find((item) => item.key === "remainder-use")?.status, "unknown");
  assert.deepEqual(filterGoldenCatches([unknown], "", "matches"), []);
  assert.deepEqual(filterGoldenCatches([unknown], "", "review").map(({ candidate }) => candidate.id), ["unknown"]);
});

test("transformation and own-use scoring require explicit candidate evidence", () => {
  const profile = createDefaultGoldenProfile();
  const largeButUnspecified = scoreGoldenMatch(profile, {
    location: "Gorinchem",
    askingPrice: 500000,
    floorAreaSqm: 500,
    unitCount: 5,
  });
  assert.equal(largeButUnspecified.profileCriteria.find((item) => item.key === "strategy")?.status, "unknown");

  const ownUse = scoreGoldenMatch(profile, {
    location: "Gorinchem",
    askingPrice: 500000,
    summary: "Transformatie mogelijk",
    ownerUseAreaSqm: 35,
  });
  assert.equal(ownUse.profileCriteria.find((item) => item.key === "own-use-area")?.status, "match");
  assert.equal(ownUse.profileCriteria.find((item) => item.key === "remainder-use")?.status, "unknown");

  const noOwnUse = scoreGoldenMatch(profile, {
    location: "Gorinchem",
    askingPrice: 500000,
    summary: "Transformatie mogelijk",
    ownerUseAreaSqm: 0,
  });
  assert.equal(noOwnUse.profileCriteria.find((item) => item.key === "own-use-area")?.status, "mismatch");
});

test("Golden scores explicit transformation and remainder-use facts while keeping missing facts unknown", () => {
  const profile = createDefaultGoldenProfile();
  const known = scoreGoldenMatch(profile, {
    location: "Gorinchem",
    askingPrice: 575000,
    transformationPotential: "Groot pand; splitsing in twee studio's te onderzoeken",
    remainderUse: "rent_or_sell",
    ownerUseAreaSqm: 40,
  });
  assert.equal(known.profileCriteria.find((item) => item.key === "strategy")?.status, "match");
  assert.equal(known.profileCriteria.find((item) => item.key === "remainder-use")?.status, "match");

  const unknown = scoreGoldenMatch(profile, {
    location: "Gorinchem",
    askingPrice: 575000,
    ownerUseAreaSqm: 40,
  });
  for (const key of ["strategy", "remainder-use"]) {
    assert.equal(unknown.profileCriteria.find((item) => item.key === key)?.status, "unknown");
    assert.equal(unknown.profileCriteria.find((item) => item.key === key)?.points, 0);
  }
});

test("seller/agent contact and offers remain blocked until every decision gate is satisfied", () => {
  assert.match(GOLDEN_OFFER_GUARDRAIL, /cijfers/u);
  assert.equal(canContactOrOffer({ figuresVerified: true, permitChecked: true, eliApproved: false }), false);
  assert.equal(canContactOrOffer({ figuresVerified: true, permitChecked: true, eliApproved: true }), true);
});

test("RAG display mapping only calls citations found when the API returns citations", () => {
  assert.equal(mapRagDisplayState({ loading: true }), "loading");
  assert.equal(mapRagDisplayState({ error: new Error("offline") }), "error");
  assert.equal(mapRagDisplayState({ result: { citations: [{ filename: "source.pdf" }] } }), "found");
  assert.equal(mapRagDisplayState({ result: { citations: [], passages: [{ text: "unreferenced" }] } }), "empty");
  assert.equal(mapRagDisplayState({ result: { citations: [], missingSources: true } }), "empty");
});

test("Catch source citations require both an entered source name and URL", () => {
  assert.equal(hasCompleteCatchSource("Bron", "https://example.invalid/object"), true);
  assert.equal(hasCompleteCatchSource("Bron", null), false);
  assert.equal(hasCompleteCatchSource(null, "https://example.invalid/object"), false);
  assert.equal(hasCompleteCatchSource("  ", "https://example.invalid/object"), false);
  assert.equal(hasCompleteCatchSource("Bron", "  "), false);
});

test("shared homepage/admin catch filters apply location, budget, property type, and transform signal", () => {
  const sourceUrl = "https://example.org/property/filter-fixture";
  const records = [
    {
      id: "known-match", title: "Canal house", summary: "Transformatie en splitsing mogelijk", location: "Gorinchem",
      askingPrice: 550000, propertyType: "Woonhuis", floorAreaSqm: 280, energyLabel: "D", isActive: true, sourceUrl,
      featureEvidence: {
        transformation: {
          value: "Splitsing mogelijk",
          sourceUrl,
          citationExcerpt: "De bron vermeldt dat splitsing van dit pand mogelijk is.",
        },
      },
    },
    { id: "unknown-facts", title: "Unclear property", summary: "", location: null, askingPrice: null, propertyType: null, isActive: false },
    {
      id: "known-no-signal", title: "Retail unit", summary: "Geen splitsing voorzien", location: "Alphen aan den Rijn",
      askingPrice: 720000, propertyType: "Retail", floorAreaSqm: 90, isActive: true, sourceUrl,
      featureEvidence: {
        transformation: {
          value: "Geen splitsing voorzien",
          sourceUrl,
          citationExcerpt: "De bron bevestigt dat voor dit pand geen splitsing is voorzien.",
        },
      },
    },
    { id: "known-other", title: "Office", summary: "Office use", location: "Utrecht", askingPrice: 500000, propertyType: "Office", floorAreaSqm: 120, isActive: true },
  ];
  const filters = createEmptyCatchListFilters();

  assert.deepEqual(filterCatchRecords(records, { ...filters, location: "gorin" }).map((item) => item.id), ["known-match"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, location: "gorin", includeUnknown: true }).map((item) => item.id), ["known-match", "unknown-facts"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, maxBudget: 600000 }).map((item) => item.id), ["known-match", "known-other"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, maxBudget: 600000, includeUnknown: true }).map((item) => item.id), ["known-match", "unknown-facts", "known-other"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, propertyType: "woon" }).map((item) => item.id), ["known-match"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, propertyType: "woon", includeUnknown: true }).map((item) => item.id), ["known-match", "unknown-facts"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, transformSignal: "signal" }).map((item) => item.id), ["known-match"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, transformSignal: "signal", includeUnknown: true }).map((item) => item.id), ["known-match", "unknown-facts", "known-other"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, transformSignal: "no_signal" }).map((item) => item.id), ["known-no-signal"]);
  assert.deepEqual(filterCatchRecords(records, { ...filters, transformSignal: "unknown" }).map((item) => item.id), ["unknown-facts", "known-other"]);
  assert.equal(getTransformSplitSignal(records[2]), "no_signal");
});

test("homepage ring filters cover owner entries and each Ring 1, 2, and Ring 3 region", () => {
  const records = [
    { id: "owner", title: "Eigen object", location: "Gorinchem", searchRing: "ring1", ownerEntered: true },
    { id: "ring2", title: "Gooi object", location: "Het Gooi", searchRing: "ring2", ownerEntered: false },
    { id: "vlaanderen", title: "Vlaams object", location: "Antwerpen", searchRing: "ring3", ring3Region: "vlaanderen" },
    { id: "portugal", title: "Portugees object", location: "Porto", searchRing: "ring3", ring3Region: "portugal" },
    { id: "panama", title: "Panamees object", location: "Panama-Stad", searchRing: "ring3", ring3Region: "panama" },
    { id: "unknown-ring", title: "Niet ingedeeld object", location: "Onbekend", searchRing: null, ring3Region: null },
  ];

  assert.deepEqual(filterHomepageCatches(records, { ownerEnteredOnly: true }).map(({ id }) => id), ["owner"]);
  assert.deepEqual(filterHomepageCatches(records, { ring: "ring1" }).map(({ id }) => id), ["owner"]);
  assert.deepEqual(filterHomepageCatches(records, { ring: "ring2" }).map(({ id }) => id), ["ring2"]);
  assert.deepEqual(filterHomepageCatches(records, { ring: "ring3" }).map(({ id }) => id), ["vlaanderen", "portugal", "panama"]);
  for (const region of ["vlaanderen", "portugal", "panama"]) {
    assert.deepEqual(
      filterHomepageCatches(records, { ring: "ring3", region }).map(({ id }) => id),
      [region],
    );
  }
  assert.deepEqual(filterHomepageCatches(records, { ring: "ring3", region: "all", search: "Portugees" }).map(({ id }) => id), ["portugal"]);
  assert.deepEqual(filterHomepageCatches([], { ring: "ring1" }), []);
});

test("Golden score and profile-criteria filters require known matches unless review is explicitly included", () => {
  const profile = createDefaultGoldenProfile();
  profile.ownUseAreaSqm = 40;
  profile.transactionPreference = "huur";
  const candidate = {
    id: "fit", title: "Split-ready", summary: "Transformatie en splitsing mogelijk", location: "Gorinchem",
    askingPrice: 550000, propertyType: "Woonhuis", floorAreaSqm: 300, ownerUseAreaSqm: 50,
    offeringType: "huur", energyLabel: "D", isActive: true,
  };
  const ranked = rankGoldenCatches([candidate], profile);
  assert.ok((ranked[0].match.profileScore ?? 0) >= 90);
  assert.equal(ranked[0].match.score, 0);
  for (const key of ["location", "budget", "strategy", "own-use-area", "transaction"]) {
    assert.equal(ranked[0].match.profileCriteria.find((criterion) => criterion.key === key)?.status, "match");
  }
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), minimumScore: 90 }), []);
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), minimumScore: 0 }).map(({ candidate: item }) => item.id), ["fit"]);
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), location: "match" }).map(({ candidate: item }) => item.id), ["fit"]);
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), budget: "match" }).map(({ candidate: item }) => item.id), ["fit"]);
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), strategy: "match" }).map(({ candidate: item }) => item.id), ["fit"]);
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), ownUseArea: "match" }).map(({ candidate: item }) => item.id), ["fit"]);
  assert.deepEqual(filterGoldenMatches(ranked, { ...createEmptyGoldenMatchFilters(), offeringType: "match" }).map(({ candidate: item }) => item.id), ["fit"]);

  const unknownVariants = [
    ["location", { location: null }],
    ["budget", { askingPrice: null }],
    ["strategy", { summary: "", propertyType: "", floorAreaSqm: null, unitCount: null }],
    ["own-use-area", { ownerUseAreaSqm: null }],
    ["transaction", { offeringType: null }],
  ];
  const filterByCriterion = {
    location: "location",
    budget: "budget",
    strategy: "strategy",
    "own-use-area": "ownUseArea",
    transaction: "offeringType",
  };
  for (const [criterionKey, change] of unknownVariants) {
    const candidateId = `unknown-${criterionKey}`;
    const incomplete = rankGoldenCatches([{ ...candidate, ...change, id: candidateId }], profile);
    const status = incomplete[0].match.profileCriteria.find((criterion) => criterion.key === criterionKey);
    assert.equal(status?.status, "unknown", `${criterionKey} is visibly unknown`);
    assert.equal(status?.points, 0, `${criterionKey} unknown does not earn points`);
    const filterKey = filterByCriterion[criterionKey];
    const positive = { ...createEmptyGoldenMatchFilters(), [filterKey]: "match" };
    assert.deepEqual(filterGoldenMatches(incomplete, positive), [], `${criterionKey} unknown cannot satisfy a positive filter`);
    assert.deepEqual(filterGoldenMatches(incomplete, { ...positive, includeUnknown: true }).map(({ candidate: item }) => item.id), [candidateId]);
    assert.deepEqual(filterGoldenMatches(incomplete, { ...createEmptyGoldenMatchFilters(), [filterKey]: "unknown" }).map(({ candidate: item }) => item.id), [candidateId]);
  }

  const incomplete = rankGoldenCatches([{ ...candidate, id: "review", ownerUseAreaSqm: null }], profile);
  assert.deepEqual(filterGoldenMatches(incomplete, { ...createEmptyGoldenMatchFilters(), minimumScore: 95 }), []);
  assert.deepEqual(filterGoldenMatches(incomplete, { ...createEmptyGoldenMatchFilters(), minimumScore: 95, includeUnknown: true }).map(({ candidate: item }) => item.id), ["review"]);
});
