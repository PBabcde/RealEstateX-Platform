import assert from "node:assert/strict";
import test from "node:test";
import {
  CATCH_FEATURES,
  CATCH_SCORE_VERSION,
  DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT,
  DEFAULT_CATCH_SCANNER_TARGET_IDS,
  buildUnpublishedCatchDraft,
  canManageCatchScanner,
  canonicalScannerUrl,
  getAmsterdamDayKey,
  getCatchScannerTargetState,
  getCatchScannerTargetStatusAfterRun,
  getDailyCatchScannerTargets,
  isCatchTargetInDevelopment,
  isCitationFromPermittedSource,
  scoreCatchScannerCandidate,
  validateScannerCandidate,
} from "../src/lib/catch-scanner.ts";

const permittedSource = {
  id: "source-id",
  name: "Handmatig gecontroleerde bron",
  url: "https://example.invalid/aanbod",
  permissionStatus: "owner_confirmed",
  targetIds: ["ring1", "ring3-spain"],
};

test("Amsterdam daily rotation selects only enabled active targets and keeps own objects", () => {
  assert.equal(DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT, 1);
  const enabled = [...DEFAULT_CATCH_SCANNER_TARGET_IDS, "ring3-portugal", "ring3-panama"];
  const first = getDailyCatchScannerTargets("2026-12-23", enabled, 2);
  const second = getDailyCatchScannerTargets("2026-12-24", enabled, 2);
  assert.equal(getAmsterdamDayKey(new Date("2026-12-23T23:30:00.000Z")), "2026-12-24");
  assert.equal(first[0], "own");
  assert.equal(second[0], "own");
  assert.notEqual(first[1], second[1]);
  assert.ok(!first.includes("ring3-portugal"));
  assert.ok(!first.includes("ring3-panama"));
  assert.deepEqual(
    DEFAULT_CATCH_SCANNER_TARGET_IDS,
    ["own", "ring1", "ring2", "ring3-vlaanderen", "ring3-spain"],
  );
});

test("Portugal and Panama remain visible as development targets, not scan sources", () => {
  for (const target of ["ring3-portugal", "ring3-panama"]) {
    assert.equal(isCatchTargetInDevelopment(target), true);
    assert.equal(getCatchScannerTargetState(target, []).state, "in_development");
  }
  assert.equal(getCatchScannerTargetState("ring1", []).state, "not_linked");
  assert.equal(getCatchScannerTargetState("ring1", [{
    permissionStatus: "needs_permission",
    targetIds: ["ring1"],
  }]).state, "permission_needed");
  assert.equal(getCatchScannerTargetState("ring1", [{
    permissionStatus: "permission_requested",
    targetIds: ["ring1"],
  }]).state, "permission_requested");
  assert.equal(getCatchScannerTargetState("ring1", [{
    permissionStatus: "owner_confirmed",
    targetIds: ["ring1"],
  }]).state, "connector_unavailable");
  assert.equal(getCatchScannerTargetState("ring1", [{
    permissionStatus: "open_public_data",
    targetIds: ["ring1"],
    url: "https://repository.overheid.nl/sru",
    publicDataVerified: true,
  }]).state, "connector_ready");
});

test("a successful empty run and a failed run stay distinguishable from no linked source", () => {
  const sources = [{ permissionStatus: "owner_confirmed", targetIds: ["ring1"] }];
  assert.deepEqual(
    getCatchScannerTargetStatusAfterRun("ring1", sources, null),
    {
      state: "connector_unavailable",
      explanation: "De toegestane bron is gekoppeld, maar er is nog geen werkende connector voor dit doel.",
      resultCount: 0,
    },
  );
  assert.deepEqual(
    getCatchScannerTargetStatusAfterRun("ring1", sources, {
      status: "empty",
      explanation: "empty",
      resultCount: 0,
    }),
    { state: "empty", explanation: "De gekoppelde bron gaf geen resultaten terug.", resultCount: 0 },
  );
  assert.deepEqual(
    getCatchScannerTargetStatusAfterRun("ring1", sources, {
      status: "failed",
      explanation: "Bronverbinding mislukte.",
      resultCount: 0,
    }),
    { state: "failed", explanation: "Bronverbinding mislukte.", resultCount: 0 },
  );
});

