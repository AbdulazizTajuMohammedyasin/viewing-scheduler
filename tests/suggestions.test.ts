// Smart suggestions (suggest_viewings), tested through the real API: working
// hours, overlaps, travel time before and after neighbouring viewings, ranking,
// who gets which agents, other agencies, the clock change and past dates.
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addDays,
  aMondayInJanuary,
  at,
  createTestAgency,
  lastSunday,
  removeTestAgencies,
  type TestAgency,
  type WorkingHours,
} from "./helpers/fixtures";
import { anonClient, dbPool } from "./helpers/stack";

const PREFIX = "suggest-test";

// a1: Mon–Fri 09:00–12:00. a2: Mon–Fri 10:00–12:00 and Sundays 09:00–10:30.
// Short days keep every expected answer small enough to write out in full.
const A1_HOURS: WorkingHours = [1, 2, 3, 4, 5].map((d) => [d, "09:00", "12:00"]);
const A2_HOURS: WorkingHours = [...[1, 2, 3, 4, 5].map((d): [number, string, string] => [d, "10:00", "12:00"]), [7, "09:00", "10:30"]];

let db: pg.Pool;
let A: TestAgency;
let B: TestAgency;
// A's properties: the one being suggested for, one 1.1 km away, one 6.1 km away.
let P0: string;
let NEAR: string;
let FAR: string;

// January: UK time equals UTC, so "10:00" below is 10:00 UK time.
const monday = aMondayInJanuary();
const day = (n: number) => addDays(monday, n);
const dateKey = (date: number) => new Date(date).toISOString().slice(0, 10);

interface Suggestion {
  agent_id: string;
  agent_name: string;
  starts_at: string;
  travel_before_minutes: number | null;
  travel_after_minutes: number | null;
  extra_travel_minutes: number;
}

function suggest(client: SupabaseClient, propertyId: string, date: number) {
  return client.rpc("suggest_viewings", { p_property_id: propertyId, p_date: dateKey(date) });
}

/** Suggestions as [agent, UTC time, travel before, travel after, extra travel]. */
async function options(client: SupabaseClient, propertyId: string, date: number) {
  const { data, error } = await suggest(client, propertyId, date);
  if (error) throw new Error(`suggest_viewings failed: ${error.message}`);
  const name = (id: string) => (id === A.agents[0].id ? "a1" : id === A.agents[1].id ? "a2" : id);
  return (data as Suggestion[]).map((s) => [
    name(s.agent_id),
    new Date(s.starts_at).toISOString().slice(11, 16),
    s.travel_before_minutes,
    s.travel_after_minutes,
    s.extra_travel_minutes,
  ]);
}

let applicantCounter = 0;
async function bookOk(propertyId: string, agentIndex: number, startsAt: string): Promise<string> {
  applicantCounter += 1;
  const { data, error } = await A.admin.client.rpc("book_viewing", {
    p_property_id: propertyId,
    p_agent_id: A.agents[agentIndex].id,
    p_starts_at: startsAt,
    p_applicant_name: "Test Applicant",
    p_applicant_email: `suggest-applicant-${applicantCounter}@example.com`,
  });
  if (error) throw new Error(`booking failed: ${error.message}`);
  return (data as { id: string }).id;
}

beforeAll(async () => {
  db = dbPool();
  await removeTestAgencies(db, PREFIX);
  A = await createTestAgency(db, PREFIX, "A", [A1_HOURS, A2_HOURS], 3);
  B = await createTestAgency(db, PREFIX, "B", [A1_HOURS], 1);
  [P0, NEAR, FAR] = A.properties;
  // Due north of P0 (51.5, -0.1): 0.0099° of latitude is 1.1 km, 0.055° is 6.1 km.
  await db.query("update public.properties set latitude = 51.5099 where id = $1", [NEAR]);
  await db.query("update public.properties set latitude = 51.555 where id = $1", [FAR]);
});

afterAll(async () => {
  if (!db) return;
  await removeTestAgencies(db, PREFIX);
  await db.end();
});

describe("travel time", () => {
  it("is the straight-line distance at 15 km/h plus 10 minutes, and 0 at the same property", async () => {
    const { rows } = await db.query(
      `select app_private.travel_minutes($1, $1) as same,
              app_private.travel_minutes($1, $2) as near,
              app_private.travel_minutes($1, $3) as far,
              app_private.travel_minutes($3, $2) as far_to_near`,
      [P0, NEAR, FAR],
    );
    // 1.1 km = 4.4 min -> 5 + 10; 6.1 km = 24.5 min -> 25 + 10; 5.0 km = 20.1 min -> 21 + 10.
    expect(rows[0]).toEqual({ same: 0, near: 15, far: 35, far_to_near: 31 });
  });
});

