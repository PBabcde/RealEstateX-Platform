import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Router } from "wouter";
import type { HomepageCatch } from "@workspace/api-client-react";
import type { CatchScannerDashboard, NewsfeedPost } from "@workspace/api-client-react";
import { CatchAdminSection } from "../src/pages/homepage-management";
import { CatchGenerationAction, NewsfeedPublishWorkflow } from "../src/components/one-touch-publish-workflow";
import "../src/index.css";

const draftId = "b0242026-1228-4d24-9240-000000000001";
const testId = "browser-publish-failure-case";
const testItems = [
  {
    id: draftId,
    title: "Boerenstraat 24",
    address: "Boerenstraat 24, Gorinchem",
    location: "Gorinchem",
    summary: "Testconcept; ontbrekende bronlink blijft zichtbaar.",
    searchRing: "ring1",
    ring3Region: null,
    ownerEntered: true,
    sourceLabel: "Pararius",
    sourceUrl: null,
    isActive: false,
    publishedAt: null,
    createdAt: "2026-12-30T12:00:00.000Z",
    updatedAt: "2026-12-30T12:00:00.000Z",
  },
  {
    id: testId,
    title: "Browser-testconcept",
    address: "Voorbeeldstraat 1, Gorinchem",
    location: "Gorinchem",
    summary: "Een testconcept voor het foutpad.",
    searchRing: "ring1",
    ring3Region: null,
    ownerEntered: true,
    sourceLabel: "Testbron",
    sourceUrl: "https://example.org/catch",
    propertyType: "Kerk",
    transformationPotential: "Splitsing mogelijk",
    energyLabel: "F",
    vacancyStatus: "yes",
    featureEvidence: {
      floor_area: {
        value: "147 m²",
        sourceUrl: "https://example.org/catch",
        citationExcerpt: "Testcitaat dat de vloeroppervlakte van 147 vierkante meter bevestigt.",
      },
      plot_area_sqm: {
        value: "1.200 m² perceel",
        sourceUrl: "https://example.org/catch",
        citationExcerpt: "Een testcitaat dat de perceeloppervlakte van 1.200 vierkante meter bevestigt.",
      },
    },
    isActive: false,
    publishedAt: null,
    createdAt: "2026-12-30T12:00:00.000Z",
    updatedAt: "2026-12-30T12:00:00.000Z",
  },
] as unknown as HomepageCatch[];

declare global {
  interface Window {
    __catchAdminItems?: HomepageCatch[];
    __catchAdminPublishShouldFail?: boolean;
    __catchScannerDashboard?: CatchScannerDashboard;
    __catchGenerationShouldFail?: boolean;
    __newsAdminPosts?: NewsfeedPost[];
    __newsPublishShouldFail?: boolean;
  }
}

window.__catchAdminItems = testItems;
window.__catchAdminPublishShouldFail = false;
window.__catchGenerationShouldFail = false;
window.__newsPublishShouldFail = true;
const scannerCandidate = {
  id: "candidate-for-one-touch",
  targetId: "ring1",
  dayKey: "2026-12-30",
  sourceId: "permitted-test-source",
  connectorRunId: "test-run",
  sourceName: "Toegestane testbron",
  sourceUrl: "https://example.org/nieuw-object",
  title: "Brongebonden testkandidaat",
  address: "Teststraat 2, Gorinchem",
  location: "Gorinchem",
  askingPrice: 250000,
  citationExcerpt: "Feiten uit een toegestane bron, vastgelegd als testcitaat.",
  featureEvidence: {},
  enrichmentEvidence: {},
  matchScore: 0,
  scoreCap: 0,
  scoreCapReason: "Testdata zonder bewezen Eli-criteria.",
  scoreExplanation: [],
  scoreVersion: "test",
  dailySelectionDayKey: null,
  selectionWhy: null,
  riskNotes: [],
  nextStep: "Controleer brongegevens.",
  reviewStatus: "not_selected",
  reviewedAt: null,
  status: "concept",
  catchId: null,
  createdAt: "2026-12-30T12:00:00.000Z",
} as const;
window.__catchScannerDashboard = {
  dayKey: "2026-12-30",
  dailyTargetIds: [],
  settings: {},
  targets: [],
  sources: [],
  dailyCandidates: [scannerCandidate],
  archiveCandidates: [],
  dailyTopCatch: null,
  scheduler: {},
} as unknown as CatchScannerDashboard;
window.__newsAdminPosts = [{
  id: "news-draft-test",
  title: "Testbericht over openbare regels",
  summary: "Alleen testnieuws uit een toegestane bron; geen feitelijke claim.",
  content: "Testconcept.",
  sourceLabel: "Toegestane testbron",
  sourceUrl: "https://example.org/news",
  whyRelevant: "Testreden.",
  actionLabel: "Controleer de bron.",
  isAutomated: true,
  isPublished: false,
  publishedAt: null,
  archiveStatus: "active",
  archivedAt: null,
  restoredAt: null,
  createdAt: "2026-12-30T12:00:00.000Z",
  updatedAt: "2026-12-30T12:00:00.000Z",
}];
window.confirm = () => true;

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <Router>
      <CatchGenerationAction />
      <NewsfeedPublishWorkflow />
      <CatchAdminSection />
    </Router>
  </QueryClientProvider>,
);
