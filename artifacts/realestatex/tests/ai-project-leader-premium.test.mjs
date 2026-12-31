import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  analyzePremiumCatch,
  EMPTY_PREMIUM_INPUTS,
  isCurrentDailyCatch,
  PREMIUM_PROJECT_LEADER_DISCLAIMER,
} from "../src/lib/ai-project-leader-premium.ts";

const sourceUrl = "https://example.test/catch/daily-1";
const candidate = {
  id: "daily-catch-1",
  title: "Dagelijkse Catch",
  address: "Teststraat 1",
  summary: "Ingevoerde samenvatting",
  location: "Gorinchem",
  searchRing: "ring1",
  ring3Region: null,
  ownerEntered: true,
  askingPrice: 650_000,
  floorAreaSqm: 290,
  energyLabel: null,
  permitStatus: "not_checked",
  renovationCost: null,
  sourceLabel: "Openbare bron",
  sourceUrl,
  isActive: true,
  createdAt: "2026-12-31T00:00:00.000Z",
  updatedAt: "2026-12-31T00:00:00.000Z",
};

const fullInputs = {
  renovationLowPerSqm: "500",
  renovationHighPerSqm: "1200",
  financeShareLowPct: "50",
  financeShareHighPct: "70",
  interestLowPct: "4",
  interestHighPct: "8",
  termYears: "20",
  exitPriceLowPerSqm: "3000",
  exitPriceHighPerSqm: "4200",
  saleCostLowPct: "2",
  saleCostHighPct: "5",
  timelineLowMonths: "6",
  timelineHighMonths: "18",
};

