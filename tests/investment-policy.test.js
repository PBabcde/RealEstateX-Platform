import { certificate } from "./wws-fixture.js";
import { geocode } from "../artifacts/api-server/src/lib/investment-geocode.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADDRESS_EVIDENCE_VALIDITY_DAYS, addressEvidenceChanged, addressEvidenceExpiresAt, assessInvestment as assess, calculateReturns, classifyRegion, isAddressEvidenceExpired, verifyRegion, propertyAddress } from "../lib/investment-policy/src/index.ts";
import { calculateDealScore } from "../artifacts/api-server/src/lib/deal-score.ts";
import { calculateNetRoi } from "../artifacts/api-server/src/lib/subsidy-engine.ts";
import { createInvestorReadySheet } from "../artifacts/api-server/src/lib/investor-ready-sheet.ts";
import { analyseEnergy } from "../artifacts/api-server/src/lib/energy-analysis.ts";
import { calculateRental } from "../artifacts/api-server/src/lib/realestatex-modules.ts";

const assumptions = { rentContractSigned:'2026-11-20', rentStart:'2026-12-01', rentInitialAmount:1250,
  rentAssessmentDate:'2026-12-01', rentChanges:[], rentCertificate:certificate(), acquisitionCosts: 10000, heatPumpCosts: 9000, pvCosts: 6000,
  heatPumpKw: 5, glassGlassPv: true, vacancyPercent: 10, annualOperatingCosts: 3000,
  region: "gorinchem", radiusKm: 60, distanceKm: 60 };
const address = 'Grote Markt 1, 4201 EA Gorinchem';
const evidence = {address, status: 'matched', source:'PDOK', checkedAt:'2026-12-17', municipality:'Gorinchem',
  reference:'0512200000024649', latitude:51.82988629, longitude:4.9751045};
