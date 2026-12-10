import { expect, test, type Page } from "@playwright/test";
import type pg from "pg";
import { addDays, formatDateKey, startOfWeek, ukToday } from "../src/lib/time/uk-time";
import { DEMO, expectNoHorizontalScroll, signInAs } from "./helpers";
import { deleteMailsTo, waitForMails } from "./mailpit";
import { dbPool, removeTestBookings } from "./test-data";

// The applicant's side: the emailed link, read from the fake inbox (Mailpit),
// opened without a login on the project's screen (desktop or phone).
// Uses a day seven weeks ahead (Tuesday for desktop, Wednesday for phone), away
// from the demo data and the other browser tests. Applicants get
// e2e-applicant-<project>-…@example.com addresses; their viewings are removed
// before and after.

let db: pg.Pool;
let day: string;
let prefix: string;
const run = Date.now().toString(36);
const addresses: string[] = [];

test.beforeAll(async ({}, testInfo) => {
  db = dbPool();
  prefix = `e2e-applicant-${testInfo.project.name}-`;
  day = addDays(startOfWeek(ukToday()), 49 + (testInfo.project.name === "phone" ? 2 : 1));
});
test.beforeEach(() => removeTestBookings(db, prefix));
test.afterAll(async () => {
  await removeTestBookings(db, prefix);
  await Promise.all(addresses.map(deleteMailsTo));
  await db.end();
});

function applicantAddress(name: string): string {
  const address = `${prefix}${run}-${name}@example.com`;
  addresses.push(address);
  return address;
}

/** Books through the staff form (the email goes out as part of it). */
async function book(staff: Page, time: string, property: string, address: string) {
  await staff.goto(`/calendar/new?date=${day}&time=${time}`);
  await staff.getByLabel("Property").selectOption({ label: property });
  await staff.getByLabel("Agent").selectOption({ label: "Tom Fletcher" });
  await staff.getByLabel("Name").fill("Jamie Applicant");
  await staff.getByLabel("Email address").fill(address);
  await staff.getByRole("button", { name: "Book viewing" }).click();
  await expect(staff.getByRole("status")).toHaveText("Viewing booked.");
}

async function expectInvalidLink(page: Page, url: string) {
  const response = await page.goto(url);
  expect(response?.status(), url).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link is not valid or has expired.");
}

test("the applicant confirms, moves and cancels through the emailed link, and the calendar follows live", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const address = applicantAddress("jamie");
  const when = (time: string) => `${formatDateKey(day, "long")}, ${time}`;

  // Staff window: books, then stays on that day's calendar.
  const staff = await browser.newPage();
  await signInAs(staff, DEMO.admin);
  await book(staff, "10:00", "27 Millpond Street, E3 4QP", address);
  await expect(staff.locator('[data-live="live"]')).toBeVisible({ timeout: 15_000 });

  const [mail] = await waitForMails(address, 1);
  expect(mail.subject).toBe(`Viewing booked: 27 Millpond Street, E3 4QP, ${formatDateKey(day, "long")} 10:00`);
  expect(mail.text).toMatch(/^Agent: Tom\r?$/m); // first name only; email lines end in CRLF
  expect(mail.link).not.toBeNull();
  const link = mail.link!;

  // The applicant, without a login.
  const response = await page.goto(link);
  expect(response?.status()).toBe(200);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByRole("heading", { name: "Your viewing" })).toBeVisible();
  await expect(page.getByText(when("10:00–10:30"))).toBeVisible();
  await expect(page.getByText("Not confirmed yet")).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: "Confirm I will attend" }).click();
  await expect(page.getByRole("status")).toHaveText("Thank you. Your attendance is confirmed.");
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();

  // Another time on the same day, from the list of free times.
  await page.getByLabel("Date").fill(day);
  await page.getByRole("button", { name: "Show free times" }).click();
  await expect(page.getByRole("group", { name: /Free times on/ })).toBeVisible();
  await expect(page.locator("label").filter({ hasText: /^10:00$/ })).toHaveCount(0); // its own time is not offered
  await page.locator("label").filter({ hasText: /^11:30$/ }).click();
  await page.getByRole("button", { name: "Move my viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Your viewing has been moved to the time below.");
  await expect(page.getByText(when("11:30–12:00"))).toBeVisible();
  await expectNoHorizontalScroll(page);

  // The staff calendar followed without a reload.
  const staffCard = staff.locator('li[data-slot="11:30"]').getByRole("article");
  await expect(staffCard).toHaveAttribute("data-status", "scheduled", { timeout: 10_000 });
  await expect(staff.locator('li[data-slot="10:00"]').getByRole("article")).toHaveCount(0);

  await page.getByRole("button", { name: "Cancel viewing" }).click();
  await page.getByRole("button", { name: "Yes, cancel viewing" }).click();
  await expect(page.getByRole("heading", { name: "Your viewing has been cancelled" })).toBeVisible();
  await expect(staffCard).toHaveAttribute("data-status", "cancelled", { timeout: 10_000 });

  // The link has done its job: opening it again fails safely.
  await expectInvalidLink(page, link);
});

test("sending the link again makes the old link fail safely; edited links fail the same way", async ({ page, browser }) => {
  const address = applicantAddress("resend");
  await signInAs(page, DEMO.admin);
  await book(page, "14:00", "55 Bowline Terrace, E15 2LS", address);
  const [first] = await waitForMails(address, 1);

  const { rows } = await db.query(
    "select v.id from public.viewings v join public.applicants a on a.id = v.applicant_id where a.email = $1",
    [address],
  );
  await page.goto(`/calendar/viewings/${rows[0].id}`);
  await expect(page.getByText("Not yet")).toBeVisible();
  await page.getByRole("button", { name: "Send link again" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "A new link has been emailed to the applicant. Earlier links no longer work.",
  );
  const [, second] = await waitForMails(address, 2);
  expect(second.subject).toMatch(/^Your viewing link: /);
  expect(second.link).not.toBe(first.link);

  // The applicant's browser: no staff login.
  const applicant = await (await browser.newContext()).newPage();
  const oldLink = first.link!;
  const newLink = second.link!;
  const edited = newLink.slice(0, -1) + (newLink.endsWith("A") ? "B" : "A");

  await expectInvalidLink(applicant, oldLink);
  await expectInvalidLink(applicant, edited);
  await expectInvalidLink(applicant, newLink.replace(/\/v\/.*$/, "/v/not-a-real-token"));

  const response = await applicant.goto(newLink);
  expect(response?.status()).toBe(200);
  await expect(applicant.getByRole("heading", { name: "Your viewing" })).toBeVisible();
});