describe("Premium AI project-leader forecast bands", () => {
  it("creates only one-, two- and three-apartment scenarios that fit usable area", () => {
    const result = analyzePremiumCatch(candidate, fullInputs);
    assert.equal(result.variants.length, 3);
    assert.equal(result.commonAreaPercent, 12);
    assert.equal(result.variants[0].usableAreaSqm, 255.2);
    assert.deepEqual(result.variants.map((variant) => variant.apartmentCount), [1, 2, 3]);
    for (const variant of result.variants) {
      assert.ok(variant.apartmentAreasSqm);
      assert.ok(variant.apartmentAreasSqm.reduce((sum, area) => sum + area, 0) <= 255.2);
      assert.equal(variant.apartmentAreasSqm.length, variant.apartmentCount);
      assert.equal(variant.status, "Bandbreedte berekend · aannames niet geverifieerd");
    }
    assert.deepEqual(result.variants[1].apartmentAreasSqm, [127.6, 127.6]);
  });

  it("calculates low/high renovation ranges for the whole building and per apartment", () => {
    const result = analyzePremiumCatch(candidate, fullInputs);
    const three = result.variants[2];
    assert.equal(three.renovationCostLow, Math.round(255.2 * 500 / 100) * 100);
    assert.equal(three.renovationCostHigh, Math.round(255.2 * 1200 / 100) * 100);
    assert.equal(three.renovationCostPerApartmentLow, Math.round(three.apartmentAreaSqm * 500 / 100) * 100);
    assert.equal(three.renovationCostPerApartmentHigh, Math.round(three.apartmentAreaSqm * 1200 / 100) * 100);
  });

  it("calculates financing payments, interest during the time band, net exit and project margin", () => {
    const result = analyzePremiumCatch(candidate, fullInputs);
    for (const variant of result.variants) {
      assert.ok(variant.loanAmountLow > 0);
      assert.ok(variant.loanAmountHigh > variant.loanAmountLow);
      assert.ok(variant.monthlyPaymentLow > 0);
      assert.ok(variant.monthlyPaymentHigh > variant.monthlyPaymentLow);
      assert.ok(variant.financingInterestLow > 0);
      assert.ok(variant.financingInterestHigh > variant.financingInterestLow);
      assert.ok(variant.netExitLow < variant.netExitHigh);
      assert.ok(variant.marginLow < variant.marginHigh);
      assert.equal(variant.timelineLowMonths, 6);
      assert.equal(variant.timelineHighMonths, 18);
    }
  });

  it("keeps missing inputs and unsupported risk factors explicitly unknown with zero points", () => {
    const result = analyzePremiumCatch(candidate, EMPTY_PREMIUM_INPUTS);
    assert.equal(result.variants.length, 3);
    assert.ok(result.variants.every((variant) => variant.renovationCostLow === null && variant.marginHigh === null));
    assert.ok(result.uncertainties.every((item) => item.state === "unknown" && item.value === null && item.points === 0));
    assert.match(result.summary, /niet door deze tool geverifieerd/u);
  });

  it("uses a user-entered timeline as an assumption, not as verified evidence", () => {
    const result = analyzePremiumCatch(candidate, {
      ...EMPTY_PREMIUM_INPUTS,
      timelineLowMonths: "10",
      timelineHighMonths: "20",
    });
    const timeline = result.uncertainties.find((item) => item.key === "timeline");
    assert.equal(timeline?.state, "assumption");
    assert.match(timeline?.value ?? "", /10–20 maanden/u);
    assert.equal(timeline?.points, 0);
  });

  it("accepts cited evidence only when its citation uses the Catch's original HTTPS source", () => {
    const result = analyzePremiumCatch({
      ...candidate,
      featureEvidence: {
        parking_norm: {
          value: "Parkeren wordt vermeld",
          citationExcerpt: "Brontekst over parkeerruimte",
          sourceUrl,
        },
        asbestos_status: {
          value: "Geen asbest",
          citationExcerpt: "Brontekst van een andere site",
          sourceUrl: "https://other.example.test/unrelated",
        },
      },
    }, EMPTY_PREMIUM_INPUTS);
    assert.equal(result.uncertainties.find((item) => item.key === "parking")?.state, "cited");
    assert.equal(result.uncertainties.find((item) => item.key === "asbestos")?.state, "unknown");
    assert.equal(result.uncertainties.find((item) => item.key === "parking")?.points, 0);
  });

  it("rejects reversed assumption bands instead of presenting a forecast", () => {
    const result = analyzePremiumCatch(candidate, {
      ...fullInputs,
      renovationLowPerSqm: "1400",
      renovationHighPerSqm: "700",
    });
    assert.ok(result.errors.some((error) => /lage grens.*hoge grens/u.test(error)));
    assert.equal(result.variants.every((variant) => variant.renovationCostLow === null), true);
  });

  it("keeps the required professional-review disclaimer", () => {
    assert.equal(
      PREMIUM_PROJECT_LEADER_DISCLAIMER,
      "Conceptprognose, geen investeringsadvies, vergunningadvies of bouwkundig advies. Laat vergunningen, brandveiligheid, fundering, asbest en kosten toetsen door bevoegde professionals.",
    );
  });

  it("rejects an AI-architect link when its Catch is no longer today's selected Catch", () => {
    assert.equal(isCurrentDailyCatch(candidate, "daily-catch-1"), true);
    assert.equal(isCurrentDailyCatch(candidate, "older-catch"), false);
    assert.equal(isCurrentDailyCatch(candidate, null), true);
    assert.equal(isCurrentDailyCatch(null, null), false);
  });

  it("wires the feature only to the protected route and current Catch of the Day", async () => {
    const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
    const page = await readFile(new URL("../src/pages/ai-projectleider-premium.tsx", import.meta.url), "utf8");
    assert.match(app, /<Route path="\/ai-projectleider-premium"><AdminProtectedPage><AiProjectleiderPremiumPage \/><\/AdminProtectedPage><\/Route>/u);
    assert.match(page, /useGetHomepageCatchOfTheDay/u);
    assert.match(page, /isCurrentDailyCatch\(dailyCatch, catchId\)/u);
    assert.match(page, /only.*daily|dagelijkse topselectie/iu);
  });
});
