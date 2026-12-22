import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  CATCH_SCAN_QUEUE_STORAGE_KEY,
  CATCH_SCAN_REGIONS,
  createCatchHighlightDraft,
  createCatchScanTask,
  isPermittedScanSource,
  parseCatchScanQueue,
} from "../src/lib/catch-scan-queue.ts";
import { getPublishedCatchCarouselItem } from "../src/lib/catch-carousel.ts";

const component = readFileSync(new URL("../src/components/catch-scan-queue.tsx", import.meta.url), "utf8");
const landing = readFileSync(new URL("../src/pages/landing.tsx", import.meta.url), "utf8");
const homepage = readFileSync(new URL("../src/components/homepage-modules.tsx", import.meta.url), "utf8");
const management = readFileSync(new URL("../src/pages/homepage-management.tsx", import.meta.url), "utf8");

test("scan queue starts in Gorinchem and preserves the requested region order", () => {
  assert.deepEqual(CATCH_SCAN_REGIONS.map(({ id }) => id), [
    "gorinchem", "gooi", "vlaanderen", "portugal", "panama",
  ]);
  assert.match(CATCH_SCAN_REGIONS.at(-1).label, /Panama stad\/regio.*middensegment/u);
});

test("only HTTPS sources with a manual permission confirmation can be linked", () => {
  assert.equal(isPermittedScanSource({ label: "Source", url: "https://source.example/listings", permissionConfirmed: true }), true);
  assert.equal(isPermittedScanSource({ label: "Source", url: "http://source.example", permissionConfirmed: true }), false);
  assert.equal(isPermittedScanSource({ label: "Source", url: "https://source.example", permissionConfirmed: false }), false);
  assert.equal(isPermittedScanSource({ label: "", url: "https://source.example", permissionConfirmed: true }), false);
});

test("queue tasks are review instructions and never create an invented offer", () => {
  const task = createCatchScanTask({
    region: "gorinchem",
    criteria: "Groot pand met splitsingspotentie",
    sourceId: "source-1",
    sourcePermitted: true,
    id: "task-1",
    createdAt: "2026-12-22T07:00:00.000Z",
  });
  const draft = createCatchHighlightDraft({ task, id: "draft-1", createdAt: "2026-12-22T07:01:00.000Z" });
  assert.equal(task.status, "manual-review-ready");
  assert.equal(draft.status, "concept");
  assert.equal(draft.title, "");
  assert.equal(draft.location, "");
  assert.equal(draft.askingPrice, null);
  assert.equal(draft.sourceId, "source-1");
  assert.throws(() => createCatchScanTask({
    region: "panama",
    criteria: "  ",
    sourcePermitted: false,
    id: "task-2",
    createdAt: "2026-12-22T07:00:00.000Z",
  }));
});

test("local queue recovery ignores malformed storage without inventing entries", () => {
  assert.equal(CATCH_SCAN_QUEUE_STORAGE_KEY, "realestatex-catch-scan-queue-v1");
  assert.deepEqual(parseCatchScanQueue("{broken"), { sources: [], tasks: [], drafts: [] });
  assert.deepEqual(parseCatchScanQueue(null), { sources: [], tasks: [], drafts: [] });
  assert.deepEqual(
    parseCatchScanQueue(JSON.stringify({ sources: [{ label: 17 }], tasks: [{ region: "unknown" }], drafts: [null] })),
    { sources: [], tasks: [], drafts: [] },
  );
});

test("carousel cycles only over the supplied published list and has an honest empty state", () => {
  const published = [{ id: "published-a" }, { id: "published-b" }];
  assert.equal(getPublishedCatchCarouselItem(published, 0)?.id, "published-a");
  assert.equal(getPublishedCatchCarouselItem(published, -1)?.id, "published-b");
  assert.equal(getPublishedCatchCarouselItem([], 0), null);
  assert.match(homepage, /item\.isActive && hasCompleteCatchSource/u);
  assert.match(homepage, /prefers-reduced-motion: reduce/u);
  assert.match(homepage, /onMouseEnter=\{\(\) => setPaused\(true\)\}/u);
  assert.match(homepage, /published-catch-carousel-source/u);
  assert.match(homepage, /empty-public-catches/u);
});

test("scanner page makes no scraping, feed, or automatic publication claim", () => {
  assert.match(management, /<CatchScanQueue \/>/u);
  assert.match(component, /bezoekt geen websites/u);
  assert.match(component, /scrapt geen aanbod/u);
  assert.match(component, /niet gepubliceerd/u);
  assert.match(component, /localStorage\.setItem/u);
  assert.match(landing, /section-homepage-quick-actions/u);
});
