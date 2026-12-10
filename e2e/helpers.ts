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

/**
 * Signs in and waits until the app has left the sign-in page, so the session
 * cookie is set before the test opens another page (otherwise that request
 * can overtake the sign-in and be redirected to /login).
 */
export async function signInAs(page: Page, email: string) {
  await signIn(page, email);
  await expect(page).not.toHaveURL(/\/login$/);
}

/**
 * Opens the week view on the demo data: the seed puts it in the week it ran
 * (the next week if it ran at a weekend), so try this week, then next week.
 * `query` is added to the URL, e.g. "&agent=…".
 */
export async function openWeekWithViewings(page: Page, query = "") {
  await page.goto(`/calendar?view=week${query}`);
  if ((await page.getByRole("article").count()) === 0) {
    await page.getByRole("link", { name: "Next week" }).click();
    await expect(page).toHaveURL(/date=/);
  }
  await expect(page.getByRole("article").first()).toBeVisible();
}

/** The accessible names of the visible viewing cards ("09:30–10:00, address, agent …, applicant …"). */
export async function viewingLabels(page: Page): Promise<string[]> {
  return page.getByRole("article").evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label") ?? ""));
}

/** The page must not scroll sideways (a common phone layout bug). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
