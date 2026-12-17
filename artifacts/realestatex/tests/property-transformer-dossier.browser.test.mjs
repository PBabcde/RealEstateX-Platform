import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromiumPath = process.env.CHROMIUM_PATH || process.env.CHROME_BIN || '/repl/tools/bin/chromium';
const testUrlPath = '/tests/property-transformer-dossier.html';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const forceKill = setTimeout(() => child.kill('SIGKILL'), 5_000);
    child.once('close', () => {
      clearTimeout(forceKill);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function waitForServer(server, url) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite exited before starting (code ${server.exitCode}).`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Keep checking until Vite is ready.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Vite did not become ready at ${url}.`);
}

async function connectDevTools(debugPort, browser) {
  const deadline = Date.now() + 30_000;
  let webSocketUrl;
  while (Date.now() < deadline) {
    if (browser.exitCode !== null) throw new Error(`Chromium exited before opening a page (code ${browser.exitCode}).`);
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (response.ok) {
        const pages = await response.json();
        webSocketUrl = pages.find((page) => page.type === 'page')?.webSocketDebuggerUrl;
        if (webSocketUrl) break;
      }
    } catch {
      // Chromium has not opened its debugging endpoint yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!webSocketUrl) throw new Error('Chromium did not expose its debugging endpoint.');

  const socket = new WebSocket(webSocketUrl);
  const pending = new Map();
  const eventHandlers = new Map();
  let nextId = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not connect to Chromium DevTools.')), { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method && eventHandlers.has(message.method)) {
      for (const handler of eventHandlers.get(message.method)) handler(message.params);
    }
    if (message.id && pending.has(message.id)) {
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    }
  });

  return {
    on(method, handler) {
      const handlers = eventHandlers.get(method) ?? [];
      handlers.push(handler);
      eventHandlers.set(method, handlers);
    },
    send(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() {
      socket.close();
    },
  };
}

const port = await getFreePort();
const debugPort = await getFreePort();
const url = `http://127.0.0.1:${port}${testUrlPath}`;
const userDataDir = await mkdtemp(path.join(tmpdir(), 'realestatex-dossier-keyboard-'));
const server = spawn('pnpm', ['exec', 'vite', '--config', 'tests/vite.authenticated.config.ts', '--host', '127.0.0.1'], {
  cwd: packageDir,
  env: { ...process.env, PORT: String(port), BASE_PATH: '/' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });
server.stderr.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });
let browser;
let devTools;
let browserTimeout;

try {
  await waitForServer(server, url);
  browser = spawn(chromiumPath, [
    '--headless',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: 'ignore' });
  browserTimeout = setTimeout(() => browser.kill('SIGKILL'), 90_000);

  devTools = await connectDevTools(debugPort, browser);
  await devTools.send('Runtime.enable');
  await devTools.send('Page.enable');
  await devTools.send('Page.navigate', { url });

  const evaluate = async (expression) => {
    const response = await devTools.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  };
  const waitFor = async (expression, predicate, description) => {
    const deadline = Date.now() + 30_000;
    let lastValue;
    while (Date.now() < deadline) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited during ${description} (code ${browser.exitCode}).`);
      lastValue = await evaluate(expression);
      if (lastValue?.status === 'failed') throw new Error(`Browser fixture failed: ${lastValue.text}`);
      if (predicate(lastValue)) return lastValue;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${description}. Last state: ${JSON.stringify(lastValue)}`);
  };
  const pressKey = async (key, code, keyCode, modifiers = 0) => {
    await devTools.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers,
    });
    await devTools.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers,
    });
  };

  await waitFor(
    `(() => ({ status: document.querySelector('#test-result')?.dataset.status, text: document.querySelector('#test-result')?.textContent }))()`,
    (state) => state?.status === 'app-started',
    'the signed-in studio fixture',
  );
  const opened = await evaluate(`(() => {
    const trigger = document.querySelector('[data-testid="button-open-dossier"]');
    if (!(trigger instanceof HTMLButtonElement) || trigger.disabled) return false;
    trigger.focus();
    trigger.click();
    return true;
  })()`);
  assert.equal(opened, true, 'The dossier action was not available.');
  await waitFor(
    `({ open: Boolean(document.querySelector('[data-testid="dialog-transfer-dossier"]')) })`,
    (state) => state?.open,
    'the dossier dialog',
  );
  const active = () => evaluate('document.activeElement?.getAttribute("data-testid") ?? null');
  assert.equal(await waitFor('({ id: document.activeElement?.getAttribute("data-testid") ?? null })', (state) => state?.id === 'button-close-dossier', 'focus inside the dossier').then((state) => state.id), 'button-close-dossier');

  await pressKey('Tab', 'Tab', 9, 8);
  assert.equal(await active(), 'button-print-dossier', 'Shift+Tab from the first control did not wrap to the last control.');
  await pressKey('Tab', 'Tab', 9);
  assert.equal(await active(), 'button-close-dossier', 'Tab from the last control did not wrap to the first control.');

  await pressKey('Tab', 'Tab', 9);
  assert.equal(await active(), 'input-dossier-checklist', 'Tab did not reach the checklist input.');
  await pressKey('Tab', 'Tab', 9);
  assert.equal(await active(), 'button-add-checklist', 'Tab did not reach the add-item control.');

  await evaluate(`document.querySelector('[data-testid="button-open-dossier"]')?.focus()`);
  await pressKey('Tab', 'Tab', 9);
  assert.equal(await active(), 'button-close-dossier', 'Tab from outside the dossier did not enter it.');

  await pressKey('Escape', 'Escape', 27);
  await waitFor(
    `({ closed: !document.querySelector('[data-testid="dialog-transfer-dossier"]'), active: document.activeElement?.getAttribute('data-testid') ?? null })`,
    (state) => state?.closed && state?.active === 'button-open-dossier',
    'Escape to close the dossier and restore focus to its opener',
  );

  console.log('Passed: the dossier took focus, contained Tab navigation, closed on Escape, and restored focus to its opener.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (serverOutput) console.error(`Vite output:\n${serverOutput}`);
  process.exitCode = 1;
} finally {
  clearTimeout(browserTimeout);
  devTools?.close();
  await stopProcess(browser);
  await stopProcess(server);
  await rm(userDataDir, { recursive: true, force: true });
}
