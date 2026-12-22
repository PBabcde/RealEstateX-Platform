import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { propertyOwnerIdsForTenant } from "../src/lib/realestatex-owner-scope.ts";
import { safeErrorDiagnosticFields } from "../src/lib/safe-error-diagnostics.ts";

const routeSource = readFileSync(new URL("../src/routes/realestatex.ts", import.meta.url), "utf8");
const storageSource = readFileSync(new URL("../src/lib/realestatex-storage.ts", import.meta.url), "utf8");
const controlRoomSource = readFileSync(new URL("../src/lib/control-room.ts", import.meta.url), "utf8");
const controlRoomPage = readFileSync(new URL("../../realestatex/src/pages/control-room.tsx", import.meta.url), "utf8");
const shellSource = readFileSync(new URL("../../realestatex/src/components/app-shell.tsx", import.meta.url), "utf8");
const pagesSource = readFileSync(new URL("../../realestatex/src/pages/pages.tsx", import.meta.url), "utf8");
const defaultTenantId = "00000000-0000-0000-0000-000000000001";

test("PIN property scope resolves the default tenant owners and includes only its synthetic owner", () => {
  assert.deepEqual(
    propertyOwnerIdsForTenant(["owner-a", "owner-a", "owner-b"], defaultTenantId, defaultTenantId),
    ["owner-a", "owner-b", "admin-access"],
  );
  assert.deepEqual(propertyOwnerIdsForTenant(["owner-a"], "another-tenant", defaultTenantId), ["owner-a"]);
  assert.deepEqual(propertyOwnerIdsForTenant([], "another-tenant", defaultTenantId), []);
});

test("property list, details, updates, and dashboard use the PIN tenant scope", () => {
  assert.match(storageSource, /loadPropertiesForTenant/u);
  assert.match(storageSource, /usersTable\.tenantId/u);
  assert.match(routeSource, /isPinOwnerRequest[\s\S]*?loadPropertiesForTenant/u);
  assert.match(routeSource, /propertyForRequest[\s\S]*?getPropertyForTenant/u);
  assert.match(routeSource, /canManageRequestedProperty/u);
  assert.match(routeSource, /realestate\.properties\.list/u);
  assert.match(routeSource, /realestate\.dashboard\.summary/u);
});

test("Overview keeps data sources independent and does not use a placeholder name", () => {
  assert.doesNotMatch(pagesSource, /\bAlex\b/u);
  assert.match(pagesSource, /Goedemorgen\./u);
  assert.match(pagesSource, /const summary = useGetDashboardSummary/u);
  assert.match(pagesSource, /const properties = useListProperties/u);
  assert.match(pagesSource, /const market = useGetMarketTrends/u);
  assert.match(pagesSource, /dashboard-summary-error/u);
  assert.match(pagesSource, /dashboard-properties-error/u);
  assert.match(pagesSource, /dashboard-market-source/u);
  assert.match(pagesSource, /status-market-pulse-empty/u);
  assert.match(pagesSource, /<PropertyDataError error=\{query\.error\}/u);
  assert.match(pagesSource, /property-data-diagnostic/u);
  assert.match(pagesSource, /Nog geen objecten/u);
  assert.match(shellSource, /realestatex:open-coach/u);
});

test("safe diagnostics do not expose database error text or request content", () => {
  const fields = safeErrorDiagnosticFields(
    Object.assign(new Error("sensitive SQL, request body, and token data"), { code: "42P01" }),
    { stage: "realestate.properties.list", tenantPresent: true, durationMs: 5 },
  );
  assert.equal(fields.category, "schema");
  assert.equal(fields.stage, "realestate.properties.list");
  assert.equal(fields.code, "42P01");
  assert.equal(JSON.stringify(fields).includes("sensitive SQL"), false);
  assert.equal(JSON.stringify(fields).includes("token data"), false);
});

test("Control Room counts and recent accounts are tenant-scoped and remain independently reported", () => {
  assert.match(controlRoomSource, /from\(usersTable\)\s*\.where\(eq\(usersTable\.tenantId, tenantId\)\)/u);
  assert.match(controlRoomSource, /innerJoin\(usersTable, eq\(propertiesTable\.ownerId, usersTable\.id\)\)/u);
  assert.match(controlRoomSource, /insightTraffic:\s*eventCounts\.status/u);
  assert.match(controlRoomSource, /insightNewAccounts:\s*newAccountRows\.status/u);
  assert.match(controlRoomSource, /insightNews:\s*newsRows\.status/u);
  assert.match(controlRoomPage, /function SourceStatusNote/u);
  assert.match(controlRoomPage, /status === 'unavailable'[\s\S]*Niet gemeten/u);
  assert.match(controlRoomPage, /status-insight-traffic/u);
  assert.match(controlRoomPage, /status-insight-new-accounts/u);
  assert.match(controlRoomPage, /status-insight-news-source/u);
});

test("frontend presents the market feed as unmeasured when only sample data exists", () => {
  assert.match(pagesSource, /voorbeelddata\|niet gemeten/iu);
  assert.match(pagesSource, /market-data-unmeasured/u);
  assert.match(pagesSource, /if \(!query\.isLoading && !query\.isError && !verified\)/u);
});
