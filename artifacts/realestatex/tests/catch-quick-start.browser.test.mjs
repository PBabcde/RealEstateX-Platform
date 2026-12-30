import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const getPort = () => new Promise((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => {
    const value = server.address().port;
    server.close(() => resolve(value));
  });
});
const port = await getPort();
const debugPort = await getPort();
const profile = await mkdtemp(path.join(tmpdir(), "catch-quick-start-ui-"));
const vite = spawn("pnpm", ["exec", "vite", "--config", "tests/vite.catch-quick-start.config.ts", "--host", "127.0.0.1"], {
  cwd: packageDir,
  env: { ...process.env, PORT: String(port), BASE_PATH: "/", NODE_ENV: "test" },
  stdio: ["ignore", "pipe", "pipe"],
});
let viteOutput = "";
vite.stdout.on("data", (chunk) => { viteOutput += chunk; });
vite.stderr.on("data", (chunk) => { viteOutput += chunk; });
let browser;
let browserOutput = "";
let socket;

try {
  const url = `http://127.0.0.1:${port}/tests/catch-quick-start.html`;
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    if (vite.exitCode !== null || attempt > 300) throw new Error(`Test Vite did not start: ${viteOutput}`);
    await sleep(200);
  }
  browser = spawn(process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium", [
    "--headless", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-first-run",
    "--remote-allow-origins=*", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  browser.stdout.on("data", (chunk) => { browserOutput += chunk; });
  browser.stderr.on("data", (chunk) => { browserOutput += chunk; });
  let target;
  for (let attempt = 0; ; attempt++) {
    try {
      target = (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find((entry) => entry.type === "page");
    } catch {}
    if (target) break;
    if (browser.exitCode !== null || attempt > 600) throw new Error(`Chromium did not start: ${browserOutput}`);
    await sleep(100);
  }
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const callback = pending.get(message.id);
    if (!callback) return;
    pending.delete(message.id);
    message.error ? callback.reject(new Error(`${callback.method}: ${message.error.message}`)) : callback.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const messageId = ++id;
    pending.set(messageId, { method, resolve, reject });
    socket.send(JSON.stringify({ id: messageId, method, params }));
  });
  await send("Runtime.enable");
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.exceptionThrown") {
      const details = message.params.exceptionDetails;
      console.error("Browser exception:", details.exception?.description ?? details.text);
    }
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      console.error("Browser console error:", message.params.args.map((argument) => argument.value ?? argument.description).join(" "));
    }
  });
  await send("Page.navigate", { url });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result?.value;
  };
  const waitFor = async (expression, message) => {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(100);
    }
    throw new Error(`${message} Body: ${await evaluate("document.body.innerText")}`);
  };

  await waitFor("Boolean(document.querySelector('[data-testid=\"form-quick-catch\"]'))", "Quick Catch-formulier verscheen niet.");
  await waitFor(
    `Boolean(document.querySelector('[data-testid="empty-newsfeed-daily-catch"]')) && Boolean(document.querySelector('[data-testid="empty-homepage-newsfeed"]'))`,
    "De lege Catch- en nieuwsfeedstatus verscheen niet.",
  );
  await waitFor(
    `Boolean(document.querySelector('[data-testid="public-source-status"]')) && Boolean(document.querySelector('[data-testid="public-source-cbs-statline"]'))`,
    "De openbare bronstatus verscheen niet.",
  );
  const sourceCatalogText = await evaluate(`(() => {
    document.querySelector('[data-testid="public-source-status"] summary').click();
    return document.querySelector('[data-testid="public-source-status"]').innerText;
  })()`);
  assert.match(sourceCatalogText, /CBS StatLine/u);
  assert.match(sourceCatalogText, /gemiddelde WOZ is gebiedsstatistiek/u);
  assert.match(sourceCatalogText, /Geen scraping/u);
  assert.match(sourceCatalogText, /Niet gekoppeld/u);
  const inputPrompt = await evaluate(`document.querySelector('[data-testid="input-quick-catch"]')?.getAttribute("placeholder")`);
  assert.equal(inputPrompt, "Zoek op straat, plaats of omgeving");
  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-quick-catch"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "Langendijk 15 Gorinchem");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-quick-catch-submit"]').click();
  })()`);
  await waitFor("Boolean(document.querySelector('[data-testid=\"property-enrichment-results\"]'))", "PDOK/BAG-testresultaat verscheen niet.");
  const result = await evaluate(`(() => ({
    address: document.querySelector('[data-testid="enriched-property-title-0"]')?.textContent,
    area: document.querySelector('[data-testid="enriched-fact-bag-oppervlakte-vbo"]')?.textContent,
    year: document.querySelector('[data-testid="enriched-fact-bouwjaar"]')?.textContent,
    price: document.querySelector('[data-testid="enriched-fact-vraagprijs"]')?.textContent,
    energy: document.querySelector('[data-testid="enriched-fact-energielabel"]')?.textContent,
    woz: document.querySelector('[data-testid="enriched-fact-woz"]')?.textContent,
    score: document.querySelector('[data-testid="enriched-property-score-0"]')?.textContent,
    evidence: document.querySelector('[data-testid="enriched-property-evidence-0"]')?.textContent,
    sourceStates: document.querySelector('[data-testid="property-enrichment-source-states"]')?.textContent,
    calls: (window).__propertyEnrichmentCalls,
    saved: Boolean(localStorage.getItem("realestatex-private-quick-catch-v1"))
  }))()`);
  assert.match(result.address, /Langendijk 15/u);
  assert.equal(result.area, "147 m²");
  assert.equal(result.year, "1915");
  assert.equal(result.price, "Onbekend");
  assert.equal(result.energy, "Onbekend");
  assert.equal(result.woz, "Onbekend");
  assert.match(result.score, /0 pluspunten · 1\/11 bekend/u);
  assert.match(result.evidence, /BAG · PDOK OGC API/u);
  assert.match(result.evidence, /2026/u);
  assert.match(result.sourceStates, /PDOK Locatieserver/u);
  assert.match(result.sourceStates, /BAG · PDOK OGC API/u);
  assert.deepEqual(result.calls, ["Langendijk 15 Gorinchem"]);
  assert.equal(result.saved, false);

  await send("Page.reload");
  await waitFor(
    `document.readyState === "complete" && Boolean(document.querySelector('[data-testid="form-quick-catch"]'))`,
    "Pagina laadde niet opnieuw na de adrescontrole.",
  );
  await sleep(500);
  const afterReload = await evaluate(`Boolean(document.querySelector('[data-testid="property-enrichment-results"]')) || Boolean(document.querySelector('[data-testid="quick-catch-result"]'))`);
  assert.equal(afterReload, false);

  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-quick-catch"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "Gorinchem");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-quick-catch-submit"]').click();
  })()`);
  await waitFor("Boolean(document.querySelector('[data-testid=\"property-enrichment-area-summary\"]'))", "PDOK-gebiedssamenvatting verscheen niet.");
  const areaResult = await evaluate(`(() => ({
    name: document.querySelector('[data-testid="area-summary-0"] h3')?.textContent,
    message: document.querySelector('[data-testid="property-enrichment-summary"]')?.textContent,
    propertyCards: document.querySelectorAll('[data-testid^="enriched-property-"]').length,
    button: document.querySelector('[data-testid="button-quick-catch-submit"]')?.textContent,
    bagStatus: document.querySelector('[data-testid="property-enrichment-source-states"]')?.textContent
  }))()`);
  assert.equal(areaResult.name, "Gorinchem");
  assert.match(areaResult.message, /officiële woonplaatsvermelding/u);
  assert.equal(areaResult.propertyCards, 0);
  assert.match(areaResult.button, /Resultaat klaar/u);
  assert.match(areaResult.bagStatus, /geen voorbeeldpanden/u);

  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-quick-catch"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "Het Gooi");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-quick-catch-submit"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="button-quick-catch-submit"]')?.textContent.includes("Geen match")`,
    "Lege gebiedszoeking gaf geen zichtbare knopstatus.",
  );
  const emptyArea = await evaluate(`({
    summary: document.querySelector('[data-testid="property-enrichment-summary"]')?.textContent,
    cards: document.querySelectorAll('[data-testid^="area-summary-"], [data-testid^="enriched-property-"]').length
  })`);
  assert.match(emptyArea.summary, /geen exacte Nederlandse plaats/u);
  assert.equal(emptyArea.cards, 0);

  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-quick-catch"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "PDOK-storing");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-quick-catch-submit"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="button-quick-catch-submit"]')?.textContent.includes("Zoeken mislukt")`,
    "Verbindingsfout gaf geen zichtbare knopstatus.",
  );

  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-quick-catch"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "PDOK-service-onbereikbaar");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-quick-catch-submit"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="error-quick-catch-input"]')?.textContent.includes("service- of verbindingsfout")`,
    "PDOK/BAG servicefout werd niet als verbindingsfout onderscheiden.",
  );
  const unavailableResult = await evaluate(`({
    error: document.querySelector('[data-testid="error-quick-catch-input"]')?.textContent,
    summary: document.querySelector('[data-testid="property-enrichment-summary"]')?.textContent,
    sourceStates: document.querySelector('[data-testid="property-enrichment-source-states"]')?.textContent,
    enrichedProperties: document.querySelectorAll('[data-testid^="enriched-property-"]').length
  })`);
  assert.match(unavailableResult.error, /geen lege zoekuitkomst/u);
  assert.match(unavailableResult.summary, /geen objectgegevens opgehaald/u);
  assert.match(unavailableResult.sourceStates, /tijdelijk onbereikbaar/u);
  assert.equal(unavailableResult.enrichedProperties, 0);

  await send("Page.navigate", { url: `${url}?source=published` });
  await waitFor(
    `document.readyState === "complete" && Boolean(document.querySelector('[data-testid="form-quick-catch"]'))`,
    "Testpagina met gepubliceerde bronfixture laadde niet.",
  );
  await waitFor(
    "!document.querySelector('[data-testid=\"status-quick-catch-data\"]')",
    "Gepubliceerde testbron laadde niet.",
  );
  await waitFor(
    `document.querySelector('[data-testid="newsfeed-daily-catch"] h3')?.textContent === "Geciteerd testobject"`,
    "Dezelfde gepubliceerde dagelijkse Catch verscheen niet in de nieuwsfeed.",
  );
  await waitFor(
    `document.querySelector('[data-testid="daily-catch-highlight-title"]')?.textContent.includes("Geciteerd testobject")`,
    "De homepage-highlight en nieuwsfeed gebruikten niet dezelfde dagselectie.",
  );
  await waitFor(
    `document.querySelector('[data-testid="newsfeed-coach-pick"] h3')?.textContent === "Geciteerd testobject"`,
    "Coach Pick koos geen bestaande, gepubliceerde bron-Catch.",
  );
  await waitFor(
    `Boolean(document.querySelector('[data-testid="catch-scene-placeholder"]'))`,
    "Het veilige schematische Catch-beeld verscheen niet.",
  );
  await waitFor(
    `Boolean(document.querySelector('[data-testid="link-newsfeed-daily-catch-source"]')) && Boolean(document.querySelector('[data-testid="link-news-source-news-with-source"]'))`,
    "Bronverwijzingen voor Catch of nieuwsbericht ontbreken.",
  );
  const newsfeedResult = await evaluate(`(() => ({
    dailyCatch: document.querySelector('[data-testid="newsfeed-daily-catch"] h3')?.textContent,
    highlight: document.querySelector('[data-testid="daily-catch-highlight-title"]')?.textContent,
    sceneLabel: document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("aria-label"),
    realPhotoClaim: document.querySelector('[data-testid="catch-scene-placeholder"]')?.textContent,
    citedNews: document.querySelectorAll('[data-testid^="link-news-source-"]').length,
     coachPick: document.querySelector('[data-testid="newsfeed-coach-pick"]')?.innerText,
    hiddenUncited: document.body.textContent.includes("Niet tonen zonder bron"),
    hiddenDraft: document.body.textContent.includes("Niet tonen als concept"),
    emptyState: Boolean(document.querySelector('[data-testid="empty-homepage-newsfeed"]'))
  }))()`);
  assert.equal(newsfeedResult.dailyCatch, "Geciteerd testobject");
  assert.match(newsfeedResult.highlight, /Geciteerd testobject/u);
  assert.match(newsfeedResult.sceneLabel, /geen echte objectfoto/u);
  assert.match(newsfeedResult.realPhotoClaim, /geen echte objectfoto/u);
  assert.equal(newsfeedResult.citedNews, 1);
  assert.match(newsfeedResult.coachPick, /niet op uiterlijk of hoogste score/u);
  assert.match(newsfeedResult.coachPick, /Bron van deze Catch/u);
  assert.equal(newsfeedResult.hiddenUncited, false);
  assert.equal(newsfeedResult.hiddenDraft, false);
  assert.equal(newsfeedResult.emptyState, false);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await waitFor(
    `document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("data-paused") === "false"`,
    "De carrousel werd niet actief wanneer beweging is toegestaan.",
  );
  const focusBeforeCarousel = await evaluate(`(() => {
    const carousel = document.querySelector('[data-testid="published-catch-carousel"]');
    const focusables = [...document.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
      .filter((element) => element.getClientRects().length > 0 && element.tabIndex >= 0);
    const index = focusables.indexOf(carousel);
    const previous = focusables[index - 1];
    previous?.focus();
    return { found: index >= 0, previous: previous?.getAttribute("data-testid") ?? previous?.tagName ?? null };
  })()`);
  assert.equal(focusBeforeCarousel.found, true);
  assert.ok(focusBeforeCarousel.previous);
  const pressTab = async () => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  };
  await pressTab();
  const carouselFocus = await evaluate(`({
    focused: document.activeElement?.getAttribute("data-testid") === "published-catch-carousel",
    tabIndex: document.querySelector('[data-testid="published-catch-carousel"]')?.getAttribute("tabindex")
  })`);
  console.log("Keyboard focus reached Catch carousel:", JSON.stringify(carouselFocus));
  assert.equal(carouselFocus.focused, true);
  assert.equal(carouselFocus.tabIndex, "0");
  await waitFor(
    `document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("data-paused") === "true"`,
    "De Catch-carrousel pauzeerde niet bij toetsenbordfocus.",
  );
  await pressTab();
  await waitFor(
    `document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("data-paused") === "true"`,
    "De Catch-carrousel hervatte terwijl toetsenbordfocus nog binnen de carrousel stond.",
  );
  await pressTab();
  await waitFor(
    `document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("data-paused") === "false"`,
    "De Catch-carrousel hervatte niet na focusverlies.",
  );
  await evaluate(`document.querySelector('[data-testid="published-catch-carousel"]')?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }))`);
  await waitFor(
    `document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("data-paused") === "true"`,
    "De Catch-carrousel pauzeerde niet bij hover.",
  );
  await evaluate(`document.querySelector('[data-testid="published-catch-carousel"]')?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }))`);
  await waitFor(
    `document.querySelector('[data-testid="catch-scene-placeholder"]')?.getAttribute("data-paused") === "false"`,
    "De Catch-carrousel hervatte niet na hover.",
  );
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await waitFor(
    `getComputedStyle(document.querySelector('[data-testid="catch-scene-placeholder"]'), '::before').animationName === "none"`,
    "De Catch-placeholder respecteerde prefers-reduced-motion niet.",
  );
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await waitFor(
    `getComputedStyle(document.querySelector('[data-testid="catch-scene-placeholder"]'), '::before').animationName === "catch-scene-drift"`,
    "De subtiele beweging verscheen niet wanneer beweging is toegestaan.",
  );
  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-quick-catch"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "omgeving Gorinchem");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-quick-catch-submit"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="quick-catch-fact-woonoppervlak"]')?.textContent.includes("260")`,
    "Bron-onderbouwd resultaat met woonoppervlak verscheen niet.",
  );
  const citedFacts = await evaluate(`(() => ({
    address: document.querySelector('[data-testid="quick-catch-fact-adres / plaats"]')?.textContent,
    price: document.querySelector('[data-testid="quick-catch-fact-vraagprijs"]')?.textContent,
    area: document.querySelector('[data-testid="quick-catch-fact-woonoppervlak"]')?.textContent,
    energy: document.querySelector('[data-testid="quick-catch-fact-energielabel"]')?.textContent,
    score: document.querySelector('[data-testid="quick-catch-fact-golden-score"]')?.textContent,
    source: document.querySelector('[data-testid="quick-catch-match-source"]')?.getAttribute("href")
  }))()`);
  assert.match(citedFacts.address, /Voorbeeldstraat 1, Gorinchem/u);
  assert.match(citedFacts.price, /425\.000/u);
  assert.match(citedFacts.area, /260/u);
  assert.equal(citedFacts.energy, "A");
  assert.doesNotMatch(citedFacts.score, /Niet te scoren/u);
  assert.equal(citedFacts.source, "https://example.org/property/1");

  await send("Page.navigate", { url: `${url}?feed-error=1` });
  await waitFor(
    `document.readyState === "complete" && Boolean(document.querySelector('[data-testid="section-homepage-newsfeed"]'))`,
    "Homepage met foutfixture laadde niet.",
  );
  await waitFor(
    `document.querySelector('[data-testid="section-homepage-newsfeed"] [role="alert"]')?.textContent.includes("tijdelijk niet beschikbaar")`,
    "Nieuwsfeedfout werd niet apart getoond.",
  );
  const feedError = await evaluate(`({
    newsError: document.querySelector('[data-testid="section-homepage-newsfeed"] [role="alert"]')?.textContent,
    dailyCatchEmpty: Boolean(document.querySelector('[data-testid="empty-newsfeed-daily-catch"]'))
  })`);
  assert.match(feedError.newsError, /De nieuwsfeed is tijdelijk niet beschikbaar/u);
  assert.equal(feedError.dailyCatchEmpty, true);
  console.log("Browserflow: adres en gebiedssamenvatting getoond; dagelijks Catch-nieuws volgt gepubliceerde brondata; lege en foutstatussen blijven gescheiden.");
} finally {
  socket?.close();
  browser?.kill("SIGTERM");
  vite.kill("SIGTERM");
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
}
