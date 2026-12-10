// Agency isolation and role rules, tested through the real Supabase API.
//
// The test creates its own throwaway data (two agencies, a user for every role
// in each, plus one login without a profile), logs in as each user exactly as
// the app would, and checks what the database lets them see and do. It removes
// everything again afterwards and does not depend on the demo seed.
import { randomBytes, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, dbPool, serviceClient, signedInClient } from "./helpers/stack";

const TABLES = [
  "agencies",
  "profiles",
  "properties",
  "agent_working_hours",
  "applicants",
  "viewings",
] as const;
type Table = (typeof TABLES)[number];

type Role = "admin" | "agent" | "landlord";
type AgencyKey = "A" | "B";
type UserKey = "admin" | "agent1" | "agent2" | "landlord1" | "landlord2";

/** The columns these tests look at. PostgREST returns more; we only read these. */
interface Row {
  id?: string;
  agency_id?: string;
  agent_id?: string;
}

interface Agency {
  id: string;
  users: Record<UserKey, { id: string; email: string; role: Role }>;
  properties: { p1: string; p2: string };
  applicants: { a1: string; a2: string };
  viewings: { v1: string; v2: string; v3: string };
}

const RUN = randomBytes(4).toString("hex");
const EMAIL_PREFIX = "rls-test-";
const AGENCY_NAME_PREFIX = "RLS test ";
const PASSWORD = randomBytes(18).toString("base64url");

const USER_ROLES: Record<UserKey, Role> = {
  admin: "admin",
  agent1: "agent",
  agent2: "agent",
  landlord1: "landlord",
  landlord2: "landlord",
};

let db: pg.Pool;
const agencies = {} as Record<AgencyKey, Agency>;
const clients = {} as Record<AgencyKey, Record<UserKey, SupabaseClient>>;
let noProfileClient: SupabaseClient;

/** All rows of a table this client can read. Fails the test on an API error. */
async function readAll(client: SupabaseClient, table: Table): Promise<Row[]> {
  const { data, error } = await client.from(table).select("*");
  if (error) throw new Error(`select from ${table} failed: ${error.message}`);
  return data as Row[];
}

async function readById(client: SupabaseClient, table: Table, id: string): Promise<Row[]> {
  const { data, error } = await client.from(table).select("*").eq("id", id);
  if (error) throw new Error(`select from ${table} by id failed: ${error.message}`);
  return data as Row[];
}

const ids = (rows: Row[]) => rows.map((r) => r.id).sort();
const agencyOf = (table: Table, row: Row) => (table === "agencies" ? row.id : row.agency_id);

