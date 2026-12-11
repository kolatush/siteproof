import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    // DATA_KEY: encryption of private details is on in tests (src/lib/crypto.ts), with a fixed test-only key.
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://siteproof:siteproof@localhost:5432/siteproof_test", DATA_KEY: "dGVzdC1vbmx5LWtleS1ub3QtZm9yLXJlYWwtdXNlISE=" },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
