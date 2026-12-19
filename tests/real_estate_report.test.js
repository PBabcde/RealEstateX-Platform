import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { certificate } from "./wws-fixture.js";
import { GetPropertyReportResponse } from "../lib/api-zod/src/index.ts";
import { calculateDealScore } from "../artifacts/api-server/src/lib/deal-score.ts";
import {
  generateRealEstateReport,
  selectCurrentPropertyDeal,
} from "../artifacts/api-server/src/lib/real-estate-report.ts";
import { renderRealEstateReportPdf } from "../artifacts/api-server/src/lib/real-estate-report-pdf.ts";

function property(overrides = {}) {
  return {
    propertyId: "report-test-1",
    ownerId: "owner-1",
    naam: "Testpand",
    adres: "Voorbeeldstraat 8",
    postcode: "1234 AB",
    plaats: "Utrecht",
    type: "Appartement",
    bouwjaar: 1990,
    woonoppervlak: 80,
    energielabel: "B",
    huurprijs: 1250,
    marktwaarde: 300000,
    ...overrides,
  };
}

function assessedDeal(overrides = {}) {
  const address = "Grote Markt 1, 4201 EA Gorinchem";
  const assumptions = {
    acquisitionCosts: 10000,
    heatPumpCosts: 9000,
    pvCosts: 6000,
    heatPumpKw: 5,
    glassGlassPv: true,
    vacancyPercent: 10,
    annualOperatingCosts: 3000,
    radiusKm: 60,
    rentStart: "2026-12-01",
    rentCertificate: certificate(),
  };
  const evidence = {
    address,
    status: "matched",
    source: "PDOK",
    checkedAt: "2026-12-17",
    municipality: "Gorinchem",
    reference: "0512200000024649",
    latitude: 51.82988629,
    longitude: 4.9751045,
  };
  const deal = {
    dealId: "deal-report-1",
    propertyId: "report-test-1",
    ownerId: "owner-1",
    address,
    evidence,
    propertyRevision: "current",
    title: "Rapporttest",
    region: "Gorinchem",
    propertyType: "Appartement",
    energyLabel: "A",
    woonoppervlak: 80,
    askingPrice: 150000,
    renovationCost: 25000,
    expectedValue: 400000,
    monthlyRent: 1250,
    investmentAssumptions: assumptions,
    status: "REVIEW",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    ...overrides,
  };
  deal.score = calculateDealScore({
    ...deal,
    energyScore: 100,
    subsidyAmount: 0,
  });
  return deal;
}

test("report calculates yield thresholds precisely and labels its denominator", () => {
  const cases = [
    [3.99, 100, 120000 / 3.99, "Laag"],
    [4, 100, 120000 / 3.999, "Laag"],
    [4, 100, 120000 / 4, "Gemiddeld"],
    [7, 100, 120000 / 7, "Gemiddeld"],
    [7.01, 100, 120000 / 7.01, "Sterk"],
  ];
  for (const [expected, monthlyRent, marketValue, classification] of cases) {
    const report = generateRealEstateReport(property({ huurprijs: monthlyRent, marktwaarde: marketValue }));
    assert.equal(report.profitability.gross_yield_percent, expected);
    assert.equal(report.profitability.classification, classification);
    assert.match(report.profitability.basis, /marktwaarde/);
  }
});

test("report indicates missing inputs instead of inventing a yield", () => {
  for (const values of [
    { huurprijs: null, marktwaarde: 300000 },
    { huurprijs: 1000, marktwaarde: null },
    { huurprijs: 1000, marktwaarde: 0 },
  ]) {
    const report = generateRealEstateReport(property(values));
    assert.equal(report.profitability.gross_yield_percent, null);
    assert.equal(report.profitability.classification, "Onvoldoende gegevens");
    assert.match(report.profitability.note, /Vul een geldige huurprijs/);
  }
});

test("energy recommendations respect the documented score bands", () => {
  for (const [label, recommendation] of [
    ["C", "Optimalisatie aanbevolen"],
    ["B", "Optimalisatie aanbevolen"],
    ["A", "Optimalisatie aanbevolen"],
    ["A+", "Hoogwaardig vastgoedprofiel"],
    ["D", "Verduurzaming aanbevolen"],
  ]) {
    assert.equal(generateRealEstateReport(property({ energielabel: label })).recommendation, recommendation);
  }
  const report = generateRealEstateReport(property());
  assert.match(report.disclaimer, /geen taxatie/);
  assert.match(report.profitability.note, /niet de BAR op totale investering/);
});

test("report uses the current deal assessment without mixing it with market yield", () => {
  const deal = assessedDeal();
  const report = generateRealEstateReport(property(), deal);
  const assessment = deal.score.assessment;
  assert.equal(assessment.eligible, true);
  assert.equal(report.profitability.classification, "Gemiddeld");
  assert.equal(report.investment_policy.status, "GO");
  assert.equal(report.investment_policy.eligible, assessment.eligible);
  assert.equal(report.investment_policy.gross_bar_percent, assessment.grossYieldPercent);
  assert.equal(
    report.investment_policy.post_rent_review_gross_bar_percent,
    assessment.rentReview.grossBar,
  );
  assert.equal(report.investment_policy.total_investment_eur, assessment.totalInvestment);
  assert.equal(report.investment_policy.minimum_gross_bar_percent, 7.5);
  assert.equal(report.investment_policy.circle, assessment.circle);
  assert.equal(report.investment_policy.region_verification, assessment.regionVerification);
  assert.equal(report.investment_policy.source_deal_id, deal.dealId);
  assert.match(report.investment_policy.basis, /totale investering/);
  assert.doesNotThrow(() => GetPropertyReportResponse.parse(report));
});

