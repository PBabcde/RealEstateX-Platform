import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  attemptProjectLeaderGeneration,
  buildProjectLeaderReport,
  PROJECT_LEADER_AGENTS,
} from "../src/lib/ai-project-leader-agents.ts";

const candidate = {
  id: "catch-school",
  title: "Voormalige school met woonruimte",
  address: "Teststraat 10",
  summary: "Ingevoerde objectomschrijving",
  location: "Gorinchem centrum",
  searchRing: "ring1",
  ring3Region: null,
  ownerEntered: true,
  propertyType: "School met wonen",
  transformationPotential: "Splitsingspotentieel te onderzoeken",
  askingPrice: 650_000,
  floorAreaSqm: 290,
  energyLabel: "F",
  permitStatus: "not_checked",
  renovationCost: null,
  vacancyStatus: null,
  monumentStatus: null,
  sourceLabel: "Testbron",
  sourceUrl: "https://example.test/object",
  isActive: true,
  createdAt: "2027-01-01T00:00:00.000Z",
  updatedAt: "2027-01-01T00:00:00.000Z",
  featureEvidence: {
    former_use: {
      value: "Voormalige school",
      sourceUrl: "https://example.test/history",
      citationExcerpt: "De bron beschrijft het pand als voormalige school.",
      sourceName: "Historische bron",
    },
    plot_area_sqm: {
      value: "1.200 m² perceel",
      sourceUrl: "https://example.test/plot",
      citationExcerpt: "De kadastrale beschrijving vermeldt 1.200 m² perceel.",
      sourceName: "Open bron",
    },
    corner_location: {
      value: "Hoekligging",
      sourceUrl: "http://example.test/corner",
      citationExcerpt: "Deze onveilige link mag geen bewijs opleveren.",
      sourceName: "Onveilige bron",
    },
  },
};

