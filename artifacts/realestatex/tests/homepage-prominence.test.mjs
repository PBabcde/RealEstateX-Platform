import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const landing = readFileSync(
  new URL("../src/pages/landing.tsx", import.meta.url),
  "utf8",
);
const homepageManagement = readFileSync(
  new URL("../src/pages/homepage-management.tsx", import.meta.url),
  "utf8",
);
const appRoutes = readFileSync(
  new URL("../src/App.tsx", import.meta.url),
  "utf8",
);
const architectPage = readFileSync(
  new URL("../src/pages/ai-architect.tsx", import.meta.url),
  "utf8",
);
const homepageModules = readFileSync(
  new URL("../src/components/homepage-modules.tsx", import.meta.url),
  "utf8",
);
const carousel = readFileSync(
  new URL("../src/lib/catch-carousel.ts", import.meta.url),
  "utf8",
);
const dashboard = readFileSync(
  new URL("../src/pages/pages.tsx", import.meta.url),
  "utf8",
);
const scannerWorkspace = readFileSync(
  new URL("../src/components/catch-scanner-workspace.tsx", import.meta.url),
  "utf8",
);
const oneTouchWorkflow = readFileSync(
  new URL("../src/components/one-touch-publish-workflow.tsx", import.meta.url),
  "utf8",
);
const quickStart = readFileSync(
  new URL("../src/components/catch-quick-start.tsx", import.meta.url),
  "utf8",
);
const quickStartLogic = readFileSync(
  new URL("../src/lib/catch-quick-start.ts", import.meta.url),
  "utf8",
);
const enrichmentResults = readFileSync(
  new URL("../src/components/catch-enrichment-results.tsx", import.meta.url),
  "utf8",
);
const publicSourceCatalog = readFileSync(
  new URL("../src/lib/public-source-catalog.ts", import.meta.url),
  "utf8",
);

test("Catch and Golden are prominent on the public homepage", () => {
  assert.match(landing, /data-testid="button-hero-catch"/u);
  assert.match(landing, /data-testid="button-hero-golden"/u);
  assert.match(landing, /id="catch-of-the-day"/u);
  assert.match(landing, /data-testid="section-search-rings"/u);
  assert.match(landing, /data-testid="section-golden-intro"/u);
  assert.match(homepageModules, /Elke dag één kans die de moeite waard is/u);
  assert.match(landing, /data-testid="link-quick-coach"/u);
  assert.match(landing, /data-testid="nav-link-homepage-coach"/u);
  assert.match(landing, /Kansen die passen bij uw wensen/u);
});

