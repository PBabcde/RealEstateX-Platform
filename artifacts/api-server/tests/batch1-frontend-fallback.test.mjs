import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import express from "express";
import { frontendShellFallback, isKnownFrontendPath } from "../src/lib/frontend-routes.ts";

const directory = await mkdtemp(path.join(os.tmpdir(), "realestatex-fallback-"));
const indexPath = path.join(directory, "index.html");
const notFoundPath = path.join(directory, "404.html");
await writeFile(indexPath, "<html>APP SHELL</html>");
await writeFile(notFoundPath, "<html lang='nl'>Pagina niet gevonden</html>");
const app = express();
app.get("/{*splat}", frontendShellFallback(indexPath, notFoundPath));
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
  await rm(directory, { recursive: true, force: true });
});

test("known frontend routes receive a non-cacheable shell", async () => {
  assert.equal(isKnownFrontendPath("/calculators/"), true);
  const response = await fetch(`${baseUrl}/calculators`, { headers: { Accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /APP SHELL/u);
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
});

test("unknown and /en/ routes return a Dutch HTTP 404 without the SPA shell", async () => {
  assert.equal(isKnownFrontendPath("/en/"), false);
  for (const route of ["/en/", "/not-a-page"]) {
    const response = await fetch(`${baseUrl}${route}`, { headers: { Accept: "text/html" } });
    assert.equal(response.status, 404);
    assert.match(await response.text(), /Pagina niet gevonden/u);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
  }
});

test("API requests are not served the frontend shell", async () => {
  const response = await fetch(`${baseUrl}/api/not-a-route`, { headers: { Accept: "text/html" } });
  assert.equal(response.status, 404);
  assert.doesNotMatch(await response.text(), /APP SHELL/u);
});
