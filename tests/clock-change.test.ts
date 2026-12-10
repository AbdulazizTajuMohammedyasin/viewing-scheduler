// "A viewing on the day UK clocks change. Times must stay correct for every user."
//
// Viewings are stored as instants (UTC); working hours are UK wall-clock times.
// On the last Sunday of March, 09:30 UK time is 08:30 UTC (clocks went forward at
// 01:00 UTC); the day before it was 09:30 UTC. On the last Sunday of October it is
// the other way round. These tests book on both sides of both changes and check
// the stored instant, the UK time read back, and the working-hours check, which
// must use UK time (a check done in UTC would accept or refuse the wrong slots).
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ALL_WEEK,
  addDays,
  at,
  createTestAgency,
  lastSunday,
  removeTestAgencies,
  type TestAgency,
} from "./helpers/fixtures";
import { dbPool, stack } from "./helpers/stack";

const PREFIX = "clock-test";
const YEAR = new Date().getUTCFullYear() + 1;
const SPRING = lastSunday(YEAR, 3); // clocks go forward: GMT -> BST
const AUTUMN = lastSunday(YEAR, 10); // clocks go back: BST -> GMT

let db: pg.Pool;
let agency: TestAgency; // one agent, every day 09:00–17:30 UK time
let propertyIndex = 0;

async function book(startsAtUtc: string) {
  // A fresh property per booking, so the tests do not depend on each other.
  propertyIndex = (propertyIndex + 1) % agency.properties.length;
  return agency.admin.client.rpc("book_viewing", {
    p_property_id: agency.properties[propertyIndex],
    p_agent_id: agency.agents[0].id,
    p_starts_at: startsAtUtc,
    p_applicant_name: "Clock Test",
    p_applicant_email: "clock-test@example.com",
  });
}

/** UK wall-clock date and time of a stored viewing, as PostgreSQL computes it. */
async function ukTime(viewingId: string): Promise<string> {
  const { rows } = await db.query(
    `select to_char(starts_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') || '-' ||
            to_char(ends_at at time zone 'Europe/London', 'HH24:MI') as uk
     from public.viewings where id = $1`,
    [viewingId],
  );
  return rows[0].uk;
}

const date = (d: number) => new Date(d).toISOString().slice(0, 10);

beforeAll(async () => {
  db = dbPool();
  await removeTestAgencies(db, PREFIX);
  agency = await createTestAgency(db, PREFIX, "A", [ALL_WEEK], 12);
});

afterAll(async () => {
  if (!db) return;
  await removeTestAgencies(db, PREFIX);
  await db.end();
});

describe(`clocks go forward (Sunday ${date(SPRING)})`, () => {
  const saturday = addDays(SPRING, -1);

  it("09:30 UK time is 09:30 UTC on the Saturday and 08:30 UTC on the Sunday", async () => {
    const before = await book(at(saturday, "09:30"));
    const after = await book(at(SPRING, "08:30"));
    expect(before.status).toBe(200);
    expect(after.status).toBe(200);
    expect(await ukTime(before.data.id)).toBe(`${date(saturday)} 09:30-10:00`);
    expect(await ukTime(after.data.id)).toBe(`${date(SPRING)} 09:30-10:00`);
  });

  it("working hours are checked in UK time on the Sunday", async () => {
    // 08:00 UTC = 09:00 BST: the first slot of the day.
    expect((await book(at(SPRING, "08:00"))).status).toBe(200);
    // 16:00 UTC = 17:00 BST: the last slot (ends 17:30).
    expect((await book(at(SPRING, "16:00"))).status).toBe(200);
    // 16:30 UTC = 17:30 BST: after hours, although 16:30 looks fine in UTC.
    const late = await book(at(SPRING, "16:30"));
    expect(late.status).toBe(400);
    expect(late.error?.message).toMatch(/works 09:00 to 17:30 \(UK time\) on Sundays/);
    // 07:30 UTC = 08:30 BST: before hours.
    expect((await book(at(SPRING, "07:30"))).status).toBe(400);
  });

  it("the same UTC time means a different UK time on each side of the change", async () => {
    // 08:30 UTC: 08:30 GMT on Saturday (before hours), 09:30 BST on Sunday (bookable, see above).
    const saturdayEarly = await book(at(saturday, "08:30"));
    expect(saturdayEarly.status).toBe(400);
    expect(saturdayEarly.error?.message).toMatch(/on Saturdays/);
  });
});

describe(`clocks go back (Sunday ${date(AUTUMN)})`, () => {
  const saturday = addDays(AUTUMN, -1);

  it("09:30 UK time is 08:30 UTC on the Saturday and 09:30 UTC on the Sunday", async () => {
    const before = await book(at(saturday, "08:30"));
    const after = await book(at(AUTUMN, "09:30"));
    expect(before.status).toBe(200);
    expect(after.status).toBe(200);
    expect(await ukTime(before.data.id)).toBe(`${date(saturday)} 09:30-10:00`);
    expect(await ukTime(after.data.id)).toBe(`${date(AUTUMN)} 09:30-10:00`);
  });

  it("working hours are checked in UK time on both days", async () => {
    // Saturday 16:30 UTC = 17:30 BST: after hours.
    expect((await book(at(saturday, "16:30"))).status).toBe(400);
    // Sunday 17:00 UTC = 17:00 GMT: the last slot.
    expect((await book(at(AUTUMN, "17:00"))).status).toBe(200);
    // Sunday 17:30 UTC = 17:30 GMT: after hours.
    expect((await book(at(AUTUMN, "17:30"))).status).toBe(400);
  });
});

describe("the caller's time zone does not change the result", () => {
  it("a request asking the API for another session time zone books the same UK time", async () => {
    // PostgREST lets any caller set the database session's time zone with a header.
    const { data } = await agency.admin.client.auth.getSession();
    const token = data.session?.access_token ?? "";
    const response = await fetch(`${stack.url}/rest/v1/rpc/book_viewing`, {
      method: "POST",
      headers: {
        apikey: stack.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "timezone=Asia/Kolkata",
      },
      body: JSON.stringify({
        p_property_id: agency.properties[0],
        p_agent_id: agency.agents[0].id,
        p_starts_at: at(SPRING, "12:00"), // 13:00 BST
        p_applicant_name: "Clock Test",
        p_applicant_email: "clock-test@example.com",
      }),
    });
    expect(response.status).toBe(200);
    const viewing = (await response.json()) as { id: string; starts_at: string };
    expect(viewing.starts_at).toMatch(/\+05:30$/); // the API answered in the requested zone …
    expect(new Date(viewing.starts_at).toISOString()).toBe(at(SPRING, "12:00")); // … for the same instant
    expect(await ukTime(viewing.id)).toBe(`${date(SPRING)} 13:00-13:30`);

    // And the working-hours check still uses UK time: 16:30 UTC is 17:30 BST.
    const late = await fetch(`${stack.url}/rest/v1/rpc/book_viewing`, {
      method: "POST",
      headers: {
        apikey: stack.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "timezone=Asia/Kolkata",
      },
      body: JSON.stringify({
        p_property_id: agency.properties[1],
        p_agent_id: agency.agents[0].id,
        p_starts_at: at(SPRING, "16:30"),
        p_applicant_name: "Clock Test",
        p_applicant_email: "clock-test@example.com",
      }),
    });
    expect(late.status).toBe(400);
  });
});
