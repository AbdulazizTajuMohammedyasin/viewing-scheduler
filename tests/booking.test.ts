// Booking rules, tested through the real API: who may book, move and cancel,
// working hours, the 30-minute grid, conflicts, and other agencies' ids.
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ALL_WEEK,
  addDays,
  aMondayInJanuary,
  at,
  createTestAgency,
  removeTestAgencies,
  type TestAgency,
  type WorkingHours,
} from "./helpers/fixtures";
import { anonClient, dbPool } from "./helpers/stack";

const PREFIX = "booking-test";
const WEEKDAYS_9_TO_5: WorkingHours = [1, 2, 3, 4, 5].map((d) => [d, "09:00", "17:00"]);

let db: pg.Pool;
let A: TestAgency; // agents[0]: every day 09:00–17:30; agents[1]: Mon–Fri 09:00–17:00
let B: TestAgency;

// January: UK time equals UTC, so "10:00" below is 10:00 UK time.
const monday = aMondayInJanuary();
const day = (n: number) => addDays(monday, n);

interface Viewing {
  id: string;
  agency_id: string;
  agent_id: string;
  property_id: string;
  applicant_id: string;
  starts_at: string;
  ends_at: string;
  status: string;
}

let applicantCounter = 0;
function book(client: SupabaseClient, propertyId: string, agentId: string, startsAt: string, email?: string) {
  applicantCounter += 1;
  return client.rpc("book_viewing", {
    p_property_id: propertyId,
    p_agent_id: agentId,
    p_starts_at: startsAt,
    p_applicant_name: "Test Applicant",
    p_applicant_email: email ?? `applicant-${applicantCounter}@example.com`,
  });
}

async function bookOk(client: SupabaseClient, propertyId: string, agentId: string, startsAt: string): Promise<Viewing> {
  const { data, error } = await book(client, propertyId, agentId, startsAt);
  if (error) throw new Error(`booking failed: ${error.message}`);
  return data as Viewing;
}

const instant = (iso: string) => new Date(iso).getTime();

beforeAll(async () => {
  db = dbPool();
  await removeTestAgencies(db, PREFIX);
  A = await createTestAgency(db, PREFIX, "A", [ALL_WEEK, WEEKDAYS_9_TO_5], 3);
  B = await createTestAgency(db, PREFIX, "B", [ALL_WEEK], 1);
});

afterAll(async () => {
  if (!db) return;
  await removeTestAgencies(db, PREFIX);
  await db.end();
});

