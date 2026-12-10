import { expect, test } from "@playwright/test";
import type pg from "pg";
import { addDays, formatDateKey, startOfWeek, ukToday } from "../src/lib/time/uk-time";
import { DEMO, expectNoHorizontalScroll, signInAs } from "./helpers";
import { dbPool, removeTestBookings } from "./test-data";

// The admin's audit log page. Books and cancels on a day eight weeks ahead
// (Tuesday desktop, Wednesday phone). The viewings are removed afterwards; the
// log entries stay, because nobody can delete them.

let db: pg.Pool;
let day: string;
let prefix: string;

test.beforeAll(async ({}, testInfo) => {
  db = dbPool();
  prefix = `e2e-audit-${testInfo.project.name}-`;
  day = addDays(startOfWeek(ukToday()), 56 + (testInfo.project.name === "phone" ? 2 : 1));
});
test.beforeEach(() => removeTestBookings(db, prefix));
test.afterAll(async () => {
  await removeTestBookings(db, prefix);
  await db.end();
});

test("an admin sees who booked and who cancelled a viewing, newest first", async ({ page }) => {
  const address = `${prefix}${Date.now().toString(36)}@example.com`;
  await signInAs(page, DEMO.admin);
  await page.goto(`/calendar/new?date=${day}&time=10:00`);
  await page.getByLabel("Property").selectOption({ label: "27 Millpond Street, E3 4QP" });
  await page.getByLabel("Agent").selectOption({ label: "Tom Fletcher" });
  await page.getByLabel("Name").fill("Audit Test");
  await page.getByLabel("Email address").fill(address);
  await page.getByRole("button", { name: "Book viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Viewing booked.");

  const { rows } = await db.query(
    "select v.id from public.viewings v join public.applicants a on a.id = v.applicant_id where a.email = $1",
    [address],
  );
  await page.goto(`/calendar/viewings/${rows[0].id}`);
  await page.getByRole("button", { name: "Cancel viewing" }).click();
  await page.getByRole("button", { name: "Yes, cancel viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Viewing cancelled.");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  // Other tests change viewings at the same time, and entries from earlier runs
  // stay (the log is append-only), so look only at this viewing's entries: the
  // ones that link to it.
  const mine = page
    .getByRole("listitem")
    .filter({ has: page.locator(`a[href="/calendar/viewings/${rows[0].id}"]`) });
  const actions = await mine.evaluateAll((items) => items.map((item) => item.getAttribute("data-action")));
  expect(actions).toEqual(["cancelled", "link_sent", "booked"]);
  await expect(mine.first()).toContainText("Cancelled");
  await expect(mine.first()).toContainText("27 Millpond Street, E3 4QP");
  await expect(mine.last()).toContainText("Booked");
  await expect(mine.last()).toContainText(`${formatDateKey(day)} 10:00, Tom Fletcher`);
  await expectNoHorizontalScroll(page);
});

test("agents and landlords cannot open the audit log", async ({ page, browser }) => {
  await signInAs(page, DEMO.agent);
  await page.goto("/audit");
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole("link", { name: "Audit log" })).toHaveCount(0);

  const landlord = await browser.newPage();
  await signInAs(landlord, DEMO.landlord);
  await landlord.goto("/audit");
  await expect(landlord).toHaveURL(/\/viewings$/);
});
