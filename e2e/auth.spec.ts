import { expect, test } from "@playwright/test";
import { DEMO, expectNoHorizontalScroll, signIn } from "./helpers";

test("visitors without a login are sent to the sign-in page", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Viewing Scheduler" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("a wrong password shows a clear message", async ({ page }) => {
  await signIn(page, DEMO.admin, "not-the-password");
  // (Next.js adds its own empty role="alert" element for route announcements, hence the filter.)
  await expect(page.getByRole("alert").filter({ hasText: "do not match" })).toHaveText(
    "That email address and password do not match an account.",
  );
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email address")).toHaveValue(DEMO.admin);
});

test("an admin lands on the agency calendar", async ({ page }) => {
  await signIn(page, DEMO.admin);
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByText("Thamesgate Lettings")).toBeVisible();
  await expect(page.getByText("Priya Shah · Agency admin")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Agency viewings" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("an agent sees their own diary and cannot open the landlord page", async ({ page }) => {
  await signIn(page, DEMO.agent);
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole("heading", { name: "My viewings" })).toBeVisible();
  // Every listed viewing is Tom's.
  const agents = await page.locator("li p.text-muted-foreground").allTextContents();
  for (const line of agents) expect(line).toContain("Tom Fletcher");
  await page.goto("/viewings");
  await expect(page).toHaveURL(/\/calendar$/);
});

test("a landlord sees viewings of their properties without applicant names, and cannot open the calendar", async ({ page }) => {
  await signIn(page, DEMO.landlord);
  await expect(page).toHaveURL(/\/viewings$/);
  await expect(page.getByRole("heading", { name: "Viewings at your properties" })).toBeVisible();
  const lines = await page.locator("li p.text-muted-foreground").allTextContents();
  for (const line of lines) expect(line).not.toContain("·"); // agent name only, no applicant
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/viewings$/);
  await expectNoHorizontalScroll(page);
});

test("signing out ends the session", async ({ page }) => {
  await signIn(page, DEMO.admin);
  await expect(page).toHaveURL(/\/calendar$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login$/);
});
