import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CatchScannerWorkspace } from "../src/components/catch-scanner-workspace";

const root = createRoot(document.getElementById("root")!);
root.render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <CatchScannerWorkspace />
  </QueryClientProvider>,
);
