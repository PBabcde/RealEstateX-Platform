import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  calculateCatchSplitScenario,
  getAmsterdamDayKey,
  getDailyCatchSelection,
  groupCatchArchiveByDay,
  isValidCatchSourceInput,
} from "../src/lib/catch-creation.ts";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const catchAdminSource = readFileSync(new URL("../src/pages/homepage-management.tsx", import.meta.url), "utf8");
const catchCreationSource = readFileSync(new URL("../src/pages/catch-creation.tsx", import.meta.url), "utf8");

test("Catch entry requires a name and a real HTTPS URL without credentials", () => {
  assert.equal(isValidCatchSourceInput("Bron", "https://example.invalid/property"), true);
  assert.equal(isValidCatchSourceInput("", "https://example.invalid/property"), false);
  assert.equal(isValidCatchSourceInput("Bron", ""), false);
  assert.equal(isValidCatchSourceInput("Bron", "http://example.invalid/property"), false);
  assert.equal(isValidCatchSourceInput("Bron", "https://user:pass@example.invalid/property"), false);
  assert.match(catchAdminSource, /Bronnaam \*<input required/u);
  assert.match(catchAdminSource, /Bron-URL \*<input required type="url"/u);
});

test("daily Catch ranks by Golden score and freshness, caps at three, and rotates predictably", () => {
  const items = [
    { id: "old", title: "Older property", summary: "Large property", location: "Gorinchem", askingPrice: 500000, isActive: true, publishedAt: "2026-12-17T00:00:00.000Z" },
    { id: "fresh-a", title: "Fresh A", summary: "Large property", location: "Gorinchem", askingPrice: 500000, isActive: true, publishedAt: "2026-12-19T00:00:00.000Z" },
    { id: "fresh-b", title: "Fresh B", summary: "Large property", location: "Gorinchem", askingPrice: 500000, isActive: true, publishedAt: "2026-12-20T00:00:00.000Z" },
    { id: "fresh-c", title: "Fresh C", summary: "Large property", location: "Gorinchem", askingPrice: 500000, isActive: true, publishedAt: "2026-12-21T00:00:00.000Z" },
    { id: "draft", title: "Draft", summary: "Large property", location: "Gorinchem", askingPrice: 500000, isActive: false, publishedAt: null },
  ];
  const dayOne = getDailyCatchSelection(items, "2026-12-21");
  const dayTwo = getDailyCatchSelection(items, "2026-12-22");
  assert.equal(dayOne.length, 3);
  assert.deepEqual(new Set(dayOne.map(({ candidate }) => candidate.id)), new Set(["fresh-a", "fresh-b", "fresh-c"]));
  assert.deepEqual(dayOne.map(({ candidate }) => candidate.id), getDailyCatchSelection(items, "2026-12-21").map(({ candidate }) => candidate.id));
  assert.notDeepEqual(dayOne.map(({ candidate }) => candidate.id), dayTwo.map(({ candidate }) => candidate.id));
  assert.ok(!dayOne.some(({ candidate }) => candidate.id === "old" || candidate.id === "draft"));
});

test("Amsterdam day keys and published archive groups use the local publication day", () => {
  assert.equal(getAmsterdamDayKey("2026-12-21T23:30:00.000Z"), "2026-12-22");
  const groups = groupCatchArchiveByDay([
    { id: "late", title: "Late publication", isActive: false, publishedAt: "2026-12-21T23:30:00.000Z" },
    { id: "early", title: "Earlier publication", isActive: false, publishedAt: "2026-12-21T10:00:00.000Z" },
    { id: "active", title: "Still active", isActive: true, publishedAt: "2026-12-21T10:00:00.000Z" },
    { id: "draft", title: "Never published", isActive: false, publishedAt: null },
  ]);
  assert.deepEqual(groups.map(({ day, items }) => [day, items.map(({ id }) => id)]), [
    ["2026-12-22", ["late"]],
    ["2026-12-21", ["early"]],
  ]);
});

