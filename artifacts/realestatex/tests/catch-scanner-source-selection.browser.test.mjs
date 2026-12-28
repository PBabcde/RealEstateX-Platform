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
const profile = await mkdtemp(path.join(tmpdir(), "catch-source-selection-ui-"));
const vite = spawn("pnpm", ["exec", "vite", "--config", "tests/vite.catch-scanner-source-selection.config.ts", "--host", "127.0.0.1"], {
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
  const url = `http://127.0.0.1:${port}/tests/catch-scanner-source-selection.html`;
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
  await send("Page.navigate", { url });
  await send("Runtime.enable");
  const evaluate = async (expression) => {
    let result;
    try {
      result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    } catch (error) {
      throw new Error(`Browser evaluation failed for ${expression.slice(0, 140)}: ${error instanceof Error ? error.message : "unknown error"}`);
    }
    if (result.exceptionDetails) {
      const exception = result.exceptionDetails.exception;
      throw new Error(`Browser script exception: ${exception?.description ?? result.exceptionDetails.text}`);
    }
    return result.result?.value;
  };
  const waitFor = async (expression, message) => {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(100);
    }
    throw new Error(message);
  };

  await waitFor("Boolean(document.querySelector('[data-testid=\"form-create-scanner-source\"]'))", "Bronregistratieformulier verscheen niet.");
  const defaultPermission = await evaluate(`document.querySelector('[data-testid="select-scanner-source-permission"]')?.value`);
  if (defaultPermission !== "needs_permission") {
    throw new Error(`Nieuwe bron moet standaard inactief zijn: ${defaultPermission}`);
  }
  await evaluate(`(() => {
    const set = (selector, value) => {
      const node = document.querySelector(selector);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(node, value);
      node.dispatchEvent(new Event("input", { bubbles: true }));
      node.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set('[data-testid="input-scanner-source-name"]', "Funda");
    set('[data-testid="input-scanner-source-url"]', "https://www.funda.nl/");
    const permission = document.querySelector('[data-testid="select-scanner-source-permission"]');
    permission.value = "permission_requested";
    permission.dispatchEvent(new Event("change", { bubbles: true }));
    set('[data-testid="input-create-source-license-terms"]', "https://www.funda.nl/voorwaarden");
    const photoRights = document.querySelector('[data-testid="select-create-source-photo-rights"]');
    photoRights.value = "unknown";
    photoRights.dispatchEvent(new Event("change", { bubbles: true }));
    const target = document.querySelector('[data-testid="checkbox-source-target-ring1"]');
    target.click();
    document.querySelector('[data-testid="button-create-scanner-source"]').click();
    return true;
  })()`);
  await waitFor(
    `(() => { const select = document.querySelector('[data-testid="select-candidate-source"]'); return select?.selectedOptions[0]?.textContent?.includes("Funda") && document.querySelector('[data-testid="select-candidate-target"]')?.value === "ring1"; })()`,
    "Nieuwe handmatige bron werd niet direct geselecteerd met Ring 1.",
  );
  const immediate = await evaluate(`(() => ({
    option: [...document.querySelector('[data-testid="select-candidate-source"]').options].find((item) => item.value === "funda-source")?.textContent,
    target: document.querySelector('[data-testid="select-candidate-target"]').value,
    permissionRequired: Boolean(document.querySelector('[data-testid="source-permission-required"]')),
    saveDisabled: document.querySelector('[data-testid="button-save-scanner-candidate"]').disabled
  }))()`);
   if (!/Funda.*toestemming aangevraagd.*niet gekoppeld/u.test(immediate.option) || immediate.target !== "ring1" || !immediate.permissionRequired || !immediate.saveDisabled) {
    throw new Error(`Onverwachte directe bronkeuze: ${JSON.stringify(immediate)}`);
  }

  await send("Page.reload");
  await waitFor(
    `(() => { const select = document.querySelector('[data-testid="select-candidate-source"]'); return Boolean(select && select.options.length > 1 && select.value === ""); })()`,
    "Geregistreerde bron is na vernieuwen niet in de dropdown geladen.",
  );
  await evaluate(`(() => {
    const select = document.querySelector('[data-testid="select-candidate-source"]');
    select.value = "funda-source";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="select-candidate-target"]')?.value === "ring1"`,
    "Bronkeuze vulde Ring 1 niet na vernieuwen.",
  );
  const refreshed = await evaluate(`(() => ({
    option: [...document.querySelector('[data-testid="select-candidate-source"]').options].find((item) => item.value === "funda-source")?.textContent,
    target: document.querySelector('[data-testid="select-candidate-target"]').value,
    permissionRequired: Boolean(document.querySelector('[data-testid="source-permission-required"]')),
    saveDisabled: document.querySelector('[data-testid="button-save-scanner-candidate"]').disabled
  }))()`);
   if (!/Funda.*toestemming aangevraagd.*niet gekoppeld/u.test(refreshed.option) || refreshed.target !== "ring1" || !refreshed.permissionRequired || !refreshed.saveDisabled) {
    throw new Error(`Onverwachte bronkeuze na vernieuwen: ${JSON.stringify(refreshed)}`);
  }
  await evaluate(`(() => {
    document.querySelector('[data-testid="details-advanced-scanner-sources"]').open = true;
    document.querySelector('[data-testid="button-confirm-source-permission-funda-source"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="select-candidate-source"]')?.selectedOptions[0]?.textContent?.includes("toestemming bevestigd") && !document.querySelector('[data-testid="button-save-scanner-candidate"]').disabled`,
    "Eigenaar bevestigde bronstatus werd niet bijgewerkt.",
  );
  await evaluate(`(() => {
    document.querySelector('[data-testid="details-advanced-scanner-manual-entry"]').open = true;
    const set = (selector, value) => {
      const node = document.querySelector(selector);
      const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(node, value);
      node.dispatchEvent(new Event("input", { bubbles: true }));
      node.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set('[data-testid="input-candidate-source-url"]', "https://www.funda.nl/detail/test-object");
    set('[data-testid="input-candidate-title"]', "Testobject uit Funda");
    set('[data-testid="input-candidate-address"]', "Teststraat 1");
    set('[data-testid="input-candidate-location"]', "Gorinchem");
    set('[data-testid="textarea-candidate-citation"]', "De bron vermeldt deze testomschrijving voor de integratiecontrole.");
    document.querySelector('[data-testid="details-candidate-feature-evidence"]').open = true;
    set('[data-testid="input-evidence-value-energy_label"]', "A");
    set('[data-testid="textarea-evidence-citation-energy_label"]', "De toegestane bron vermeldt energielabel A voor dit pand.");
    set('[data-testid="input-evidence-value-floor_area"]', "300 m²");
    set('[data-testid="textarea-evidence-citation-floor_area"]', "De toegestane bron vermeldt een gebruiksoppervlakte van 300 m².");
    document.querySelector('[data-testid="button-save-scanner-candidate"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="card-private-scanner-candidate-funda-candidate"]')?.textContent?.includes("Testobject uit Funda")`,
    "Concept is na invoer niet in de privéwachtrij verschenen.",
  );
  const savedConcept = await evaluate(`(() => {
    const card = document.querySelector('[data-testid="card-private-scanner-candidate-funda-candidate"]');
    return {
      title: card?.querySelector("h4")?.textContent,
      status: card?.textContent?.includes("Privéconcept"),
      unpublished: card?.textContent?.includes("Niet gepubliceerd"),
      target: card?.textContent?.includes("Ring 1 · Gorinchem e.o.")
    };
  })()`);
  if (savedConcept.title !== "Testobject uit Funda" || !savedConcept.status || !savedConcept.unpublished || !savedConcept.target) {
    throw new Error(`Concept werd niet als ongepubliceerd Ring 1-concept bewaard: ${JSON.stringify(savedConcept)}`);
  }
  await waitFor(
    `Boolean(document.querySelector('[data-testid="button-approve-daily-catch"]'))`,
    "Een positieve brongebonden kandidaat werd niet klaargezet voor Eli.",
  );
  await waitFor(
    `document.querySelector('[data-testid="daily-catch-score-cap"]')?.textContent?.includes("Plafond 49/100")`,
    "Het scoreplafond en de ontbrekende kerncriteria waren niet zichtbaar.",
  );
  await evaluate(`(() => {
    window.sessionStorage.setItem("daily-catch-review-test-failure", "yes");
    document.querySelector('[data-testid="button-approve-daily-catch"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="error-daily-catch-review"]')?.textContent?.includes("bleef ongewijzigd")`,
    "De afwijzing liet geen zichtbare foutfeedback zien.",
  );
  const afterReviewFailure = await evaluate(`(() => ({
    reviewStatus: JSON.parse(window.localStorage.getItem("catch-scanner-source-selection-browser-fixture-candidates"))?.[0]?.reviewStatus,
    stillPending: Boolean(document.querySelector('[data-testid="button-approve-daily-catch"]'))
  }))()`);
  if (afterReviewFailure.reviewStatus !== "pending_approval" || !afterReviewFailure.stillPending) {
    throw new Error(`Mislukte review veranderde de kandidaatstatus: ${JSON.stringify(afterReviewFailure)}`);
  }
  await evaluate(`(() => {
    window.sessionStorage.removeItem("daily-catch-review-test-failure");
    document.querySelector('[data-testid="button-approve-daily-catch"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="status-daily-catch-review"]')?.textContent?.includes("Catch gepubliceerd")`,
    "Goedgekeurde Catch gaf geen zichtbare succesmelding.",
  );
  const beforeConnectorRun = await evaluate(`document.querySelectorAll('[data-testid^="card-private-scanner-candidate-"]').length`);
  await evaluate(`document.querySelector('[data-testid="button-run-connector-engine"]').click()`);
  await waitFor(
    `document.querySelector('[data-testid="button-run-connector-engine"]')?.textContent?.includes("Bronnen verwerken")`,
    "De connector-run toonde geen zichtbare verwerkingsstatus.",
  );
  await waitFor(
    `document.querySelector('[data-testid="status-connector-engine"]')?.textContent?.includes("Er zijn geen bronnen geregistreerd")`,
    "De lege connector-run gaf geen eerlijke successtatus.",
  );
  await evaluate(`(() => {
    window.sessionStorage.setItem("connector-engine-test-failure", "yes");
    document.querySelector('[data-testid="button-run-connector-engine"]').click();
  })()`);
  await waitFor(
    `document.querySelector('[data-testid="error-connector-engine"]')?.textContent?.includes("mislukt")`,
    "De weigering gaf geen zichtbare foutmelding bij de actie.",
  );
  const afterConnectorFailure = await evaluate(`document.querySelectorAll('[data-testid^="card-private-scanner-candidate-"]').length`);
  if (afterConnectorFailure !== beforeConnectorRun) {
    throw new Error("Fout van de connector-run veranderde de kandidaatwachtrij.");
  }
  console.log("Bron is na refresh selecteerbaar; concept blijft privé; connector-run toont laden/succes/fout en fout laat de kandidaatstatus ongewijzigd.");
} finally {
  socket?.close();
  browser?.kill("SIGTERM");
  vite.kill("SIGTERM");
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
}
