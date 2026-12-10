import { expect, test, type Page } from "@playwright/test";
import type pg from "pg";
import { addDays, formatDateKey, startOfWeek, ukToday } from "../src/lib/time/uk-time";
import { dbPool } from "../tests/helpers/stack";
import { DEMO, expectNoHorizontalScroll, signInAs } from "./helpers";

// These tests book real viewings in the demo agency. They use a day six weeks
// ahead (away from the demo weeks): Tuesday for the desktop run, Wednesday for
// the phone run, so the two runs never compete for a slot. Applicants get
// e2e-<project>-…@example.com addresses, and those viewings are deleted
// before every test and at the end.

let db: pg.Pool;
let day: string;
let prefix: string;

test.beforeAll(async ({}, testInfo) => {
  db = dbPool();
  prefix = `e2e-${testInfo.project.name}-`;
  day = addDays(startOfWeek(ukToday()), 42 + (testInfo.project.name === "phone" ? 2 : 1));
});

async function removeTestBookings() {
  await db.query(
    `delete from public.viewings where applicant_id in
       (select id from public.applicants where email like $1)`,
    [`${prefix}%`],
  );
  await db.query("delete from public.applicants where email like $1", [`${prefix}%`]);
}

test.beforeEach(removeTestBookings);
test.afterAll(async () => {
  await removeTestBookings();
  await db.end();
});

interface Booking {
  time?: string;
  property: string;
  agent?: string;
  name: string;
}

async function fillBooking(page: Page, booking: Booking) {
  if (booking.time) await page.getByLabel("Start time").selectOption(booking.time);
  await page.getByLabel("Property").selectOption({ label: booking.property });
  if (booking.agent) await page.getByLabel("Agent").selectOption({ label: booking.agent });
  await page.getByLabel("Name").fill(booking.name);
  await page.getByLabel("Email address").fill(`${prefix}${booking.name.toLowerCase().replace(/\W+/g, ".")}@example.com`);
}

