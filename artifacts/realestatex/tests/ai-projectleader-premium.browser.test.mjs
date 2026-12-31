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
const profile = await mkdtemp(path.join(tmpdir(), "projectleader-premium-browser-"));
const vite = spawn("pnpm", ["exec", "vite", "--config", "tests/vite.ai-projectleader-premium.config.ts", "--host", "127.0.0.1"], {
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
  const url = `http://127.0.0.1:${port}/tests/ai-projectleader-premium.browser.html`;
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
  closeBrowser = () => send("Browser.close");
  let commandId = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const callback = pending.get(message.id);
    if (!callback) return;
    pending.delete(message.id);
    message.error ? callback.reject(new Error(`${callback.method}: ${message.error.message}`)) : callback.resolve(message.result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++commandId;
      pending.set(id, { method, resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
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

  await waitFor(`Boolean(document.querySelector('[data-testid="page-ai-projectleider-premium"]'))`, "Projectleider Premium view verscheen niet.");
  assert.equal(await evaluate(`document.querySelector('[data-testid="text-premium-candidate-title"]')?.textContent`), "Dagelijkse top Catch");
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="premium-variant-"][data-testid$="-apartments"]').length`), 3);
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="premium-uncertainty-unknown-"]').length`), 8);
  assert.match(await evaluate(`document.querySelector('[data-testid="text-premium-disclaimer"]')?.textContent`), /geen investeringsadvies, vergunningadvies of bouwkundig advies/u);
  assert.match(await evaluate(`document.querySelector('[data-testid="text-premium-model-limit"]')?.textContent`), /geen externe AI-modelvoorspelling/u);
  assert.equal(
    await evaluate(`document.querySelector('[data-testid="label-premium-input-exitPriceLowPerSqm"]')?.firstChild?.textContent.trim()`),
    "Verkoopprijs exit laag · €/bruikbare m²",
  );
  assert.equal(
    await evaluate(`document.querySelector('[data-testid="label-premium-input-saleCostHighPct"]')?.firstChild?.textContent.trim()`),
    "Verkoopkosten hoog · %",
  );
  assert.equal(
    await evaluate(`document.querySelector('[data-testid="label-premium-input-timelineHighMonths"]')?.firstChild?.textContent.trim()`),
    "Doorlooptijd hoog · maanden",
  );
  assert.equal(await evaluate(`document.querySelector('[data-testid="premium-variant-renovation-2"]')?.textContent`), "Onbekend");
  assert.equal(await evaluate(`document.querySelector('[data-testid="premium-variant-margin-2"]')?.textContent`), "Onbekend");

  await evaluate(`(() => {
    const inputs = {
      renovationLowPerSqm: "500",
      renovationHighPerSqm: "1200",
      financeShareLowPct: "50",
      financeShareHighPct: "70",
      interestLowPct: "4",
      interestHighPct: "8",
      termYears: "20",
      exitPriceLowPerSqm: "3000",
      exitPriceHighPerSqm: "4200",
      saleCostLowPct: "2",
      saleCostHighPct: "5",
      timelineLowMonths: "6",
      timelineHighMonths: "18"
    };
    for (const [name, value] of Object.entries(inputs)) {
      const input = document.querySelector('[data-testid="input-premium-' + name + '"]');
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setValue.call(input, value);
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
    }
  })()`);
  await waitFor(`document.querySelector('[data-testid="premium-variant-monthly-payment-2"]')?.textContent !== "Onbekend"`, "Financieringsbanden werden niet bijgewerkt.");
  const calculated = await evaluate(`({
    apartmentRenovation: document.querySelector('[data-testid="premium-variant-per-apartment-cost-3"]')?.textContent,
    totalRenovation: document.querySelector('[data-testid="premium-variant-renovation-3"]')?.textContent,
    loan: document.querySelector('[data-testid="premium-variant-loan-2"]')?.textContent,
    monthly: document.querySelector('[data-testid="premium-variant-monthly-payment-2"]')?.textContent,
    exit: document.querySelector('[data-testid="premium-variant-net-exit-2"]')?.textContent,
    margin: document.querySelector('[data-testid="premium-variant-margin-2"]')?.textContent,
    timeline: document.querySelector('[data-testid="premium-variant-timeline-2"]')?.textContent,
    timelineStatus: document.querySelector('[data-testid="premium-uncertainty-value-8"]')?.textContent
  })`);
  assert.match(calculated.apartmentRenovation, /€|EUR/u);
  assert.match(calculated.totalRenovation, /€|EUR/u);
  assert.match(calculated.loan, /€|EUR/u);
  assert.match(calculated.monthly, /€|EUR/u);
  assert.match(calculated.exit, /€|EUR/u);
  assert.match(calculated.margin, /€|EUR/u);
  assert.match(calculated.timeline, /6 maanden/u);
  assert.match(calculated.timelineStatus, /6–18 maanden.*aanname/u);

  await evaluate(`(() => {
    const input = document.querySelector('[data-testid="input-premium-renovationLowPerSqm"]');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setValue.call(input, "1400");
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "1400" }));
  })()`);
  await waitFor(`Boolean(document.querySelector('[data-testid="list-premium-input-errors"]'))`, "Ongeldige bandbreedte gaf geen foutfeedback.");
  assert.equal(await evaluate(`document.querySelector('[data-testid="premium-variant-renovation-2"]')?.textContent`), "Onbekend");
  console.log("Browserflow: privé-forecast toont onbekenden en werkt brongebonden Catch, drie appartementvarianten, financiering, exit, tijdlijn en ongeldige bandbreedten bij.");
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