import { verifyRentCertificate } from '../artifacts/api-server/src/lib/rent-certificate.ts';
const assessInvestment = (input, assumptions) => assess(input, assumptions, verifyRentCertificate);
const base = { woonoppervlak:80, energyLabel:'A', address, evidence, askingPrice: 150000, renovationCost: 25000, monthlyRent: 1250 };
const assumptionsForRent = (rent, overrides = {}) => {
  const values = {...assumptions, ...overrides, rentInitialAmount: overrides.rentInitialAmount ?? rent, rentChanges: overrides.rentChanges ?? []};
  values.rentCertificate = certificate({
    date: values.rentAssessmentDate,
    ...(overrides.points === undefined ? {} : {points:overrides.points}),
    contractHistory:{signedDate:values.rentContractSigned,startDate:values.rentStart,
      firstOccupancyDate:values.rentFirstOccupancy ?? '',
      initialRent:values.rentInitialAmount,changes:values.rentChanges,evidenceReviewed:true},
  });
  return values;
};
test("exactly 7.5% gross passes even when net yield is lower; a cent below fails", () => {
  const result = assessInvestment(base, assumptions);
  assert.equal(result.totalInvestment, 200000);
  assert.equal(result.grossYieldPercent, 7.5);
  assert.equal(result.netYieldPercent, 5.25);
  assert.equal(result.eligible, true);
  assert.equal(assessInvestment({...base, monthlyRent: 1249.99}, assumptionsForRent(1249.99)).eligible, false);
  assert.equal(assessInvestment(base, {...assumptions, vacancyPercent: 100}).eligible, true);
});
test('only source evidence for the current address counts; named areas override radius', () => {
  const input = {...base, radiusKm: 60};
  assert.equal(classifyRegion(assumptions), null);
  assert.equal(classifyRegion(input), 1);
  assert.equal(verifyRegion(input).distanceKm, 0);
  assert.equal(classifyRegion({...input, address:'changed'}), null);
  assert.equal(classifyRegion({...input, radiusKm:70}), null);
  for (const municipality of ['Hilversum','Woerden']) {
    assert.equal(classifyRegion({...input, evidence:{...evidence, municipality}}), 2);
  }
  const far = {...input, evidence:{...evidence, latitude:52.7}};
  assert.equal(classifyRegion(far), null);
  assert.equal(classifyRegion({...far, evidence:{...far.evidence, latitude:NaN}}), null);
  const point = {...input, evidence:{...evidence, latitude:52.32}};
  const radiusKm = verifyRegion(point).distanceKm;
  assert.ok(radiusKm > 54 && radiusKm < 55);
  assert.equal(classifyRegion({...point, radiusKm}), 1);
  assert.equal(classifyRegion({...point, radiusKm:radiusKm-0.00001}), null);
});
test('address evidence expires after 90 days and changed source data requires another check', async () => {
  const checkedAt = Date.now();
  const old = {...evidence, checkedAt: new Date(checkedAt - ADDRESS_EVIDENCE_VALIDITY_DAYS * 86400000).toISOString()};
  const recent = {...evidence, checkedAt: new Date(checkedAt - (ADDRESS_EVIDENCE_VALIDITY_DAYS - 1) * 86400000).toISOString()};
  assert.equal(addressEvidenceExpiresAt(recent), checkedAt + 86400000);
  assert.equal(isAddressEvidenceExpired(old, checkedAt), true);
  assert.equal(isAddressEvidenceExpired(recent, checkedAt), false);
  assert.match(verifyRegion({address, evidence: old, radiusKm: 60}).detail, /Adrescontrole verlopen/);
  assert.equal(verifyRegion({address, evidence: recent, radiusKm: 60}).circle, 1);

  const property = {propertyId: 'property-test', adres: 'Dudokpark 1, 1217 JE Hilversum', updatedAt: new Date(checkedAt).toISOString()};
  const originalFetch = global.fetch;
  let reference = '0402200001578484';
  try {
    global.fetch = async () => Response.json({response: {numFound: 1, docs: [{
      bron:'BAG', type:'adres', weergavenaam:'Dudokpark 1, 1217JE Hilversum', gemeentenaam:'Hilversum',
      nummeraanduiding_id:reference, centroide_ll:'POINT(5.16920455 52.2294016)',
    }]}});
    const initial = await (await import('../artifacts/api-server/src/lib/investment-geocode.ts'))
      .checkLocation(property, true);
    reference = '0402200001578485';
    const changed = await (await import('../artifacts/api-server/src/lib/investment-geocode.ts'))
      .checkLocation(property, true, initial.evidence);
    assert.equal(changed.evidence.status, 'changed');
    assert.match(verifyRegion({address: changed.address, evidence: changed.evidence, radiusKm: 60}).detail, /Brongegevens voor dit adres zijn gewijzigd/);
    const confirmed = await (await import('../artifacts/api-server/src/lib/investment-geocode.ts'))
      .checkLocation(property, true, changed.evidence);
    assert.equal(confirmed.evidence.status, 'matched');
    assert.equal(addressEvidenceChanged(initial.evidence, confirmed.evidence), true);
  } finally {
    global.fetch = originalFetch;
  }
});
test('Flemish house number only; no fuzzy, ambiguous, malformed or failed results', async () => {
  const address = 'Grote Markt 1, 2000 Antwerpen';
  const hit = {LocationType:'basisregisters_huisnummer_afgeleidVanObject', FormattedAddress:address,
    ID:3738064, Municipality:'Antwerpen', Location:{Lat_WGS84:51.221305, Lon_WGS84:4.399159}};
  const lookup = (hits) => geocode(address, async () => Response.json({LocationResult:hits}));
  const region = evidence => classifyRegion({address, evidence, radiusKm:60});
  assert.equal(region(await lookup([hit])), 3);
  for (const hits of [[],[hit,hit],[{}],[{...hit,FormattedAddress:'Anders'}],[{...hit,LocationType:'straat'}],[{...hit,Location:undefined}]]) {
    assert.equal(region(await lookup(hits)), null);
  }
  assert.equal((await geocode(address, async () => {throw Error('timeout')})).status, 'unavailable');
});
test("missing costs, wrong capacity and non-glass-glass PV never approve", () => {
  assert.equal(assessInvestment(base).eligible, false);
  for (const patch of [{heatPumpKw: 6}, {glassGlassPv: false}, {heatPumpCosts: 0},
    {pvCosts: 0}, {acquisitionCosts: NaN}, {annualOperatingCosts: -1}]) {
    assert.equal(assessInvestment(base, {...assumptions, ...patch}).eligible, false);
  }
});
test("score and subsidies or expected value cannot override the gross BAR gate", () => {
  const input = {...base, energyScore: 100, subsidyAmount: 100000, expectedValue: 900000,
    investmentAssumptions: assumptions, transformationPotential: 100};
  assert.equal(calculateDealScore(input).decision, "GO");
  assert.equal(calculateDealScore({...input, monthlyRent: 1249.99}).decision, "HOLD");
  assert.equal(calculateDealScore({...input, investmentAssumptions: undefined}).decision, "HOLD");
  assert.equal(calculateDealScore(input).grossYield, 7.5);
  const roi = calculateNetRoi({...input, ...assumptions});
  assert.equal(roi.totalInvestment, 200000);
});
test("report, deal score and quick calculator use the identical investment denominator", () => {
  const score = calculateDealScore({...base, expectedValue: 400000, energyScore: 100,
    subsidyAmount: 0, investmentAssumptions: assumptions});
  const deal = {...base, title: "Test", region: "Gorinchem", energyLabel: "A",
    woonoppervlak: 80, expectedValue: 400000, score, investmentAssumptions: assumptions};
  const energy = analyseEnergy(deal);
  const pdf = createInvestorReadySheet({deal, energy, subsidies: []}).toString();
  assert.ok(pdf.includes("Bruto BAR: 7.50%"));
  assert.ok(pdf.includes("Netto huurrendement: 5.25%"));
  assert.ok(pdf.includes("Totale investering: EUR 200000.00"));
  assert.ok(pdf.includes("Cirkel 1"));
  assert.ok(pdf.includes("GEHAALD"));
  assert.equal(calculateRental({huurprijs: 1250, kosten: 3000, investering: 200000}).grossYield, score.grossYield);
  assert.equal(calculateRental({huurprijs: 1250, kosten: 3000, investering: 200000}).netYield, 6);
  assert.equal(calculateRental({huurprijs: 1249.99, kosten: 0, investering: 200000}).barEligible, false);
  assert.equal(calculateRental({huurprijs: 1250, kosten: 0}).barEligible, null);
  assert.equal(energy.measures.filter(m => m.name.includes("Warmtepomp")).length, 1);
  assert.equal(energy.measures.find(m => m.name.includes("Warmtepomp")).investment, 9000);
});
test("overflow and non-finite values fail rather than producing passing ratios", () => {
  assert.throws(() => calculateReturns({purchasePrice: Number.MAX_VALUE, acquisitionCosts: Number.MAX_VALUE,
    renovationCosts: 0, heatPumpCosts: 1, pvCosts: 1, monthlyRent: 1000, vacancyPercent: 0, annualOperatingCosts: 0}));
});