/** Books through the form and waits for the calendar's confirmation. */
async function book(page: Page, booking: Booking & { time: string }) {
  await page.goto(`/calendar/new?date=${day}&time=${booking.time}`);
  await fillBooking(page, booking);
  await page.getByRole("button", { name: "Book viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Viewing booked.");
}

const slot = (page: Page, time: string) => page.locator(`li[data-slot="${time}"]`);

test("an admin books a viewing from a free slot and sees it in the calendar", async ({ page }) => {
  await signInAs(page, DEMO.admin);
  await page.goto(`/calendar?view=day&date=${day}`);
  await page.getByRole("link", { name: `Book a viewing at 10:00 on ${formatDateKey(day, "long")}` }).click();

  await expect(page).toHaveURL(new RegExp(`/calendar/new\\?date=${day}&time=10%3A00$`));
  await expect(page.getByLabel("Date")).toHaveValue(day);
  await expect(page.getByLabel("Start time")).toHaveValue("10:00");
  await expectNoHorizontalScroll(page);

  await fillBooking(page, { property: "27 Millpond Street, E3 4QP", agent: "Tom Fletcher", name: "Erin Test" });
  await page.getByRole("button", { name: "Book viewing" }).click();

  await expect(page).toHaveURL(new RegExp(`/calendar\\?view=day&date=${day}&notice=booked$`));
  await expect(page.getByRole("status")).toHaveText("Viewing booked.");
  const card = slot(page, "10:00").getByRole("article");
  await expect(card).toHaveAttribute("aria-label", /^10:00–10:30, 27 Millpond Street, E3 4QP, agent Tom Fletcher, applicant Erin Test$/);
});

test("double-clicking Book viewing creates exactly one viewing", async ({ page }) => {
  await signInAs(page, DEMO.admin);
  await page.goto(`/calendar/new?date=${day}&time=11:00`);
  await fillBooking(page, { property: "55 Bowline Terrace, E15 2LS", agent: "Tom Fletcher", name: "Double Click" });
  await page.getByRole("button", { name: "Book viewing" }).dblclick();
  await expect(page.getByRole("status")).toHaveText("Viewing booked.");

  const { rows } = await db.query(
    `select count(*)::int as n from public.viewings v join public.applicants a on a.id = v.applicant_id
     where a.email like $1 and v.status = 'scheduled'`,
    [`${prefix}%`],
  );
  expect(rows[0].n).toBe(1);
  await expect(slot(page, "11:00").getByRole("article")).toHaveCount(1);
});

test("the database's reasons are shown and the form keeps what was typed", async ({ page }) => {
  await signInAs(page, DEMO.admin);
  await book(page, { time: "10:00", property: "27 Millpond Street, E3 4QP", agent: "Tom Fletcher", name: "First Person" });

  // Same agent, same time, another property.
  await page.goto(`/calendar/new?date=${day}&time=10:00`);
  await fillBooking(page, { property: "140 Canal Side, E2 9QF", agent: "Tom Fletcher", name: "Second Person" });
  await page.getByRole("button", { name: "Book viewing" }).click();
  const alert = page.getByRole("alert").filter({ hasText: /\w/ });
  await expect(alert).toHaveText("This agent already has a viewing at that time.");
  await expect(page.getByLabel("Name")).toHaveValue("Second Person");
  await expect(page.getByLabel("Property").locator("option:checked")).toHaveText("140 Canal Side, E2 9QF");
  await expect(page.getByLabel("Agent").locator("option:checked")).toHaveText("Tom Fletcher");

  // Before the agent's working day starts.
  await page.getByLabel("Start time").selectOption("08:00");
  await page.getByRole("button", { name: "Book viewing" }).click();
  await expect(alert).toHaveText(/^Tom Fletcher works 09:00 to 17:30 \(UK time\) on (Tuesdays|Wednesdays)\.$/);
  await expectNoHorizontalScroll(page);
});

test("a viewing can be moved and then cancelled", async ({ page }) => {
  await signInAs(page, DEMO.admin);
  await book(page, { time: "10:00", property: "9 Rope Walk Mews, E1 8RW", agent: "Tom Fletcher", name: "Moving Person" });

  await slot(page, "10:00").getByRole("link", { name: /^Open viewing: 10:00–10:30/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${formatDateKey(day, "long")}, 10:00–10:30`);
  await expectNoHorizontalScroll(page);
  await page.getByLabel("New start time").selectOption("14:00");
  await page.getByRole("button", { name: "Move viewing" }).click();

  await expect(page.getByRole("status")).toHaveText("Viewing moved.");
  await expect(slot(page, "10:00").getByRole("article")).toHaveCount(0);
  await slot(page, "14:00").getByRole("link", { name: /^Open viewing: 14:00–14:30/ }).click();

  await page.getByRole("button", { name: "Cancel viewing" }).click();
  await page.getByRole("button", { name: "Yes, cancel viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Viewing cancelled.");
  await expect(slot(page, "14:00").getByRole("article")).toHaveAttribute("data-status", "cancelled");

  // A cancelled viewing can no longer be moved.
  await slot(page, "14:00").getByRole("link", { name: /^Open viewing: 14:00–14:30/ }).click();
  await expect(page.getByText("This viewing has been cancelled.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Move viewing" })).toHaveCount(0);
});

test("an agent books into their own diary and cannot open another agent's viewing", async ({ page }) => {
  await signInAs(page, DEMO.agent);
  await page.goto(`/calendar/new?date=${day}&time=09:00`);
  await expect(page.getByText("Tom Fletcher (your diary)")).toBeVisible();
  await expect(page.getByLabel("Agent")).toHaveCount(0);
  await fillBooking(page, { property: "6 Saltmarsh Close, E6 3JN", name: "Agent Booked" });
  await page.getByRole("button", { name: "Book viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Viewing booked.");
  await expect(slot(page, "09:00").getByRole("article")).toHaveAttribute("aria-label", /agent Tom Fletcher, applicant Agent Booked$/);

  const { rows } = await db.query(
    `select v.id from public.viewings v join public.profiles p on p.id = v.agent_id
     where p.full_name = 'Aisha Bello' limit 1`,
  );
  const response = await page.goto(`/calendar/viewings/${rows[0].id}`);
  expect(response?.status()).toBe(404);
});

test("a landlord cannot open the booking form or a viewing's page", async ({ page }) => {
  await signInAs(page, DEMO.landlord);
  await expect(page).toHaveURL(/\/viewings$/);
  await page.goto(`/calendar/new?date=${day}`);
  await expect(page).toHaveURL(/\/viewings$/);
  const { rows } = await db.query("select id from public.viewings limit 1");
  await page.goto(`/calendar/viewings/${rows[0].id}`);
  await expect(page).toHaveURL(/\/viewings$/);
});
