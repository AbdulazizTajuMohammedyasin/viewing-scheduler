// Applicant links, tested through the real API: how links are issued and
// stored, what an applicant can do with one, and that every bad link (random,
// edited, replaced, expired, cancelled, started) fails the same way.
import { createHash } from "node:crypto";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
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

const PREFIX = "link-test";
const WEEKDAYS_9_TO_5: WorkingHours = [1, 2, 3, 4, 5].map((d) => [d, "09:00", "17:00"]);
const INVALID = "This link is not valid or has expired.";

let db: pg.Pool;
let A: TestAgency; // agents[0]: every day 09:00–17:30; agents[1]: Mon–Fri 09:00–17:00
let B: TestAgency;
const applicant = anonClient(); // the applicant has no login

// January: UK time equals UTC, so "10:00" below is 10:00 UK time.
const monday = aMondayInJanuary();
const day = (n: number) => addDays(monday, n);
const dateOf = (n: number) => new Date(day(n)).toISOString().slice(0, 10);
const instant = (iso: string) => new Date(iso).getTime();

let applicantCounter = 0;
async function book(propertyId: string, agentId: string, startsAt: string): Promise<string> {
  applicantCounter += 1;
  const { data, error } = await A.admin.client.rpc("book_viewing", {
    p_property_id: propertyId,
    p_agent_id: agentId,
    p_starts_at: startsAt,
    p_applicant_name: "Sam Applicant",
    p_applicant_email: `link-applicant-${applicantCounter}@example.com`,
  });
  if (error) throw new Error(`booking failed: ${error.message}`);
  return (data as { id: string }).id;
}

async function issue(client: SupabaseClient, viewingId: string): Promise<string> {
  const { data, error } = await client.rpc("issue_applicant_link", { p_viewing_id: viewingId });
  if (error) throw new Error(`issue failed: ${error.message}`);
  return data as string;
}

async function viewingRow(id: string) {
  const { rows } = await db.query(
    "select status, starts_at, applicant_confirmed_at from public.viewings where id = $1",
    [id],
  );
  return rows[0] as { status: string; starts_at: Date; applicant_confirmed_at: Date | null };
}

/** Calls every applicant function with the token; each must fail with the one safe answer. */
async function expectEveryCallRefused(token: string | null) {
  const calls: Array<[string, PromiseLike<{ error: PostgrestError | null; status: number }>]> = [
    ["applicant_viewing", applicant.rpc("applicant_viewing", { p_token: token })],
    ["applicant_free_times", applicant.rpc("applicant_free_times", { p_token: token, p_date: dateOf(7) })],
    ["applicant_confirm", applicant.rpc("applicant_confirm", { p_token: token })],
    ["applicant_reschedule", applicant.rpc("applicant_reschedule", { p_token: token, p_starts_at: at(day(7), "12:00") })],
    ["applicant_cancel", applicant.rpc("applicant_cancel", { p_token: token })],
  ];
  for (const [name, call] of calls) {
    const { error, status } = await call;
    expect({ name, status, code: error?.code, message: error?.message }).toEqual({
      name,
      status: 404,
      code: "PT404",
      message: INVALID,
    });
  }
}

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

