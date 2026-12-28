import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import catchScannerRouter from "../src/routes/catch-scanner.ts";

test("scanner management routes reject requests without the existing PIN session", async () => {
  const app = express();
  app.use(express.json());
  app.use("/api", catchScannerRouter);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const dashboard = await fetch(`${base}/admin/catch-scanner`);
    assert.equal(dashboard.status, 403);
    assert.deepEqual(await dashboard.json(), { error: "PIN-beheerdersessie vereist." });

    const source = await fetch(`${base}/admin/catch-scanner/sources`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(source.status, 403);
    assert.deepEqual(await source.json(), { error: "PIN-beheerdersessie vereist." });

    const review = await fetch(`${base}/admin/catch-scanner/candidates/11111111-1111-4111-8111-111111111111/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approve" }),
    });
    assert.equal(review.status, 403);
    assert.deepEqual(await review.json(), { error: "PIN-beheerdersessie vereist." });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
