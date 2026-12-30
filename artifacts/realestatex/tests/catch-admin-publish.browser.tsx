import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Router } from "wouter";
import type { HomepageCatch } from "@workspace/api-client-react";
import { CatchAdminSection } from "../src/pages/homepage-management";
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
  }
}

window.__catchAdminItems = testItems;
window.__catchAdminPublishShouldFail = true;
window.confirm = () => true;

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <Router>
      <CatchAdminSection />
    </Router>
  </QueryClientProvider>,
);
