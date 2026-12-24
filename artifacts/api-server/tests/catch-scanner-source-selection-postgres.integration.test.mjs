import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { test } from "node:test";

const disposableUrl = process.env.CATCH_SCANNER_SOURCE_SELECTION_TEST_DATABASE_URL;
const isLoopback = (value) => {
  if (!value) return false;
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(value).hostname);
  } catch {
    return false;
  }
};

test("PIN source registration appears in the dashboard and selects Ring 1", {
  skip: !isLoopback(disposableUrl),
}, async (t) => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalPin = process.env.ADMIN_PIN;
  const originalSessionSecret = process.env.SESSION_SECRET;
  const testPin = String(randomInt(1000, 10_000));
  process.env.DATABASE_URL = disposableUrl;
  process.env.ADMIN_PIN = testPin;
  process.env.SESSION_SECRET = randomBytes(32).toString("hex");

  let server;
  let pool;
  let sourceId;
  let candidateId;
  try {
    const [{ initializeStartupTables, pool: importedPool }, expressModule, adminModule, scannerModule, selectionModule] = await Promise.all([
      import("@workspace/db"),
      import("express"),
      import("../src/routes/admin-access.ts"),
      import("../src/routes/catch-scanner.ts"),
      import("../../realestatex/src/lib/catch-scanner-source-selection.ts"),
    ]);
    pool = importedPool;
    assert.ok(pool);
    await initializeStartupTables(pool);
    const app = expressModule.default();
    app.use(expressModule.default.json());
    app.use("/api", adminModule.default);
    app.use("/api", scannerModule.default);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
    const login = await fetch(`${baseUrl}/admin/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: testPin }),
    });
    assert.equal(login.status, 201);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);

    const createdResponse = await fetch(`${baseUrl}/admin/catch-scanner/sources`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        name: "Funda",
        url: "https://www.funda.nl/",
        sourceType: "manual",
        permissionStatus: "needs_permission",
        targetIds: ["ring1"],
      }),
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    sourceId = created.id;
    assert.equal(created.connectionStatus, "not_linked");
    assert.equal(created.permissionStatus, "needs_permission");
    assert.deepEqual(created.targetIds, ["ring1"]);

    const dashboardResponse = await fetch(`${baseUrl}/admin/catch-scanner`, {
      headers: { Cookie: cookie },
    });
    assert.equal(dashboardResponse.status, 200);
    const dashboard = await dashboardResponse.json();
    const listedSource = dashboard.sources.find((source) => source.id === created.id);
    assert.ok(listedSource, "source registration must be visible in the same PIN dashboard");
    const availableTargets = [
      { id: "own", label: "Eigen bezit" },
      { id: "ring1", label: "Ring 1 · Gorinchem e.o." },
      { id: "ring2", label: "Ring 2 · Het Gooi" },
      { id: "ring3-vlaanderen", label: "Ring 3 · Vlaanderen" },
      { id: "ring3-spain", label: "Ring 3 · Spanje" },
    ];
    const options = selectionModule.getCatchScannerSourceOptions(dashboard.sources);
    assert.ok(options.some(({ source, permissionLabel, connectionLabel }) =>
      source.id === created.id &&
      source.name === "Funda" &&
      permissionLabel === "toestemming nodig" &&
      connectionLabel === "niet gekoppeld"));
    assert.deepEqual(
      selectionModule.getCatchScannerSourceSelection(created.id, dashboard.sources, availableTargets),
      { sourceId: created.id, targetId: "ring1" },
    );

    const candidateInput = {
      targetId: "ring1",
      sourceId: created.id,
      title: "Disposable test concept",
      sourceUrl: "https://www.funda.nl/detail/test-object",
      citationExcerpt: "Disposable broncitaat voor het testen van de geregistreerde bronketen.",
      address: "Teststraat 1",
      location: "Gorinchem",
      askingPrice: 100000,
      featureEvidence: {},
    };
    const pendingCandidate = await fetch(`${baseUrl}/admin/catch-scanner/candidates`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(candidateInput),
    });
    assert.equal(pendingCandidate.status, 400, "pending permission must not permit candidate saving");

    const permissionUpdate = await fetch(`${baseUrl}/admin/catch-scanner/sources/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ permissionStatus: "owner_confirmed" }),
    });
    assert.equal(permissionUpdate.status, 200);
    const confirmed = await permissionUpdate.json();
    const confirmedSelection = selectionModule.getCatchScannerSourceSelection(
      created.id,
      [confirmed],
      availableTargets,
    );
    assert.deepEqual(confirmedSelection, { sourceId: created.id, targetId: "ring1" });

    const candidateResponse = await fetch(`${baseUrl}/admin/catch-scanner/candidates`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(candidateInput),
    });
    assert.equal(candidateResponse.status, 201);
    const candidate = await candidateResponse.json();
    candidateId = candidate.id;
    assert.equal(candidate.status, "concept");

    const refreshedDashboardResponse = await fetch(`${baseUrl}/admin/catch-scanner`, {
      headers: { Cookie: cookie },
    });
    assert.equal(refreshedDashboardResponse.status, 200);
    const refreshedDashboard = await refreshedDashboardResponse.json();
    assert.ok(refreshedDashboard.sources.some((source) => source.id === created.id));
    assert.ok(refreshedDashboard.dailyCandidates.some((item) => item.id === candidate.id));
    assert.equal(refreshedDashboard.dailyCandidates.find((item) => item.id === candidate.id).status, "concept");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (candidateId && pool) await pool.query("DELETE FROM catch_scan_candidates WHERE id = $1", [candidateId]).catch(() => undefined);
    if (sourceId && pool) await pool.query("DELETE FROM catch_scan_sources WHERE id = $1", [sourceId]).catch(() => undefined);
    if (pool) await pool.end();
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalPin === undefined) delete process.env.ADMIN_PIN;
    else process.env.ADMIN_PIN = originalPin;
    if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSessionSecret;
  }
});