describe("issuing a link", () => {
  it("returns a 43-character random token and stores only its SHA-256 hash, valid for 14 days", async () => {
    const viewingId = await book(A.properties[0], A.agents[0].id, at(day(1), "10:00"));
    const token = await issue(A.admin.client, viewingId);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const { rows: columns } = await db.query(
      `select column_name from information_schema.columns
       where table_schema = 'app_private' and table_name = 'viewing_links' order by ordinal_position`,
    );
    // No column that could hold the token itself.
    expect(columns.map((c) => c.column_name)).toEqual([
      "id", "viewing_id", "token_hash", "expires_at", "revoked_at", "created_at",
    ]);

    const { rows } = await db.query(
      `select token_hash, extract(epoch from expires_at - created_at) / 86400 as days
       from app_private.viewing_links where viewing_id = $1`,
      [viewingId],
    );
    expect(rows).toHaveLength(1);
    expect(Buffer.compare(rows[0].token_hash, createHash("sha256").update(token).digest())).toBe(0);
    expect(Number(rows[0].days)).toBe(14);
  });

  it("gives a different token every time and the newest one replaces the older ones", async () => {
    const viewingId = await book(A.properties[0], A.agents[0].id, at(day(1), "11:00"));
    const first = await issue(A.admin.client, viewingId);
    const second = await issue(A.admin.client, viewingId);
    expect(second).not.toBe(first);

    await expectEveryCallRefused(first);
    const { error } = await applicant.rpc("applicant_viewing", { p_token: second }).single();
    expect(error).toBeNull();
  });

  it("is for staff of the viewing's agency only; agents only for their own viewings", async () => {
    const viewingId = await book(A.properties[0], A.agents[0].id, at(day(1), "12:00"));

    expect(await issue(A.agents[0].client, viewingId)).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const cases: Array<[string, SupabaseClient, number]> = [
      ["another agent of the agency", A.agents[1].client, 404],
      ["the agency's landlord", A.landlord.client, 403],
      ["the admin of another agency", B.admin.client, 404],
      ["the agent of another agency", B.agents[0].client, 404],
      ["no login", anonClient(), 401],
    ];
    for (const [who, client, expected] of cases) {
      const { data, status } = await client.rpc("issue_applicant_link", { p_viewing_id: viewingId });
      expect({ who, status, data }).toEqual({ who, status: expected, data: null });
    }
  });

  it("is refused for a cancelled viewing", async () => {
    const viewingId = await book(A.properties[0], A.agents[0].id, at(day(1), "13:00"));
    await A.admin.client.rpc("cancel_viewing", { p_viewing_id: viewingId });
    const { error, status } = await A.admin.client.rpc("issue_applicant_link", { p_viewing_id: viewingId });
    expect(status).toBe(400);
    expect(error?.message).toBe("Links can only be sent for upcoming viewings.");
  });

  it("the stored links cannot be read through the API by anyone", async () => {
    for (const client of [anonClient(), A.admin.client]) {
      const { data, error } = await client.schema("app_private").from("viewing_links").select("*");
      expect(data).toBeNull();
      expect(error).not.toBeNull();
    }
    const { rows } = await db.query(
      `select r, has_table_privilege(r, 'app_private.viewing_links', 'select, insert, update, delete') as allowed
       from unnest(array['anon', 'authenticated']) r`,
    );
    expect(rows).toEqual([
      { r: "anon", allowed: false },
      { r: "authenticated", allowed: false },
    ]);
  });
});

describe("the token check does not depend on how Postgres runs the query", () => {
  // Regression: the read functions once checked the token inside a WHERE
  // clause. With no viewings in the database and a plan without the index,
  // Postgres never evaluated the check and answered "200, no rows" instead of
  // the 404. Here the viewings are deleted inside a transaction that is rolled
  // back (test files run one after another, so nothing else sees it), index
  // scans are switched off, and the functions are called as anon.
  const calls: Array<[string, string, unknown[]]> = [
    ["applicant_viewing", "select * from public.applicant_viewing($1)", ["A".repeat(43)]],
    ["applicant_free_times", "select * from public.applicant_free_times($1, $2)", ["A".repeat(43), dateOf(7)]],
  ];

  it("refuses a bad token even with no viewings at all and no index scans", async () => {
    for (const [fn, sql, params] of calls) {
      const client = await db.connect();
      try {
        await client.query("begin");
        await client.query("set local lock_timeout = '5s'");
        await client.query("delete from public.viewings"); // undone by the rollback below
        await client.query("set local enable_indexscan = off");
        await client.query("set local enable_bitmapscan = off");
        await client.query("set local enable_indexonlyscan = off");
        await client.query("set local role anon");
        const error = await client.query(sql, params).then(
          () => null,
          (e: { code?: string; message?: string }) => e,
        );
        expect({ fn, code: error?.code, message: error?.message }).toEqual({ fn, code: "PT404", message: INVALID });
      } finally {
        await client.query("rollback");
        client.release();
      }
    }
  });
});

