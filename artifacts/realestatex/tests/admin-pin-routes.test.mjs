import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const appSource = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const adminAccessSource = await readFile(new URL("../src/pages/admin-access.tsx", import.meta.url), "utf8");
const goldenAdminSource = await readFile(new URL("../src/pages/golden-members-admin.tsx", import.meta.url), "utf8");

test("all protected user pages keep the shared PIN session as an authentication alternative", () => {
  const protectedPaths = [
    "/dashboard",
    "/properties",
    "/market",
    "/suite",
    "/dealing-room",
    "/training-room",
    "/opportunity-engine",
    "/property-transformer",
  ];
  for (const path of protectedPaths) {
    assert.match(appSource, new RegExp(`<Route path="${path}"><ProtectedPage>`), `${path} remains protected`);
  }
  assert.match(appSource, /function ProtectedPage[\s\S]*?queryKey: \['admin-access', 'session'\][\s\S]*?pinAuthenticated[\s\S]*?return <>\{children\}<\/>/);
});

test("all administrator pages, including Golden profile management, retain the shared PIN gate", () => {
  for (const path of [
    "/sales",
    "/control-room",
    "/control-room/homepage",
    "/control-room/catch-creatie",
    "/control-room/content-autopilot",
    "/control-room/golden-members",
    "/ai-projectleider-premium",
  ]) {
    assert.match(appSource, new RegExp(`<Route path="${path}"><AdminProtectedPage>`), `${path} must remain admin-protected`);
  }
});

test("Premium project leader stays behind the existing AdminProtectedPage gate", () => {
  assert.match(
    appSource,
    /<Route path="\/ai-projectleider-premium"><AdminProtectedPage><AiProjectleiderPremiumPage \/><\/AdminProtectedPage><\/Route>/u,
  );
  assert.match(appSource, /function AdminProtectedPage[\s\S]*?adminSession\.data\?\.authenticated[\s\S]*?role === 'admin'/u);
});

test("PIN-only Golden profile management is protected and remains browser-local", () => {
  assert.match(appSource, /<Route path="\/control-room\/golden-members"><AdminProtectedPage><GoldenMembersAdminPage \/><\/AdminProtectedPage><\/Route>/);
  assert.match(goldenAdminSource, /GOLDEN_PROFILE_STORAGE_KEY/);
  assert.match(goldenAdminSource, /window\.localStorage/);
  assert.match(goldenAdminSource, /checked=\{consent\}/);
  assert.match(goldenAdminSource, /disabled=\{!consent\}/);
  assert.doesNotMatch(goldenAdminSource, /\b(fetch|customFetch)\s*\(/);
  assert.match(goldenAdminSource, /geen serverlijst van Golden-leden/i);
});

test("one PIN login returns directly to the selected Catch scenario", () => {
  assert.match(adminAccessSource, /candidate\.pathname === "\/control-room\/catch-creatie"/u);
  assert.match(adminAccessSource, /searchParams\.get\("catchId"\)/u);
  assert.match(adminAccessSource, /encodeURIComponent\(catchId\)/u);
  assert.match(appSource, /window\.location\.pathname\}\$\{window\.location\.search\}/u);
});
