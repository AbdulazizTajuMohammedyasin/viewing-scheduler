// The audit log, tested through the real API: every change to a viewing is
// logged with who made it (staff, applicant, system), only agency admins can
// read their own agency's log, and nobody can change or delete entries.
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
} from "./helpers/fixtures";
import { anonClient, dbPool } from "./helpers/stack";

const PREFIX = "audit-test";

let db: pg.Pool;
let A: TestAgency;
let B: TestAgency;

const monday = aMondayInJanuary();
const day = (n: number) => addDays(monday, n);
const instant = (iso: string) => new Date(iso).getTime();

interface Entry {
  agency_id: string;
  actor_type: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  viewing_id: string;
  details: {
    property: string;
    before?: { starts_at: string; agent: string };
    after?: { starts_at: string; agent: string };
    confirmed?: boolean;
  };
}

let counter = 0;
async function book(client: SupabaseClient, agentId: string, startsAt: string, property = A.properties[0]): Promise<string> {
  counter += 1;
  const { data, error } = await client.rpc("book_viewing", {
    p_property_id: property,
    p_agent_id: agentId,
    p_starts_at: startsAt,
    p_applicant_name: "Robin Applicant",
    p_applicant_email: `audit-applicant-${counter}@example.com`,
  });
  if (error) throw new Error(`booking failed: ${error.message}`);
  return (data as { id: string }).id;
}

async function entriesFor(viewingId: string): Promise<Entry[]> {
  const { rows } = await db.query(
    `select agency_id, actor_type, actor_id, actor_name, action, viewing_id, details
     from public.audit_log where viewing_id = $1 order by id`,
    [viewingId],
  );
  return rows as Entry[];
}

beforeAll(async () => {
  db = dbPool();
  await removeTestAgencies(db, PREFIX);
  A = await createTestAgency(db, PREFIX, "A", [ALL_WEEK, ALL_WEEK], 2);
  B = await createTestAgency(db, PREFIX, "B", [ALL_WEEK], 1);
});

afterAll(async () => {
  if (!db) return;
  // Deleting the agencies also removes their log entries (the one allowed delete).
  await removeTestAgencies(db, PREFIX);
  const { rows } = await db.query(
    "select count(*)::int as n from public.audit_log l where not exists (select 1 from public.agencies a where a.id = l.agency_id)",
  );
  expect(rows[0].n).toBe(0);
  await db.end();
});

describe("what is logged, and who did it", () => {
  it("a staff booking, move and cancellation, each with the staff member's name and a snapshot", async () => {
    const id = await book(A.admin.client, A.agents[0].id, at(day(1), "10:00"));
    expect((await A.admin.client.rpc("reschedule_viewing", {
      p_viewing_id: id, p_starts_at: at(day(1), "11:00"), p_agent_id: A.agents[1].id,
    })).error).toBeNull();
    expect((await A.admin.client.rpc("cancel_viewing", { p_viewing_id: id })).error).toBeNull();

    const entries = await entriesFor(id);
    expect(entries.map((e) => [e.action, e.actor_type, e.actor_id, e.actor_name])).toEqual([
      ["booked", "staff", A.admin.id, "A admin"],
      ["moved", "staff", A.admin.id, "A admin"],
      ["cancelled", "staff", A.admin.id, "A admin"],
    ]);
    for (const e of entries) {
      expect(e.agency_id).toBe(A.id);
      expect(e.details.property).toBe("1 Test Street, E1 1AA");
    }
    const moved = entries[1].details;
    expect(instant(moved.before!.starts_at)).toBe(instant(at(day(1), "10:00")));
    expect(moved.before!.agent).toBe("A agent1");
    expect(instant(moved.after!.starts_at)).toBe(instant(at(day(1), "11:00")));
    expect(moved.after!.agent).toBe("A agent2");
  });

  it("an agent's own changes are logged under the agent", async () => {
    const id = await book(A.agents[0].client, A.agents[0].id, at(day(2), "10:00"));
    await A.agents[0].client.rpc("cancel_viewing", { p_viewing_id: id });
    expect((await entriesFor(id)).map((e) => [e.action, e.actor_name])).toEqual([
      ["booked", "A agent1"],
      ["cancelled", "A agent1"],
    ]);
  });

  it("sending a link is logged under the staff member; the applicant's own changes under the applicant", async () => {
    const id = await book(A.admin.client, A.agents[0].id, at(day(3), "10:00"));
    const { data: token } = await A.agents[0].client.rpc("issue_applicant_link", { p_viewing_id: id });
    const applicant = anonClient();
    expect((await applicant.rpc("applicant_confirm", { p_token: token })).error).toBeNull();
    expect((await applicant.rpc("applicant_reschedule", { p_token: token, p_starts_at: at(day(3), "14:00") })).error).toBeNull();
    expect((await applicant.rpc("applicant_cancel", { p_token: token })).error).toBeNull();

    expect((await entriesFor(id)).map((e) => [e.action, e.actor_type, e.actor_id, e.actor_name])).toEqual([
      ["booked", "staff", A.admin.id, "A admin"],
      ["link_sent", "staff", A.agents[0].id, "A agent1"],
      ["confirmed", "applicant", null, "Robin Applicant"],
      ["moved", "applicant", null, "Robin Applicant"],
      ["cancelled", "applicant", null, "Robin Applicant"],
    ]);
  });

  it("refused changes and updates that change nothing write no entry", async () => {
    const id = await book(A.admin.client, A.agents[0].id, at(day(4), "10:00"));
    await book(A.admin.client, A.agents[0].id, at(day(4), "11:00"), A.properties[1]);
    const refused = await A.admin.client.rpc("reschedule_viewing", { p_viewing_id: id, p_starts_at: at(day(4), "11:00") });
    expect(refused.status).toBe(409);
    await db.query("update public.viewings set status = status where id = $1", [id]);
    expect((await entriesFor(id)).map((e) => e.action)).toEqual(["booked"]);
  });

  it("changes made directly in SQL (seed, maintenance) are logged as the system", async () => {
    const id = await book(A.admin.client, A.agents[0].id, at(day(5), "10:00"));
    await db.query("update public.viewings set status = 'cancelled' where id = $1", [id]);
    expect((await entriesFor(id)).map((e) => [e.action, e.actor_type, e.actor_name])).toEqual([
      ["booked", "staff", "A admin"],
      ["cancelled", "system", "System"],
    ]);
  });
});

