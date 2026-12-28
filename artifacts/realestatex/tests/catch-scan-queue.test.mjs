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
import { getPublishedCatchCarouselItem, getPublishedCatchCarouselItems } from "../src/lib/catch-carousel.ts";
import {
  getCatchScannerSourceOptions,
  getCatchScannerSourceSelection,
  getCatchScannerSourceTargets,
} from "../src/lib/catch-scanner-source-selection.ts";

const component = readFileSync(new URL("../src/components/catch-scan-queue.tsx", import.meta.url), "utf8");
const landing = readFileSync(new URL("../src/pages/landing.tsx", import.meta.url), "utf8");
const homepage = readFileSync(new URL("../src/components/homepage-modules.tsx", import.meta.url), "utf8");
const management = readFileSync(new URL("../src/pages/homepage-management.tsx", import.meta.url), "utf8");
const scannerWorkspace = readFileSync(new URL("../src/components/catch-scanner-workspace.tsx", import.meta.url), "utf8");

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
  const published = getPublishedCatchCarouselItems([
    { id: "published-a", isActive: true, sourceLabel: "Source", sourceUrl: "https://source.example/a" },
    { id: "published-b", isActive: true, sourceLabel: "Source", sourceUrl: "https://source.example/b" },
    { id: "draft", isActive: false, sourceLabel: "Source", sourceUrl: "https://source.example/draft" },
    { id: "no-source", isActive: true, sourceLabel: null, sourceUrl: null },
  ]);
  assert.deepEqual(published.map(({ id }) => id), ["published-a", "published-b"]);
  assert.equal(getPublishedCatchCarouselItem(published, 0)?.id, "published-a");
  assert.equal(getPublishedCatchCarouselItem(published, -1)?.id, "published-b");
  assert.equal(getPublishedCatchCarouselItem([], 0), null);
  assert.match(homepage, /getPublishedCatchCarouselItems\(query\.data \?\? \[\]\)/u);
  assert.match(homepage, /prefers-reduced-motion: reduce/u);
  assert.match(homepage, /onMouseEnter=\{\(\) => setIsHovered\(true\)\}/u);
  assert.match(homepage, /onMouseLeave=\{\(\) => setIsHovered\(false\)\}/u);
  assert.match(homepage, /onFocusCapture=\{\(\) => setIsFocused\(true\)\}|addEventListener\("focusin", handleFocusIn\)/u);
  assert.match(homepage, /onBlurCapture=|addEventListener\("focusout", handleFocusOut\)/u);
  assert.match(homepage, /setPaused\(isHovered \|\| isFocused\)/u);
  assert.match(homepage, /published-catch-carousel-source/u);
  assert.match(homepage, /empty-public-catches/u);
});

test("PIN scanner workspace makes no scraping, feed, or automatic publication claim", () => {
  assert.match(management, /<CatchScannerWorkspace \/>/u);
  assert.match(scannerWorkspace, /Alleen geregistreerde bronnen met vastgelegd toestemmingsbewijs worden opgehaald/u);
  assert.match(scannerWorkspace, /geplakte links worden nooit opgehaald/u);
  assert.match(scannerWorkspace, /Catches zijn niet gepubliceerd/u);
  assert.match(scannerWorkspace, /not_linked: "Niet gekoppeld"/u);
  assert.match(scannerWorkspace, /omzetten maakt uitsluitend een ongepubliceerd Catch-concept/u);
  assert.match(scannerWorkspace, /useCreateCatchScannerCandidate/u);
  assert.doesNotMatch(scannerWorkspace, /\bfetch\s*\(/u);
  assert.match(component, /niet gepubliceerd/u);
  assert.match(landing, /section-homepage-quick-actions/u);
});

test("every registered source is selectable, while permission still gates saving", () => {
  const source = {
    id: "funda-source",
    name: "Funda",
    url: "https://www.funda.nl/",
    sourceType: "manual",
    permissionStatus: "needs_permission",
    targetIds: ["ring1"],
    connectionStatus: "not_linked",
  };
  const availableTargets = [
    { id: "ring1", label: "Ring 1 · Gorinchem e.o." },
    { id: "ring2", label: "Ring 2 · Het Gooi" },
  ];
  const options = getCatchScannerSourceOptions([source]);
  assert.equal(options.length, 1);
  assert.match(options[0].permissionLabel, /toestemming nodig/u);
  assert.match(options[0].connectionLabel, /niet gekoppeld/u);
  assert.deepEqual(getCatchScannerSourceTargets(source, availableTargets), [availableTargets[0]]);
  assert.deepEqual(getCatchScannerSourceSelection(source.id, [source], availableTargets), {
    sourceId: source.id,
    targetId: "ring1",
  });
  const revoked = getCatchScannerSourceOptions([{ ...source, id: "revoked-source", permissionStatus: "revoked" }]);
  assert.equal(revoked.length, 1);
  assert.match(revoked[0].permissionLabel, /ingetrokken/u);
  assert.match(scannerWorkspace, /sourceOptions\.map\(/u);
  assert.doesNotMatch(scannerWorkspace, /sources\.filter\(\(source\) => source\.permissionStatus === "owner_confirmed"\)\.map/u);
  assert.match(scannerWorkspace, /sourceForCandidate\?\.permissionStatus !== "owner_confirmed"/u);
  assert.match(scannerWorkspace, /setCandidateSourceId\(created\.id\)/u);
  assert.match(scannerWorkspace, /details-advanced-scanner-sources/u);
  assert.match(scannerWorkspace, /details-advanced-scanner-manual-entry/u);
});
