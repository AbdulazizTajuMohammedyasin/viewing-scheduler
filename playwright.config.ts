import { defineConfig, devices } from "@playwright/test";

// Browser tests against the running app (`docker compose up`), with the demo
// accounts. Every test runs twice: desktop and phone size.
export default defineConfig({
  testDir: "e2e",
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