describe("who can read the log", () => {
  it("an admin reads their own agency's entries and nothing of another agency", async () => {
    await book(B.admin.client, B.agents[0].id, at(day(6), "10:00"), B.properties[0]);
    for (const [own, client] of [[A, A.admin.client], [B, B.admin.client]] as const) {
      const { data, error } = await client.from("audit_log").select("agency_id");
      expect(error).toBeNull();
      expect(data!.length).toBeGreaterThan(0);
      expect(new Set(data!.map((r) => r.agency_id))).toEqual(new Set([own.id]));
    }
  });

  it("agents and landlords read nothing, and requests without a login are refused", async () => {
    for (const client of [A.agents[0].client, A.agents[1].client, A.landlord.client]) {
      const { data, error } = await client.from("audit_log").select("*");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    const { data, error } = await anonClient().from("audit_log").select("*");
    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });
});

describe("nobody can change the log", () => {
  it("the API refuses inserts, updates and deletes, also for admins", async () => {
    const [entry] = (await db.query("select id from public.audit_log where agency_id = $1 limit 1", [A.id])).rows;
    const admin = A.admin.client;
    const insert = await admin.from("audit_log").insert({
      agency_id: A.id, actor_type: "staff", actor_name: "Forged", action: "booked", viewing_id: entry.id, details: {},
    });
    expect(insert.error?.code).toBe("42501");
    const update = await admin.from("audit_log").update({ actor_name: "Someone else" }).eq("id", entry.id);
    expect(update.error?.code).toBe("42501");
    const del = await admin.from("audit_log").delete().eq("id", entry.id);
    expect(del.error?.code).toBe("42501");
    expect((await db.query("select actor_name from public.audit_log where id = $1", [entry.id])).rows).toHaveLength(1);
  });

  it("even the database owner cannot update, delete or truncate entries", async () => {
    const [entry] = (await db.query("select id, actor_name from public.audit_log where agency_id = $1 limit 1", [A.id])).rows;
    const attempts = [
      ["update public.audit_log set actor_name = 'x' where id = $1", [entry.id]],
      ["delete from public.audit_log where id = $1", [entry.id]],
      ["truncate public.audit_log", []],
    ] as const;
    for (const [sql, params] of attempts) {
      await expect(db.query(sql, [...params]), sql).rejects.toThrow("The audit log cannot be changed or deleted.");
    }
    const { rows } = await db.query("select actor_name from public.audit_log where id = $1", [entry.id]);
    expect(rows).toEqual([{ actor_name: entry.actor_name }]);
  });
});
