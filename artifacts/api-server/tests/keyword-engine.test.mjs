import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";
import scenarioPagesRouter from "../src/routes/scenario-pages.ts";
import { renderScenarioPage, SCENARIO_PAGES } from "../src/lib/scenario-pages.ts";
import { parseConsentTrafficEvent } from "../src/lib/traffic-events.ts";
import { isIndependentAccessRequest } from "../src/lib/admin-access.ts";

const app = express();
app.use(scenarioPagesRouter);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const baseUrl = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("the three scenario routes return crawlable Dutch HTML with canonical and official sources", async () => {
  assert.equal(SCENARIO_PAGES.length, 3);
  for (const page of SCENARIO_PAGES) {
    const response = await fetch(`${baseUrl}/scenarios/${page.slug}`);
    const html = await response.text();
    assert.equal(response.status, 200, page.slug);
    assert.match(response.headers.get("content-type") ?? "", /text\/html/u);
    assert.match(html, /<html lang="nl">/u);
    assert.ok(html.includes(`<link rel="canonical" href="https://realestatex.nl/scenarios/${page.slug}">`));
    assert.match(html, /<h1>/u);
    assert.match(html, /Bronnen geraadpleegd op 17 december 2026/u);
    assert.match(html, /Indicatie:/u);
    assert.ok(
      page.sources.some((source) => html.includes(source.href)),
      `${page.slug} should include an authoritative source URL`,
    );
    assert.ok(html.includes('href="/calculators" data-scenario-action'));
    assert.doesNotMatch(html, /hreflang=/iu);
    assert.doesNotMatch(html, /zoekvolume|gegarandeerd rendement|officiële WWS-berekening/u);
  }
});

test("scenario action event is consent-gated and carries no scenario content", () => {
  const html = renderScenarioPage("overwaarde-benutten");
  assert.ok(html);
  assert.match(html, /realestatex_measurement_consent_v1/u);
  assert.match(html, /eventType: "scenario_action"/u);
  assert.match(html, /pageUrl: window\.location\.pathname/u);
  assert.doesNotMatch(html, /message:|prompt:|userInput:|scenarioText:/u);

  const parsed = parseConsentTrafficEvent({
    consent: true,
    sessionId: "session-0123456789",
    eventType: "scenario_action",
    pageUrl: "/scenarios/overwaarde-benutten",
  });
  assert.equal(parsed?.eventType, "scenario_action");
  assert.equal("message" in (parsed ?? {}), false);
  assert.equal("content" in (parsed ?? {}), false);
});

test("unknown scenario slugs return a real 404", async () => {
  const response = await fetch(`${baseUrl}/scenarios/unknown-topic`);
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "Scenario niet gevonden.");
});

test("scenario pages are public without a Clerk session", () => {
  for (const page of SCENARIO_PAGES) {
    assert.equal(
      isIndependentAccessRequest({ method: "GET", path: `/scenarios/${page.slug}` }),
      true,
      `${page.slug} must remain publicly readable`,
    );
  }
});

test("sitemap lists only the three Dutch scenario pages", async () => {
  const { readFile } = await import("node:fs/promises");
  const sitemap = await readFile(new URL("../../realestatex/public/sitemap.xml", import.meta.url), "utf8");
  const landing = await readFile(new URL("../../realestatex/src/pages/landing.tsx", import.meta.url), "utf8");
  for (const page of SCENARIO_PAGES) {
    assert.ok(sitemap.includes(`https://realestatex.nl/scenarios/${page.slug}`));
    assert.ok(landing.includes(`/scenarios/${page.slug}`));
  }
  assert.doesNotMatch(sitemap, /\/en(?:\/|<)/iu);
  assert.doesNotMatch(sitemap, /realestate\.nl/u);
});