describe("what the applicant sees", () => {
  it("shows the time, address, agency and agent's first name, and nothing else", async () => {
    const viewingId = await book(A.properties[1], A.agents[0].id, at(day(2), "10:00"));
    const token = await issue(A.admin.client, viewingId);

    const { data, error } = await applicant.rpc("applicant_viewing", { p_token: token }).single();
    expect(error).toBeNull();
    expect(data).toEqual({
      starts_at: expect.any(String),
      ends_at: expect.any(String),
      confirmed_at: null,
      applicant_name: "Sam Applicant",
      address_line: "2 Test Street",
      city: "London",
      postcode: "E1 1AA",
      agency_name: expect.stringContaining(" A"),
      agent_first_name: "A", // test agents are called "A agent1"
    });
    const row = data as { starts_at: string; ends_at: string };
    expect(instant(row.starts_at)).toBe(instant(at(day(2), "10:00")));
    expect(instant(row.ends_at)).toBe(instant(at(day(2), "10:30")));
  });
});

describe("bad links all fail the same way", () => {
  let token: string;
  let viewingId: string;

  beforeAll(async () => {
    viewingId = await book(A.properties[2], A.agents[0].id, at(day(3), "10:00"));
    token = await issue(A.admin.client, viewingId);
  });

  it("a random token", async () => {
    const random = createHash("sha256").update("not a real token").digest("base64url");
    expect(random).toHaveLength(43);
    await expectEveryCallRefused(random);
  });

  it("an edited token (one character changed), a shortened one and a longer one", async () => {
    const last = token.at(-1) === "A" ? "B" : "A";
    await expectEveryCallRefused(token.slice(0, -1) + last);
    await expectEveryCallRefused(token.slice(0, -1));
    await expectEveryCallRefused(`${token}A`);
  });

  it("empty, missing and malformed input", async () => {
    await expectEveryCallRefused("");
    await expectEveryCallRefused(null);
    await expectEveryCallRefused("' or 1=1 --");
    await expectEveryCallRefused(`${token.slice(0, 42)}=`);
  });

  it("none of the above changed the viewing", async () => {
    const row = await viewingRow(viewingId);
    expect(row.status).toBe("scheduled");
    expect(row.applicant_confirmed_at).toBeNull();
    expect(row.starts_at.getTime()).toBe(instant(at(day(3), "10:00")));
  });

  it("an expired link (older than 14 days)", async () => {
    const id = await book(A.properties[2], A.agents[0].id, at(day(3), "11:00"));
    const expired = await issue(A.admin.client, id);
    await db.query(
      "update app_private.viewing_links set expires_at = now() - interval '1 second' where viewing_id = $1",
      [id],
    );
    await expectEveryCallRefused(expired);
    expect((await viewingRow(id)).status).toBe("scheduled");
  });

  it("a link for a viewing that staff cancelled", async () => {
    const id = await book(A.properties[2], A.agents[0].id, at(day(3), "12:00"));
    const link = await issue(A.admin.client, id);
    await A.admin.client.rpc("cancel_viewing", { p_viewing_id: id });
    await expectEveryCallRefused(link);
  });

  it("a link for a viewing that has already started", async () => {
    const id = await book(A.properties[2], A.agents[0].id, at(day(3), "13:00"));
    const link = await issue(A.admin.client, id);
    // Moving a booking into the past is not possible through the API, so the
    // test does it directly: yesterday, on the hour.
    await db.query(
      `update public.viewings
       set starts_at = date_trunc('hour', now()) - interval '1 day',
           ends_at   = date_trunc('hour', now()) - interval '1 day' + interval '30 minutes'
       where id = $1`,
      [id],
    );
    await expectEveryCallRefused(link);
  });
});