test("daily Catch shows one published selection and scanner forms stay under advanced management", () => {
  assert.match(homepageModules, /getDailyCatchSelection\(\[dailyCatchQuery\.data\], dailyKey, undefined, 1\)/u);
  assert.match(homepageModules, /maximaal 1 in de dagelijkse selectie/u);
  assert.match(dashboard, /data-testid="dashboard-action-coach"/u);
  assert.match(dashboard, /realestatex:open-coach/u);
  assert.match(dashboard, /Kansen die passen bij uw wensen/u);
  assert.match(scannerWorkspace, /<details className=\{panel\} data-testid="details-advanced-scanner-sources">[\s\S]*form-create-scanner-source[\s\S]*<\/details>/u);
  assert.match(scannerWorkspace, /<details className="mt-5 border-t border-border pt-5" data-testid="details-advanced-scanner-manual-entry">[\s\S]*form-create-scanner-candidate[\s\S]*<\/details>/u);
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

test("homepage primary tiles stay before the hero and all existing named circles remain visible", () => {
  const quickActions = landing.indexOf('data-testid="section-homepage-quick-actions"');
  const hero = landing.indexOf('data-testid="button-hero-catch"');
  assert.ok(quickActions >= 0 && hero > quickActions);
  for (const region of ["Gorinchem e.o.", "Het Gooi", "Vlaanderen", "Portugal", "Panama"]) {
    assert.ok(landing.includes(region), `homepage retains ${region}`);
  }
  for (const scenario of [
    'data-testid="link-scenario-splitting"',
    'data-testid="link-scenario-wws"',
    'data-testid="link-scenario-equity"',
  ]) assert.ok(landing.includes(scenario), `homepage retains ${scenario}`);
});

test("homepage catch carousel uses published items and preserves reduced-motion controls", () => {
  assert.match(homepageModules, /getPublishedCatchCarouselItems\(query\.data \?\? \[\]\)/u);
  assert.match(carousel, /!item\.isActive \|\| !item\.sourceLabel\?\.trim\(\) \|\| !item\.sourceUrl\?\.trim\(\)/u);
  assert.match(homepageModules, /prefers-reduced-motion: reduce/u);
  assert.match(homepageModules, /data-testid="catch-scene-placeholder"/u);
  assert.match(homepageModules, /geen echte objectfoto/u);
  assert.match(homepageModules, /dailyCatchId=\{dailySelection/u);
  assert.match(homepageModules, /onFocusCapture|addEventListener\("focusin"/u);
  assert.match(homepageModules, /onBlurCapture|addEventListener\("focusout"/u);
  assert.match(homepageModules, /sourceLabel/u);
  assert.match(homepageModules, /published-catch-carousel-date/u);
  assert.match(homepageModules, /aria-label="Vorige gepubliceerde Catch"/u);
  assert.match(homepageModules, /aria-label="Volgende gepubliceerde Catch"/u);
});

test("newsfeed repeats the exact daily source-backed Catch and keeps empty separate from failure", () => {
  assert.match(homepageModules, /useGetHomepageCatchOfTheDay\(/u);
  assert.match(homepageModules, /getGetHomepageCatchOfTheDayQueryKey\(\), dailyKey/u);
  assert.match(homepageModules, /const dailyCatch = dailyCatchQuery\.data \?\? null/u);
  assert.match(homepageModules, /daily-catch-highlight-title/u);
  assert.match(homepageModules, /getPublishedNewsfeedItems\(query\.data \?\? \[\]\)/u);
  assert.match(homepageModules, /data-testid="newsfeed-daily-catch"/u);
  assert.match(homepageModules, /data-testid="link-newsfeed-daily-catch-source"/u);
  assert.match(homepageModules, /data-testid="empty-newsfeed-daily-catch"/u);
  assert.match(homepageModules, /data-testid="empty-homepage-newsfeed"/u);
  assert.match(homepageModules, /De dagelijkse Catch is tijdelijk niet beschikbaar/u);
  assert.match(homepageModules, /De nieuwsfeed is tijdelijk niet beschikbaar/u);
  assert.match(homepageModules, /data-testid="newsfeed-insight-of-day"/u);
  assert.match(homepageModules, /regelgebaseerd/u);
  assert.match(homepageModules, /Er is geen nieuwe relevante nieuwsbron/u);
  assert.match(homepageModules, /Bron bij deze score-uitleg/u);
  assert.match(homepageModules, /data-testid="newsfeed-coach-pick"/u);
  assert.match(homepageModules, /Coach Pick van de Dag · bronanalyse, geen AI-selectie/u);
  assert.match(homepageModules, /getCoachPickOfTheDay\(catchCandidatesQuery\.data \?\? \[\]\)/u);
  assert.match(homepageModules, /niet op uiterlijk of hoogste score/u);
  assert.match(homepageModules, /data-testid="public-source-status"/u);
  assert.match(publicSourceCatalog, /id: "auctions"[\s\S]*status: "Niet gekoppeld"/u);
  assert.match(publicSourceCatalog, /id: "bankruptcies"[\s\S]*status: "Niet gekoppeld"/u);
  assert.match(publicSourceCatalog, /id: "energy-prices"[\s\S]*Geen officiële prijsfeed gekoppeld/u);
  assert.match(publicSourceCatalog, /id: "funda"[\s\S]*status: "Niet opgehaald"/u);
  assert.match(homepageModules, /PUBLIC_SOURCE_CATALOG\.map/u);
  assert.match(homepageModules, /data-testid=\{`public-catch-categories-\$\{item\.id\}`\}/u);
  assert.match(homepageModules, /https:\/\/energyxsuite\.nl/u);
});

test("two-click quick start stays on homepage and keeps source management under advanced PIN control", () => {
  assert.match(landing, /<CatchQuickStart \/>/u);
  assert.match(quickStart, /placeholder="Zoek op straat, plaats of omgeving"/u);
  assert.match(quickStart, /aria-label="Zoek op straat, plaats of omgeving"/u);
  assert.match(quickStart, /data-testid="input-quick-catch"/u);
  assert.match(quickStart, /data-testid="button-quick-catch-submit"/u);
  assert.match(quickStart, /Resultaat klaar/u);
  assert.match(quickStart, /Geen match/u);
  assert.match(quickStart, /Zoeken mislukt/u);
  assert.ok(quickStart.includes("disabled={catches.isLoading || enrichmentLookup.isPending} aria-busy={catches.isLoading || enrichmentLookup.isPending}"));
  assert.match(quickStart, /Gepubliceerde Catch-gegevens worden nog geladen/u);
  assert.match(quickStart, /data-testid="quick-catch-result"/u);
  assert.match(quickStart, /quick-catch-unknown-fields/u);
  assert.match(quickStart, /Fact label="Woonoppervlak"/u);
  assert.match(quickStart, /Fact label="Energielabel"/u);
  assert.match(quickStart, /Fact label="Golden-score"/u);
  assert.match(quickStart, /localStorage/u);
  assert.doesNotMatch(quickStart, /savePrivateQuickCatchResult|readPrivateQuickCatchResult/u);
  assert.match(quickStart, /geen aanbodconnector actief/iu);
  assert.match(quickStart, /Golden vergelijken/u);
  assert.match(quickStart, /!hasScorableGoldenFacts \|\| match\.golden\.score == null \? "Niet te scoren"/u);
  assert.match(quickStartLogic, /alle kenmerken blijven onbekend en krijgen geen punten/u);
  assert.match(enrichmentResults, /BAG-oppervlakte VBO/u);
  assert.match(enrichmentResults, /CBS-buurtcontext/u);
  assert.match(enrichmentResults, /Vraagprijs, energielabel en WOZ zijn onbekend/u);
  assert.match(enrichmentResults, /Geen aanbod is opgehaald/u);
  assert.match(scannerWorkspace, /details-advanced-scanner-sources/u);
  assert.match(scannerWorkspace, /details-advanced-scanner-manual-entry/u);
});

test("publish entry is prominent on homepage and Catch concepts open in admin", () => {
  assert.match(landing, /Publiceren · PIN/u);
  assert.match(landing, /Catch beheren &amp; publiceren/u);
  assert.match(homepageManagement, /data-testid="admin-publish-entry"/u);
  assert.match(homepageManagement, /data-testid="link-admin-publish-entry"/u);
  assert.match(homepageManagement, /data-testid="link-admin-publish-list"/u);
  assert.match(homepageManagement, /href="#catch-concept-list"/u);
  assert.match(homepageManagement, /<details id="catch-concepts" open/u);
  assert.match(homepageManagement, /id="catch-concept-list"/u);
  assert.match(homepageManagement, /Catch-concepten en publicaties/u);
  assert.match(homepageManagement, /data-testid=\{`button-toggle-catch-\$\{item\.id\}`\}/u);
  assert.match(homepageManagement, /button-approve-catch-/u);
  assert.match(homepageManagement, /button-save-catch-source-url-/u);
  assert.match(homepageManagement, /"Publiceren"/u);
  assert.match(homepageManagement, /data-testid=\{`feedback-catch-action-\$\{item\.id\}`\}/u);
  assert.match(homepageManagement, /CatchGenerationAction/u);
  assert.match(oneTouchWorkflow, /data-testid="button-generate-catch-concepts"/u);
  assert.match(oneTouchWorkflow, /button-approve-news-\$\{post\.id\}/u);
  assert.match(oneTouchWorkflow, /button-publish-news-\$\{post\.id\}/u);
  assert.match(oneTouchWorkflow, /niets wordt gepubliceerd/iu);
});

test("AI architect is reachable from high-score Catches and keeps the stated safety limits visible", () => {
  assert.match(appRoutes, /path="\/ai-architect"/u);
  assert.match(homepageModules, /link-ai-architect-high-score-\$\{item\.id\}/u);
  assert.match(homepageModules, /match\.score >= 70/u);
  assert.match(homepageManagement, /link-ai-architect-catch-\$\{item\.id\}/u);
  assert.match(architectPage, /text-prefilled-catch-score/u);
  assert.match(architectPage, /text-ai-architect-disclaimer/u);
  assert.match(architectPage, /Bestand blijft in deze browser/u);
  assert.match(architectPage, /Geen OCR, beeldherkenning/u);
});

test("Premium project-leader entry is limited to the high-score current daily Catch", () => {
  assert.match(homepageModules, /dailyCatchId=\{dailyCatch\?\.id \?\? null\}/u);
  assert.match(homepageModules, /dailyCatchId === item\.id && match\.score != null && match\.score >= 70/u);
  assert.match(homepageModules, /link-premium-project-leader-\$\{item\.id\}/u);
  assert.match(homepageModules, /catchId: item\.id/u);
  assert.match(appRoutes, /<Route path="\/ai-projectleider-premium"><AdminProtectedPage>/u);
  assert.match(
    readFileSync(new URL("../src/pages/ai-projectleider-premium.tsx", import.meta.url), "utf8"),
    /isCurrentDailyCatch\(dailyCatch, catchId\)/u,
  );
});

test("daily Catch highlight and single search field appear before the hero", () => {
  const quickSearch = landing.indexOf("<CatchQuickStart />");
  const dailyCatch = landing.indexOf("<HomepageCatchOfTheDay />");
  const hero = landing.indexOf('data-testid="button-hero-catch"');
  assert.ok(quickSearch >= 0 && dailyCatch > quickSearch && hero > dailyCatch);
  assert.equal((quickStart.match(/data-testid="input-quick-catch"/gu) ?? []).length, 1);
});
