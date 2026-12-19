import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHomepageCatchDraft,
  buildHomepageCatchPublicationPatch,
  canPublishHomepageCatch,
  MAX_PUBLISHED_HOMEPAGE_CATCHES,
} from "../src/lib/homepage-catch.ts";

test("creating a Catch candidate always produces a draft", () => {
  const values = buildHomepageCatchDraft({
    title: "Kandidaat",
    location: "Gorinchem",
    isActive: true,
  }, "admin");
  assert.equal(values.isActive, false);
  assert.equal(values.publishedAt, null);
  assert.equal(values.createdBy, "admin");
});

test("publishing sets an explicit publication timestamp and unpublishing preserves it", () => {
  const publishedAt = new Date("2026-12-19T12:00:00.000Z");
  assert.deepEqual(buildHomepageCatchPublicationPatch(true, publishedAt), {
    isActive: true,
    publishedAt,
  });
  assert.deepEqual(buildHomepageCatchPublicationPatch(false, publishedAt), { isActive: false });
  assert.deepEqual(buildHomepageCatchPublicationPatch(undefined, publishedAt), {});
});

test("Catch publication allows at most three active candidates without replacing another", () => {
  assert.equal(MAX_PUBLISHED_HOMEPAGE_CATCHES, 3);
  assert.equal(canPublishHomepageCatch(0, false), true);
  assert.equal(canPublishHomepageCatch(2, false), true);
  assert.equal(canPublishHomepageCatch(3, false), false);
  assert.equal(canPublishHomepageCatch(3, true), true);
});