test("missing investment assumptions stay non-approving and request reassessment", () => {
  const report = generateRealEstateReport(property());
  assert.equal(report.investment_policy.status, "HERBEOORDELING NODIG");
  assert.equal(report.investment_policy.eligible, false);
  assert.equal(report.investment_policy.gross_bar_percent, null);
  assert.match(report.investment_policy.reasons.join(" "), /herbeoordeling nodig/);

  const incompleteDeal = assessedDeal({ investmentAssumptions: undefined });
  const incompleteReport = generateRealEstateReport(property(), incompleteDeal);
  assert.equal(incompleteReport.investment_policy.status, "HERBEOORDELING NODIG");
  assert.equal(incompleteReport.investment_policy.eligible, false);
  assert.match(incompleteReport.investment_policy.reasons.join(" "), /opnieuw toetsen/);
});

test("report selects the latest deal only for the same property owner", () => {
  const current = assessedDeal({ dealId: "deal-current", updatedAt: "2026-12-17T12:00:00.000Z" });
  const older = assessedDeal({ dealId: "deal-older", updatedAt: "2026-12-16T12:00:00.000Z" });
  const otherOwner = assessedDeal({ dealId: "deal-other-owner", ownerId: "owner-2", updatedAt: "2026-12-18T12:00:00.000Z" });
  assert.equal(selectCurrentPropertyDeal([older, otherOwner, current], property()), current);
});

test("PDF contains all seven report sections and a valid PDF signature", async () => {
  const report = generateRealEstateReport(property());
  const pdf = await renderRealEstateReportPdf(report);
  assert.equal(pdf.toString("latin1", 0, 8), "%PDF-1.3");
  const source = execFileSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" });
  const info = execFileSync("pdfinfo", ["-"], { input: pdf, encoding: "utf8" });
  const pages = Number(info.match(/^Pages:\s+(\d+)/m)?.[1]);
  assert.ok(pages >= 1 && pages <= 2, `Expected a concise one- or two-page report, got ${pages} pages`);
  for (const section of [
    "Vastgoedrapport", "1. Vastgoedobject", "2. Financiële analyse",
    "3. Energy Brain-analyse", "4. Aanbevolen maatregel",
    "5. Geschatte jaarlijkse besparing", "6. Indicatieve terugverdientijd",
    "7. Eindconclusie", "Voorbeeldstraat 8",
    "Afzonderlijke RealEstateX-beleidstoets", "HERBEOORDELING NODIG",
    "7,5%", "Bruto BAR = jaarhuur", "Geen geldige cirkel",
  ]) assert.ok(source.includes(section), `PDF missing section or property text: ${section}`);

  const approvedReport = generateRealEstateReport(property(), assessedDeal());
  const approvedPdf = await renderRealEstateReportPdf(approvedReport);
  const approvedSource = execFileSync("pdftotext", ["-", "-"], {
    input: approvedPdf,
    encoding: "utf8",
  });
  for (const detail of ["GO", "Cirkel 1", "PDOK/BAG", "deal-report-1"]) {
    assert.ok(approvedSource.includes(detail), `PDF missing policy detail: ${detail}`);
  }
});

test("property report and PDF show a revoked WWS reference without affecting other references", async () => {
  const previous = process.env.WWS_REVOKED_REPORT_REFERENCES;
  try {
    process.env.WWS_REVOKED_REPORT_REFERENCES = "TEST-123";
    const revokedDeal = assessedDeal();
    const revokedReport = generateRealEstateReport(property(), revokedDeal);
    assert.equal(revokedDeal.score.assessment.eligible, false);
    assert.equal(revokedReport.investment_policy.eligible, false);
    assert.match(revokedReport.investment_policy.reasons.join(" "), /WWS-rapport TEST-123 is ingetrokken/);
    const revokedPdf = await renderRealEstateReportPdf(revokedReport);
    const revokedSource = execFileSync("pdftotext", ["-", "-"], {
      input: revokedPdf,
      encoding: "utf8",
    });
    assert.ok(revokedSource.includes("WWS-rapport TEST-123 is ingetrokken"));

    const validDeal = assessedDeal({
      investmentAssumptions: {
        ...assessedDeal().investmentAssumptions,
        rentCertificate: certificate({reference: "VALID-456"}),
      },
    });
    assert.equal(validDeal.score.assessment.eligible, true);
    assert.equal(generateRealEstateReport(property(), validDeal).investment_policy.eligible, true);
  } finally {
    if (previous === undefined) delete process.env.WWS_REVOKED_REPORT_REFERENCES;
    else process.env.WWS_REVOKED_REPORT_REFERENCES = previous;
  }
});
