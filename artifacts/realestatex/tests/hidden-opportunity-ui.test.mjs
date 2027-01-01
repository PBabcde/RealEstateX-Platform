import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../src/", import.meta.url);
const app = readFileSync(new URL("App.tsx", root), "utf8");
const publicCatch = readFileSync(new URL("components/homepage-modules.tsx", root), "utf8");
const admin = readFileSync(new URL("pages/homepage-management.tsx", root), "utf8");
const detail = readFileSync(new URL("pages/catch-creation.tsx", root), "utf8");
const eliScoring = readFileSync(new URL("lib/catch-golden.ts", root), "utf8");
const panel = readFileSync(new URL("components/hidden-opportunity-panel.tsx", root), "utf8");

test("Hidden Opportunity stays private to the protected object detail and admin concept cards", () => {
  assert.match(app, /<Route path="\/control-room\/catch-creatie"><AdminProtectedPage><CatchCreationPage \/><\/AdminProtectedPage><\/Route>/u);
  assert.match(app, /<Route path="\/control-room\/homepage"><AdminProtectedPage><HomepageManagement \/><\/AdminProtectedPage><\/Route>/u);
  assert.match(detail, /selected && <HiddenOpportunityPanel/u);
  assert.match(detail, /scoreHiddenOpportunity\(selected\)/u);
  assert.match(detail, /showSourceCategories/u);
  assert.match(admin, /<HiddenOpportunityPanel candidate=\{item\} assessment=\{scoreHiddenOpportunity\(item\)\} compact \/>/u);
  assert.doesNotMatch(publicCatch, /HiddenOpportunityPanel|scoreHiddenOpportunity|hidden-opportunity-score/u);
  assert.doesNotMatch(eliScoring, /hidden-opportunity-score|scoreHiddenOpportunity/u);
});

test("admin Catch list wires every dream filter and score-based sorting without changing publication handlers", () => {
  assert.match(admin, /<HiddenOpportunityFilterChips/u);
  assert.match(admin, /matchesHiddenOpportunityFilter\(item, hiddenFilter\)/u);
  assert.match(admin, /sortByHiddenOpportunity\(filtered\)/u);
  assert.match(admin, /button-toggle-catch-\$\{item\.id\}/u);
  assert.match(admin, /button-approve-catch-\$\{item\.id\}/u);
  assert.match(admin, /button-delete-catch-\$\{item\.id\}/u);
  assert.match(admin, /empty-hidden-opportunity-filter/u);
});

test("panel labels the extra score, displays evidence or unknowns, and never claims live feed access", () => {
  assert.match(panel, /Aanvullende Hidden Opportunity-lens/u);
  assert.match(panel, /assessment\.slogan/u);
  assert.match(panel, /assessment\.stars/u);
  assert.match(panel, /assessment\.points.*assessment\.maxPoints/u);
  assert.match(panel, /scoreEliCriteria\(candidate\)/u);
  assert.match(panel, /Eli Catch-score/u);
  assert.match(panel, /aparte potentie-indicatie en verandert de Eli-score niet/u);
  assert.match(eliScoring, /export function scoreEliCriteria/u);
  assert.match(panel, /Onbekend · geen punten toegekend/u);
  assert.match(panel, /Geen live aanbod- of feedstatus/u);
  assert.match(panel, /category\.permittedSourceNote/u);
  assert.match(panel, /category\.permissionRequired/u);
  assert.match(panel, /category\.credentialRequired/u);
});
