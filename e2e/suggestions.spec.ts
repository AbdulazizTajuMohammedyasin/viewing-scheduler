import { expect, test } from "@playwright/test";
import type pg from "pg";
import { addDays, startOfWeek, ukToday } from "../src/lib/time/uk-time";
import { DEMO, expectNoHorizontalScroll, signInAs } from "./helpers";
import { dbPool, removeTestBookings } from "./test-data";

// "Suggest times" in the booking form, on a day ten weeks ahead (Tuesday
// desktop, Wednesday phone). Which options come out is tested against the
// database in tests/suggestions.test.ts; here: the options appear, picking one
// fills in the form, and the booking uses what was picked.

let db: pg.Pool;
let day: string;
let prefix: string;

test.beforeAll(async ({}, testInfo) => {
  db = dbPool();
  prefix = `e2e-suggest-${testInfo.project.name}-`;
  day = addDays(startOfWeek(ukToday()), 70 + (testInfo.project.name === "phone" ? 2 : 1));
});
test.beforeEach(() => removeTestBookings(db, prefix));
test.afterAll(async () => {
  await removeTestBookings(db, prefix);
  await db.end();
});

const PROPERTY = "27 Millpond Street, E3 4QP";

test("an admin picks a suggested time and books it", async ({ page }) => {
  const address = `${prefix}${Date.now().toString(36)}@example.com`;
  await signInAs(page, DEMO.admin);
  await page.goto(`/calendar/new?date=${day}`);
  await page.getByLabel("Name").fill("Suggest Test");
  await page.getByLabel("Property").selectOption({ label: PROPERTY });
  await page.getByRole("button", { name: "Suggest times" }).click();

  const options = page.getByRole("list", { name: "Suggested times" }).getByRole("button");
  await expect(options).toHaveCount(3);
  // e.g. "10:00 · Tom Fletcher"; take the second option, so it is not the form's default by chance.
  const heading = (await options.nth(1).locator("span").first().textContent()) ?? "";
  const [time, agentName] = heading.split(" · ");
  await options.nth(1).click();

  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toHaveText(`Filled in: ${agentName} at ${time}.`);
  await expect(page.getByLabel("Start time")).toHaveValue(time);
  await expect(page.getByLabel("Agent").locator("option:checked")).toHaveText(agentName);
  // What was typed before asking for suggestions is still there.
  await expect(page.getByLabel("Name")).toHaveValue("Suggest Test");
  await expectNoHorizontalScroll(page);

  await page.getByLabel("Email address").fill(address);
  await page.getByRole("button", { name: "Book viewing" }).click();
  await expect(page.getByRole("status")).toHaveText("Viewing booked.");

  const { rows } = await db.query(
    `select to_char(v.starts_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as starts, p.full_name as agent
     from public.viewings v
     join public.applicants a on a.id = v.applicant_id
     join public.profiles p on p.id = v.agent_id
     where a.email = $1`,
    [address],
  );
  expect(rows).toEqual([{ starts: `${day} ${time}`, agent: agentName }]);
});

test("an agent gets times in their own diary, and new options after changing the date", async ({ page }) => {
  await signInAs(page, DEMO.agent);
  await page.goto(`/calendar/new?date=${day}`);
  await page.getByLabel("Property").selectOption({ label: PROPERTY });
  await page.getByRole("button", { name: "Suggest times" }).click();

  const list = page.getByRole("list", { name: "Suggested times" });
  const options = list.getByRole("button");
  await expect(options).toHaveCount(3);
  // An agent's options are all their own, so no agent name is shown.
  const headings = await options.evaluateAll((buttons) => buttons.map((b) => b.querySelector("span")?.textContent ?? ""));
  expect(headings.every((h) => /^\d\d:\d\d$/.test(h))).toBe(true);
  const time = headings[0];
  await options.first().click();
  await expect(page.getByLabel("Start time")).toHaveValue(time);

  // Options for another date would be wrong, so they go away.
  await page.getByLabel("Date").fill(addDays(day, 1));
  await expect(list).toHaveCount(0);
});
