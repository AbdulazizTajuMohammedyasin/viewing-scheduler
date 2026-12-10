import { expect, type Page } from "@playwright/test";

/** Shared password of the seeded demo accounts (README, "Demo data and accounts"). */
export const DEMO_PASSWORD = "viewing-demo-2026";

export const DEMO = {
  admin: "admin@thamesgate.example.com",
  agent: "agent.tom@thamesgate.example.com",
  landlord: "landlord.helen@thamesgate.example.com",
  otherAgencyAdmin: "admin@elmfield.example.com",
} as const;

export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** The page must not scroll sideways (a common phone layout bug). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
