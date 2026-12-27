import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import express from "express";
import { initializeStartupTables, pool } from "@workspace/db";
import { getAmsterdamCatchDayKey, selectDailyPublishedHomepageCatch } from "../src/lib/homepage-catch.ts";

const originalPin = process.env.ADMIN_PIN;
const originalSecret = process.env.SESSION_SECRET;
const testPin = String(randomInt(1000, 10_000));
process.env.ADMIN_PIN = testPin;
process.env.SESSION_SECRET = "homepage-management-test-session-secret-at-least-32";

const [{ default: adminAccessRouter }, { default: homepageRouter, isValidIban }] = await Promise.all([
  import("../src/routes/admin-access.ts"),
  import("../src/routes/homepage.ts"),
]);
const app = express();
app.use(express.json());
app.use("/api", adminAccessRouter);
app.use("/api", homepageRouter);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

function hasLoopbackDatabaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) return false;
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(value).hostname);
  } catch {
    return false;
  }
}

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  if (pool) await pool.end();
  if (originalPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = originalPin;
  if (originalSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSecret;
});

test("homepage management and bank settings require the admin PIN session", async () => {
  const protectedRequests = [
    { path: "/admin/homepage/catch-of-the-day", method: "GET" },
    { path: "/admin/homepage/newsfeed", method: "GET" },
    { path: "/admin/community/posts", method: "GET" },
    { path: "/admin/business-settings", method: "GET" },
    { path: "/admin/homepage/catch-of-the-day", method: "POST", body: {} },
    { path: "/admin/homepage/catch-of-the-day/not-a-uuid", method: "PATCH", body: {} },
    { path: "/admin/homepage/catch-of-the-day/not-a-uuid", method: "DELETE" },
    { path: "/admin/homepage/newsfeed", method: "POST", body: {} },
    { path: "/admin/homepage/newsfeed/not-a-uuid", method: "PATCH", body: {} },
    { path: "/admin/homepage/newsfeed/not-a-uuid", method: "DELETE" },
    { path: "/admin/homepage/newsfeed/not-a-uuid/archive", method: "POST" },
    { path: "/admin/homepage/newsfeed/not-a-uuid/restore", method: "POST" },
    { path: "/admin/community/posts/not-a-uuid", method: "PATCH", body: {} },
    { path: "/admin/community/posts/not-a-uuid", method: "DELETE" },
    { path: "/admin/business-settings", method: "PUT", body: {} },
  ];
  for (const request of protectedRequests) {
    const response = await fetch(`${baseUrl}${request.path}`, {
      method: request.method,
      headers: request.body ? { "Content-Type": "application/json" } : {},
      ...(request.body ? { body: JSON.stringify(request.body) } : {}),
    });
    assert.equal(response.status, 403, `${request.method} ${request.path} must reject an anonymous visitor`);
  }

  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: testPin }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  // Reads may be unavailable in a workspace without DATABASE_URL, but a valid
  // PIN session must pass authorization and reach the database-backed handler.
  for (const path of [
    "/admin/homepage/catch-of-the-day",
    "/admin/homepage/newsfeed",
    "/admin/community/posts",
    "/admin/business-settings",
  ]) {
    const response = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie } });
    assert.notEqual(response.status, 403, `${path} must accept the PIN session`);
    assert.ok([200, 503].includes(response.status), `${path} returned an unexpected status ${response.status}`);
    if (response.status === 503) {
      const body = await response.json();
      assert.equal(body.code, "DATABASE_OPERATION_FAILED");
      assert.match(body.error, /PostgreSQL-verbinding/u);
    }
  }
});

test("only the PIN owner passes Catch publication authorization", async () => {
  const id = randomUUID();
  const anonymous = await fetch(`${baseUrl}/admin/homepage/catch-of-the-day/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isActive: true }),
  });
  assert.equal(anonymous.status, 403);

  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: testPin }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  // A random non-existing UUID reaches the owner-only handler but cannot mutate data.
  const ownerAttempt = await fetch(`${baseUrl}/admin/homepage/catch-of-the-day/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ isActive: true }),
  });
  assert.notEqual(ownerAttempt.status, 403);
  assert.ok([404, 503].includes(ownerAttempt.status));
});