async function createLogin(email: string): Promise<string> {
  const { data, error } = await serviceClient().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser ${email} failed: ${error?.message}`);
  return data.user.id;
}

/** Removes data left behind by this or an earlier, interrupted test run. */
async function removeTestData() {
  await db.query("delete from public.agencies where name like $1", [`${AGENCY_NAME_PREFIX}%`]);
  await db.query("delete from auth.users where email like $1", [`${EMAIL_PREFIX}%@example.com`]);
}

async function createAgency(key: AgencyKey): Promise<Agency> {
  const users = {} as Agency["users"];
  for (const userKey of Object.keys(USER_ROLES) as UserKey[]) {
    const email = `${EMAIL_PREFIX}${RUN}-${key.toLowerCase()}-${userKey}@example.com`;
    users[userKey] = { id: await createLogin(email), email, role: USER_ROLES[userKey] };
  }
  const agency: Agency = {
    id: randomUUID(),
    users,
    properties: { p1: randomUUID(), p2: randomUUID() },
    applicants: { a1: randomUUID(), a2: randomUUID() },
    viewings: { v1: randomUUID(), v2: randomUUID(), v3: randomUUID() },
  };
  const { id, properties: p, applicants: a, viewings: v } = agency;

  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("insert into public.agencies (id, name) values ($1, $2)", [
      id,
      `${AGENCY_NAME_PREFIX}${RUN} ${key}`,
    ]);
    for (const [userKey, user] of Object.entries(users)) {
      await client.query(
        "insert into public.profiles (id, agency_id, role, full_name) values ($1, $2, $3, $4)",
        [user.id, id, user.role, `${key} ${userKey}`],
      );
    }
    await client.query(
      `insert into public.properties (id, agency_id, landlord_id, address_line, city, postcode, latitude, longitude)
       values ($1, $3, $4, '1 Test Street', 'London', 'E1 1AA', 51.51, -0.07),
              ($2, $3, $5, '2 Test Street', 'London', 'E1 1AB', 51.52, -0.08)`,
      [p.p1, p.p2, id, users.landlord1.id, users.landlord2.id],
    );
    await client.query(
      `insert into public.applicants (id, agency_id, full_name, email, phone)
       values ($1, $3, 'Applicant One', $4, '07700 900001'),
              ($2, $3, 'Applicant Two', $5, '07700 900002')`,
      [a.a1, a.a2, id, `applicant1-${RUN}@example.com`, `applicant2-${RUN}@example.com`],
    );
    await client.query(
      `insert into public.agent_working_hours (agency_id, agent_id, weekday, start_time, end_time)
       values ($1, $2, 1, '09:00', '17:30'), ($1, $3, 1, '10:00', '18:00')`,
      [id, users.agent1.id, users.agent2.id],
    );
    // v1: p1/agent1, v2: p2/agent2, v3: p1/agent2
    await client.query(
      `insert into public.viewings (id, agency_id, property_id, agent_id, applicant_id, starts_at, ends_at)
       values ($1, $4, $5, $7, $9,  '2026-12-14 10:00+00', '2026-12-14 10:30+00'),
              ($2, $4, $6, $8, $10, '2026-12-14 11:00+00', '2026-12-14 11:30+00'),
              ($3, $4, $5, $8, $10, '2026-12-14 14:00+00', '2026-12-14 14:30+00')`,
      [v.v1, v.v2, v.v3, id, p.p1, p.p2, users.agent1.id, users.agent2.id, a.a1, a.a2],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  return agency;
}

/** One row id per table (where the table has an id column) of the given agency. */
function idsOf(agency: Agency): Array<[Table, string]> {
  return [
    ["agencies", agency.id],
    ["profiles", agency.users.admin.id],
    ["profiles", agency.users.agent1.id],
    ["profiles", agency.users.landlord1.id],
    ["properties", agency.properties.p1],
    ["applicants", agency.applicants.a1],
    ["viewings", agency.viewings.v1],
  ];
}

beforeAll(async () => {
  db = dbPool();
  await removeTestData();
  for (const key of ["A", "B"] as const) {
    agencies[key] = await createAgency(key);
  }
  for (const key of ["A", "B"] as const) {
    const signedIn = {} as Record<UserKey, SupabaseClient>;
    for (const [userKey, user] of Object.entries(agencies[key].users)) {
      signedIn[userKey as UserKey] = await signedInClient(user.email, PASSWORD);
    }
    clients[key] = signedIn;
  }
  const loneEmail = `${EMAIL_PREFIX}${RUN}-no-profile@example.com`;
  await createLogin(loneEmail);
  noProfileClient = await signedInClient(loneEmail, PASSWORD);
});

afterAll(async () => {
  if (!db) return;
  await removeTestData();
  await db.end();
});

describe("database setup", () => {
  it("has row-level security enabled on every table in public", async () => {
    const { rows } = await db.query(
      `select c.relname from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
         and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("gives anon no table privileges and authenticated read-only access", async () => {
    const { rows } = await db.query(
      `select grantee, table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public'
         and (grantee = 'anon' or (grantee = 'authenticated' and privilege_type <> 'SELECT'))`,
    );
    expect(rows).toEqual([]);
  });

  it("lets anon call only the applicant-link functions, which take nothing but the token", async () => {
    const { rows } = await db.query(
      `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as fn from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and has_function_privilege('anon', p.oid, 'execute')
       order by 1`,
    );
    expect(rows.map((r) => r.fn)).toEqual([
      "applicant_cancel(p_token text)",
      "applicant_confirm(p_token text)",
      "applicant_free_times(p_token text, p_date date)",
      "applicant_reschedule(p_token text, p_starts_at timestamp with time zone)",
      "applicant_viewing(p_token text)",
    ]);
  });
});

describe("agency isolation", () => {
  for (const own of ["A", "B"] as const) {
    const other: AgencyKey = own === "A" ? "B" : "A";

    for (const userKey of Object.keys(USER_ROLES) as UserKey[]) {
      it(`${own} ${userKey} only ever receives rows of agency ${own}`, async () => {
        for (const table of TABLES) {
          const rows = await readAll(clients[own][userKey], table);
          for (const row of rows) {
            expect(agencyOf(table, row), `${table} row from another agency`).toBe(agencies[own].id);
          }
        }
      });

      it(`${own} ${userKey} gets nothing when asking for agency ${other}'s rows by id`, async () => {
        for (const [table, id] of idsOf(agencies[other])) {
          expect(await readById(clients[own][userKey], table, id), `${table} ${id}`).toEqual([]);
        }
        // Filtering on the other agency's id does not help either.
        for (const table of TABLES) {
          const column = table === "agencies" ? "id" : "agency_id";
          const { data, error } = await clients[own][userKey]
            .from(table)
            .select("*")
            .eq(column, agencies[other].id);
          expect(error).toBeNull();
          expect(data, table).toEqual([]);
        }
      });
    }
  }

  it("a login without a profile sees no rows at all", async () => {
    for (const table of TABLES) {
      expect(await readAll(noProfileClient, table), table).toEqual([]);
    }
  });

  it("requests without a login are refused for every table", async () => {
    const anon = anonClient();
    for (const table of TABLES) {
      const { data, error } = await anon.from(table).select("*");
      expect(data, table).toBeNull();
      expect(error?.code, table).toBe("42501"); // permission denied
    }
  });

  it("the helper functions are not reachable through the API", async () => {
    const { data, error } = await clients.A.admin.schema("app_private").rpc("current_agency_id");
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });
});