test("a candidate requires a confirmed same-host HTTPS source and a real citation", () => {
  const base = {
    targetId: "ring1",
    title: "Bronvermeld woonhuis",
    sourceUrl: "https://example.invalid/aanbod/1",
    citationExcerpt: "De woning ligt in Gorinchem en heeft een openbare omschrijving.",
    location: "Gorinchem",
    askingPrice: 500000,
  };
  assert.equal(validateScannerCandidate(base, permittedSource).ok, true);
  assert.equal(validateScannerCandidate(base, { ...permittedSource, permissionStatus: "needs_permission" }).ok, false);
  assert.equal(validateScannerCandidate({ ...base, sourceUrl: "https://other.invalid/object" }, permittedSource).ok, false);
  assert.equal(validateScannerCandidate({ ...base, sourceUrl: "http://example.invalid/object" }, permittedSource).ok, false);
  assert.equal(validateScannerCandidate({ ...base, citationExcerpt: "kort citaat" }, permittedSource).ok, false);
});

test("duplicate keys normalize source URLs and addresses without creating a second identity", () => {
  assert.equal(
    canonicalScannerUrl("https://example.invalid/Object/"),
    canonicalScannerUrl("https://example.invalid/Object"),
  );
  const checked = validateScannerCandidate({
    targetId: "ring1",
    title: "Kandidaat met adres",
    sourceUrl: "https://example.invalid/Object",
    citationExcerpt: "Een lang genoeg broncitaat voor het object.",
    address: "  Voorbeeldstraat 1, Gorinchem ",
  }, permittedSource);
  assert.equal(checked.ok, true);
  assert.equal(checked.normalizedAddress, "voorbeeldstraat 1 gorinchem");
});

test("score awards feature points only for source-evidenced facts", () => {
  const unknown = scoreCatchScannerCandidate({
    location: "Gorinchem",
    askingPrice: 500000,
  });
  assert.equal(unknown.matchScore, 0);
  assert.equal(unknown.knownCriteria, 0);
  assert.ok(unknown.scoreExplanation.every((item) => item.status === "unknown" && item.points === 0));

  const supported = scoreCatchScannerCandidate({
    location: "Gorinchem",
    askingPrice: 500000,
    sourceUrl: "https://example.invalid/object",
    featureEvidence: {
      ring_region: {
        value: "Gorinchem",
        sourceUrl: "https://example.invalid/object",
        citationExcerpt: "De locatie in deze bron is Gorinchem, bij de rivier.",
      },
      asking_price: {
        value: "€ 500.000",
        sourceUrl: "https://example.invalid/object",
        citationExcerpt: "De vraagprijs voor dit object is vijfhonderdduizend euro.",
      },
      transformation: {
        value: "Splitsing mogelijk",
        sourceUrl: "https://example.invalid/object",
        citationExcerpt: "De omschrijving vermeldt dat splitsing onderzocht kan worden.",
      },
    },
  });
   assert.equal(supported.matchScore, 6);
  assert.equal(supported.scoreCap, 49);
  assert.ok(supported.scoreCapReason?.includes("kerncriteria"));
  assert.equal(supported.knownCriteria, 1);
  assert.equal(supported.scoreExplanation.find((item) => item.key === "transformation")?.status, "match");
  const negativeTransformation = scoreCatchScannerCandidate({
    sourceUrl: "https://example.invalid/object",
    featureEvidence: {
      transformation: {
        value: "Geen splitsing toegestaan",
        sourceUrl: "https://example.invalid/object",
        citationExcerpt: "De voorwaarden vermelden dat splitsing niet is toegestaan.",
      },
    },
  });
  assert.equal(negativeTransformation.matchScore, 0);
  assert.equal(negativeTransformation.scoreExplanation.find((item) => item.key === "transformation")?.status, "mismatch");
  const unknownPrice = scoreCatchScannerCandidate({
    askingPrice: 500000,
    sourceUrl: "https://example.invalid/object",
    featureEvidence: {
      asking_price: {
        value: "Onbekend",
        sourceUrl: "https://example.invalid/object",
        citationExcerpt: "De openbare tekst noemt geen prijs.",
      },
    },
  });
  assert.equal(unknownPrice.matchScore, 0);
  assert.equal(CATCH_FEATURES.length >= 10, true);
});