describe("a link replaced while an applicant's action waits", () => {
  // Regression: an action checked the link, then waited for the viewing's row
  // lock. If staff replaced the link meanwhile (issuing a new one locks the
  // viewing but does not change it), the action went ahead once the lock was
  // free. The link must be checked again after the lock is acquired.
  it("the waiting action is refused once the replacement is committed", async () => {
    const id = await book(A.properties[1], A.agents[0].id, at(day(8), "10:00"));
    const token = await issue(A.admin.client, id);

    // Staff side, as issue_applicant_link does it: lock the viewing, revoke the link, not committed yet.
    const staff = await db.connect();
    try {
      await staff.query("begin");
      await staff.query("select 1 from public.viewings where id = $1 for update", [id]);
      await staff.query(
        "update app_private.viewing_links set revoked_at = now() where viewing_id = $1 and revoked_at is null",
        [id],
      );

      // The applicant cancels through the API. The link still looks valid (the
      // revoke is not committed), so the call gets as far as the lock and waits.
      const cancel = applicant.rpc("applicant_cancel", { p_token: token }).then((r) => r);
      await expect
        .poll(
          async () =>
            (await db.query(
              `select count(*)::int as n from pg_stat_activity
               where wait_event_type = 'Lock' and query like '%applicant_cancel%'`,
            )).rows[0].n,
          { timeout: 10_000 },
        )
        .toBe(1);

      await staff.query("commit");
      const { error, status } = await cancel;
      expect({ status, code: error?.code, message: error?.message }).toEqual({
        status: 404,
        code: "PT404",
        message: INVALID,
      });
    } finally {
      await staff.query("rollback").catch(() => undefined); // no-op after the commit
      staff.release();
    }
    expect((await viewingRow(id)).status).toBe("scheduled");
  });
});

describe("confirming, rescheduling and cancelling", () => {
  it("confirming records the time once; confirming again changes nothing", async () => {
    const id = await book(A.properties[0], A.agents[0].id, at(day(4), "10:00"));
    const token = await issue(A.admin.client, id);

    expect((await applicant.rpc("applicant_confirm", { p_token: token })).error).toBeNull();
    const first = (await viewingRow(id)).applicant_confirmed_at;
    expect(first).toBeInstanceOf(Date);

    expect((await applicant.rpc("applicant_confirm", { p_token: token })).error).toBeNull();
    expect((await viewingRow(id)).applicant_confirmed_at).toEqual(first);

    const { data } = await applicant.rpc("applicant_viewing", { p_token: token }).single();
    expect((data as { confirmed_at: string | null }).confirmed_at).not.toBeNull();
  });

  it("rescheduling moves the viewing, counts as confirming, and the link keeps working", async () => {
    const id = await book(A.properties[0], A.agents[0].id, at(day(4), "11:00"));
    const token = await issue(A.admin.client, id);

    const { error } = await applicant.rpc("applicant_reschedule", { p_token: token, p_starts_at: at(day(5), "14:30") });
    expect(error).toBeNull();
    const row = await viewingRow(id);
    expect(row.starts_at.getTime()).toBe(instant(at(day(5), "14:30")));
    expect(row.applicant_confirmed_at).toBeInstanceOf(Date);

    const { data } = await applicant.rpc("applicant_viewing", { p_token: token }).single();
    expect(instant((data as { starts_at: string }).starts_at)).toBe(instant(at(day(5), "14:30")));
  });

  it("when staff move a confirmed viewing, the confirmation is cleared", async () => {
    const id = await book(A.properties[0], A.agents[0].id, at(day(4), "12:00"));
    const token = await issue(A.admin.client, id);
    await applicant.rpc("applicant_confirm", { p_token: token });
    expect((await viewingRow(id)).applicant_confirmed_at).not.toBeNull();

    const { error } = await A.admin.client.rpc("reschedule_viewing", { p_viewing_id: id, p_starts_at: at(day(4), "15:00") });
    expect(error).toBeNull();
    expect((await viewingRow(id)).applicant_confirmed_at).toBeNull();
  });

  it("rescheduling follows the same rules as staff moves", async () => {
    const id = await book(A.properties[1], A.agents[1].id, at(day(4), "10:00")); // agents[1]: Mon–Fri 09:00–17:00
    const token = await issue(A.admin.client, id);
    await book(A.properties[2], A.agents[1].id, at(day(4), "13:00")); // the agent is busy at 13:00

    const tries: Array<[string, string, number, string]> = [
      ["agent busy", at(day(4), "13:00"), 409, "This agent already has a viewing at that time."],
      ["off the half hour", at(day(4), "16:45"), 400, "Viewings start on the hour or half hour."],
      ["ends after hours", at(day(4), "17:00"), 400, "A agent2 works 09:00 to 17:00 (UK time) on Fridays."],
      ["day off", at(day(5), "10:00"), 400, "A agent2 does not work on Saturdays."],
      ["in the past", at(day(-400), "10:00"), 400, "Viewings can only be booked for a time in the future."],
    ];
    for (const [label, startsAt, status, message] of tries) {
      const result = await applicant.rpc("applicant_reschedule", { p_token: token, p_starts_at: startsAt });
      expect({ label, status: result.status, message: result.error?.message }).toEqual({ label, status, message });
    }
    expect((await viewingRow(id)).starts_at.getTime()).toBe(instant(at(day(4), "10:00")));
  });

  it("cancelling frees the slot, and the link stops working", async () => {
    const id = await book(A.properties[2], A.agents[0].id, at(day(4), "16:00"));
    const token = await issue(A.admin.client, id);

    expect((await applicant.rpc("applicant_cancel", { p_token: token })).error).toBeNull();
    expect((await viewingRow(id)).status).toBe("cancelled");
    await expectEveryCallRefused(token);

    await book(A.properties[2], A.agents[0].id, at(day(4), "16:00")); // the slot is free again
  });

  it("a link only ever changes its own viewing", async () => {
    const mine = await book(A.properties[0], A.agents[0].id, at(day(6), "10:00"));
    const other = await book(A.properties[1], A.agents[0].id, at(day(6), "11:00"));
    const token = await issue(A.admin.client, mine);
    await issue(A.admin.client, other);

    await applicant.rpc("applicant_confirm", { p_token: token });
    await applicant.rpc("applicant_cancel", { p_token: token });

    expect((await viewingRow(mine)).status).toBe("cancelled");
    const untouched = await viewingRow(other);
    expect(untouched.status).toBe("scheduled");
    expect(untouched.applicant_confirmed_at).toBeNull();
  });
});

