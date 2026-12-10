// Seeds synthetic demo data for two agencies: logins for every role, properties,
// applicants, working hours and viewings in the current and next week.
//
// Runs in the one-shot `seed` service after `migrate`. No npm packages: it uses
// the Supabase API (Auth admin API for the logins, REST API for the rows) with
// the service-role key, which stays inside Docker.
//
// Runs once: if demo viewings already exist it does nothing, so changes made
// while using the demo are kept across restarts. Every id is derived from a
// fixed name, so an interrupted run can simply be repeated.
//
// All people, addresses, emails and phone numbers are made up. Emails use the
// reserved example.com domain; phone numbers use Ofcom's drama range.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Shared password of all demo logins (D-014, listed in the README).
const DEMO_PASSWORD = "viewing-demo-2026";

const SECRETS_FILE = "/run/stack-secrets/stack.env";
const API_URL = process.env.SUPABASE_INTERNAL_URL ?? "http://api-gw:8000";

const AGENCIES = [
  {
    key: "thamesgate",
    name: "Thamesgate Lettings",
    domain: "thamesgate.example.com",
    admin: "Priya Shah",
    agents: ["Tom Fletcher", "Aisha Bello", "Marek Nowak"],
    landlords: ["Helen Carter", "David Okafor"],
    // address, postcode, latitude, longitude (East London)
    properties: [
      ["Flat 3, 12 Wharfside Road", "E14 9TN", 51.5055, -0.0235],
      ["27 Millpond Street", "E3 4QP", 51.529, -0.027],
      ["Flat 8, 4 Quayside Court", "E16 1AG", 51.5075, 0.018],
      ["55 Bowline Terrace", "E15 2LS", 51.541, -0.003],
      ["9 Rope Walk Mews", "E1 8RW", 51.5115, -0.061],
      ["Flat 21, Lockkeeper House, 2 Basin Approach", "E14 6HB", 51.513, -0.012],
      ["140 Canal Side", "E2 9QF", 51.53, -0.055],
      ["6 Saltmarsh Close", "E6 3JN", 51.526, 0.052],
    ],
    applicants: [
      "Ella Morgan", "Kwame Asante", "Sofia Rossi", "Liam O'Brien", "Hana Sato",
      "Ravi Patel", "Chloe Dubois", "Jonas Berg", "Fatima Zahra", "Noah Williams",
    ],
  },
  {
    key: "elmfield",
    name: "Elmfield Estates",
    domain: "elmfield.example.com",
    admin: "Laura Bennett",
    agents: ["James Whitfield", "Nadia Rahman", "Owen Price"],
    landlords: ["Grace Lindqvist", "Samuel Adeyemi"],
    // West London
    properties: [
      ["18 Kestrel Gardens", "W6 9AB", 51.4935, -0.236],
      ["41 Orchard Rise", "W4 2DR", 51.493, -0.259],
      ["Flat 5, 7 Brookfield Mansions", "W5 2NT", 51.513, -0.304],
      ["12 Lantern Walk", "W12 8QP", 51.505, -0.227],
      ["73 Copper Beech Road", "W3 7RA", 51.508, -0.268],
      ["Flat 14, Linden Court", "W14 9JX", 51.495, -0.208],
      ["3 Weavers Yard", "W2 5LP", 51.517, -0.188],
      ["29 Hollybank Avenue", "W13 0HS", 51.514, -0.324],
    ],
    applicants: [
      "Mia Thompson", "Daniel Kim", "Amira Haddad", "Lucas Silva", "Zoe Clarke",
      "Arjun Mehta", "Isla Fraser", "Tomasz Lewandowski", "Leila Karimi", "Ben Adams",
    ],
  },
];

