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
    message.error ? callback.reject(new Error(message.error.message)) : callback.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const messageId = ++id;
    pending.set(messageId, { resolve, reject });
    socket.send(JSON.stringify({ id: messageId, method, params }));
  });
  await send("Page.navigate", { url });
  await send("Runtime.enable");
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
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

  await waitFor("document.querySelector('[data-testid=\"form-create-scanner-source\"]')", "Bronregistratieformulier verscheen niet.");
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
  if (!/Funda.*toestemming nodig.*niet gekoppeld/u.test(immediate.option) || immediate.target !== "ring1" || !immediate.permissionRequired || !immediate.saveDisabled) {
    throw new Error(`Onverwachte directe bronkeuze: ${JSON.stringify(immediate)}`);
  }

  await send("Page.reload");
  await waitFor("document.querySelector('[data-testid=\"select-candidate-source\"]')?.options.length > 1", "Geregistreerde bron is na vernieuwen niet in de dropdown geladen.");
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
  if (!/Funda.*toestemming nodig.*niet gekoppeld/u.test(refreshed.option) || refreshed.target !== "ring1" || !refreshed.permissionRequired || !refreshed.saveDisabled) {
    throw new Error(`Onverwachte bronkeuze na vernieuwen: ${JSON.stringify(refreshed)}`);
  }
  console.log("Bron Funda is direct en na vernieuwen kiesbaar; Ring 1 wordt gevuld; toestemming blijft verplicht voor opslaan.");
} finally {
  socket?.close();
  browser?.kill("SIGTERM");
  vite.kill("SIGTERM");
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
}