test("community submission rejects invalid content before attempting storage", async () => {
  const response = await fetch(`${baseUrl}/community/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ authorName: "A", message: "x" }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /naam en bericht/iu);
});

test("manual invoice IBAN validation checks the normalized checksum", () => {
  assert.equal(isValidIban("NL91ABNA0417164300"), true);
  assert.equal(isValidIban("NL91 ABNA 0417 1643 00"), true);
  assert.equal(isValidIban("NL91ABNA0417164301"), false);
  assert.equal(isValidIban("NL00BANK0123456789"), false);
});

test("PIN admin can archive idempotently and safely restore newsfeed items", async (t) => {
  if (!pool || !hasLoopbackDatabaseUrl()) {
    t.skip("requires a loopback-only disposable DATABASE_URL");
    return;
  }
  await initializeStartupTables(pool);
  const approvedNewsSourceUrl = `https://news-${randomUUID()}.invalid/`;
  const approvedNewsSourceId = randomUUID();
  const createdCatchIds = [];
  t.after(async () => {
    if (createdCatchIds.length) {
      await pool.query("DELETE FROM homepage_catch_of_the_day WHERE id = ANY($1::uuid[])", [createdCatchIds]).catch(() => undefined);
    }
    await pool.query("DELETE FROM catch_scan_sources WHERE id = $1", [approvedNewsSourceId]).catch(() => undefined);
  });
  await pool.query(`
    INSERT INTO catch_scan_sources (id, name, url, source_type, permission_status, target_ids)
    VALUES ($1, 'Disposable homepage test source', $2, 'manual', 'owner_confirmed', ARRAY['ring1'])
  `, [approvedNewsSourceId, approvedNewsSourceUrl]);

  const login = await fetch(`${baseUrl}/admin/pin-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: testPin }),
  });
  assert.equal(login.status, 201);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  const createdIds = [];
  try {
    const unregisteredNews = await fetch(`${baseUrl}/admin/homepage/newsfeed`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        title: `Niet-geregistreerde bron ${Date.now()}`,
        summary: "Korte samenvatting met niet-geregistreerde bron.",
        content: "Dit bericht mag niet publiek worden zonder toegestane bron.",
        sourceLabel: "Niet-geregistreerd",
        sourceUrl: `https://unregistered-${randomUUID()}.invalid/item`,
        isPublished: true,
      }),
    });
    assert.equal(unregisteredNews.status, 400);

    const catchDraft = await fetch(`${baseUrl}/admin/homepage/catch-of-the-day`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        title: `Brongecontroleerde testcatch ${Date.now()}`,
        address: "Disposable test address",
        summary: "Alleen een geïsoleerde testfixture.",
        location: "Gorinchem",
        searchRing: "ring1",
        sourceLabel: "Disposable homepage test source",
        sourceUrl: approvedNewsSourceUrl,
        featureEvidence: {
          ring_region: {
            value: "Gorinchem",
            sourceUrl: approvedNewsSourceUrl,
            citationExcerpt: "De disposable testbron noemt Gorinchem als plaats van dit testobject.",
          },
          energy_label: {
            value: "F",
            sourceUrl: approvedNewsSourceUrl,
            citationExcerpt: "De disposable testbron noemt energielabel F voor dit testobject.",
          },
        },
      }),
    });
    assert.equal(catchDraft.status, 201);
    const draft = await catchDraft.json();
    createdCatchIds.push(draft.id);
    assert.equal(draft.isActive, false);
    const publishedCatch = await fetch(`${baseUrl}/admin/homepage/catch-of-the-day/${draft.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ isActive: true }),
    });
    assert.equal(publishedCatch.status, 200);
    const publicCatchList = await (await fetch(`${baseUrl}/homepage/catches`)).json();
    assert.ok(publicCatchList.some((item) => item.id === draft.id));
    const dailyCatchResponse = await fetch(`${baseUrl}/homepage/catch-of-the-day`);
    assert.equal(dailyCatchResponse.status, 200);
    const dailyCatch = await dailyCatchResponse.json();
    assert.ok(dailyCatch);
    assert.ok(publicCatchList.some((item) => item.id === dailyCatch.id));
    assert.equal(
      dailyCatch.id,
      selectDailyPublishedHomepageCatch(publicCatchList, getAmsterdamCatchDayKey())?.id,
    );

    const createPublished = await fetch(`${baseUrl}/admin/homepage/newsfeed`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        title: `Archieftest ${Date.now()}`,
        summary: "Korte samenvatting voor de nieuwsarchiveringstest.",
        content: "Volledige inhoud voor het testen van archiveren en herstellen.",
        sourceLabel: "Disposable homepage test source",
        sourceUrl: approvedNewsSourceUrl,
        isPublished: true,
      }),
    });
    assert.equal(createPublished.status, 201);
    const post = await createPublished.json();
    createdIds.push(post.id);
    assert.equal(post.archiveStatus, "active");
    assert.equal(post.archivedAt, null);
    assert.equal(post.restoredAt, null);
    assert.equal(post.isPublished, true);

    // Unauthenticated archive/restore must still be rejected for a real UUID.
    assert.equal(
      (await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/archive`, { method: "POST" })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/restore`, { method: "POST" })).status,
      403,
    );

    // Restoring a non-archived item is a safe no-op.
    const restoreBeforeArchive = await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/restore`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(restoreBeforeArchive.status, 200);
    const untouched = await restoreBeforeArchive.json();
    assert.equal(untouched.archiveStatus, "active");
    assert.equal(untouched.archivedAt, null);
    assert.equal(untouched.restoredAt, null);

    // Archive once -> archived status, timestamp set, hidden from public newsfeed.
    const firstArchive = await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/archive`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(firstArchive.status, 200);
    const archived = await firstArchive.json();
    assert.equal(archived.archiveStatus, "archived");
    assert.ok(typeof archived.archivedAt === "string" && !Number.isNaN(Date.parse(archived.archivedAt)));
    assert.equal(archived.isPublished, false);

    const publicWhileArchived = await (await fetch(`${baseUrl}/homepage/newsfeed`)).json();
    assert.equal(publicWhileArchived.some((item) => item.id === post.id), false);

    // Double archive -> idempotent, original archivedAt preserved.
    const secondArchive = await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/archive`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(secondArchive.status, 200);
    const archivedAgain = await secondArchive.json();
    assert.equal(archivedAgain.archiveStatus, "archived");
    assert.equal(archivedAgain.archivedAt, archived.archivedAt);

    // Restore -> returns to active state with restored status and timestamp.
    const restoredResponse = await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/restore`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(restoredResponse.status, 200);
    const restored = await restoredResponse.json();
    assert.equal(restored.archiveStatus, "restored");
    assert.equal(restored.archivedAt, null);
    assert.ok(typeof restored.restoredAt === "string" && !Number.isNaN(Date.parse(restored.restoredAt)));
    assert.equal(restored.isPublished, true);

    const publicAfterRestore = await (await fetch(`${baseUrl}/homepage/newsfeed`)).json();
    assert.equal(publicAfterRestore.some((item) => item.id === post.id), true);

    // Second restore on already restored/active item -> safe no-op, restoredAt preserved.
    const restoreAgain = await fetch(`${baseUrl}/admin/homepage/newsfeed/${post.id}/restore`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(restoreAgain.status, 200);
    const restoredAgain = await restoreAgain.json();
    assert.equal(restoredAgain.archiveStatus, "restored");
    assert.equal(restoredAgain.restoredAt, restored.restoredAt);
  } finally {
    for (const id of createdIds) {
      await fetch(`${baseUrl}/admin/homepage/newsfeed/${id}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      });
    }
  }
});
