import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const landing = readFileSync(
  new URL("../src/pages/landing.tsx", import.meta.url),
  "utf8",
);

test("Catch and Golden actions are in the first homepage action group", () => {
  const quickActions = landing.indexOf('data-testid="section-homepage-quick-actions"');
  const scenarios = landing.indexOf('data-testid="section-scenario-guides"');

  assert.notEqual(quickActions, -1);
  assert.ok(scenarios > quickActions);
  assert.match(landing.slice(quickActions, scenarios), /data-testid="link-quick-catch"/u);
  assert.match(landing.slice(quickActions, scenarios), /data-testid="link-quick-golden"/u);
  assert.match(landing, /data-testid="button-hero-catch"/u);
  assert.match(landing, /data-testid="button-hero-golden"/u);
});

test("homepage labels the existing source scanner as admin-only and avoids live-feed claims", () => {
  const quickActions = landing.slice(
    landing.indexOf('data-testid="section-homepage-quick-actions"'),
    landing.indexOf('data-testid="section-scenario-guides"'),
  );

  assert.match(quickActions, /href="\/control-room\/homepage"/u);
  assert.match(quickActions, /Beheer · bestaande PIN-toegang/u);
  assert.match(quickActions, /geen live web- of Funda-scan/u);
  assert.match(quickActions, /geen live woningaanbodfeed/u);
  assert.match(quickActions, /href="\/cirkel-1\/preview"/u);
  assert.match(landing, /id="catch-of-the-day"/u);
});