// Working hours per agent (index into `agents`), UK local time, ISO weekday 1 = Monday … 7 = Sunday.
const WORKING_HOURS = [
  [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:30" })),
  [
    ...[1, 2, 3, 4].map((weekday) => ({ weekday, start: "08:30", end: "16:30" })),
    { weekday: 5, start: "08:30", end: "13:00" },
  ],
  // part-time, including weekends (UK clocks change on Sundays, D-017)
  [2, 3, 4, 6, 7].map((weekday) => ({ weekday, start: "10:00", end: weekday >= 6 ? "16:00" : "18:00" })),
];

const VIEWING_MINUTES = 30;
// [week (0 = current), weekday (1 = Monday), UK time, agent, property, applicant, status]
const VIEWINGS = [
  [0, 1, "09:30", 0, 0, 0], [0, 1, "11:00", 0, 1, 1], [0, 1, "10:00", 1, 4, 2], [0, 1, "14:00", 1, 5, 3],
  [0, 2, "10:30", 2, 2, 4], [0, 2, "13:00", 0, 3, 5], [0, 2, "15:00", 2, 6, 6],
  [0, 3, "09:00", 1, 0, 7], [0, 3, "11:30", 0, 7, 8], [0, 3, "16:00", 2, 1, 9, "cancelled"],
  [0, 4, "10:00", 0, 4, 0], [0, 4, "12:00", 2, 5, 2], [0, 4, "14:30", 1, 2, 1],
  [0, 5, "09:30", 1, 6, 3], [0, 5, "14:00", 0, 0, 4],
  [1, 1, "10:00", 0, 2, 5], [1, 1, "13:30", 1, 7, 6], [1, 2, "11:00", 2, 3, 7],
  [1, 3, "15:00", 0, 5, 8], [1, 4, "09:30", 1, 1, 9],
];

// --- helpers ------------------------------------------------------------------

function readSecrets() {
  const values = {};
  for (const line of readFileSync(SECRETS_FILE, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) values[match[1]] = match[2];
  }
  if (!values.SERVICE_ROLE_KEY) throw new Error(`SERVICE_ROLE_KEY missing in ${SECRETS_FILE}`);
  return values;
}

const serviceKey = readSecrets().SERVICE_ROLE_KEY;

/** A fixed UUID for a name, so every run produces the same ids. */
function demoId(name) {
  const hex = createHash("sha1").update(`viewing-scheduler-demo:${name}`).digest("hex");
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function api(method, path, body, headers = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function expectOk(promise, what) {
  const result = await promise;
  if (result.status >= 300) {
    throw new Error(`${what} failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);
  }
  return result.body;
}

/** Insert rows, or update them if a row with the same primary key exists. */
function upsert(table, rows) {
  return expectOk(
    api("POST", `/rest/v1/${table}`, rows, { Prefer: "resolution=merge-duplicates,return=minimal" }),
    `upsert ${table}`,
  );
}

async function ensureLogin(id, email, fullName) {
  const existing = await api("GET", `/auth/v1/admin/users/${id}`);
  if (existing.status === 200) return;
  if (existing.status !== 404) {
    throw new Error(`look up ${email} failed: HTTP ${existing.status}`);
  }
  const created = await expectOk(
    api("POST", "/auth/v1/admin/users", {
      id,
      email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    }),
    `create login ${email}`,
  );
  if (created.id !== id) throw new Error(`Auth did not keep the requested id for ${email}`);
}

// UK local date and time -> UTC instant, correct on both sides of a clock change.
const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

function londonOffsetMs(instantMs) {
  const p = Object.fromEntries(londonParts.formatToParts(new Date(instantMs)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - instantMs;
}

function londonToUtc(dateUtcMidnightMs, time) {
  const [hours, minutes] = time.split(":").map(Number);
  const wallClock = dateUtcMidnightMs + (hours * 60 + minutes) * 60_000;
  let instant = wallClock - londonOffsetMs(wallClock);
  instant = wallClock - londonOffsetMs(instant);
  return instant;
}

/** Monday of the current UK week (next week's Monday on a weekend), as a UTC-midnight date. */
function demoWeekStart(now = Date.now()) {
  const p = Object.fromEntries(londonParts.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  const today = Date.UTC(+p.year, +p.month - 1, +p.day);
  const isoWeekday = ((new Date(today).getUTCDay() + 6) % 7) + 1;
  const offsetDays = isoWeekday >= 6 ? 8 - isoWeekday : 1 - isoWeekday;
  return today + offsetDays * 86_400_000;
}

const minutesOf = (time) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** Fails before writing anything if the demo schedule breaks a booking rule. */
function checkSchedule() {
  const busy = new Map();
  for (const [week, weekday, time, agent, property, , status] of VIEWINGS) {
    const start = minutesOf(time);
    const end = start + VIEWING_MINUTES;
    if (start % 30 !== 0) throw new Error(`Demo viewing at ${time} is not on the 30-minute grid`);
    const hours = WORKING_HOURS[agent].find((h) => h.weekday === weekday);
    if (!hours || start < minutesOf(hours.start) || end > minutesOf(hours.end)) {
      throw new Error(`Demo viewing week ${week} day ${weekday} ${time} is outside agent ${agent}'s hours`);
    }
    if (status === "cancelled") continue;
    for (const key of [`agent${agent}`, `property${property}`]) {
      const slot = `${key}:${week}:${weekday}`;
      for (const [s, e] of busy.get(slot) ?? []) {
        if (start < e && s < end) throw new Error(`Demo viewings overlap (${slot} ${time})`);
      }
      busy.set(slot, [...(busy.get(slot) ?? []), [start, end]]);
    }
  }
}

// --- main ---------------------------------------------------------------------

async function main() {
  checkSchedule();

  const agencyIds = AGENCIES.map((a) => demoId(`agency:${a.key}`));
  const present = await expectOk(
    api("GET", `/rest/v1/viewings?select=id&limit=1&agency_id=in.(${agencyIds.join(",")})`),
    "check for existing demo data",
  );
  if (present.length > 0) {
    console.log("Demo data already present; nothing to do.");
    return;
  }

  const weekStart = demoWeekStart();
  const counts = { logins: 0, properties: 0, applicants: 0, viewings: 0 };
  const rows = { agencies: [], profiles: [], properties: [], agent_working_hours: [], applicants: [], viewings: [] };

  for (const agency of AGENCIES) {
    const agencyId = demoId(`agency:${agency.key}`);
    rows.agencies.push({ id: agencyId, name: agency.name });

    const person = (role, fullName) => {
      const first = fullName.split(" ")[0].toLowerCase();
      const email = role === "admin" ? `admin@${agency.domain}` : `${role}.${first}@${agency.domain}`;
      return { id: demoId(`user:${email}`), email, role, fullName };
    };
    const admin = person("admin", agency.admin);
    const agents = agency.agents.map((name) => person("agent", name));
    const landlords = agency.landlords.map((name) => person("landlord", name));

    for (const p of [admin, ...agents, ...landlords]) {
      await ensureLogin(p.id, p.email, p.fullName);
      rows.profiles.push({ id: p.id, agency_id: agencyId, role: p.role, full_name: p.fullName });
      counts.logins += 1;
    }

    const propertyIds = agency.properties.map(([address, postcode, latitude, longitude], i) => {
      const id = demoId(`property:${agency.key}:${i}`);
      rows.properties.push({
        id,
        agency_id: agencyId,
        // first half of the properties belongs to the first landlord
        landlord_id: landlords[i < agency.properties.length / 2 ? 0 : 1].id,
        address_line: address,
        city: "London",
        postcode,
        latitude,
        longitude,
      });
      return id;
    });
    counts.properties += propertyIds.length;

    agents.forEach((agent, i) => {
      for (const h of WORKING_HOURS[i]) {
        rows.agent_working_hours.push({
          agency_id: agencyId,
          agent_id: agent.id,
          weekday: h.weekday,
          start_time: h.start,
          end_time: h.end,
        });
      }
    });

    const applicantIds = agency.applicants.map((fullName, i) => {
      const id = demoId(`applicant:${agency.key}:${i}`);
      const emailName = fullName.toLowerCase().replace(/[^a-z ]/g, "").replace(/ /g, ".");
      rows.applicants.push({
        id,
        agency_id: agencyId,
        full_name: fullName,
        email: `${emailName}@example.com`,
        phone: `07700 900${String((agency === AGENCIES[0] ? 100 : 200) + i).padStart(3, "0")}`,
      });
      return id;
    });
    counts.applicants += applicantIds.length;

    VIEWINGS.forEach(([week, weekday, time, agent, property, applicant, status], i) => {
      const day = weekStart + (week * 7 + weekday - 1) * 86_400_000;
      const startsAt = londonToUtc(day, time);
      rows.viewings.push({
        id: demoId(`viewing:${agency.key}:${i}`),
        agency_id: agencyId,
        property_id: propertyIds[property],
        agent_id: agents[agent].id,
        applicant_id: applicantIds[applicant],
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(startsAt + VIEWING_MINUTES * 60_000).toISOString(),
        status: status ?? "scheduled",
      });
    });
    counts.viewings += VIEWINGS.length;
  }

  // Parents before children (foreign keys). Viewings last, in one request, so
  // "demo viewings exist" means the seed completed.
  for (const table of ["agencies", "profiles", "properties", "agent_working_hours", "applicants", "viewings"]) {
    await upsert(table, rows[table]);
  }

  const week = new Date(weekStart).toISOString().slice(0, 10);
  console.log(
    `Demo data created: ${AGENCIES.length} agencies, ${counts.logins} logins, ${counts.properties} properties, ` +
      `${counts.applicants} applicants, ${counts.viewings} viewings (weeks starting ${week}).`,
  );
}

main().catch((error) => {
  console.error(`Seeding failed: ${error.message}`);
  process.exit(1);
});
