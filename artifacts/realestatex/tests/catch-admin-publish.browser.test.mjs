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
const profile = await mkdtemp(path.join(tmpdir(), "catch-admin-publish-ui-"));
const vite = spawn("pnpm", ["exec", "vite", "--config", "tests/vite.homepage-admin-publish.config.ts", "--host", "127.0.0.1"], {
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
let closeBrowser;

try {
  const url = `http://127.0.0.1:${port}/tests/catch-admin-publish.html`;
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

  await waitFor(`Boolean(document.querySelector('[data-testid="admin-catch-section"]'))`, "Catch-conceptenlijst verscheen niet.");
  const draftBefore = await evaluate(`(() => ({
    title: document.querySelector('[data-testid="admin-catch-item-b0242026-1228-4d24-9240-000000000001"] h4')?.textContent,
    status: document.querySelector('[data-testid="status-catch-b0242026-1228-4d24-9240-000000000001"]')?.textContent,
    publishDisabled: document.querySelector('[data-testid="button-toggle-catch-b0242026-1228-4d24-9240-000000000001"]')?.disabled,
    touchHeight: document.querySelector('[data-testid="button-toggle-catch-b0242026-1228-4d24-9240-000000000001"]')?.getBoundingClientRect().height,
    sourceHint: document.querySelector('[data-testid="status-source-required-b0242026-1228-4d24-9240-000000000001"]')?.textContent,
    itemCount: document.querySelectorAll('[data-testid^="admin-catch-item-"]').length,
    body: document.body.innerText.slice(0, 1200)
  }))()`);
  assert.equal(draftBefore.title, "Boerenstraat 24", JSON.stringify(draftBefore));
  assert.equal(draftBefore.status, "Concept");
  assert.equal(draftBefore.publishDisabled, true);
  assert.ok(draftBefore.touchHeight >= 48, `Publish button should be touch-friendly on iPad: ${draftBefore.touchHeight}px`);
  assert.match(draftBefore.sourceHint, /geldige HTTPS-bronlink/u);

  await evaluate(`document.querySelector('[data-testid="button-toggle-catch-browser-publish-failure-case"]').click()`);
  await waitFor(`Boolean(document.querySelector('[data-testid="feedback-catch-action-browser-publish-failure-case"][data-state="pending"]'))`, "Bezig-feedback verscheen niet.");
  const pendingLabel = await evaluate(`document.querySelector('[data-testid="button-toggle-catch-browser-publish-failure-case"]')?.textContent`);
  assert.equal(pendingLabel, "Publiceren…");

  await waitFor(`Boolean(document.querySelector('[data-testid="feedback-catch-action-browser-publish-failure-case"][data-state="error"]'))`, "Foutfeedback verscheen niet.");
  const afterFailure = await evaluate(`({
    status: document.querySelector('[data-testid="status-catch-browser-publish-failure-case"]')?.textContent,
    button: document.querySelector('[data-testid="button-toggle-catch-browser-publish-failure-case"]')?.textContent,
    feedback: document.querySelector('[data-testid="feedback-catch-action-browser-publish-failure-case"]')?.textContent,
    active: window.__catchAdminItems.find((item) => item.id === "browser-publish-failure-case")?.isActive,
    publishedAt: window.__catchAdminItems.find((item) => item.id === "browser-publish-failure-case")?.publishedAt
  })`);
  assert.equal(afterFailure.status, "Concept");
  assert.equal(afterFailure.button, "Expliciet publiceren");
  assert.match(afterFailure.feedback, /bron kan niet worden bevestigd/u);
  assert.equal(afterFailure.active, false);
  assert.equal(afterFailure.publishedAt, null);

  await evaluate(`window.__catchAdminPublishShouldFail = false; document.querySelector('[data-testid="button-toggle-catch-browser-publish-failure-case"]').click()`);
  await waitFor(`Boolean(document.querySelector('[data-testid="feedback-catch-action-browser-publish-failure-case"][data-state="pending"]'))`, "Bezig-status voor publicatie verscheen niet.");
  await waitFor(`Boolean(document.querySelector('[data-testid="feedback-catch-action-browser-publish-failure-case"][data-state="success"]'))`, "Succesfeedback verscheen niet.");
  const afterSuccess = await evaluate(`({
    status: document.querySelector('[data-testid="status-catch-browser-publish-failure-case"]')?.textContent,
    button: document.querySelector('[data-testid="button-toggle-catch-browser-publish-failure-case"]')?.textContent,
    feedback: document.querySelector('[data-testid="feedback-catch-action-browser-publish-failure-case"]')?.textContent,
    active: window.__catchAdminItems.find((item) => item.id === "browser-publish-failure-case")?.isActive
  })`);
  assert.equal(afterSuccess.status, "Gepubliceerd");
  assert.equal(afterSuccess.button, "Publicatie stoppen");
  assert.match(afterSuccess.feedback, /Catch expliciet gepubliceerd/u);
  assert.equal(afterSuccess.active, true);
  console.log("Browserflow: Boerenstraat blijft concept zonder bron-URL; publicatiefout behoudt status; succesfeedback zichtbaar op iPad-viewport.");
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
