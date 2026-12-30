import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Router } from "wouter";
import { AiArchitectTool } from "../src/pages/ai-architect";
import "../src/index.css";

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <Router>
      <AiArchitectTool />
    </Router>
  </QueryClientProvider>,
);
