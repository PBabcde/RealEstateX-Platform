import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHomepageCatchDraft,
  buildHomepageCatchPublicationPatch,
  canKeepHomepageCatchPublished,
  canPublishHomepageCatch,
  isValidHomepageCatchSource,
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

test("published Catch sources require a non-empty label and a safe HTTPS URL", () => {
  assert.equal(isValidHomepageCatchSource("Makelaarsbron", "https://example.invalid/object"), true);
  assert.equal(isValidHomepageCatchSource(" ", "https://example.invalid/object"), false);
  assert.equal(isValidHomepageCatchSource("Makelaarsbron", null), false);
  assert.equal(isValidHomepageCatchSource("Makelaarsbron", "http://example.invalid/object"), false);
  assert.equal(isValidHomepageCatchSource("Makelaarsbron", "not a URL"), false);
  assert.equal(isValidHomepageCatchSource("Makelaarsbron", "https://user:pass@example.invalid/object"), false);
});

test("publication updates validate the effective stored citation, including partial updates", () => {
  const validPublished = { isActive: true, sourceLabel: "Bron", sourceUrl: "https://example.invalid/object" };
  assert.equal(canKeepHomepageCatchPublished(validPublished, { title: "Updated title" }), true);
  assert.equal(canKeepHomepageCatchPublished(validPublished, { sourceUrl: null }), false);
  assert.equal(canKeepHomepageCatchPublished(validPublished, { isActive: false, sourceUrl: null }), true);
  assert.equal(canKeepHomepageCatchPublished({ ...validPublished, isActive: false }, { isActive: true }), true);
  assert.equal(canKeepHomepageCatchPublished({ isActive: false, sourceLabel: "", sourceUrl: null }, { isActive: true }), false);
});
