import { certificate } from "./wws-fixture.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import express from "express";

test("server recalculates legacy and forged approvals and keeps reports aligned", async () => {
  const name = process.env.DEALING_ROOM_TEST_DATABASE;
  if (!name || !/^dealing_room_isolation_[a-f0-9]{32}$/.test(name) ||
      decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1)) !== name) {
    throw new Error("Only run through the disposable investment-policy API test runner.");
  }
  const [{requireDb}, {default: deals}, {default: training}] = await Promise.all([
    import("../lib/db/src/index.ts"),
    import("../artifacts/api-server/src/routes/deals.ts"),
    import("../artifacts/api-server/src/routes/training.ts"),
  ]);
  const {pool} = requireDb();
  const tenantId = randomUUID();
  const ownerId = randomUUID();
  const propertyId = randomUUID();
  let server;
  const originalFetch = global.fetch;
  const originalRevokedReferences = process.env.WWS_REVOKED_REPORT_REFERENCES;
  let offline = false;
  global.fetch = async (url, options) => {
    if (new URL(url).hostname !== 'api.pdok.nl') return originalFetch(url, options);
    if (offline) throw new Error('offline');
    return Response.json({response: {numFound: 1, docs: [{bron:'BAG',type:'adres',
      weergavenaam:'Dudokpark 1, 1217JE Hilversum', gemeentenaam:'Hilversum',
      nummeraanduiding_id:'0402200001578484', centroide_ll:'POINT(5.16920455 52.2294016)'}]}});
  };
  try {
    await pool.query("INSERT INTO tenants(id,name,is_personal) VALUES($1,'Policy test',true)", [tenantId]);
    await pool.query(`INSERT INTO properties(property_id,owner_id,adres,type,bouwjaar,woonoppervlak,energielabel,kenmerken)
      VALUES($1,$2,'Dudokpark 1, 1217 JE Hilversum','Appartement',2000,80,'A','{}'::jsonb)`, [propertyId, ownerId]);
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.dbUser = {id: ownerId, tenantId, role: "owner"};
      next();
    });
    app.use("/api", deals, training);
    server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const call = (path, method = "GET", body) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers: {"content-type": "application/json"}, ...(body ? {body: JSON.stringify(body)} : {}),
    });
    const assumptions = { rentStart:'2026-12-01', rentCertificate:certificate({bag:'0402200001578484', points:160}), acquisitionCosts: 10000, heatPumpCosts: 9000, pvCosts: 6000,
      heatPumpKw: 5, glassGlassPv: true, vacancyPercent: 10, annualOperatingCosts: 3000,
      region: "gorinchem", radiusKm: 60, distanceKm: 42 };
    const input = {propertyId, title: "Policy scenario", region: "Gorinchem", askingPrice: 100000,
      renovationCost: 10000, expectedValue: 500000, monthlyRent: 1000};
    const legacy = await call("/deals", "POST", input);
    assert.equal(legacy.status, 201);
    const legacyDeal = await legacy.json();
    assert.notEqual(legacyDeal.score.decision, "GO");
    assert.equal(legacyDeal.score.assessment.eligible, false);
    const manual = await (await call(`/deals/${legacyDeal.dealId}`, "PATCH", {investmentAssumptions: {...assumptions, rentCertificate:'187', wwsPoints:187}})).json();
    assert.equal(manual.score.assessment.eligible, false);
    assert.equal(manual.score.assessment.rentReview.assessedRent, null);
    const corrected = await call(`/deals/${legacyDeal.dealId}`, "PATCH", {investmentAssumptions: assumptions});
    assert.equal(corrected.status, 200);
    const correctedDeal = await corrected.json();
    assert.equal(correctedDeal.monthlyRent, 1000);
    assert.equal(correctedDeal.score.assessment.eligible, true);
    assert.equal(correctedDeal.score.assessment.totalInvestment, 135000);
    const invalid = await call(`/deals/${legacyDeal.dealId}`, "PATCH", {investmentAssumptions: {...assumptions, radiusKm: 70}});
    assert.equal(invalid.status, 400);
    const created = await call("/training/scenarios", "POST", {...input, investmentAssumptions: assumptions});
    assert.equal(created.status, 201);
    const scenario = await created.json();
    assert.equal(scenario.qualityGatePassed, true);
    const id = scenario.scenarioId;
    const excessive = await (await call(`/training/scenarios/${id}`, 'PATCH', {monthlyRent: 1500})).json();
    assert.equal(excessive.qualityGatePassed, false);
    const saved = await (await call(`/training/scenarios/${id}`)).json();
    assert.equal(saved.score.assessment.rentReview.status, 'Boven maximum');
    assert.equal(saved.score.assessment.rentReview.barPassed, true);
    assert.equal(saved.score.assessment.rentReview.reference, 'TEST-123');
    assert.equal((await call(`/training/scenarios/${id}/promote`, 'POST', {})).status, 403);
    const change = await call(`/training/scenarios/${id}`, "PATCH", {monthlyRent: 100});
    assert.equal(change.status, 200);
    assert.equal((await change.json()).qualityGatePassed, false);
    assert.equal((await call(`/training/scenarios/${id}/promote`, "POST", {})).status, 403);
    offline = true;
    await call(`/training/scenarios/${id}`, "PATCH", {monthlyRent: 1000, investmentAssumptions: {...assumptions, region: "outside"}});
    await pool.query(`UPDATE module_data SET data = jsonb_set(jsonb_set(data,
      '{qualityGatePassed}', 'true'), '{score,totalScore}', '100')
      WHERE tenant_id=$1 AND data_key=$2`, [tenantId, `training-scenario:${id}`]);
    assert.equal((await call(`/training/scenarios/${id}/promote`, "POST", {})).status, 403);
    const listed = await (await call("/training/scenarios")).json();
    assert.equal(listed.find(item => item.scenarioId === id).qualityGatePassed, false);
    offline = false;
    await call(`/training/scenarios/${id}`, "PATCH", {investmentAssumptions: {...assumptions, region: "vlaanderen"}});
    const promotedResponse = await call(`/training/scenarios/${id}/promote`, "POST", {});
    assert.equal(promotedResponse.status, 200);
    const promoted = await promotedResponse.json();
    assert.equal(promoted.deal.score.assessment.circle, 2);
    assert.deepEqual(promoted.deal.score.assessment, promoted.scenario.score.assessment);
    const detail = await (await call(`/deals/${promoted.deal.dealId}`)).json();
    assert.deepEqual(detail.deal.score.assessment, promoted.deal.score.assessment);
    assert.equal(detail.netRoi.totalInvestment, 135000);
    const report = await call(`/deals/${promoted.deal.dealId}/investor-ready-sheet`);
    assert.equal(report.status, 200);
    const text = await report.text();
    assert.ok(text.includes("Totale investering: EUR 135000.00"));
    assert.ok(text.includes("Cirkel 2"));
    assert.ok(text.includes(`Bruto BAR: ${detail.deal.score.assessment.grossYieldPercent.toFixed(2)}%`));
    assert.match(text, /TEST-123/);
    assert.match(text, /stcrt-2025-38156/);
    assert.match(text, /Middenhuur/);
    assert.match(text, /PDOK\/BAG/);
    assert.match(text, /Hemelsbreed/);

    process.env.WWS_REVOKED_REPORT_REFERENCES = "TEST-123";
    const revokedDeal = await (await call(`/deals/${promoted.deal.dealId}`)).json();
    assert.equal(revokedDeal.deal.score.assessment.eligible, false);
    assert.match(revokedDeal.deal.score.assessment.rentReview.missing.join(" "), /WWS-rapport TEST-123 is ingetrokken/);
    assert.equal((await call(`/training/scenarios/${id}/promote`, "POST", {})).status, 403);
    const revokedSheet = await (await call(`/deals/${promoted.deal.dealId}/investor-ready-sheet`)).text();
    assert.match(revokedSheet, /WWS-rapport TEST-123 is ingetrokken/);

    const stillValid = await call("/deals", "POST", {
      ...input,
      title: "Other valid report",
      investmentAssumptions: {
        ...assumptions,
        rentCertificate: certificate({bag: "0402200001578484", points: 160, reference: "VALID-456"}),
      },
    });
    assert.equal(stillValid.status, 201);
    const stillValidDeal = await stillValid.json();
    assert.equal(stillValidDeal.score.assessment.eligible, true);
    assert.equal(stillValidDeal.score.assessment.rentReview.reference, "VALID-456");

    if (originalRevokedReferences === undefined) delete process.env.WWS_REVOKED_REPORT_REFERENCES;
    else process.env.WWS_REVOKED_REPORT_REFERENCES = originalRevokedReferences;
    await pool.query("UPDATE properties SET adres='Onbekend' WHERE property_id=$1", [propertyId]);
    const stale = await (await call(`/deals/${promoted.deal.dealId}`)).json();
    assert.equal(stale.deal.score.assessment.eligible, false);
    assert.equal(stale.deal.score.assessment.circle, null);
    assert.match(stale.deal.score.assessment.regionVerification, /gewijzigd/);
    assert.equal((await call(`/training/scenarios/${id}/promote`, 'POST', {})).status, 403);
    const staleReport = await (await call(`/deals/${promoted.deal.dealId}/investor-ready-sheet`)).text();
    assert.match(staleReport, /NIET GEHAALD/);
    assert.doesNotMatch(staleReport, /Cirkel 2/);
  } finally {
    global.fetch = originalFetch;
    if (originalRevokedReferences === undefined) delete process.env.WWS_REVOKED_REPORT_REFERENCES;
    else process.env.WWS_REVOKED_REPORT_REFERENCES = originalRevokedReferences;
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
});