describe("free times for rescheduling", () => {
  it("lists the agent's working half hours that are free for both agent and property", async () => {
    // Day 10 (a Thursday). agents[0] works 09:00–17:30, so 09:00 … 17:00 are possible starts.
    const id = await book(A.properties[0], A.agents[0].id, at(day(10), "10:00"));
    const token = await issue(A.admin.client, id);
    await book(A.properties[1], A.agents[0].id, at(day(10), "11:00")); // agent busy
    await book(A.properties[0], A.agents[1].id, at(day(10), "13:30")); // property busy
    const cancelled = await book(A.properties[1], A.agents[0].id, at(day(10), "15:00"));
    await A.admin.client.rpc("cancel_viewing", { p_viewing_id: cancelled }); // does not block

    const { data, error } = await applicant.rpc("applicant_free_times", { p_token: token, p_date: dateOf(10) });
    expect(error).toBeNull();
    const times = (data as string[]).map((t) => new Date(t).toISOString().slice(11, 16));
    expect(times).toEqual([
      "09:00", "09:30", /* 10:00 is the viewing itself */ "10:30", /* 11:00 agent busy */ "11:30",
      "12:00", "12:30", "13:00", /* 13:30 property busy */ "14:00", "14:30", "15:00", "15:30",
      "16:00", "16:30", "17:00",
    ]);
  });

  it("is empty on a day the agent does not work", async () => {
    const id = await book(A.properties[1], A.agents[1].id, at(day(11), "10:00")); // agents[1]: Mon–Fri
    const token = await issue(A.admin.client, id);
    const { data, error } = await applicant.rpc("applicant_free_times", { p_token: token, p_date: dateOf(12) }); // Saturday
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("is empty for a day in the past", async () => {
    const id = await book(A.properties[2], A.agents[0].id, at(day(11), "11:00"));
    const token = await issue(A.admin.client, id);
    const { data, error } = await applicant.rpc("applicant_free_times", { p_token: token, p_date: "2020-01-06" });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});
