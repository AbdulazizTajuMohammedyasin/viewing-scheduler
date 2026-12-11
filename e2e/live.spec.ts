import { expect, test, type Page } from "@playwright/test";
import type pg from "pg";
import { addDays, startOfWeek, ukToday } from "../src/lib/time/uk-time";
import { DEMO, signInAs } from "./helpers";
import { dbPool, removeTestBookings } from "./test-data";

// Three windows: an admin watching the calendar, an agent of the same agency
// who books and cancels, and an admin of the other agency watching the same
// day. Uses a Thursday (desktop run) or Friday (phone run) six weeks ahead,
// so it never competes with the booking tests for a slot.

let db: pg.Pool;
let day: string;
let prefix: string;

test.beforeAll(async ({}, testInfo) => {
  db = dbPool();
  prefix = `e2e-live-${testInfo.project.name}-`;
  day = addDays(startOfWeek(ukToday()), 42 + (testInfo.project.name === "phone" ? 4 : 3));
});
test.beforeEach(() => removeTestBookings(db, prefix));
test.afterAll(async () => {
  await removeTestBookings(db, prefix);
  await db.end();
});

/**
 * Counts the change messages a page receives over its Realtime WebSocket:
 * all of them, and those that carry a row (a "401" notice has none).
 */
function countChanges(page: Page): { all: number; withData: number; errors: string[] } {
  const counts = { all: 0, withData: 0, errors: [] as string[] };
  page.on("websocket", (socket) => {
    socket.on("framereceived", ({ payload }) => {
      let message: unknown;
      try {
        message = JSON.parse(typeof payload === "string" ? payload : payload.toString());
      } catch {
        return;
      }
      // Phoenix messages: [join_ref, ref, topic, event, payload] (or an object in the older format).
      const [event, body] = Array.isArray(message)
        ? [message[3], message[4]]
        : [(message as { event?: string }).event, (message as { payload?: unknown }).payload];
      if (event !== "postgres_changes") return;
      counts.all++;
      const data = (body as { data?: { errors?: string[] | null; record?: Record<string, unknown> } }).data;
      if (data?.errors?.length) counts.errors.push(...data.errors);
      if (!data?.errors?.length && Object.keys(data?.record ?? {}).length > 0) counts.withData++;
    });
  });
  return counts;
}

async function watch(page: Page, email: string, path = `/calendar?view=day&date=${day}`) {
  await signInAs(page, email);
  await page.goto(path);
  await expect(page.locator('[data-live="live"]')).toBeVisible({ timeout: 15_000 });
  // Survives only if the page is not reloaded.
  await page.evaluate(() => ((window as unknown as { notReloaded: boolean }).notReloaded = true));
}

test("changes appear in other open windows without reloading, and only in the same agency", async ({ page, browser }) => {
  // Three windows sign in one after another; with the whole suite running in
  // parallel this alone can take most of the default 30 s.
  test.setTimeout(60_000);
  // `page` has the project's screen size (desktop or phone); the other two are separate browsers.
  const watcher = page;
  const otherAgency = await browser.newPage();
  const agent = await browser.newPage();
  const watcherChanges = countChanges(watcher);
  const otherAgencyChanges = countChanges(otherAgency);

  await watch(watcher, DEMO.admin);
  await watch(otherAgency, DEMO.otherAgencyAdmin);
  const card = watcher.locator('li[data-slot="10:00"]').getByRole("article");
  await expect(card).toHaveCount(0);
  // Opening the calendar marks nothing as changed.
  await expect(watcher.locator("[data-changed]")).toHaveCount(0);

  // The agent books in their own window.
  await signInAs(agent, DEMO.agent);
  await agent.goto(`/calendar/new?date=${day}&time=10:00`);
  await agent.getByLabel("Property").selectOption({ label: "27 Millpond Street, E3 4QP" });
  await agent.getByLabel("Name").fill("Live Update");
  await agent.getByLabel("Email address").fill(`${prefix}live.update@example.com`);
  await agent.getByRole("button", { name: "Book viewing" }).click();
  await expect(agent.getByRole("status")).toHaveText("Viewing booked.");
  // The agent's own booking is not marked as someone else's change.
  await expect(agent.locator("[data-changed]")).toHaveCount(0);

  // The admin's window shows it without a reload, marked as just changed.
  await expect(card).toHaveAttribute("aria-label", /agent Tom Fletcher, applicant Live Update$/, { timeout: 10_000 });
  await expect(card).toHaveAttribute("data-status", "scheduled");
  await expect(card).toHaveAttribute("data-changed", "");
  await expect(watcher.locator("[data-changed]")).toHaveCount(1);

  // The agent cancels; the admin's window follows.
  await agent.locator('li[data-slot="10:00"]').getByRole("link", { name: /^Open viewing/ }).click();
  await agent.getByRole("button", { name: "Cancel viewing" }).click();
  await agent.getByRole("button", { name: "Yes, cancel viewing" }).click();
  await expect(agent.getByRole("status")).toHaveText("Viewing cancelled.");
  await expect(card).toHaveAttribute("data-status", "cancelled", { timeout: 10_000 });

  expect(await watcher.evaluate(() => (window as unknown as { notReloaded?: boolean }).notReloaded)).toBe(true);
  expect(watcherChanges.withData).toBeGreaterThanOrEqual(2);
  // The other agency's window got no change message at all, not even one without data.
  expect(otherAgencyChanges).toEqual({ all: 0, withData: 0, errors: [] });
  await expect(otherAgency.locator('li[data-slot="10:00"]').getByRole("article")).toHaveCount(0);

  await Promise.all([otherAgency.close(), agent.close()]);
});

test("a click on Next week is not lost while live changes keep arriving", async ({ page }) => {
  // Regression: a live refresh that started while a navigation was loading
  // replaced it, so with changes arriving every few hundred milliseconds the
  // click never took effect. The navigation is slowed down here (3 s, like a
  // busy server) and a demo viewing is touched every 300 ms meanwhile; each
  // touch is an UPDATE that reaches this admin's calendar.
  test.setTimeout(45_000);
  const week = addDays(startOfWeek(ukToday()), 63);
  const nextWeek = addDays(week, 7);
  await page.route(
    (url) => url.searchParams.get("date") === nextWeek && url.searchParams.has("_rsc"),
    async (route) => {
      if (!route.request().headers()["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 3_000));
      await route.continue();
    },
  );
  const { rows } = await db.query(
    `select v.id from public.viewings v join public.agencies a on a.id = v.agency_id
     where a.name = 'Thamesgate Lettings' and v.status = 'scheduled' limit 1`,
  );
  let touching = true;
  const touch = (async () => {
    while (touching) {
      await db.query("update public.viewings set status = status where id = $1", [rows[0].id]);
      await new Promise((r) => setTimeout(r, 300));
    }
  })();

  try {
    await watch(page, DEMO.admin, `/calendar?view=week&date=${week}`);
    await page.getByRole("link", { name: "Next week" }).click();
    await expect(page).toHaveURL(new RegExp(`date=${nextWeek}$`), { timeout: 10_000 });
  } finally {
    touching = false;
    await touch;
  }
});
