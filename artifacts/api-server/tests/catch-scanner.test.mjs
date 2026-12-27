import assert from "node:assert/strict";
import test from "node:test";
import {
  CATCH_FEATURES,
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
    permissionStatus: "owner_confirmed",
    targetIds: ["ring1"],
  }]).state, "connector_unavailable");
});

test("a successful empty run and a failed run stay distinguishable from no linked source", () => {
  const sources = [{ permissionStatus: "owner_confirmed", targetIds: ["ring1"] }];
  assert.deepEqual(
    getCatchScannerTargetStatusAfterRun("ring1", sources, null),
    {
      state: "connector_unavailable",
      explanation: "Toestemming is door de eigenaar bevestigd, maar er is nog geen werkende connector gekoppeld.",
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
  assert.equal(supported.matchScore, 15);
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
});
