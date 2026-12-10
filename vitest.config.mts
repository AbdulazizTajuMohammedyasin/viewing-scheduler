import { defineConfig } from "vitest/config";

// Tests run against the local Docker stack (`docker compose up`), not mocks:
// row-level security, constraints and concurrency only exist in the real database.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Test files share one database; run them one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
