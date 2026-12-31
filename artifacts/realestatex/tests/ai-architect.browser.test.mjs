import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
const profile = await mkdtemp(path.join(tmpdir(), "ai-architect-browser-"));
const uploadPath = path.join(profile, "floorplan.png");
const vite = spawn("pnpm", ["exec", "vite", "--config", "tests/vite.ai-architect.config.ts", "--host", "127.0.0.1"], {
  cwd: packageDir,
  env: { ...process.env, PORT: String(port), BASE_PATH: "/", NODE_ENV: "test" },
  stdio: ["ignore", "pipe", "pipe"],
});
let viteOutput = "";
let browserOutput = "";
let browser;
let socket;
let closeBrowser;

try {
  await writeFile(uploadPath, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p7sAAAAASUVORK5CYII=", "base64"));
  const url = `http://127.0.0.1:${port}/tests/ai-architect.browser.html?address=Boerenstraat%2024%2C%20Gorinchem&area=290&score=55&catchId=daily-catch-1`;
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
  let commandId = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const callback = pending.get(message.id);
    if (!callback) return;
    pending.delete(message.id);
    message.error ? callback.reject(new Error(`${callback.method}: ${message.error.message}`)) : callback.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++commandId;
    pending.set(id, { method, resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  closeBrowser = () => send("Browser.close");
  await send("Runtime.enable");
  await send("DOM.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 768, height: 1024, deviceScaleFactor: 2, mobile: true });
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
    throw new Error(message);
  };

  await waitFor(`Boolean(document.querySelector('[data-testid="page-ai-architect"]'))`, "AI-architect-pagina verscheen niet.");
  const prefill = await evaluate(`({
    address: document.querySelector('[data-testid="input-architect-address"]')?.value,
    area: document.querySelector('[data-testid="input-architect-area"]')?.value,
    score: document.querySelector('[data-testid="text-prefilled-catch-score"]')?.textContent,
    premiumLink: document.querySelector('[data-testid="link-ai-architect-premium-project-leader"]')?.getAttribute("href"),
    disclaimer: document.querySelector('[data-testid="text-ai-architect-disclaimer"]')?.textContent
  })`);
  assert.equal(prefill.address, "Boerenstraat 24, Gorinchem");
  assert.equal(prefill.area, "290");
  assert.match(prefill.score, /55\/100/u);
  assert.match(prefill.premiumLink, /ai-projectleider-premium\?catchId=daily-catch-1/u);
  assert.match(prefill.disclaimer, /geen bouwtekening en geen vergunningadvies/u);

  const fileDisabledBeforeRights = await evaluate(`document.querySelector('[data-testid="input-architect-file"]')?.disabled`);
  assert.equal(fileDisabledBeforeRights, true);
  await evaluate(`document.querySelector('[data-testid="checkbox-architect-file-rights"]').click()`);
  const root = await send("DOM.getDocument");
  const inputNode = await send("DOM.querySelector", {
    nodeId: root.root.nodeId,
    selector: '[data-testid="input-architect-file"]',
  });
  await send("DOM.setFileInputFiles", { files: [uploadPath], nodeId: inputNode.nodeId });
  await waitFor(`Boolean(document.querySelector('[data-testid="img-architect-preview"]'))`, "Afbeeldingspreview verscheen niet.");
  const uploadInfo = await evaluate(`({
    name: document.querySelector('[data-testid="text-architect-file-name"]')?.textContent,
    size: document.querySelector('[data-testid="text-architect-file-size"]')?.textContent,
    preview: document.querySelector('[data-testid="img-architect-preview"]')?.getAttribute("src")
  })`);
  assert.equal(uploadInfo.name, "floorplan.png");
  assert.match(uploadInfo.size, /B|KB|MB/u);
  assert.match(uploadInfo.preview, /^blob:/u);
  await evaluate(`document.querySelector('[data-testid="button-remove-architect-file"]').click()`);
  await waitFor(`!document.querySelector('[data-testid="architect-file-preview"]')`, "Bestand verwijderen werkte niet.");

  await evaluate(`document.querySelector('[data-testid="button-generate-architect-variants"]').click()`);
  await waitFor(`document.querySelector('[data-testid="feedback-architect-generate"]')?.dataset.state === "success"`, "Variantgeneratie gaf geen succesfeedback.");
  const firstResults = await evaluate(`({
    count: document.querySelectorAll('[data-testid^="architect-variant-"]').length,
    first: document.querySelector('[data-testid="architect-variant-1"]')?.innerText,
    resultDisclaimer: document.querySelector('[data-testid="text-ai-architect-results-disclaimer"]')?.textContent,
    visionLimit: document.querySelector('[data-testid="text-ai-architect-analysis-limit"]')?.textContent
  })`);
  assert.equal(firstResults.count, 3);
  assert.match(firstResults.first, /Eigen wonen ≥100 m² \+ 3 × 50 m²/u);
  assert.match(firstResults.resultDisclaimer, /geen vergunningadvies/u);
  assert.match(firstResults.visionLimit, /Geen OCR/u);

  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-architect-area"]');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setValue.call(input, "20");
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "20" }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-testid="button-generate-architect-variants"]').click();
  })()`);
  await waitFor(`Boolean(document.querySelector('[data-testid="empty-architect-variants"]'))`, "Eerlijke kleine-oppervlakte-melding verscheen niet.");
  const smallMessage = await evaluate(`document.querySelector('[data-testid="empty-architect-variants"]')?.textContent`);
  assert.match(smallMessage, /kleiner dan de indicatieve 35 m²/u);

  await send("Page.navigate", { url: `${url.split("?")[0]}?address=Handmatige%20invoer` });
  await waitFor(`Boolean(document.querySelector('[data-testid="page-ai-architect"]'))`, "AI-architect-herstart met ontbrekende gegevens verscheen niet.");
  await waitFor(`document.querySelector('[data-testid="input-architect-address"]')?.value === "Handmatige invoer"`, "Handmatig adres werd niet vooringevuld.");
  const missingPrefill = await evaluate(`({
    area: document.querySelector('[data-testid="input-architect-area"]')?.value,
    scoreVisible: Boolean(document.querySelector('[data-testid="text-prefilled-catch-score"]'))
  })`);
  assert.equal(missingPrefill.area, "");
  assert.equal(missingPrefill.scoreVisible, false);
  console.log("Browserflow: Catch-prefill, disclaimer, rechten-gated lokale preview, verwijderen, drie varianten en kleine-oppervlakte-melding werken op tabletviewport.");
} finally {
  await closeBrowser?.().catch(() => {});
  socket?.close();
  await Promise.all([stopAndWait(browser), stopAndWait(vite)]);
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

async function stopAndWait(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  const graceful = await Promise.race([exited.then(() => true), sleep(1500).then(() => false)]);
  if (!graceful && child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
    await exited;
  }
}