describe("booking", () => {
  it("an admin books a 30-minute viewing for an agent of their agency", async () => {
    const { data, error, status } = await book(A.admin.client, A.properties[0], A.agents[0].id, at(day(0), "10:00"));
    expect(error).toBeNull();
    expect(status).toBe(200);
    const viewing = data as Viewing;
    expect(viewing.agency_id).toBe(A.id);
    expect(viewing.status).toBe("scheduled");
    expect(instant(viewing.starts_at)).toBe(instant(at(day(0), "10:00")));
    expect(instant(viewing.ends_at)).toBe(instant(at(day(0), "10:30")));
  });

  it("an agent books into their own diary, but not into a colleague's", async () => {
    const own = await book(A.agents[0].client, A.properties[1], A.agents[0].id, at(day(0), "11:00"));
    expect(own.status).toBe(200);
    const other = await book(A.agents[0].client, A.properties[1], A.agents[1].id, at(day(0), "12:00"));
    expect(other.status).toBe(403);
    expect(other.error?.message).toMatch(/own diary/);
  });

  it("a landlord cannot book", async () => {
    const { status, error } = await book(A.landlord.client, A.properties[0], A.agents[0].id, at(day(0), "14:00"));
    expect(status).toBe(403);
    expect(error?.message).toMatch(/read-only/);
  });

  it("requests without a login cannot call the booking functions", async () => {
    const { status, error } = await book(anonClient(), A.properties[0], A.agents[0].id, at(day(0), "14:00"));
    expect(status).toBe(401);
    expect(error?.code).toBe("42501");
  });

  it("refuses a second viewing for the same agent at the same time (409)", async () => {
    await bookOk(A.admin.client, A.properties[0], A.agents[0].id, at(day(1), "10:00"));
    const { status, error } = await book(A.admin.client, A.properties[1], A.agents[0].id, at(day(1), "10:00"));
    expect(status).toBe(409);
    expect(error?.message).toBe("This agent already has a viewing at that time.");
  });

  it("refuses a second viewing at the same property at the same time (409)", async () => {
    await bookOk(A.admin.client, A.properties[2], A.agents[0].id, at(day(1), "11:00"));
    const { status, error } = await book(A.admin.client, A.properties[2], A.agents[1].id, at(day(1), "11:00"));
    expect(status).toBe(409);
    expect(error?.message).toBe("This property already has a viewing at that time.");
  });

  it("allows back-to-back viewings (10:00 and 10:30)", async () => {
    await bookOk(A.admin.client, A.properties[0], A.agents[1].id, at(day(2), "10:00"));
    const { status } = await book(A.admin.client, A.properties[0], A.agents[1].id, at(day(2), "10:30"));
    expect(status).toBe(200);
  });

  it("refuses times in the past, off the half hour, or outside working hours (400)", async () => {
    const agent = A.agents[1]; // Mon–Fri 09:00–17:00
    const cases: Array<[string, string, RegExp]> = [
      ["past", "2020-01-06T10:00:00Z", /in the future/],
      ["10:15", at(day(3), "10:15"), /hour or half hour/],
      ["10:00:30", at(day(3), "10:00").replace(":00.000Z", ":30.000Z"), /hour or half hour/],
      ["08:30, before hours", at(day(3), "08:30"), /works 09:00 to 17:00 \(UK time\) on Thursdays/],
      ["16:45 → 17:00 is fine, 17:00 ends after hours", at(day(3), "17:00"), /works 09:00 to 17:00/],
      ["Saturday, day off", at(day(5), "10:00"), /does not work on Saturdays/],
    ];
    for (const [label, startsAt, message] of cases) {
      const { status, error } = await book(A.admin.client, A.properties[1], agent.id, startsAt);
      expect(status, label).toBe(400);
      expect(error?.message, label).toMatch(message);
    }
    // The last half hour of the day is bookable.
    expect((await book(A.admin.client, A.properties[1], agent.id, at(day(3), "16:30"))).status).toBe(200);
  });

  it("treats another agency's ids exactly like ids that do not exist (404)", async () => {
    const theirs = await bookOk(B.admin.client, B.properties[0], B.agents[0].id, at(day(0), "10:00"));
    const attempts = [
      ["their property", book(A.admin.client, B.properties[0], A.agents[0].id, at(day(4), "10:00")), "Property not found."],
      ["their agent", book(A.admin.client, A.properties[0], B.agents[0].id, at(day(4), "10:00")), "Agent not found."],
      ["move their viewing", A.admin.client.rpc("reschedule_viewing", { p_viewing_id: theirs.id, p_starts_at: at(day(4), "11:00") }), "Viewing not found."],
      ["cancel their viewing", A.admin.client.rpc("cancel_viewing", { p_viewing_id: theirs.id }), "Viewing not found."],
      ["unknown property", book(A.admin.client, "00000000-0000-0000-0000-000000000000", A.agents[0].id, at(day(4), "10:00")), "Property not found."],
    ] as const;
    for (const [label, attempt, message] of attempts) {
      const { status, error } = await attempt;
      expect(status, label).toBe(404);
      expect(error?.message, label).toBe(message);
    }
    const { rows } = await db.query("select status, starts_at from public.viewings where id = $1", [theirs.id]);
    expect(rows[0].status).toBe("scheduled");
    expect(rows[0].starts_at.getTime()).toBe(instant(theirs.starts_at));
  });

  it("reuses the applicant with the same email and validates applicant details", async () => {
    const first = await book(A.admin.client, A.properties[0], A.agents[0].id, at(day(4), "13:00"), "Same.Person@example.com");
    const second = await book(A.admin.client, A.properties[1], A.agents[0].id, at(day(4), "14:00"), "same.person@EXAMPLE.com");
    expect((first.data as Viewing).applicant_id).toBe((second.data as Viewing).applicant_id);

    const badEmail = await A.admin.client.rpc("book_viewing", {
      p_property_id: A.properties[0], p_agent_id: A.agents[0].id, p_starts_at: at(day(4), "15:00"),
      p_applicant_name: "Someone", p_applicant_email: "not-an-email",
    });
    expect(badEmail.status).toBe(400);
    expect(badEmail.error?.message).toMatch(/valid email/);
    const noName = await A.admin.client.rpc("book_viewing", {
      p_property_id: A.properties[0], p_agent_id: A.agents[0].id, p_starts_at: at(day(4), "15:00"),
      p_applicant_name: "  ", p_applicant_email: "someone@example.com",
    });
    expect(noName.status).toBe(400);
    expect(noName.error?.message).toMatch(/name/);
  });
});

