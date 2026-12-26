import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { CatchQuickStart } from "../src/components/catch-quick-start";
import { HomepageNewsAndCommunity } from "../src/components/homepage-modules";

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const root = document.getElementById("root");

if (!root) throw new Error("Test root is missing");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <Router>
        <CatchQuickStart />
        <HomepageNewsAndCommunity />
      </Router>
    </QueryClientProvider>
  </StrictMode>,
);
