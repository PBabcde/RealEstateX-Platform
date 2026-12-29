import assert from "node:assert/strict";
import test from "node:test";
import {
  getCoachPickOfTheDay,
  getDailyPublishedCatchHighlight,
  getPublishedCatchCarouselItem,
  getPublishedCatchCarouselItems,
  getPublishedNewsfeedItems,
} from "../src/lib/catch-carousel.ts";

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

test("daily Catch highlight rotates only across active published source-backed candidates", () => {
  const items = [
    { id: "one", title: "Gorinchem", isActive: true, sourceLabel: "Bron", sourceUrl: "https://example.org/one" },
    { id: "two", title: "Het Gooi", isActive: true, sourceLabel: "Bron", sourceUrl: "https://example.org/two" },
    { id: "draft", title: "Concept", isActive: false, sourceLabel: "Bron", sourceUrl: "https://example.org/draft" },
    { id: "uncited", title: "Geen bron", isActive: true, sourceLabel: "Bron", sourceUrl: null },
  ];

  const firstDay = getDailyPublishedCatchHighlight(items, "2026-12-25");
  const nextDay = getDailyPublishedCatchHighlight(items, "2026-12-26");
  assert.ok(firstDay);
  assert.ok(nextDay);
  assert.notEqual(firstDay.id, nextDay.id);
  assert.ok(["one", "two"].includes(firstDay.id));
  assert.ok(["one", "two"].includes(nextDay.id));
  assert.equal(getDailyPublishedCatchHighlight(items.slice(2), "2026-12-25"), null);
});

test("Coach Pick prioritizes evidence-rich risk analysis instead of the highest score", () => {
  const cite = (value) => ({
    value,
    sourceName: "Fixturebron",
    sourceUrl: "https://example.org/property",
    citationExcerpt: `De fixturebron vermeldt expliciet: ${value}.`,
  });
  const highestScore = {
    id: "highest-score",
    title: "Veel positieve punten",
    isActive: true,
    sourceLabel: "Bron",
    sourceUrl: "https://example.org/property",
    publishedAt: "2026-12-28T10:00:00Z",
    featureEvidence: {
      energy_label: cite("A"),
      floor_area: cite("300 m²"),
    },
  };
  const riskAnalysis = {
    id: "risk-analysis",
    title: "Meer broninformatie met risico’s",
    isActive: true,
    sourceLabel: "Bron",
    sourceUrl: "https://example.org/property",
    publishedAt: "2026-12-28T09:00:00Z",
    featureEvidence: {
      energy_label: cite("F"),
      floor_area: cite("147 m²"),
      a1_location: cite("Geen A1-locatie"),
    },
  };
  const pick = getCoachPickOfTheDay([highestScore, riskAnalysis]);
  assert.equal(pick?.candidate.id, "risk-analysis");
  assert.equal(pick?.score.score, 0);
  assert.equal(pick?.evidenceCount, 3);
  assert.equal(pick?.mismatchCount, 3);
});

test("homepage newsfeed keeps only published items with a complete HTTPS citation", () => {
  const items = [
    { id: "valid", isPublished: true, sourceLabel: "Bron", sourceUrl: "https://example.org/news" },
    { id: "draft", isPublished: false, sourceLabel: "Bron", sourceUrl: "https://example.org/draft" },
    { id: "uncited", isPublished: true, sourceLabel: null, sourceUrl: null },
    { id: "unsafe", isPublished: true, sourceLabel: "Bron", sourceUrl: "http://example.org/news" },
  ];
  assert.deepEqual(getPublishedNewsfeedItems(items).map((item) => item.id), ["valid"]);
  assert.deepEqual(getPublishedNewsfeedItems(items.slice(1, 3)), []);
});
