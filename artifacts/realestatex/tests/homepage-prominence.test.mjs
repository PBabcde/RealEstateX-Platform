import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const landing = readFileSync(
  new URL("../src/pages/landing.tsx", import.meta.url),
  "utf8",
);
const homepageModules = readFileSync(
  new URL("../src/components/homepage-modules.tsx", import.meta.url),
  "utf8",
);

test("Catch and Golden are prominent on the public homepage", () => {
  assert.match(landing, /data-testid="button-hero-catch"/u);
  assert.match(landing, /data-testid="button-hero-golden"/u);
  assert.match(landing, /id="catch-of-the-day"/u);
  assert.match(landing, /data-testid="section-search-rings"/u);
  assert.match(landing, /data-testid="section-golden-intro"/u);
});

test("homepage and Catch cards avoid unsupported feed claims and incomplete citations", () => {
  assert.match(landing, /Catch · research, geen feed/u);
  assert.match(landing, /kandidaten die handmatig zijn ingevoerd en expliciet gepubliceerd/u);
  assert.match(landing, /Bronlink alleen wanneer bronlabel én URL zijn opgegeven/u);
  assert.match(homepageModules, /geen automatische aanbodfeed/u);
  assert.match(homepageModules, /Geen bronverwijzing opgegeven/u);
  assert.match(homepageModules, /Handmatig ingevoerd/u);
});

test("homepage retains the established tools, reports, coach, EnergyX, international, and contribution sections", () => {
  for (const marker of [
    'data-testid="section-homepage-quick-actions"',
    'data-testid="section-scenario-guides"',
    'data-testid="section-homepage-support-actions"',
    'data-testid="feature-energy-transition"',
    'data-testid="section-public-report-preview"',
    'data-testid="section-energyx-link"',
    'data-testid="section-international-opportunities"',
    'data-testid="link-home-coach"',
    'data-testid="link-footer-pin"',
    "<HomepageNewsAndCommunity />",
    "<HomepageContributionLinks />",
    "<LeadCaptureDialog",
  ]) assert.ok(landing.includes(marker), `homepage section remains: ${marker}`);
  assert.match(landing, /href="https:\/\/energyxsuite\.nl/u);
  assert.doesNotMatch(landing, /href="https:\/\/realestate\.nl/u);
  assert.match(landing, /Portugal/u);
  assert.match(landing, /Panama/u);
});
