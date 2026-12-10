// Throwaway test agencies with real logins, for tests that call the API as
// different users. Everything a test file creates carries its own prefix and is
// removed by removeTestAgencies (call it before and after the tests).
import { randomBytes, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { serviceClient, signedInClient } from "./stack";

export interface TestUser {
  id: string;
  email: string;
  client: SupabaseClient;
}

/** [ISO weekday 1 = Monday … 7 = Sunday, start "HH:MM", end "HH:MM"], UK local time. */
export type WorkingHours = Array<[number, string, string]>;

export interface TestAgency {
  id: string;
  admin: TestUser;
  agents: TestUser[];
  landlord: TestUser;
  properties: string[];
}

const PASSWORD = randomBytes(18).toString("base64url");

/** Every day of the week, 09:00–17:30. */
export const ALL_WEEK: WorkingHours = [1, 2, 3, 4, 5, 6, 7].map((d) => [d, "09:00", "17:30"]);

async function createUser(email: string): Promise<{ id: string; client: SupabaseClient }> {
  const { data, error } = await serviceClient().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser ${email} failed: ${error?.message}`);
  return { id: data.user.id, client: await signedInClient(email, PASSWORD) };
}

/** A further, separate login session for an existing test user (like a second browser). */
export function newSession(user: TestUser): Promise<SupabaseClient> {
  return signedInClient(user.email, PASSWORD);
}

/**
 * Creates an agency with an admin, one agent per entry in `agentHours`, a
 * landlord and `propertyCount` properties owned by that landlord.
 */
export async function createTestAgency(
  db: pg.Pool,
  prefix: string,
  label: string,
  agentHours: WorkingHours[],
  propertyCount: number,
): Promise<TestAgency> {
  const run = randomBytes(3).toString("hex");
  const email = (who: string) => `${prefix}-${run}-${label}-${who}@example.com`.toLowerCase();

  const id = randomUUID();
  await db.query("insert into public.agencies (id, name) values ($1, $2)", [id, `${prefix} ${run} ${label}`]);

  const make = async (who: string, role: "admin" | "agent" | "landlord"): Promise<TestUser> => {
    const address = email(who);
    const user = await createUser(address);
    await db.query(
      "insert into public.profiles (id, agency_id, role, full_name) values ($1, $2, $3, $4)",
      [user.id, id, role, `${label} ${who}`],
    );
    return { id: user.id, email: address, client: user.client };
  };

  const admin = await make("admin", "admin");
  const landlord = await make("landlord", "landlord");
  const agents: TestUser[] = [];
  for (const [i, hours] of agentHours.entries()) {
    const agent = await make(`agent${i + 1}`, "agent");
    for (const [weekday, start, end] of hours) {
      await db.query(
        `insert into public.agent_working_hours (agency_id, agent_id, weekday, start_time, end_time)
         values ($1, $2, $3, $4, $5)`,
        [id, agent.id, weekday, start, end],
      );
    }
    agents.push(agent);
  }

  const properties: string[] = [];
  for (let i = 0; i < propertyCount; i++) {
    const propertyId = randomUUID();
    await db.query(
      `insert into public.properties (id, agency_id, landlord_id, address_line, city, postcode, latitude, longitude)
       values ($1, $2, $3, $4, 'London', 'E1 1AA', 51.5, -0.1)`,
      [propertyId, id, landlord.id, `${i + 1} Test Street`],
    );
    properties.push(propertyId);
  }
  return { id, admin, agents, landlord, properties };
}

/** Removes all agencies and logins created with this prefix (also from interrupted runs). */
export async function removeTestAgencies(db: pg.Pool, prefix: string): Promise<void> {
  await db.query("delete from public.agencies where name like $1", [`${prefix} %`]);
  await db.query("delete from auth.users where email like $1", [`${prefix}-%@example.com`]);
}

// --- Dates -----------------------------------------------------------------------
// Tests book in the future, so dates are taken from next year rather than
// hard-coded; the tests keep working as time passes.

const DAY_MS = 86_400_000;

/** UTC midnight of a calendar date. */
export function utcDate(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day);
}

/** The first Monday of January next year (UK winter time = UTC). */
export function aMondayInJanuary(): number {
  const year = new Date().getUTCFullYear() + 1;
  const jan1 = utcDate(year, 1, 1);
  const isoWeekday = ((new Date(jan1).getUTCDay() + 6) % 7) + 1;
  return jan1 + ((8 - isoWeekday) % 7) * DAY_MS;
}

/** The last Sunday of a month: UK clocks change on the last Sunday of March and October. */
export function lastSunday(year: number, month: number): number {
  const lastDay = utcDate(year, month + 1, 0);
  return lastDay - new Date(lastDay).getUTCDay() * DAY_MS;
}

export function addDays(date: number, days: number): number {
  return date + days * DAY_MS;
}

/** ISO instant for a calendar date at a UTC clock time, e.g. at(day, "09:30"). */
export function at(date: number, utcTime: string): string {
  const [h, m] = utcTime.split(":").map(Number);
  return new Date(date + (h * 60 + m) * 60_000).toISOString();
}