test("two-unit rental and sale scenarios calculate totals with each cost counted once", () => {
  const result = calculateCatchSplitScenario({
    purchasePrice: 500000,
    acquisitionCosts: 20000,
    unitCount: 2,
    renovationPerUnit: 30000,
    heatPumpInstalledCost: 10000,
    pvInstalledCost: 15000,
    ownerUseUnits: 1,
    monthlyRentPerUnit: 1500,
    salePricePerUnit: 250000,
  });
  assert.equal(result.totalInvestment, 605000);
  assert.equal(result.rentedUnits, 1);
  assert.equal(result.saleUnits, 1);
  assert.equal(result.annualGrossRent, 18000);
  assert.equal(result.grossBarPercent, 18000 / 605000 * 100);
  assert.equal(result.paybackYears, 605000 / 18000);
  assert.equal(result.saleProceeds, 250000);
  assert.equal(result.saleReturnPercent, (250000 - 605000) / 605000 * 100);
  assert.deepEqual(result.missingInvestmentInputs, []);
  assert.equal(result.permitCheckRequired, true);
  assert.equal(result.wwsCheckRequired, true);
});

test("three-unit rental and sale scenarios keep the alternatives separate", () => {
  const result = calculateCatchSplitScenario({
    purchasePrice: 500000,
    acquisitionCosts: 20000,
    unitCount: 3,
    renovationPerUnit: 30000,
    heatPumpInstalledCost: 10000,
    pvInstalledCost: 15000,
    ownerUseUnits: 1,
    monthlyRentPerUnit: 1500,
    salePricePerUnit: 260000,
  });
  assert.equal(result.totalInvestment, 635000);
  assert.equal(result.rentedUnits, 2);
  assert.equal(result.saleUnits, 2);
  assert.equal(result.annualGrossRent, 36000);
  assert.equal(result.saleProceeds, 520000);
  assert.equal(result.grossBarPercent, 36000 / 635000 * 100);
  assert.equal(result.saleReturnPercent, (520000 - 635000) / 635000 * 100);
});

test("unknown or invalid inputs remain unknown and block misleading totals", () => {
  const result = calculateCatchSplitScenario({
    purchasePrice: 500000,
    acquisitionCosts: null,
    unitCount: 3,
    renovationPerUnit: null,
    heatPumpInstalledCost: null,
    pvInstalledCost: 0,
    ownerUseUnits: Number.NaN,
    monthlyRentPerUnit: 1500,
    salePricePerUnit: 200000,
  });
  assert.equal(result.totalInvestment, null);
  assert.equal(result.annualGrossRent, null);
  assert.equal(result.saleProceeds, null);
  assert.equal(result.grossBarPercent, null);
  assert.equal(result.saleReturnPercent, null);
  assert.deepEqual(result.missingInvestmentInputs, [
    "aankoopkosten",
    "verbouwkosten per eenheid",
    "geïnstalleerde warmtepomp",
    "aantal eenheden eigen gebruik",
  ]);
});

test("scenario stays inside PIN-protected admin route and labels assumptions", () => {
  assert.match(appSource, /path="\/control-room\/catch-creatie"[\s\S]*?<AdminProtectedPage>[\s\S]*?<CatchCreationPage/u);
  assert.match(catchCreationSource, /testId="input-scenario-acquisition-costs"/u);
  assert.match(catchCreationSource, /testId="input-scenario-heat-pump"/u);
  assert.match(catchCreationSource, /testId="input-scenario-pv"/u);
  assert.match(catchCreationSource, /select-scenario-location-class[\s\S]*?A-locatie · eigen inschatting[\s\S]*?Onbekend/u);
  assert.match(catchCreationSource, /verandert de berekening niet/u);
  assert.match(catchCreationSource, /Locatie-inschatting[\s\S]*?value=\{locationClassLabel\}/u);
  assert.match(catchCreationSource, /Vergunning[\s\S]*?WWS/u);
});
