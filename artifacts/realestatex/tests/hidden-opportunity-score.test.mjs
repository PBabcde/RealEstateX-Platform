import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HIDDEN_OPPORTUNITY_DISCLAIMER,
  HIDDEN_OPPORTUNITY_FILTERS,
  HIDDEN_OPPORTUNITY_SLOGAN,
  HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES,
  hiddenOpportunityStars,
  matchesHiddenOpportunityFilter,
  scoreHiddenOpportunity,
  sortByHiddenOpportunity,
} from "../src/lib/hidden-opportunity-score.ts";

const sourceUrl = "https://example.test/property/1";
const excerpt = "De bron beschrijft dit kenmerk expliciet voor het genoemde object.";
const base = {
  id: "catch-1",
  title: "Testobject",
  ownerEntered: true,
  featureEvidence: {},
};

function cited(key, value, url = sourceUrl) {
  return { [key]: { value, sourceUrl: url, citationExcerpt: excerpt } };
}

const factor = (candidate, key) => scoreHiddenOpportunity(candidate).factors.find((item) => item.key === key);

describe("Hidden Opportunity Score", () => {
  it("scores poor presentation only when source evidence says it is poor", () => {
    const scored = factor({ ...base, featureEvidence: cited("presentation", "Donkere foto's, rommelig en gedateerd interieur.") }, "poor_presentation");
    assert.equal(scored?.state, "positive");
    assert.equal(scored?.points, 1);
    assert.equal(scored?.evidence?.provenance, "cited_source");
    assert.equal(factor({ ...base, summary: "Donkere foto's, rommel en gedateerd interieur." }, "poor_presentation")?.state, "unknown");
  });

  it("awards strong plot points only at 1,000 square metres or more", () => {
    const large = factor({ ...base, featureEvidence: cited("plot_area_sqm", "1.200 m² perceel") }, "large_plot");
    const small = factor({ ...base, featureEvidence: cited("plot_area_sqm", "980 m² perceel") }, "large_plot");
    assert.equal(large?.state, "positive");
    assert.equal(large?.points, 2);
    assert.equal(small?.state, "not_signal");
    assert.equal(small?.points, 0);
    assert.equal(matchesHiddenOpportunityFilter({ ...base, featureEvidence: cited("plot_area_sqm", "1.200 m² perceel") }, "large_plot"), true);
  });

  it("recognizes evidence-backed mixed and special uses without deriving it from price", () => {
    for (const type of ["Winkel + wonen", "Kantoor + wonen", "Horeca", "School", "Kerk", "Garagebedrijf", "Zorg", "Gemeentehuis", "Politiebureau"]) {
      const result = factor({ ...base, propertyType: type }, "mixed_use");
      assert.equal(result?.state, "positive", `${type} should be a stated use-type signal`);
      assert.equal(result?.evidence?.provenance, "existing_catch_field");
    }
    const cheap = scoreHiddenOpportunity({ ...base, askingPrice: 1 });
    const expensive = scoreHiddenOpportunity({ ...base, askingPrice: 99_000_000 });
    assert.equal(cheap.points, expensive.points);
  });

  it("treats explicit vacancy as a positive signal and known occupancy as no signal", () => {
    assert.equal(factor({ ...base, vacancyStatus: "yes" }, "vacancy")?.state, "positive");
    assert.equal(factor({ ...base, vacancyStatus: "no" }, "vacancy")?.state, "not_signal");
    assert.equal(factor(base, "vacancy")?.state, "unknown");
    const conflict = factor({
      ...base,
      vacancyStatus: "no",
      featureEvidence: cited("vacancy", "Leegstaand pand"),
    }, "vacancy");
    assert.equal(conflict?.state, "unknown");
    assert.equal(conflict?.points, 0);
    assert.match(conflict?.explanation ?? "", /spreken elkaar tegen/u);
  });

  it("shows F/G as energy-upgrade potential instead of subtracting points", () => {
    const f = factor({ ...base, energyLabel: "F" }, "old_energy_label");
    assert.equal(f?.points, 1);
    assert.match(f?.explanation ?? "", /niet als automatische kwaliteitsstraf/u);
    assert.equal(factor({ ...base, energyLabel: "A" }, "old_energy_label")?.points, 0);
    assert.equal(factor(base, "old_energy_label")?.state, "unknown");
  });

  it("scores explicit transformation, competition, cosmetic-scope and mixed-zoning evidence", () => {
    const evidence = {
      ...cited("competition", "Weinig concurrentie voor dit type pand"),
      ...cited("cosmetic_investment", "Lichte opknap; uitsluitend cosmetische werkzaamheden"),
      ...cited("bestemming", "Gemengde bestemming: wonen en bedrijf zijn beide toegestaan"),
    };
    const result = scoreHiddenOpportunity({
      ...base,
      transformationPotential: "Splitsing mogelijk na vergunningonderzoek",
      featureEvidence: evidence,
    });
    assert.equal(result.factors.find((item) => item.key === "transformation")?.points, 2);
    assert.equal(result.factors.find((item) => item.key === "low_competition")?.points, 1);
    assert.equal(result.factors.find((item) => item.key === "low_cosmetic_investment")?.points, 1);
    assert.equal(result.factors.find((item) => item.key === "mixed_zoning")?.points, 1);
  });

  it("keeps absent factors unknown with zero points and lists every unknown", () => {
    const result = scoreHiddenOpportunity(base);
    assert.equal(result.points, 0);
    assert.equal(result.stars, 0);
    assert.ok(result.factors.every((item) => item.state === "unknown" && item.points === 0));
    assert.deepEqual(result.unknownFactors, result.factors.map((item) => item.key));
  });

  it("maps positive point levels to bounded zero-to-five stars and sorts by points", () => {
    assert.equal(hiddenOpportunityStars(0, 12), 0);
    assert.equal(hiddenOpportunityStars(2, 12), 1);
    assert.equal(hiddenOpportunityStars(12, 12), 5);
    assert.equal(hiddenOpportunityStars(-1, 12), 0);
    const low = { ...base, id: "low", title: "Low" };
    const high = { ...base, id: "high", title: "High", vacancyStatus: "yes", energyLabel: "F" };
    assert.deepEqual(sortByHiddenOpportunity([low, high]).map((item) => item.id), ["high", "low"]);
  });

  it("keeps source categories disconnected until feed access and reuse terms are confirmed", () => {
    const auction = HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES.find((item) => item.id === "executive_auction");
    const government = HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES.find((item) => item.id === "government_property");
    const broker = HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES.find((item) => item.id === "broker_feed");
    const publicSources = HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES.find((item) => item.id === "existing_public_sources");
    assert.deepEqual(auction?.sourceTypes, ["Openbare Verkoop", "Veilingnotaris", "Troostwijk", "Funda executieveilingen"]);
    assert.deepEqual(government?.sourceTypes, ["Rijksvastgoedbedrijf", "Gemeente", "School", "Politiebureau", "Zorg"]);
    assert.equal(auction?.status, "not_connected");
    assert.equal(government?.status, "not_connected");
    assert.equal(broker?.credentialRequirement, "required");
    assert.equal(broker?.credentialRequired, true);
    assert.equal(broker?.permissionRequirement, "written_permission");
    assert.equal(broker?.permissionRequired, true);
    assert.equal(publicSources?.status, "partial_existing_enrichment");
    for (const category of HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES) {
      assert.ok(category.permittedSourceNote.length > 20);
      assert.equal(category.permissionRequired, true);
      assert.ok(category.permissionRequirement);
      assert.ok(category.credentialRequirement);
    }
  });

  it("publishes the exact slogan, disclaimer and the requested dream-filter labels", () => {
    assert.equal(HIDDEN_OPPORTUNITY_SLOGAN, "Niet het goedkoopste object van vandaag, maar het object met de meeste verborgen potentie.");
    assert.match(HIDDEN_OPPORTUNITY_DISCLAIMER, /geen garantie.*geen bouwtekening of vergunningadvies/u);
    assert.deepEqual(HIDDEN_OPPORTUNITY_FILTERS.map((item) => item.label), [
      "Alle objecten", "Groot perceel", "Oud label", "Leegstaand", "Winkel", "Kerk",
      "School", "Bedrijfspand", "Kantoor", "Executieveiling", "Transformatie", "Splitsing mogelijk",
    ]);
  });

  it("matches auction filters only from an existing explicit source name", () => {
    assert.equal(matchesHiddenOpportunityFilter({ ...base, sourceLabel: "Troostwijk" }, "auction"), true);
    assert.equal(matchesHiddenOpportunityFilter({ ...base, sourceLabel: "PDOK/BAG" }, "auction"), false);
    assert.equal(matchesHiddenOpportunityFilter(base, "all"), true);
  });
});
