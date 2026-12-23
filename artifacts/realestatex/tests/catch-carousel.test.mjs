import assert from "node:assert/strict";
import test from "node:test";
import { getPublishedCatchCarouselItem, getPublishedCatchCarouselItems } from "../src/lib/catch-carousel.ts";

test("homepage carousel receives only active catches with an HTTPS source citation", () => {
  const items = [
    { id: "published", isActive: true, sourceLabel: "Bron", sourceUrl: "https://example.invalid/object" },
    { id: "draft", isActive: false, sourceLabel: "Bron", sourceUrl: "https://example.invalid/draft" },
    { id: "missing-source", isActive: true, sourceLabel: null, sourceUrl: null },
    { id: "http-source", isActive: true, sourceLabel: "Bron", sourceUrl: "http://example.invalid/object" },
    { id: "credential-source", isActive: true, sourceLabel: "Bron", sourceUrl: "https://user:pass@example.invalid/object" },
  ];

  const published = getPublishedCatchCarouselItems(items);
  assert.deepEqual(published.map((item) => item.id), ["published"]);
  assert.equal(getPublishedCatchCarouselItem(published, 0)?.id, "published");
  assert.equal(getPublishedCatchCarouselItem([], 0), null);
});
