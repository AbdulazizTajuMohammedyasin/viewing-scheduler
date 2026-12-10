// Live updates respect agency isolation: Supabase Realtime only delivers a
// change to subscribers whose row-level security lets them read that row.
// Seven listeners subscribe to every change of `viewings`; one viewing is
// booked and cancelled in agency A; then we check who heard about it.
import type { RealtimeChannel, RealtimePostgresChangesPayload, SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ALL_WEEK,
  aMondayInJanuary,
  at,
  createTestAgency,
  removeTestAgencies,
  type TestAgency,
} from "./helpers/fixtures";
import { anonClient, dbPool } from "./helpers/stack";

const PREFIX = "rt-test";
type Change = RealtimePostgresChangesPayload<{ [key: string]: unknown }>;

const db = dbPool();
let a: TestAgency;
let b: TestAgency;
const heard: Record<string, Change[]> = {};
const channels: Array<{ client: SupabaseClient; channel: RealtimeChannel }> = [];

/** Subscribes and resolves once Realtime confirms the database subscription. */
function listen(name: string, client: SupabaseClient): Promise<void> {
  heard[name] = [];
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name}: subscription not confirmed`)), 15_000);
    const channel = client
      .channel(`viewings-${name}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "viewings" }, (change) => heard[name].push(change))
      .on("system", {}, (message: { extension?: string; status?: string }) => {
        if (message.extension === "postgres_changes" && message.status === "ok") {
          clearTimeout(timer);
          resolve();
        }
      })
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timer);
          reject(new Error(`${name}: ${status} ${error?.message ?? ""}`));
        }
      });
    channels.push({ client, channel });
  });
}

const until = async (check: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
};

beforeAll(async () => {
  await removeTestAgencies(db, PREFIX);
  a = await createTestAgency(db, PREFIX, "A", [ALL_WEEK, ALL_WEEK], 1);
  b = await createTestAgency(db, PREFIX, "B", [ALL_WEEK], 1);
});

afterAll(async () => {
  for (const { client, channel } of channels) await client.removeChannel(channel);
  await removeTestAgencies(db, PREFIX);
  await db.end();
});

describe("live updates of viewings", () => {
  it("reach only the users who may read the viewing", async () => {
    // A subscriber with only the public anon key (it is in every page).
    const anonymous = listen("anonymous", anonClient()).catch(() => undefined);
    await Promise.all([
      listen("A admin", a.admin.client),
      listen("A agent (booked)", a.agents[0].client),
      listen("A other agent", a.agents[1].client),
      listen("A landlord", a.landlord.client),
      listen("B admin", b.admin.client),
      listen("B agent", b.agents[0].client),
      listen("B landlord", b.landlord.client),
      anonymous,
    ]);

    const startsAt = at(aMondayInJanuary(), "10:00");
    const booked = await a.admin.client.rpc("book_viewing", {
      p_property_id: a.properties[0],
      p_agent_id: a.agents[0].id,
      p_starts_at: startsAt,
      p_applicant_name: "Realtime Applicant",
      p_applicant_email: `${PREFIX}-applicant@example.com`,
    });
    expect(booked.error).toBeNull();
    const cancelled = await a.admin.client.rpc("cancel_viewing", { p_viewing_id: booked.data.id });
    expect(cancelled.error).toBeNull();

    await until(() => heard["A admin"].length >= 2, 10_000);
    // Give any change that should not arrive time to arrive anyway.
    await new Promise((r) => setTimeout(r, 2_000));

    // Without a login there is no read permission on `viewings` at all, and
    // Realtime sends a bare "401" notice for each change instead of the row:
    // no ids, agency, times or names. It only shows that some viewing changed.
    for (const change of heard.anonymous) {
      expect(change).toMatchObject({ new: {}, old: {}, errors: ["Error 401: Unauthorized"] });
    }

    // Logged-in users who may not read the row hear nothing at all.
    const summary = Object.fromEntries(
      Object.entries(heard)
        .filter(([name]) => name !== "anonymous")
        .map(([name, changes]) => [name, changes.map((c) => c.eventType).join(",")]),
    );
    expect(summary).toEqual({
      "A admin": "INSERT,UPDATE",
      "A agent (booked)": "INSERT,UPDATE",
      "A other agent": "",
      "A landlord": "INSERT,UPDATE",
      "B admin": "",
      "B agent": "",
      "B landlord": "",
    });

    const [insert, update] = heard["A admin"] as Array<Change & { new: Record<string, unknown> }>;
    expect(insert).not.toHaveProperty("errors", expect.arrayContaining([expect.any(String)]));
    expect(insert.new).toMatchObject({ id: booked.data.id, agency_id: a.id, status: "scheduled" });
    expect(update.new).toMatchObject({ id: booked.data.id, status: "cancelled" });
  });

  it("send deletes to every subscriber, but with nothing except the row's id", async () => {
    // Known limitation: a deleted row cannot be checked against RLS, so Realtime
    // sends DELETE to everyone subscribed to deletes. The app never deletes
    // viewings (cancelling is an update) and its pages do not listen for deletes;
    // only SQL run by the database owner (or deleting a whole agency) deletes them.
    // For a table with row-level security, Realtime puts only the primary key in
    // a delete event (checked: still true with REPLICA IDENTITY FULL). This test
    // fails if a delete ever carries more than the id.
    for (const name of Object.keys(heard)) heard[name] = [];
    const startsAt = at(aMondayInJanuary(), "11:00");
    const booked = await a.admin.client.rpc("book_viewing", {
      p_property_id: a.properties[0],
      p_agent_id: a.agents[0].id,
      p_starts_at: startsAt,
      p_applicant_name: "Deleted Applicant",
      p_applicant_email: `${PREFIX}-deleted@example.com`,
    });
    expect(booked.error).toBeNull();
    await db.query("delete from public.viewings where id = $1", [booked.data.id]);

    await until(() => heard["B admin"].some((c) => c.eventType === "DELETE"), 10_000);
    const oldRows = (name: string) =>
      heard[name].filter((c) => c.eventType === "DELETE").map((c) => (c as Change & { old: unknown }).old);

    // Every logged-in subscriber, in either agency, gets the id and nothing else.
    for (const name of ["A admin", "A agent (booked)", "A other agent", "A landlord", "B admin", "B agent", "B landlord"]) {
      expect(oldRows(name), name).toEqual([{ id: booked.data.id }]);
    }
    // Without a login, not even the id.
    for (const old of oldRows("anonymous")) expect(old).toEqual({});
  });
});