test("Langendijk F and 147 m2 scores zero while unknown criteria stay at zero points", () => {
  const listingUrl = "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/";
  const score = scoreCatchScannerCandidate({
    location: "Gorinchem",
    askingPrice: 525000,
    sourceUrl: listingUrl,
    featureEvidence: {
      energy_label: {
        value: "F",
        sourceUrl: listingUrl,
        citationExcerpt: "De listing vermeldt energielabel F voor de woning.",
      },
      floor_area: {
        value: "147 m² listing-oppervlak; BAG 133 m² woon/winkel",
        sourceUrl: listingUrl,
        citationExcerpt: "De Funda-listing vermeldt 147 m²; de BAG-waarde staat apart als 133 m².",
      },
    },
  });
  assert.equal(score.scoreVersion, CATCH_SCORE_VERSION);
  assert.equal(score.matchScore, 0);
  assert.equal(score.scoreCap, 39);
  assert.ok(score.scoreCapReason?.includes("energielabel of oppervlakte"));
  assert.equal(score.knownCriteria, 2);
  assert.equal(score.scoreExplanation.length, 20);
  assert.equal(score.scoreExplanation.find((item) => item.key === "energy_label")?.status, "mismatch");
  assert.equal(score.scoreExplanation.find((item) => item.key === "floor_area")?.status, "mismatch");
  assert.ok(score.scoreExplanation.filter((item) => item.status === "unknown").every((item) => item.points === 0));
  assert.ok(score.scoreExplanation.every((item) => item.explanation.trim().length > 0));
  assert.equal(score.scoreExplanation.reduce((sum, item) => sum + item.weight, 0), 100);
});

test("missing core evidence applies a visible ceiling even when many secondary criteria match", () => {
  const sourceUrl = "https://example.invalid/object";
  const evidence = Object.fromEntries([
    ["energy_label", "A"],
    ["a1_location", "A1-locatie"],
    ["waterfront", "Aan het water"],
    ["historic", "Historisch pand"],
    ["location_quality", "Uitstekende centrumlocatie"],
    ["transformation", "Splitsing mogelijk"],
    ["transformation_cost", "Zonder grote verbouwing"],
    ["owner_area", "Eigen woongedeelte 120 m²"],
    ["unit_plan", "3 appartementen van 50 m²"],
    ["apartment_rental_sale", "Appartementen zijn verhuurbaar en verkoopbaar"],
    ["parking", "Eigen parkeerplaats aanwezig"],
    ["parking_norm", "Voldoet aan de parkeernorm"],
    ["floor_area", "300 m²"],
    ["subsidies_energy", "Subsidie voor isolatie en verduurzaming"],
    ["renovation_options", "Verbouwmogelijkheden bevestigd"],
    ["rental_market", "Huurvraag onderbouwd; verkoopprijs per m² onderbouwd"],
    ["risk_assessment", "Risico's gecontroleerd en aanvaardbaar"],
    ["exit_timeline", "Exit binnen 12 maanden"],
  ].map(([key, value]) => [key, {
    value,
    sourceUrl,
    citationExcerpt: `Brononderbouwing voor ${key} is aanwezig en controleerbaar.`,
  }]));
  const score = scoreCatchScannerCandidate({ sourceUrl, featureEvidence: evidence });
  assert.ok(score.rawScore > 49);
  assert.equal(score.matchScore, 49);
  assert.equal(score.scoreCap, 49);
  assert.match(score.scoreCapReason ?? "", /permit|gebruiksbeperking/u);
  assert.equal(score.scoreExplanation.find((item) => item.key === "permit_renovation")?.points, 0);
  assert.equal(score.scoreExplanation.find((item) => item.key === "use_restrictions")?.points, 0);
});

