import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";

import appConfig from "../vite.config";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));

export default mergeConfig(appConfig, defineConfig({
  resolve: {
    alias: [
      { find: /^@workspace\/api-client-react$/, replacement: path.join(testDirectory, "homepage-admin-publish-api.fixture.ts") },
      { find: /^@\/components\/app-shell$/, replacement: path.join(testDirectory, "homepage-admin-publish-shell.fixture.tsx") },
      { find: /^@\/components\/catch-scanner-workspace$/, replacement: path.join(testDirectory, "catch-scanner-workspace.empty.fixture.tsx") },
    ],
  },
}));