describe("cancelling", () => {
  it("frees the slot, and cancelling twice is harmless", async () => {
    const viewing = await bookOk(A.admin.client, A.properties[0], A.agents[0].id, at(day(7), "10:00"));
    const first = await A.admin.client.rpc("cancel_viewing", { p_viewing_id: viewing.id });
    expect(first.status).toBe(200);
    expect((first.data as Viewing).status).toBe("cancelled");
    expect((await A.admin.client.rpc("cancel_viewing", { p_viewing_id: viewing.id })).status).toBe(200);
    expect((await book(A.admin.client, A.properties[0], A.agents[0].id, at(day(7), "10:00"))).status).toBe(200);
  });

  it("an agent cannot cancel a colleague's viewing, a landlord cannot cancel at all", async () => {
    const viewing = await bookOk(A.admin.client, A.properties[1], A.agents[1].id, at(day(7), "11:00"));
    const byColleague = await A.agents[0].client.rpc("cancel_viewing", { p_viewing_id: viewing.id });
    expect(byColleague.status).toBe(404); // agents do not see colleagues' viewings at all
    const byLandlord = await A.landlord.client.rpc("cancel_viewing", { p_viewing_id: viewing.id });
    expect(byLandlord.status).toBe(403);
    const { rows } = await db.query("select status from public.viewings where id = $1", [viewing.id]);
    expect(rows[0].status).toBe("scheduled");
  });

  it("past viewings cannot be cancelled or moved", async () => {
    const { rows } = await db.query(
      `insert into public.viewings (agency_id, property_id, agent_id, applicant_id, starts_at, ends_at)
       select $1, $2, $3, a.id, '2020-01-06 10:00+00', '2020-01-06 10:30+00'
       from public.applicants a where a.agency_id = $1 limit 1
       returning id`,
      [A.id, A.properties[2], A.agents[0].id],
    );
    const pastId = rows[0].id as string;
    const cancel = await A.admin.client.rpc("cancel_viewing", { p_viewing_id: pastId });
    expect(cancel.status).toBe(400);
    expect(cancel.error?.message).toBe("Past viewings cannot be changed.");
    const move = await A.admin.client.rpc("reschedule_viewing", { p_viewing_id: pastId, p_starts_at: at(day(8), "10:00") });
    expect(move.status).toBe(400);
  });
});