test("feature evidence must cite the registered source host and cannot invent unsupported values", () => {
  const valid = {
    waterfront: {
      value: "Aan een gracht",
      sourceUrl: "https://example.invalid/object",
      citationExcerpt: "De omschrijving vermeldt ligging direct aan de gracht.",
    },
  };
  assert.equal(validateScannerCandidate({
    targetId: "ring1",
    title: "Grachtpand met bron",
    sourceUrl: "https://example.invalid/object",
    citationExcerpt: "Een broncitaat lang genoeg voor het kandidaatobject.",
    featureEvidence: valid,
  }, permittedSource).ok, true);
  assert.equal(validateScannerCandidate({
    targetId: "ring1",
    title: "Grachtpand zonder bron",
    sourceUrl: "https://example.invalid/object",
    citationExcerpt: "Een broncitaat lang genoeg voor het kandidaatobject.",
    featureEvidence: {
      waterfront: { ...valid.waterfront, sourceUrl: "https://other.invalid/object" },
    },
  }, permittedSource).ok, false);
  assert.equal(validateScannerCandidate({
    targetId: "ring1",
    title: "Grachtpand zonder citaat",
    sourceUrl: "https://example.invalid/object",
    citationExcerpt: "Een broncitaat lang genoeg voor het kandidaatobject.",
    featureEvidence: {
      waterfront: { ...valid.waterfront, citationExcerpt: "te kort" },
    },
  }, permittedSource).ok, false);
});

test("Eli review criteria are valid evidence keys and still require same-source citations", () => {
  const keys = ["permit_renovation", "apartment_rental_sale", "parking", "floor_area", "use_restrictions"];
  for (const key of keys) {
    assert.equal(CATCH_FEATURES.some((feature) => feature.key === key), true);
    const checked = validateScannerCandidate({
      targetId: "ring1",
      title: "Bron-onderbouwde review",
      sourceUrl: "https://example.invalid/object",
      citationExcerpt: "Een broncitaat dat bij deze kandidaat hoort.",
      featureEvidence: {
        [key]: {
          value: "Bron vermeldt dit kenmerk.",
          sourceUrl: "https://example.invalid/object",
          citationExcerpt: "De openbare bron bevestigt het genoemde kenmerk voor deze woning.",
        },
      },
    }, permittedSource);
    assert.equal(checked.ok, true, `${key} is accepted when cited`);
  }
});

test("concept conversion remains unpublished and admin publication stays behind PIN", () => {
  const draft = buildUnpublishedCatchDraft({
    actorId: "pin-admin",
    candidate: {
      targetId: "ring3-spain",
      title: "Spaans bronvermeld concept",
      address: null,
      location: "Spanje",
      askingPrice: null,
      citationExcerpt: "Een controleerbaar citaat uit de geregistreerde bron.",
      sourceName: permittedSource.name,
      sourceUrl: "https://example.invalid/spain",
    },
  });
  assert.equal(draft.isActive, false);
  assert.equal(draft.publishedAt, null);
  assert.equal(draft.ring3Region, "spain");
  assert.equal(canManageCatchScanner(false), false);
  assert.equal(canManageCatchScanner(true), true);
});

test("news citations require HTTPS and a permission-confirmed registered source", () => {
  const sources = [
    { url: "https://example.invalid/news", permissionStatus: "owner_confirmed" },
    { url: "https://revoked.invalid", permissionStatus: "revoked" },
  ];
  assert.equal(isCitationFromPermittedSource("Bron", "https://example.invalid/news/article", sources), true);
  assert.equal(isCitationFromPermittedSource("Bron", "https://revoked.invalid/article", sources), false);
  assert.equal(isCitationFromPermittedSource("Bron", "http://example.invalid/article", sources), false);
  assert.equal(isCitationFromPermittedSource(null, "https://example.invalid/article", sources), false);
  const officialSources = [{
    url: "https://repository.overheid.nl/sru",
    permissionStatus: "open_public_data",
  }];
  assert.equal(isCitationFromPermittedSource(
    "Officiële bekendmakingen",
    "https://zoek.officielebekendmakingen.nl/gmb-2026-454792.html",
    officialSources,
  ), true);
  assert.equal(isCitationFromPermittedSource(
    "Officiële bekendmakingen",
    "https://unrelated.example.test/gmb-2026-454792.html",
    officialSources,
  ), false);
});
