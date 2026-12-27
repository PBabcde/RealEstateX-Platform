import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import "../src/index.css";
import { CatchQuickStart } from "../src/components/catch-quick-start";
import { HomepageCatchOfTheDay, HomepageNewsAndCommunity } from "../src/components/homepage-modules";

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const root = document.getElementById("root");

if (!root) throw new Error("Test root is missing");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <Router>
        <CatchQuickStart />
        <HomepageCatchOfTheDay />
        <HomepageNewsAndCommunity />
      </Router>
    </QueryClientProvider>
  </StrictMode>,
);
