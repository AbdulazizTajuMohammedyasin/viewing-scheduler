import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests run against the local Docker stack (`docker compose up`), not mocks:
// row-level security, constraints and concurrency only exist in the real database.
// (The calendar and UK-time tests are plain unit tests and need no stack.)
export default defineConfig({
  resolve: {
    // Same "@/…" imports as the app (tsconfig "paths").
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Test files share one database; run them one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
