import assert from "node:assert/strict";
import { test } from "node:test";
import { getContributionLinks } from "../src/lib/contribution-links.ts";

const beforeBuiltInExpiry = Date.UTC(2027, 0, 6, 12);
const builtInLinks = [
  "https://tikkie.me/pay/jqp8v4gorgb1kbbqa4b7",
  "https://tikkie.me/pay/avetleagujnb8lgsteis",
  "https://tikkie.me/pay/qd2ugsnnl56ebpvlldfu",
  "https://tikkie.me/pay/fhbd0j2qjdfiafvpbnf8",
];
const laterConfigured = {
  TIKKIE_LINK_5: " https://tikkie.example/5 ",
  TIKKIE_LINK_10: "https://tikkie.example/10",
  TIKKIE_LINK_25: " https://tikkie.example/25 ",
  TIKKIE_LINK_50: "https://tikkie.example/50",
  TIKKIE_LINKS_EXPIRES_AT: "2027-02-01",
};

test("built-in contribution links are returned through their expiry date", () => {
  const links = getContributionLinks({}, beforeBuiltInExpiry);
  assert.deepEqual(links.map((link) => link.amountEur), [5, 10, 25, 50]);
  assert.deepEqual(links.map((link) => link.href), builtInLinks);
  assert.ok(links.every((link) => link.platform === "realestatex"));
});

test("expired or unbounded Coolify links lose to the current built-in links", () => {
  const unboundedCoolifyLinks = { ...laterConfigured };
  delete unboundedCoolifyLinks.TIKKIE_LINKS_EXPIRES_AT;
  assert.deepEqual(
    getContributionLinks(
      {
        ...laterConfigured,
        TIKKIE_LINKS_EXPIRES_AT: "2027-01-05",
      },
      beforeBuiltInExpiry,
    ).map((link) => link.href),
    builtInLinks,
  );
  assert.deepEqual(
    getContributionLinks(unboundedCoolifyLinks, beforeBuiltInExpiry).map((link) => link.href),
    builtInLinks,
  );
});

test("later-expiring Coolify links replace the built-in links", () => {
  const links = getContributionLinks(laterConfigured, beforeBuiltInExpiry);
  assert.deepEqual(links.map((link) => link.amountEur), [5, 10, 25, 50]);
  assert.deepEqual(
    links.map((link) => link.href),
    [
      "https://tikkie.example/5",
      "https://tikkie.example/10",
      "https://tikkie.example/25",
      "https://tikkie.example/50",
    ],
  );
});

test("expired built-in and configured links are hidden", () => {
  assert.equal(
    getContributionLinks({}, Date.UTC(2027, 0, 6, 23, 59, 59, 999)).length,
    4,
  );
  assert.equal(
    getContributionLinks({}, Date.UTC(2027, 0, 7)).length,
    0,
  );
  assert.equal(
    getContributionLinks(
      { ...laterConfigured, TIKKIE_LINKS_EXPIRES_AT: "2027-01-05" },
      Date.UTC(2027, 0, 7),
    ).length,
    0,
  );
});

test("invalid expiry does not override built-ins and malformed links are omitted", () => {
  assert.deepEqual(
    getContributionLinks(
      { ...laterConfigured, TIKKIE_LINKS_EXPIRES_AT: "2027-02-30" },
      beforeBuiltInExpiry,
    ).map((link) => link.href),
    builtInLinks,
  );
  assert.deepEqual(
    getContributionLinks(
      {
        ...laterConfigured,
        TIKKIE_LINK_5: "javascript:alert(1)",
        TIKKIE_LINK_10: "http://not-https.example",
      },
      beforeBuiltInExpiry,
    ).map((link) => link.amountEur),
    [25, 50],
  );
});