describe("rescheduling", () => {
  it("an agent moves their own viewing to a free time", async () => {
    const viewing = await bookOk(A.agents[0].client, A.properties[0], A.agents[0].id, at(day(8), "10:00"));
    const { status, data } = await A.agents[0].client.rpc("reschedule_viewing", {
      p_viewing_id: viewing.id, p_starts_at: at(day(8), "15:00"),
    });
    expect(status).toBe(200);
    expect(instant((data as Viewing).starts_at)).toBe(instant(at(day(8), "15:00")));
    expect(instant((data as Viewing).ends_at)).toBe(instant(at(day(8), "15:30")));
  });

  it("moving into a taken slot fails with 409 and leaves the viewing where it was", async () => {
    await bookOk(A.admin.client, A.properties[1], A.agents[0].id, at(day(8), "11:00"));
    const viewing = await bookOk(A.admin.client, A.properties[2], A.agents[0].id, at(day(8), "12:00"));
    const { status, error } = await A.admin.client.rpc("reschedule_viewing", {
      p_viewing_id: viewing.id, p_starts_at: at(day(8), "11:00"),
    });
    expect(status).toBe(409);
    expect(error?.message).toBe("This agent already has a viewing at that time.");
    const { rows } = await db.query("select starts_at from public.viewings where id = $1", [viewing.id]);
    expect(rows[0].starts_at.getTime()).toBe(instant(at(day(8), "12:00")));
  });

  it("only admins can hand a viewing to another agent", async () => {
    const viewing = await bookOk(A.agents[0].client, A.properties[0], A.agents[0].id, at(day(9), "10:00"));
    const byAgent = await A.agents[0].client.rpc("reschedule_viewing", {
      p_viewing_id: viewing.id, p_starts_at: at(day(9), "10:00"), p_agent_id: A.agents[1].id,
    });
    expect(byAgent.status).toBe(403);
    const byAdmin = await A.admin.client.rpc("reschedule_viewing", {
      p_viewing_id: viewing.id, p_starts_at: at(day(9), "10:00"), p_agent_id: A.agents[1].id,
    });
    expect(byAdmin.status).toBe(200);
    expect((byAdmin.data as Viewing).agent_id).toBe(A.agents[1].id);
  });

  it("a landlord cannot move a viewing, and a cancelled viewing cannot be moved", async () => {
    const viewing = await bookOk(A.admin.client, A.properties[0], A.agents[0].id, at(day(9), "13:00"));
    const byLandlord = await A.landlord.client.rpc("reschedule_viewing", {
      p_viewing_id: viewing.id, p_starts_at: at(day(9), "14:00"),
    });
    expect(byLandlord.status).toBe(403);
    await A.admin.client.rpc("cancel_viewing", { p_viewing_id: viewing.id });
    const afterCancel = await A.admin.client.rpc("reschedule_viewing", {
      p_viewing_id: viewing.id, p_starts_at: at(day(9), "14:00"),
    });
    expect(afterCancel.status).toBe(400);
    expect(afterCancel.error?.message).toMatch(/cancelled/);
  });
});

describe("the database rules hold even without the booking functions", () => {
  it("rejects an overlapping row inserted directly with SQL", async () => {
    const viewing = await bookOk(A.admin.client, A.properties[0], A.agents[0].id, at(day(10), "10:00"));
    const attempt = db.query(
      `insert into public.viewings (agency_id, property_id, agent_id, applicant_id, starts_at, ends_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [A.id, A.properties[1], A.agents[0].id, viewing.applicant_id, at(day(10), "10:00"), at(day(10), "10:30")],
    );
    await expect(attempt).rejects.toMatchObject({ code: "23P01", constraint: "viewings_no_agent_overlap" });
  });

  it("rejects viewings that are not exactly 30 minutes or not on the half hour", async () => {
    const insert = (start: string, end: string) =>
      db.query(
        `insert into public.viewings (agency_id, property_id, agent_id, applicant_id, starts_at, ends_at)
         select $1, $2, $3, a.id, $4, $5 from public.applicants a where a.agency_id = $1 limit 1`,
        [A.id, A.properties[2], A.agents[1].id, start, end],
      );
    await expect(insert(at(day(10), "12:00"), at(day(10), "13:00"))).rejects.toMatchObject({
      code: "23514", constraint: "viewings_30_minutes",
    });
    await expect(insert(at(day(10), "12:10"), at(day(10), "12:40"))).rejects.toMatchObject({
      code: "23514", constraint: "viewings_on_half_hour",
    });
  });
});
