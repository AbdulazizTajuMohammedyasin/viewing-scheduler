import { defineConfig, devices } from "@playwright/test";

// Browser tests against the running app (`docker compose up`), with the demo
// accounts. Every test runs twice: desktop and phone size.
export default defineConfig({
  testDir: "e2e",
  reporter: "list",
  // All browsers share one app server and one database. Playwright's default
  // (half the CPU cores, 9 on an 18-core laptop) overloaded them: pages took
  // seconds and tests hit their 5 s waits. 4 workers run as fast and pass
  // reliably, on any machine.
  workers: 4,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
