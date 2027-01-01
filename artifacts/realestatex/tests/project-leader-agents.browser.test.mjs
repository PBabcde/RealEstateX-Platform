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
const profile = await mkdtemp(path.join(tmpdir(), "project-leader-agents-browser-"));
const vite = spawn("pnpm", ["exec", "vite", "--config", "tests/vite.project-leader-agents.config.ts", "--host", "127.0.0.1"], {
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
  const url = `http://127.0.0.1:${port}/tests/project-leader-agents.browser.html`;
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
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(`${expression}: ${result.result?.description ?? result.exceptionDetails.text}`);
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

  await waitFor(`Boolean(document.querySelector('[data-testid="panel-project-leader-agents"]'))`, "Projectleiderpaneel verscheen niet.");
  await evaluate(`document.querySelector('[data-testid="button-project-leader-generate"]').click()`);
  await waitFor(`Boolean(document.querySelector('[data-testid="status-project-leader-success"]'))`, "Succesfeedback verscheen niet.");
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="card-project-agent-"]').length`), 5);
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="project-next-check-"]').length`), 3);
  assert.match(await evaluate(`document.querySelector('[data-testid="text-project-x-factor-reasons-heading"]')?.textContent`), /Dit object is uniek omdat/u);
  assert.ok((await evaluate(`document.querySelector('[data-testid="section-project-source-inventory"]')?.textContent`)).includes("EP-Online"));
  assert.ok((await evaluate(`document.querySelector('[data-testid="text-project-leader-disclaimer"]')?.textContent`)).includes("geen bouwtekening"));

  const reportBeforeFailure = await evaluate(`document.querySelector('[data-testid="text-project-verdict"]')?.textContent`);
  await evaluate(`document.querySelector('[data-testid="button-fixture-remove-candidate"]').click()`);
  await evaluate(`document.querySelector('[data-testid="button-fixture-clear-intake"]').click()`);
  await evaluate(`document.querySelector('[data-testid="button-project-leader-generate"]').click()`);
  await waitFor(`Boolean(document.querySelector('[data-testid="status-project-leader-error"]'))`, "Eerlijke foutfeedback verscheen niet.");
  assert.equal(await evaluate(`document.querySelector('[data-testid="text-project-verdict"]')?.textContent`), reportBeforeFailure);
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="card-project-agent-"]').length`), 5);
  assert.ok((await evaluate(`document.documentElement.scrollWidth <= window.innerWidth`)), "Mobiele layout veroorzaakt horizontale overflow.");
  console.log("Browserflow: vijf agentkaarten, broninventaris, X-Factor, drie checks en foutpad met onveranderde eerdere uitkomst.");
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
