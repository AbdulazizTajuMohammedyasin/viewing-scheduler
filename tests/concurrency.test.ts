// "Zero double bookings, even if two people press Book on the same slot at the
// same moment": 20 booking requests fired at one slot at once, through the real
// API, from 20 separate login sessions. Exactly one may win; the other 19 must
// get a clean 409, and the database must hold exactly one viewing.
import type { SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ALL_WEEK,
  addDays,
  aMondayInJanuary,
  at,
  createTestAgency,
  newSession,
  removeTestAgencies,
  type TestAgency,
} from "./helpers/fixtures";
import { dbPool, stack } from "./helpers/stack";

const PREFIX = "concurrency-test";
const REQUESTS = 20;
const ROUNDS = 5;

let db: pg.Pool;
let agency: TestAgency;
let sessions: SupabaseClient[]; // 20 separate sessions of the agency admin

// January: UK time equals UTC.
const monday = aMondayInJanuary();
const roundStart = (day: number, round: number) => at(addDays(monday, day), `${10 + round}:00`);

interface Request {
  propertyId: string;
  agentId: string;
  startsAt: string;
}

/** Fires all requests at once and reports how they ended. */
async function fire(requests: Request[], label: string) {
  const started = performance.now();
  const results = await Promise.all(
    requests.map((r, i) =>
      sessions[i].rpc("book_viewing", {
        p_property_id: r.propertyId,
        p_agent_id: r.agentId,
        p_starts_at: r.startsAt,
        p_applicant_name: `Racer ${i + 1}`,
        p_applicant_email: `racer-${i + 1}@example.com`,
      }),
    ),
  );
  const ms = Math.round(performance.now() - started);
  const statuses = results.map((r) => r.status);
  const won = statuses.filter((s) => s === 200).length;
  const conflicts = results.filter((r) => r.status === 409);
  const others = results.filter((r) => r.status !== 200 && r.status !== 409).map((r) => `${r.status} ${r.error?.code}`);
  console.log(
    `${label}: ${won} × 200, ${conflicts.length} × 409, others: ${others.length}${others.length ? ` [${[...new Set(others)].join(", ")}]` : ""} (${ms} ms)`,
  );
  return { won, conflicts, statuses };
}

async function scheduledCount(column: "agent_id" | "property_id", id: string, startsAt: string): Promise<number> {
  const { rows } = await db.query(
    `select count(*)::int as n from public.viewings
     where ${column} = $1 and starts_at = $2 and status = 'scheduled'`,
    [id, startsAt],
  );
  return rows[0].n;
}

beforeAll(async () => {
  db = dbPool();
  await removeTestAgencies(db, PREFIX);
  agency = await createTestAgency(db, PREFIX, "A", Array.from({ length: REQUESTS }, () => ALL_WEEK), REQUESTS);
  sessions = [];
  for (let i = 0; i < REQUESTS; i++) sessions.push(await newSession(agency.admin));
});

afterAll(async () => {
  if (!db) return;
  await removeTestAgencies(db, PREFIX);
  await db.end();
});