describe("RealEstateX five-agent project-leader report", () => {
  it("returns five named, honestly rule-based agent cards", () => {
    const report = buildProjectLeaderReport(candidate, "Teststraat 10", new Date("2027-01-01T12:00:00.000Z"));
    assert.deepEqual(report.agents.map((agent) => agent.name), ["ScoutX", "AnalystX", "ArchitectX", "EnergyX", "InvestmentX"]);
    assert.equal(report.agents.length, 5);
    assert.ok(report.agents.every((agent) => agent.method.includes("regelgebaseerd")));
    assert.ok(report.agents.every((agent) => agent.nextCheck.trim().length > 0));
    assert.match(report.agents[0].summary, /geen aanbodfeed/u);
  });

  it("keeps the Eli score and Hidden Opportunity score as separate views", () => {
    const report = buildProjectLeaderReport(candidate);
    assert.ok(report.eliScore);
    assert.ok(report.hiddenOpportunity);
    assert.ok(report.eliScore.criteria.length > 0);
    assert.equal(report.hiddenOpportunity.factors.length, 9);
  });

  it("creates the existing rule-based owner-use concept when its usable area fits", () => {
    const report = buildProjectLeaderReport(candidate);
    assert.ok(report.architect);
    assert.ok(report.architect.variants.some((variant) => variant.id === "own-100-plus-3x50"));
    assert.match(report.architect.disclaimer, /geen bouwtekening en geen vergunningadvies/u);
  });

  it("uses evidence-gated X-Factor signals and leaves unsupported claims unknown", () => {
    const report = buildProjectLeaderReport(candidate);
    const formerUse = report.xFactor.criteria.find((item) => item.id === "former_use");
    const largePlot = report.xFactor.criteria.find((item) => item.id === "large_plot");
    const corner = report.xFactor.criteria.find((item) => item.id === "corner");
    assert.equal(formerUse?.state, "signal");
    assert.equal(formerUse?.points, 2);
    assert.equal(largePlot?.state, "signal");
    assert.equal(largePlot?.points, 2);
    assert.equal(corner?.state, "unknown");
    assert.equal(corner?.points, 0);
    assert.equal(report.xFactor.points, 4);
    assert.equal(report.xFactor.stars, 2);
  });

  it("labels renovation, financing, and sale-price estimates as assumptions or unknown", () => {
    const report = buildProjectLeaderReport(candidate);
    const investment = report.agents.find((agent) => agent.id === "investmentx");
    assert.match(investment?.summary ?? "", /€750–€1\.250\/m²/u);
    assert.match(investment?.summary ?? "", /€1\.250–€2\.000\/m²/u);
    assert.match(investment?.summary ?? "", /10–15%/u);
    assert.match(investment?.summary ?? "", /onbekend — geen brongebonden verkoopprijs per m²/u);
    assert.ok(investment?.unknowns.some((item) => /huurvraag/u.test(item)));
  });

  it("parses a cited Dutch sale price before estimating purchase-recovery area", () => {
    const report = buildProjectLeaderReport({
      ...candidate,
      featureEvidence: {
        ...candidate.featureEvidence,
        sale_price_per_sqm: {
          value: "€3.500 per m²",
          sourceUrl: "https://example.test/local-sales",
          citationExcerpt: "Gedateerde lokale verkoopreferentie met bronvermelding.",
        },
      },
    });
    const investment = report.agents.find((agent) => agent.id === "investmentx");
    assert.match(investment?.summary ?? "", /186 m² op basis van geciteerd €3\.500\/m²/u);
  });

  it("shows permission-gated source categories without claiming connected auction or government supply", () => {
    const report = buildProjectLeaderReport(candidate);
    const auction = report.sourceInventory.find((item) => item.id === "executive_auction");
    const government = report.sourceInventory.find((item) => item.id === "government_property");
    const broker = report.sourceInventory.find((item) => item.id === "broker_feed");
    assert.equal(auction?.status, "not_connected");
    assert.equal(auction?.permissionRequired, true);
    assert.equal(government?.status, "not_connected");
    assert.equal(broker?.credentialRequired, true);
    assert.equal(report.sourceCatalog.find((item) => item.id === "ep-online")?.detail.includes("Zonder key geen verzoek"), true);
    assert.equal(report.sourceCatalog.find((item) => item.id === "funda")?.status, "Niet opgehaald");
  });

  it("treats a free-text idea as intake only and does not fabricate object facts", () => {
    const report = buildProjectLeaderReport(null, "Een oude kerk ergens aan het water");
    assert.equal(report.eliScore, null);
    assert.equal(report.architect, null);
    assert.equal(report.xFactor.points, 0);
    assert.ok(report.xFactor.criteria.every((item) => item.state === "unknown"));
    assert.match(report.agents[0].summary, /geen object opgehaald/u);
  });

  it("keeps prior report unchanged on empty intake or generation failure", () => {
    const previous = buildProjectLeaderReport(candidate);
    const empty = attemptProjectLeaderGeneration(null, "  ", previous);
    assert.equal(empty.ok, false);
    assert.equal(empty.report, previous);
    const failed = attemptProjectLeaderGeneration(candidate, "", previous, () => {
      throw new Error("test failure");
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.report, previous);
    assert.match(failed.message, /ongewijzigd/u);
  });

  it("includes the source inventory, disclaimer, and three next checks in the panel", async () => {
    const source = await readFile(new URL("../src/components/project-leader-agents-panel.tsx", import.meta.url), "utf8");
    const report = buildProjectLeaderReport(candidate);
    assert.equal(report.nextChecks.length, 3);
    assert.match(source, /Broninventaris/u);
    assert.match(source, /Dit object is uniek omdat/u);
    assert.match(source, /EP-Online doet zonder/u);
    assert.match(source, /PROJECT_LEADER_DISCLAIMER/u);
    assert.equal(PROJECT_LEADER_AGENTS.length, 5);
  });
});