test('combined and split dossier fields agree or fail closed', () => {
  const property = {adres:'Grote Markt 1', postcode:'4201 EA', plaats:'Gorinchem'};
  assert.equal(propertyAddress(property), 'Grote Markt 1, 4201EA Gorinchem');
  assert.equal(propertyAddress({...property, adres:address}), address);
  assert.equal(propertyAddress({...property, adres:address, postcode:'4201EB'}), '');
  assert.equal(propertyAddress({...property, adres:address, plaats:'Utrecht'}), '');
});

test('WWS cap rechecks the same denominator and rejects excess even above required BAR', () => {
  const capped = assumptionsForRent(1250,{points:186});
  const result = assessInvestment(base,capped);
  assert.equal(result.eligible,false);
  assert.equal(result.rentReview.maximum,1228.07);
  assert.equal(result.rentReview.grossBar,1228.07*12/200000*100);
  assert.equal(result.rentReview.barPassed,false);
  assert.equal(result.rentReview.regime,'Middenhuur');
  const cheaper = {...base, askingPrice:100000};
  assert.equal(assessInvestment(cheaper,capped).eligible,false);
  assert.equal(assessInvestment({...cheaper,monthlyRent:1228.07},assumptionsForRent(1228.07,{points:186})).eligible,true);
  for(const [points, monthlyRent, regime, maximum] of [[143,950,'Sociale huur',932.93],[144,932.93,'Sociale huur',939.73],
    [144,932.94,'Middenhuur',939.73],[187,1228.07,'Middenhuur',1234.92],[187,1228.08,'Vrije sector',null],[30,500,'Sociale huur',250.26]]) {
    const r = assessInvestment({...base,monthlyRent},assumptionsForRent(monthlyRent,{points})).rentReview;
    assert.equal(r.regime,regime); assert.equal(r.maximum,maximum);
    assert.equal(r.assessedRent,Math.min(monthlyRent,maximum??Infinity));
  }
  const date='2027-01-01';
  assert.equal(assessInvestment(base,assumptionsForRent(1250,{points:186,rentContractSigned:'2026-12-20',rentStart:date,rentAssessmentDate:date})).rentReview.maximum,1263.32);
});
test('the signed-contract date selects the 1 July 2024 transition rule', () => {
  const oldContract = assumptionsForRent(1000,{
    points:144, rentContractSigned:'2024-06-30', rentStart:'2024-06-30',
    rentInitialAmount:900, rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:1000,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  const newContract = assumptionsForRent(1000,{
    points:144, rentContractSigned:'2024-07-01', rentStart:'2024-07-01',
    rentInitialAmount:900, rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:1000,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  const before = assessInvestment({...base,monthlyRent:1000},oldContract).rentReview;
  const onBoundary = assessInvestment({...base,monthlyRent:1000},newContract).rentReview;
  assert.equal(before.regime,'Vrije sector');
  assert.equal(before.maximum,null);
  assert.equal(onBoundary.regime,'Middenhuur');
  assert.equal(onBoundary.maximum,939.73);
  assert.equal(onBoundary.status,'Boven maximum');
  const datesStraddleCutoff = assumptionsForRent(1000,{
    points:144, rentContractSigned:'2024-06-30', rentStart:'2024-07-01',
    rentInitialAmount:900, rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:1000,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  const unresolved = assessInvestment({...base,monthlyRent:1000},datesStraddleCutoff).rentReview;
  assert.equal(unresolved.assessedRent,null);
  assert.match(unresolved.missing.join(' '),/afwijkende datums vragen juridische beoordeling/);
});
test('historical initial-rent boundaries and incomplete rent evidence fail closed', () => {
  const cutoffRent = assumptionsForRent(1000,{
    points:144, rentContractSigned:'2024-06-30', rentStart:'2024-06-30',
    rentInitialAmount:879.66, rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:1000,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  const aboveCutoff = assumptionsForRent(1000,{
    points:144, rentContractSigned:'2024-06-30', rentStart:'2024-06-30',
    rentInitialAmount:879.67, rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:1000,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  const stillSocial = assessInvestment({...base,monthlyRent:1000},cutoffRent).rentReview;
  assert.equal(stillSocial.maximum,939.73);
  assert.equal(stillSocial.regime,'Sociale huur');
  assert.equal(assessInvestment({...base,monthlyRent:1000},aboveCutoff).rentReview.maximum,null);
  const missingHistory = assessInvestment({...base,monthlyRent:1000},{...cutoffRent,rentChanges:[]});
  assert.equal(missingHistory.eligible,false);
  assert.equal(missingHistory.rentReview.assessedRent,null);
  assert.match(missingHistory.rentReview.missing.join(' '),/sluit aan op de oorspronkelijke huur/);
  const noEvidenceReference = assumptionsForRent(1000,{
    points:144, rentContractSigned:'2024-06-30', rentStart:'2024-06-30',
    rentInitialAmount:879.66, rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:1000,reason:'Indexatie volgens contract',evidenceReference:''}],
  });
  assert.equal(assessInvestment({...base,monthlyRent:1000},noEvidenceReference).eligible,false);
  const earlyNineties = assumptionsForRent(500,{
    points:144, rentContractSigned:'1993-12-31', rentStart:'1993-12-31', rentFirstOccupancy:'1993-07-01',
    rentInitialAmount:414.45,
    rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:500,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  assert.equal(assessInvestment({...base,monthlyRent:500},earlyNineties).rentReview.regime,'Sociale huur');
  const unsupported = assumptionsForRent(500,{
    points:144, rentContractSigned:'1988-12-31', rentStart:'1988-12-31', rentFirstOccupancy:'1988-12-01',
    rentInitialAmount:300,
    rentChanges:[{effectiveDate:'2025-01-01',monthlyRent:500,reason:'Indexatie volgens contract',evidenceReference:'HUUR-2025-01'}],
  });
  const unsupportedReview = assessInvestment({...base,monthlyRent:500},unsupported).rentReview;
  assert.equal(unsupportedReview.assessedRent,null);
  assert.match(unsupportedReview.missing.join(' '),/vóór 1 juli 1989/);
});
test('manual, partial, modified, exceptional, stale or mismatched reports fail closed', () => {
  for (const rentCertificate of [undefined,'187',assumptions.rentCertificate+'x',...[
    {date:'2026-12-02'},{area:90},{label:'B'},{bag:'0000000000000000'}, {wozCap:undefined}, {noExceptionsOrSurcharges:false}, {points:186.5}
  ].map(certificate)]) {
    const r=assessInvestment(base,{...assumptions,rentCertificate,wwsPoints:200});
    assert.equal(r.eligible,false); assert.equal(r.rentReview.assessedRent,null); assert.ok(r.rentReview.missing.length);
  }
  for(const date of ['2026-02-30','2025-12-01','2028-01-01']) {
    const dated = assumptionsForRent(1250,{rentStart:date,rentAssessmentDate:date});
    assert.equal(assessInvestment(base,dated).eligible,false);
  }
  const vl=assessInvestment({...base,evidence:{...evidence,source:'Vlaanderen',latitude:51.2}},assumptions);
  assert.equal(vl.circle,3); assert.equal(vl.rentReview.maximum,null);assert.match(vl.rentReview.status,/niet van toepassing/);
});

test('revoking one report reference blocks its deal assessment without blocking another report', () => {
  const previous = process.env.WWS_REVOKED_REPORT_REFERENCES;
  try {
    process.env.WWS_REVOKED_REPORT_REFERENCES = " OTHER-123, TEST-123 ";
    const revoked = assessInvestment(base, assumptions);
    assert.equal(revoked.eligible, false);
    assert.equal(revoked.rentReview.assessedRent, null);
    assert.match(revoked.rentReview.missing.join(" "), /WWS-rapport TEST-123 is ingetrokken/);

    const validAssumptions = {
      ...assumptions,
      rentCertificate: certificate({reference: "VALID-456"}),
    };
    const valid = assessInvestment(base, validAssumptions);
    assert.equal(valid.eligible, true);
    assert.equal(valid.rentReview.reference, "VALID-456");
  } finally {
    if (previous === undefined) delete process.env.WWS_REVOKED_REPORT_REFERENCES;
    else process.env.WWS_REVOKED_REPORT_REFERENCES = previous;
  }
});