describe(`${REQUESTS} simultaneous booking requests for one slot`, () => {
  it(`same agent, same property, same time: exactly one wins (${ROUNDS} rounds)`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const startsAt = roundStart(0, round);
      const request = { propertyId: agency.properties[0], agentId: agency.agents[0].id, startsAt };
      const { won, conflicts, statuses } = await fire(Array(REQUESTS).fill(request), `identical requests, round ${round + 1}`);
      expect(won, `round ${round + 1}: ${statuses.join(",")}`).toBe(1);
      expect(conflicts).toHaveLength(REQUESTS - 1);
      for (const c of conflicts) expect(c.error?.code).toBe("PT409");
      expect(await scheduledCount("agent_id", agency.agents[0].id, startsAt)).toBe(1);
    }
  });

  it(`same agent at ${REQUESTS} different properties at the same time: exactly one wins (${ROUNDS} rounds)`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const startsAt = roundStart(1, round);
      const requests = agency.properties.map((propertyId) => ({ propertyId, agentId: agency.agents[1].id, startsAt }));
      const { won, conflicts } = await fire(requests, `one agent, ${REQUESTS} properties, round ${round + 1}`);
      expect(won).toBe(1);
      expect(conflicts).toHaveLength(REQUESTS - 1);
      for (const c of conflicts) expect(c.error?.message).toBe("This agent already has a viewing at that time.");
      expect(await scheduledCount("agent_id", agency.agents[1].id, startsAt)).toBe(1);
    }
  });

  it(`same property with ${REQUESTS} different agents at the same time: exactly one wins (${ROUNDS} rounds)`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const startsAt = roundStart(2, round);
      const requests = agency.agents.map((agent) => ({ propertyId: agency.properties[1], agentId: agent.id, startsAt }));
      const { won, conflicts } = await fire(requests, `one property, ${REQUESTS} agents, round ${round + 1}`);
      expect(won).toBe(1);
      expect(conflicts).toHaveLength(REQUESTS - 1);
      for (const c of conflicts) expect(c.error?.message).toBe("This property already has a viewing at that time.");
      expect(await scheduledCount("property_id", agency.properties[1], startsAt)).toBe(1);
    }
  });

  it("losers that were cancelled free the slot again: a later booking can take it", async () => {
    const startsAt = roundStart(0, 0);
    const { rows } = await db.query(
      "select id from public.viewings where agent_id = $1 and starts_at = $2 and status = 'scheduled'",
      [agency.agents[0].id, startsAt],
    );
    await sessions[0].rpc("cancel_viewing", { p_viewing_id: rows[0].id });
    const { won } = await fire(
      Array(REQUESTS).fill({ propertyId: agency.properties[0], agentId: agency.agents[0].id, startsAt }),
      "after cancelling the winner",
    );
    expect(won).toBe(1);
  });
});

describe("why it works: competing bookings queue in the database", () => {
  it(`${REQUESTS} open transactions book the same slot: one goes through, ${REQUESTS - 1} wait, then get 409`, async () => {
    const startsAt = roundStart(3, 0);
    const claims = JSON.stringify({ sub: agency.admin.id, role: "authenticated" });

    // 20 database sessions, each logged in as the agency admin the way the API does it.
    const clients = await Promise.all(
      Array.from({ length: REQUESTS }, async () => {
        const client = new pg.Client({ connectionString: stack.databaseUrl, application_name: "race-test" });
        await client.connect();
        await client.query("begin");
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        return client;
      }),
    );
    try {
      const bookings = clients.map((client, i) =>
        client
          .query("select public.book_viewing($1, $2, $3, $4, $5)", [
            agency.properties[2], agency.agents[2].id, startsAt, `Queued ${i + 1}`, `queued-${i + 1}@example.com`,
          ])
          .then(
            () => ({ client, ok: true as const }),
            // Like the API: a failed request's transaction is rolled back at once, releasing its locks.
            async (error: { code?: string }) => {
              await client.query("rollback");
              return { client, ok: false as const, code: error.code };
            },
          ),
      );

      // The first booking completes; its transaction stays open, so the others queue behind its lock.
      const first = await Promise.race(bookings);
      expect(first.ok).toBe(true);
      let waiting = 0;
      for (let attempt = 0; attempt < 50 && waiting < REQUESTS - 1; attempt++) {
        const { rows } = await db.query(
          `select count(*)::int as n from pg_stat_activity
           where application_name = 'race-test' and wait_event_type = 'Lock' and wait_event = 'advisory'`,
        );
        waiting = rows[0].n;
        if (waiting < REQUESTS - 1) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      console.log(`while the first booking's transaction is open: ${waiting} bookings queued behind its lock`);
      expect(waiting).toBe(REQUESTS - 1);

      const committed = performance.now();
      await first.client.query("commit");
      const outcomes = await Promise.all(bookings);
      const failed = outcomes.filter((o) => !o.ok);
      console.log(
        `after it commits: ${outcomes.length - failed.length} succeeded, ${failed.length} failed with ` +
          `${[...new Set(failed.map((f) => f.code))].join(",")} within ${Math.round(performance.now() - committed)} ms`,
      );
      expect(failed).toHaveLength(REQUESTS - 1);
      for (const f of failed) expect(f.code).toBe("PT409");
    } finally {
      for (const client of clients) {
        await client.query("rollback").catch(() => undefined);
        await client.end();
      }
    }
    expect(await scheduledCount("agent_id", agency.agents[2].id, startsAt)).toBe(1);
  });
});