describe("role rules within an agency", () => {
  const A = () => agencies.A;

  it("admin sees all of the agency's data", async () => {
    const c = clients.A.admin;
    expect(ids(await readAll(c, "viewings"))).toEqual([A().viewings.v1, A().viewings.v2, A().viewings.v3].sort());
    expect(await readAll(c, "properties")).toHaveLength(2);
    expect(await readAll(c, "applicants")).toHaveLength(2);
    expect(await readAll(c, "profiles")).toHaveLength(5);
    expect(await readAll(c, "agent_working_hours")).toHaveLength(2);
  });

  it("an agent sees only their own viewings", async () => {
    expect(ids(await readAll(clients.A.agent1, "viewings"))).toEqual([A().viewings.v1]);
    expect(ids(await readAll(clients.A.agent2, "viewings"))).toEqual([A().viewings.v2, A().viewings.v3].sort());
    // A colleague's viewing, asked for by id
    expect(await readById(clients.A.agent1, "viewings", A().viewings.v2)).toEqual([]);
  });

  it("an agent sees the agency's properties, applicants, people and working hours", async () => {
    const c = clients.A.agent1;
    expect(await readAll(c, "properties")).toHaveLength(2);
    expect(await readAll(c, "applicants")).toHaveLength(2);
    expect(await readAll(c, "profiles")).toHaveLength(5);
    expect(await readAll(c, "agent_working_hours")).toHaveLength(2);
  });

  it("a landlord sees their own properties and those properties' viewings only", async () => {
    const c = clients.A.landlord1;
    expect(ids(await readAll(c, "properties"))).toEqual([A().properties.p1]);
    expect(ids(await readAll(c, "viewings"))).toEqual([A().viewings.v1, A().viewings.v3].sort());
    expect(await readById(c, "properties", A().properties.p2)).toEqual([]);
    expect(await readById(c, "viewings", A().viewings.v2)).toEqual([]);
  });

  it("a landlord cannot see applicants, working hours or other landlords", async () => {
    const c = clients.A.landlord1;
    expect(await readAll(c, "applicants")).toEqual([]);
    expect(await readById(c, "applicants", A().applicants.a1)).toEqual([]);
    expect(await readAll(c, "agent_working_hours")).toEqual([]);
    const people = ids(await readAll(c, "profiles"));
    const u = A().users;
    expect(people).toEqual([u.admin.id, u.agent1.id, u.agent2.id, u.landlord1.id].sort());
  });
});

describe("writes through the API are refused (booking comes through a database function in M2)", () => {
  for (const userKey of Object.keys(USER_ROLES) as UserKey[]) {
    it(`A ${userKey} cannot insert, update or delete`, async () => {
      const c = clients.A[userKey];
      const a = agencies.A;
      const attempts = [
        c.from("agencies").insert({ name: "Sneaky agency" }),
        c.from("viewings").insert({
          agency_id: a.id,
          property_id: a.properties.p1,
          agent_id: a.users.agent1.id,
          applicant_id: a.applicants.a1,
          starts_at: "2026-12-15T10:00:00Z",
          ends_at: "2026-12-15T10:30:00Z",
        }),
        c.from("viewings").update({ status: "cancelled" }).eq("id", a.viewings.v1),
        c.from("viewings").delete().eq("id", a.viewings.v1),
        c.from("profiles").update({ role: "admin" }).eq("id", a.users[userKey].id),
        c.from("profiles").update({ agency_id: agencies.B.id }).eq("id", a.users[userKey].id),
      ];
      for (const attempt of attempts) {
        const { error } = await attempt;
        expect(error?.code).toBe("42501");
      }
    });
  }

  it("left the data unchanged", async () => {
    const { rows } = await db.query(
      `select
         (select count(*)::int from public.viewings where agency_id = $1) as viewings,
         (select status from public.viewings where id = $2) as v1_status,
         (select count(*)::int from public.agencies where name = 'Sneaky agency') as sneaky,
         (select count(*)::int from public.profiles where agency_id = $1 and role = 'admin') as admins`,
      [agencies.A.id, agencies.A.viewings.v1],
    );
    expect(rows[0]).toEqual({ viewings: 3, v1_status: "scheduled", sneaky: 0, admins: 1 });
  });
});