describe("working hours", () => {
  it("offers only times inside the agent's working hours, earliest first on an empty day", async () => {
    expect(await options(A.agents[1].client, P0, day(0))).toEqual([
      ["a2", "10:00", null, null, 0],
      ["a2", "10:30", null, null, 0],
      ["a2", "11:00", null, null, 0],
    ]);
  });

  it("offers nothing on a day no agent works", async () => {
    expect(await options(A.admin.client, P0, day(5))).toEqual([]);
  });

  it("offers nothing for a date in the past", async () => {
    expect(await options(A.admin.client, P0, addDays(monday, -364))).toEqual([]);
  });

  it("follows the UK clock on the days the clocks change", async () => {
    const year = new Date(monday).getUTCFullYear();
    // Spring: 09:00 UK time is 08:00 UTC (summer time). Autumn: back to UTC.
    expect((await options(A.agents[1].client, P0, lastSunday(year, 3))).map((o) => o[1])).toEqual(["08:00", "08:30", "09:00"]);
    expect((await options(A.agents[1].client, P0, lastSunday(year, 10))).map((o) => o[1])).toEqual(["09:00", "09:30", "10:00"]);
  });
});

describe("overlaps", () => {
  beforeAll(async () => {
    // Tuesday: a2 shows P0 from 10:00 to 11:30.
    for (const time of ["10:00", "10:30", "11:00"]) await bookOk(P0, 1, at(day(1), time));
  });

  it("leaves out times the agent is busy; the last slot ends when the working day ends", async () => {
    // A viewing at the same property right before needs no travel.
    expect(await options(A.agents[1].client, P0, day(1))).toEqual([["a2", "11:30", 0, null, 0]]);
  });

  it("leaves out times the property is busy, for every agent", async () => {
    expect(await options(A.admin.client, P0, day(1))).toEqual([
      ["a1", "09:00", null, null, 0],
      ["a1", "09:30", null, null, 0],
      ["a1", "11:30", null, null, 0],
    ]);
  });

  it("ignores cancelled viewings", async () => {
    const id = await bookOk(FAR, 1, at(day(8), "10:00"));
    const { error } = await A.admin.client.rpc("cancel_viewing", { p_viewing_id: id });
    expect(error).toBeNull();
    expect((await options(A.agents[1].client, P0, day(8))).map((o) => o[1])).toEqual(["10:00", "10:30", "11:00"]);
  });
});

describe("travel between viewings", () => {
  it("leaves time to travel from the previous viewing, longer for a property further away", async () => {
    await bookOk(FAR, 1, at(day(2), "10:00")); // Wednesday, a2, ends 10:30
    // From FAR to P0 takes 35 minutes: 11:05 at the earliest.
    expect(await options(A.agents[1].client, P0, day(2))).toEqual([["a2", "11:30", 35, null, 35]]);
    // From FAR to NEAR takes 31 minutes: 11:01 at the earliest.
    expect(await options(A.agents[1].client, NEAR, day(2))).toEqual([["a2", "11:30", 31, null, 31]]);
  });

  it("leaves time to travel on to the next viewing", async () => {
    await bookOk(FAR, 1, at(day(3), "11:30")); // Thursday, a2
    // 10:00 ends 10:30, + 35 minutes = 11:05, before 11:30. 10:30 would arrive at 11:35.
    expect(await options(A.agents[1].client, P0, day(3))).toEqual([["a2", "10:00", null, 35, 35]]);
  });

  it("counts only the detour when the slot sits between two viewings", async () => {
    await bookOk(NEAR, 0, at(day(7), "09:00")); // next Monday, a1
    await bookOk(FAR, 0, at(day(7), "11:30"));
    // NEAR -> P0 15 + P0 -> FAR 35 - NEAR -> FAR 31 = 19 extra minutes.
    expect(await options(A.agents[0].client, P0, day(7))).toEqual([["a1", "10:00", 15, 35, 19]]);
  });
});

describe("ranking", () => {
  it("puts the least extra travel first, even before an earlier time", async () => {
    await bookOk(FAR, 0, at(day(4), "11:00")); // Friday: a1 at FAR 11:00
    await bookOk(NEAR, 1, at(day(4), "10:00")); // a2 at NEAR 10:00
    expect(await options(A.admin.client, P0, day(4))).toEqual([
      ["a2", "11:00", 15, null, 15],
      ["a2", "11:30", 15, null, 15],
      ["a1", "09:00", null, 35, 35],
    ]);
  });
});

describe("who may ask", () => {
  it("gives an agent options in their own diary only", async () => {
    const own = await options(A.agents[0].client, P0, day(0));
    expect(own.map((o) => o[0])).toEqual(["a1", "a1", "a1"]);
  });

  it("refuses landlords", async () => {
    const { error } = await suggest(A.landlord.client, P0, day(0));
    expect(error?.code).toBe("42501");
  });

  it("refuses requests without a login", async () => {
    const { error } = await suggest(anonClient(), P0, day(0));
    expect(error).not.toBeNull();
  });

  it("treats another agency's property as not found", async () => {
    const { error } = await suggest(B.admin.client, P0, day(0));
    expect(error?.code).toBe("PT404");
    const other = await suggest(A.admin.client, B.properties[0], day(0));
    expect(other.error?.code).toBe("PT404");
  });
});
