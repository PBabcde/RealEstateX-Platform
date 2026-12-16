import assert from "node:assert/strict";
import { test } from "node:test";
import { getContributionLinks } from "../src/lib/contribution-links.ts";

const now = Date.UTC(2026, 11, 16, 12);
const configured = {
  TIKKIE_LINK_5: " https://tikkie.example/5 ",
  TIKKIE_LINK_10: "https://tikkie.example/10",
  TIKKIE_LINK_25: " https://tikkie.example/25 ",
  TIKKIE_LINK_50: "https://tikkie.example/50",
};

test("contribution links trim values and expose only configured euro tiers", () => {
  const links = getContributionLinks(configured, now);
  assert.deepEqual(links.map((link) => link.amountEur), [5, 10, 25, 50]);
  assert.equal(links[0].href, "https://tikkie.example/5");
  assert.ok(links.every((link) => link.platform === "realestatex"));
  assert.deepEqual(
    getContributionLinks({ TIKKIE_LINK_10: " https://tikkie.example/10 " }, now).map((link) => link.amountEur),
    [10],
  );
});

test("date-only expiry stays valid through the UTC day and hides links afterwards", () => {
  const env = { ...configured, TIKKIE_LINKS_EXPIRES_AT: "2026-12-16" };
  assert.equal(getContributionLinks(env, Date.UTC(2026, 11, 16, 23, 59, 59, 999)).length, 4);
  assert.equal(getContributionLinks(env, Date.UTC(2026, 11, 17)).length, 0);
});

test("expired, invalid, and malformed links fail closed", () => {
  assert.equal(getContributionLinks({ ...configured, TIKKIE_LINKS_EXPIRES_AT: "2026-12-15" }, now).length, 0);
  assert.equal(getContributionLinks({ ...configured, TIKKIE_LINKS_EXPIRES_AT: "2026-02-30" }, now).length, 0);
  assert.deepEqual(
    getContributionLinks({ TIKKIE_LINK_5: "javascript:alert(1)", TIKKIE_LINK_10: "http://not-https.example" }, now),
    [],
  );
});
