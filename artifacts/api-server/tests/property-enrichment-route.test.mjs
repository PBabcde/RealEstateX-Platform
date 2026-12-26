import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { createPropertyEnrichmentRouter } from "../src/routes/property-enrichment.ts";

async function withServer(router, run) {
  const app = express();
  app.use(express.json());
  app.use("/api", router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}/api`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("lookup route validates the request and returns a non-persistent provider result", async () => {
  let lookedUp = "";
  const router = createPropertyEnrichmentRouter({
    lookup: async (query) => {
      lookedUp = query;
      return {
        status: "unsupported",
        message: "Links worden niet opgehaald.",
        searchScope: "unsupported",
        areaSummaries: [],
        sourceStates: [
          { provider: "PDOK Locatieserver", status: "not_checked", message: "Niet aangeroepen." },
          { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen." },
        ],
        results: [],
      };
    },
  });

  await withServer(router, async (base) => {
    const invalid = await fetch(`${base}/property-enrichment/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: " " }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(lookedUp, "");

    const response = await fetch(`${base}/property-enrichment/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "https://example.org/object" }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).status, "unsupported");
    assert.equal(lookedUp, "https://example.org/object");
  });
});

test("lookup route applies a separate rate limit without exposing the submitted query", async () => {
  let lookups = 0;
  const router = createPropertyEnrichmentRouter({
    lookup: async () => {
      lookups += 1;
      return {
        status: "empty",
        message: "Geen adres gevonden.",
        searchScope: "address",
        areaSummaries: [],
        sourceStates: [
          { provider: "PDOK Locatieserver", status: "empty", message: "Leeg." },
          { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen." },
        ],
        results: [],
      };
    },
    allowRequest: () => false,
  });

  await withServer(router, async (base) => {
    const response = await fetch(`${base}/property-enrichment/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "Langendijk 15 Gorinchem" }),
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "60");
    assert.equal(lookups, 0);
    assert.doesNotMatch(await response.text(), /Langendijk/u);
  });
});
