import { expect, test } from "@playwright/test";
import { DEMO, expectNoHorizontalScroll, openWeekWithViewings, signIn, viewingLabels } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signIn(page, DEMO.admin);
  await expect(page).toHaveURL(/\/calendar$/);
});

test("phones open on the day and larger screens on the week", async ({ page }, testInfo) => {
  const toggle = page.getByRole("group", { name: "Calendar view" });
  if (testInfo.project.name === "phone") {
    await expect(toggle.getByRole("link", { name: "Day", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("region", { name: /^Viewings on / })).toBeVisible();
  } else {
    await expect(toggle.getByRole("link", { name: "Week", exact: true })).toHaveAttribute("aria-current", "page");
    const days = page.getByRole("columnheader");
    await expect(days).toHaveCount(8); // time column + Monday … Sunday
    await expect(days.nth(1)).toHaveText(/^Mon /);
    await expect(days.nth(7)).toHaveText(/^Sun /);
  }
  await expectNoHorizontalScroll(page);
});

test("moving between weeks and days, with a note in the clock-change week", async ({ page }) => {
  const title = page.getByRole("heading", { level: 2 });

  await page.goto("/calendar?view=week&date=2027-03-24");
  await expect(title).toHaveText("22 Mar – 28 Mar 2027");
  await expect(page.getByRole("note")).toHaveText(
    "The clocks go forward one hour on Sun 28 Mar. Times shown are UK time on each day.",
  );

  await page.getByRole("link", { name: "Next week" }).click();
  await expect(page).toHaveURL(/view=week&date=2027-03-31$/);
  await expect(title).toHaveText("29 Mar – 4 Apr 2027");
  await expect(page.getByRole("note")).toHaveCount(0);

  await page.getByRole("group", { name: "Calendar view" }).getByRole("link", { name: "Day", exact: true }).click();
  await expect(page).toHaveURL(/view=day&date=2027-03-31$/);
  await expect(title).toHaveText("Wednesday 31 March 2027");

  await page.getByRole("link", { name: "Previous day" }).click();
  await expect(page).toHaveURL(/view=day&date=2027-03-30$/);

  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(/\/calendar\?view=day$/);
  await expectNoHorizontalScroll(page);
});

test("an admin sees every agent and can narrow the calendar to one", async ({ page }) => {
  await openWeekWithViewings(page);
  const all = await viewingLabels(page);
  const agents = new Set(all.map((label) => /agent ([^,]+)/.exec(label)?.[1]));
  expect(agents.size).toBeGreaterThan(1);

  await page.getByRole("combobox", { name: "Agent" }).selectOption({ label: "Tom Fletcher" });
  await expect(page).toHaveURL(/agent=/);
  await expect.poll(async () => (await viewingLabels(page)).length).toBeLessThan(all.length);
  const toms = await viewingLabels(page);
  expect(toms.length).toBeGreaterThan(0);
  for (const label of toms) expect(label).toContain("agent Tom Fletcher");
  await expectNoHorizontalScroll(page);
});

test("each viewing sits in the row of its start time on its own day", async ({ page }) => {
  await openWeekWithViewings(page);
  const inWeek = (await viewingLabels(page)).length;
  // The seven day links of the week (column headers on desktop, day headings on phones).
  const dayLinks = await page
    .getByRole("link", { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w+$/ })
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(dayLinks).toHaveLength(7);

  let placed = 0;
  for (const href of dayLinks) {
    await page.goto(href);
    const rows = await page
      .locator("[data-slot] article")
      .evaluateAll((cards) =>
        cards.map((card) => [card.closest("[data-slot]")?.getAttribute("data-slot"), card.getAttribute("aria-label")]),
      );
    for (const [slot, label] of rows) expect(label).toMatch(new RegExp(`^${slot}–`));
    placed += rows.length;
  }
  // The seven days together show exactly the viewings of the week: none lost or doubled.
  expect(placed).toBe(inWeek);
  expect(placed).toBeGreaterThan(0);
});
