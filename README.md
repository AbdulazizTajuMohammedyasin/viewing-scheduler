# Viewing Scheduler

A web app for letting agencies to book and manage property viewings. Several agencies share one deployment, and each agency only sees its own data.

## Features

- **Three roles:** agency admins manage the whole agency, agents work in their own diary, and landlords get a read-only list of the viewings at their own properties, without applicant names. Visitors who are not signed in see a short home page that leads to the sign-in page.
- **Agency isolation in the database:** every table has Postgres row level security, and every query from the app runs with the user's own login, so the database decides what each user can see. See [Database and security](#database-and-security).
- **Day and week calendar** for booking, moving and cancelling viewings, in UK time, updating live in every open window of the same agency. See [Calendar](#calendar).
- **No double bookings:** Postgres constraints refuse overlapping viewings for an agent or a property, also when 20 requests for one slot arrive at the same moment. See [Bookings](#bookings).
- **Smart suggestions:** the booking form suggests the three best agent and time options for a property on a day, allowing for travel between viewings. See [Smart suggestions](#smart-suggestions).
- **Applicant links:** applicants are emailed a link to confirm, reschedule or cancel without a login. Links are stored only as hashes, expire, and work for one viewing only. See [Applicant links](#applicant-links).
- **Audit log:** admins see who changed which viewing, how and when. Database triggers write it, and nobody can edit it. See [Audit log](#audit-log).
- **One command to start:** `docker compose up` starts the whole stack with demo data for two agencies.
- **Phones:** the pages are laid out for phone-sized screens too, and every browser test also runs on one.

## Tech stack

- Next.js 16 (App Router) with TypeScript
- Tailwind CSS and shadcn/ui
- Supabase: Postgres, Auth and Realtime
- Docker Compose for the whole local stack, including the app

## Architecture

```mermaid
flowchart LR
  staff["Staff browser<br/>admin, agent, landlord"]
  applicant["Applicant browser<br/>link, no login"]
  subgraph compose["docker compose"]
    app["Next.js app :3000<br/>pages and server actions"]
    gw["API gateway :8000<br/>(Envoy)"]
    auth["Auth<br/>(GoTrue)"]
    rest["REST API<br/>(PostgREST)"]
    rt["Realtime"]
    db[("Postgres<br/>row level security,<br/>constraints, functions,<br/>triggers")]
    mail["Mailpit :8025<br/>fake inbox"]
  end
  staff -- "pages, forms" --> app
  applicant -- "/v/token" --> app
  staff -- "live updates<br/>(WebSocket, user's login)" --> gw
  app -- "user's login,<br/>or no login for applicants" --> gw
  gw --> auth
  gw --> rest
  gw --> rt
  auth --> db
  rest -- "queries and functions<br/>run as the user" --> db
  rt -- "changes, checked<br/>against row level security" --> db
  app -- "SMTP: applicant links" --> mail
```

- **The Next.js app** renders the pages on the server and handles the forms with server actions. It calls the Supabase API with the signed-in user's own login, never with an admin key, so every query is subject to row level security. Applicant pages call the API without a login and can only use the five applicant-link functions.
- **The browser** talks to the app for pages and forms. Its only direct connection to the Supabase API is the Realtime WebSocket, authenticated with the user's login. When a change arrives, the page asks the app to render it again, so what is shown always comes from a fresh query.
- **Postgres** holds the rules: row level security for who sees what, exclusion constraints against double bookings, functions for every change (booking, moving, cancelling, applicant links, suggestions) and triggers for the audit log.
- **One-off containers** run before the app starts: `secrets` generates this copy's passwords and keys, `migrate` applies `supabase/migrations/`, and `seed` creates the demo data.

## Running locally

Requirements: Docker with Compose v2.20 or newer. Ports 1025, 3000, 8000, 8025 and 54322 must be free.

```bash
docker compose up
```

This starts everything: Postgres, Auth, the REST API, Realtime, the API gateway, a fake inbox for email (Mailpit) and the Next.js app. On the first run it also builds the app image, applies the database migrations and creates the demo data, which takes a few minutes. Add `-d` to run it in the background.

The app is available at http://localhost:3000 and the Supabase API at http://localhost:8000. Postgres listens on localhost:54322. Every email the app sends (the applicant links) is caught by Mailpit and can be read at http://localhost:8025; nothing leaves the machine. All ports are bound to localhost only.

On first start, a one-off `secrets` container generates the passwords, JWT secret and API keys for your copy of the project and stores them in a Docker volume. No credentials are committed to the repository, and copies on different machines never share credentials. The Compose project name is fixed (`viewing-scheduler`), so a second copy on the same machine would join the first one's stack and use its data and credentials; to run two copies side by side, start the second with its own name, for example `docker compose -p viewing-scheduler-2 up`, after stopping the first (both use the same ports).

The app container receives only the public anon key from these secrets, when it starts. The browser gets the anon key and the API address from the server with each page, so they are not built into the app image and the same image works with every clone's keys. The service-role key never reaches the app container or the browser.

`docker compose down` stops the stack and keeps data and credentials. `docker compose down -v` deletes both; the next start generates new credentials and fresh demo data.

### Developing on the host

For hot reload, run the backend in Docker and Next.js on the host. This needs Node.js 22.12 or newer.

```bash
docker compose up -d
docker compose stop app  # frees port 3000
npm install
npm run env:local        # writes .env.local with this clone's keys
npm run dev
```

Run `npm run env:local` again after `docker compose down -v`, because the keys change. Stop `npm run dev` before starting the app container again (`docker compose up -d`). If another process holds port 3000 when the container starts, Docker may start it without the port mapping, and http://localhost:3000 then does not reach it.

### Supabase Studio (optional)

Studio is not started by default. To start it:

```bash
docker compose --profile studio up -d
```

Then open http://localhost:8000 and sign in with `STUDIO_USERNAME` and `STUDIO_PASSWORD` from `.env.local`. Studio has full admin access to the database and bypasses row level security.

To stop it, include the profile:

```bash
docker compose --profile studio down
```

A plain `docker compose down` only stops the default services and leaves Studio running.

## Demo data and accounts

On first start a one-off `seed` container creates synthetic demo data for two agencies, Thamesgate Lettings (East London) and Elmfield Estates (West London). Each has an admin, three agents with different working hours (one part-time agent also works weekends), two landlords with four properties each, ten applicants and twenty viewings spread over the current and the next week (one of them cancelled). On a weekend, the weeks start from the next Monday. All names, addresses, email addresses and phone numbers are made up.

The seed runs only once: if demo viewings already exist it does nothing, so changes made while trying the app survive restarts. To start again from fresh demo data, run `docker compose down -v` and `docker compose up -d`.

All demo accounts use the password `viewing-demo-2026`. These accounts exist only in your local stack.

| Role | Thamesgate Lettings | Elmfield Estates |
|---|---|---|
| Admin | `admin@thamesgate.example.com` | `admin@elmfield.example.com` |
| Agent | `agent.tom@thamesgate.example.com` | `agent.james@elmfield.example.com` |
| Agent | `agent.aisha@thamesgate.example.com` | `agent.nadia@elmfield.example.com` |
| Agent | `agent.marek@thamesgate.example.com` (part-time, works weekends) | `agent.owen@elmfield.example.com` (part-time, works weekends) |
| Landlord | `landlord.helen@thamesgate.example.com` | `landlord.grace@elmfield.example.com` |
| Landlord | `landlord.david@thamesgate.example.com` | `landlord.samuel@elmfield.example.com` |

Sign in at http://localhost:3000. Every page except the sign-in page needs a login, and the server checks the role on each request:

- Agency admins see a calendar of every viewing in their agency and can narrow it to one agent; agents see a calendar of their own viewings (`/calendar`).
- Landlords see the upcoming viewings at their own properties, without applicant names (`/viewings`).
- Agency admins also see the audit log (`/audit`): who changed which viewing, how and when.
- Opening the other role's page sends the user back to their own page.
- Signing out ends the session in that browser only; the user's sessions on other devices stay signed in.

The pages only show what the database returns for that login: they do not filter by agency themselves, row level security does.

### Calendar

- **Views:** a day view and a Monday-to-Sunday week view. Phones open on the day and larger screens on the week. On a phone the week is shown as a list of days, because seven columns do not fit.
- **Times:** all times are UK time, whatever the time zone of the server or the viewer's device. Each viewing is placed by its UK date and start time.
- **Clock changes:** in the weeks the clocks change, a note says so. Day and week boundaries are computed from UK midnight, so the spring day is 23 hours long and the autumn day 25.
- **Links:** the view, date and agent filter are part of the URL (`/calendar?view=week&date=2027-03-24`), so every view can be linked to and reloaded.
- **Agent filter:** it only narrows what the database already allows. An agent id from another agency is ignored.

### Booking, moving and cancelling

- **Booking:** "New viewing", or the + next to a future half hour, opens a form filled in with that date and time. Admins choose the agent. Agents always book into their own diary, and the form shows no agent choice.
- **Moving and cancelling:** clicking a viewing opens its page with the applicant's contact details, a form to move it (admins can also hand it to another agent), and a cancel button that asks for confirmation. Cancelled and past viewings cannot be changed.
- **Where the rules live:** the forms call the database functions described under [Bookings](#bookings) with the user's own login, so the rules are checked there and cannot be bypassed by sending the form another way. When a change is refused, the form shows the database's reason (for example "This agent already has a viewing at that time." or "Tom Fletcher works 09:00 to 17:30 (UK time) on Tuesdays.") and keeps what was entered.
- **Double clicks:** the submit button is disabled while a request is running, and a second identical request would be refused by the database anyway.
- **Who can open what:** an agent who opens another agent's viewing, or an id from another agency, gets a "not found" page. Landlords cannot open the forms.

## Database and security

Agencies share one Postgres database. Isolation between them is enforced by the database itself, so it also holds for requests that bypass the app and call the Supabase API directly.

Tables: `agencies`, `profiles` (one per login, with the user's agency and role), `properties`, `agent_working_hours`, `applicants`, `viewings` and `audit_log`. Times are stored in UTC; working hours are UK local times.

How isolation works:

- **Every table has an `agency_id`, and references between tables include it.** A viewing references `(agency_id, property_id)` rather than just `property_id`, so a viewing that combines one agency's property with another agency's agent or applicant cannot be stored. References that need a particular role (a viewing's agent, a property's landlord) also include the role, so a landlord cannot be stored as a viewing's agent.
- **Table privileges.** Requests without a login get no access to any table. Logged-in users may only read tables; there is no direct insert, update or delete through the API. Viewings are booked, moved and cancelled through database functions that check the rules themselves (see [Bookings](#bookings)).
- **Row level security on every table.** Policies look up the logged-in user's agency and role and return only the rows that user may see:

  | | Admin | Agent | Landlord |
  |---|---|---|---|
  | Agency, people | own agency | own agency | own profile and the agency's staff |
  | Properties | all in agency | all in agency | own properties |
  | Working hours, applicants | all in agency | all in agency | none |
  | Viewings | all in agency | own viewings | viewings of own properties |

  A row the user may not see behaves as if it does not exist: asking for another agency's record by its id returns nothing. A login without a profile sees nothing.
- **Live updates follow the same rules.** The calendar and the landlord's list listen for new and changed viewings through Supabase Realtime, signed in with the user's own login. Before Realtime sends a change, it checks the row against that user's row level security policies, so a browser only hears about viewings it may read: another agency's changes never reach it. On a change, the page is loaded again from the server; the change itself is only the signal. In the calendar, a viewing that was booked, moved or cancelled by someone else since the page was last loaded briefly gets a highlighter background that fades out (without the fade when the system asks for reduced motion); opening a page or moving to other dates marks nothing. The "Live" label next to the page title shows the connection; after a dropped connection comes back, the page reloads its data once to catch up.

Migrations live in `supabase/migrations` and are applied in order by a one-off `migrate` container on every `docker compose up`. A file that is already applied is skipped, and only one migration run can work at a time (Postgres advisory lock). To apply new migrations to a running stack: `npm run db:migrate`.

## Audit log

Every change to a viewing is written to `audit_log` by database triggers, in the same transaction as the change: booked, moved (with the time and agent before and after), cancelled, attendance confirmed, and applicant link sent. A change cannot be saved without its entry, however the database functions were called.

- **Who:** the logged-in staff member by name; the applicant by name for changes made through their link (requests without a login can only change anything through the applicant-link functions); "System" for changes made directly in the database by its owner.
- **What and when:** the time of the change, and a snapshot of the viewing (property, time, agent), so an entry stays readable after the viewing changes again.
- **Who can read it:** agency admins, only their own agency's entries (row level security). Agents and landlords get no entries, and the `/audit` page sends them back to their own page. Requests without a login are refused.
- **Nobody can change it:** the API allows reading only. A trigger refuses updates, deletes and `TRUNCATE` for every role, the database owner included. The one exception is deleting a whole agency, which deletes its entries with it.

The `/audit` page lists the 200 most recent entries, newest first, in UK time, each linking to its viewing.

## Bookings

Viewings are created and changed only through three database functions, called through the Supabase API (`/rest/v1/rpc/...`): `book_viewing`, `reschedule_viewing` and `cancel_viewing`.

- **No double bookings.** Two exclusion constraints on the `viewings` table forbid overlapping scheduled viewings for the same agent and for the same property. Postgres checks them as part of each insert or update, so there is no gap between checking and writing that two simultaneous requests could slip through. Cancelled viewings do not block the slot.
- **Competing bookings queue.** Before writing, a booking takes a short transaction lock for its agent and then its property. Simultaneous bookings for the same agent or property therefore run one after another, and every loser gets an immediate 409. Without this, losers could end up waiting for each other (a deadlock that Postgres only resolves after a second) and some requests timed out instead of getting a clear answer; the constraints still prevented any double booking.
- Every viewing lasts 30 minutes and starts on the hour or half hour (also enforced by table constraints).
- A viewing must be in the future and fit entirely inside the agent's working hours for that day, in UK time. Working hours can be set for any day of the week.
- Admins book and move viewings for any agent of their agency and can hand a viewing to another agent. Agents only work in their own diary. Landlords cannot change viewings.
- The agency is taken from the logged-in user, never from the request. An id belonging to another agency gets the same answer as an id that does not exist.
- The applicant is looked up by email within the agency, or created.

Errors come back with a clear message and HTTP status: 409 when the slot is taken ("This agent already has a viewing at that time."), 400 for invalid requests (for example "Tom Fletcher works 09:00 to 17:30 (UK time) on Mondays."), 403 for a role that may not do this, 404 for an unknown id.

## Smart suggestions

The booking form has a "Suggest times" button. It takes the property and date already chosen in the form and asks the database function `suggest_viewings` for the three best options, each an agent and a start time. Picking one fills in the agent and start time; what was already typed (the applicant's details) stays. Admins get options for every agent of their agency, agents only for their own diary, and landlords cannot ask. A property of another agency gets the same "not found" answer as an unknown one.

An option is offered only if:

- it lies inside the agent's working hours that day, in UK time, lasts 30 minutes, starts on the hour or half hour and is in the future;
- neither the agent nor the property has a scheduled viewing at that time;
- the agent can get there from their previous viewing that day, and from there on to their next one, in time. The first viewing of an agent's day needs no travel time before it, because the app does not know where an agent starts the day.

**Travel time** is estimated from the straight-line distance between the two properties (from their coordinates), at 15 km/h, plus 10 minutes for parking and finding the door, rounded up to whole minutes. Two viewings at the same property need no travel time. Between the demo properties of one agency this gives 15 to 48 minutes.

**Ranking:** the option that adds the least travel to the agent's day comes first: travel from the previous viewing plus travel to the next, minus the travel the agent would have had between those two anyway. Ties go to the earlier time, then to the agent's name. The option list shows the travel on each side for every option.

Suggestions are advice only. Booking a suggested time goes through `book_viewing` like any other booking, and the database checks it again, so an option that someone else books in the meantime is refused with the usual message.

## Applicant links

Applicants have no login. They get a link that lets them see their viewing and confirm, reschedule or cancel it.

In the app:

- **Email.** When staff book or move a viewing, the applicant is emailed a new link (`http://localhost:3000/v/<token>`) with the time, address and agent's first name. Locally the email lands in Mailpit (http://localhost:8025). If the email cannot be sent, the booking or move is still saved and the calendar says that the email failed.
- **Send link again.** A viewing's page shows whether the applicant has confirmed, and has a "Send link again" button. A new link makes the earlier ones stop working.
- **The applicant's page** (`/v/<token>`) needs no login and works on a phone. It shows the viewing and lets the applicant confirm, pick another time from a list of free times on a chosen date, or cancel. Changes appear in staff calendars straight away through the live updates. Any bad link shows the same page, "This link is not valid or has expired.", with HTTP status 404.
- **The link in the URL.** Applicant pages are sent with `Referrer-Policy: no-referrer`, so the browser does not pass the URL (and the token) to other sites, and `X-Robots-Tag: noindex`. The server never logs tokens.

In the database:

- **Issuing.** Staff call `issue_applicant_link(viewing_id)`: admins for any upcoming viewing of their agency, agents only for their own. It returns a token of 32 random bytes (43 URL-safe characters) once. Issuing a new link for a viewing makes the older ones stop working.
- **Storage.** Only the SHA-256 hash of the token is stored, in a table in the `app_private` schema, which the API does not expose. No API role has any privilege on it, and row level security is on as a second layer. A copy of the database is not enough to build a working link.
- **What a link can do.** Five functions take the token and nothing else: `applicant_viewing` (time, address, agency, the agent's first name and whether the applicant confirmed), `applicant_confirm`, `applicant_cancel`, `applicant_reschedule(token, starts_at)` and `applicant_free_times(token, date)`. They find the one viewing the token belongs to; there is no viewing, agency or applicant id they could be pointed at. These are the only functions a request without a login may call.
- **Validity.** A link works until the viewing starts and for at most 14 days after it was issued. It stops working when it is replaced by a newer link or the viewing is cancelled. A viewing moved to another time keeps its link.
- **Failing safely.** Every bad link (random, edited, shortened, replaced, expired, cancelled, already started) gets the same 404 answer, "This link is not valid or has expired.", from every function, and changes nothing.
- **Rescheduling** uses the same checks as staff moves: working hours, the half-hour grid, the booking queue and the no-overlap constraints. The agent and property stay the same. `applicant_free_times` lists the start times on a date that are in the future, inside the agent's working hours and free for both the agent and the property. Choosing a new time counts as confirming it.
- **Confirmation** is stored as `applicant_confirmed_at` on the viewing. When staff move a viewing to another time, the confirmation is cleared, because the applicant confirmed the old time.

## Running tests

The tests run against the local stack, not mocks, because the rules they check live in the database.

```bash
docker compose up -d
npm install
npm run env:local
npm test
```

The tests need Node.js 22.12 or newer on the host.

`tests/booking.test.ts` checks the booking rules above through the API for each role: conflicts, working hours, the half-hour grid, past times, other agencies' ids, cancelling and moving. It also checks that the overlap and 30-minute rules hold for rows inserted directly with SQL, bypassing the functions.

`tests/concurrency.test.ts` is the "20 requests at one slot" test. It fires 20 booking requests at the same moment through the API, each from its own login session, in three variations: 20 identical requests (same agent, property and time), one agent at 20 different properties, and one property with 20 different agents. Each variation runs 5 rounds, and every round must end with exactly one success, 19 conflicts (HTTP 409) and exactly one viewing in the database. Another test opens 20 database transactions that book the same slot, checks that 19 of them wait for the first one, and that all 19 fail with a conflict as soon as it commits.

`tests/clock-change.test.ts` books viewings on the Saturday and Sunday around both UK clock changes of the coming year. It checks that the same UK time is stored as the right UTC instant on each side of the change and reads back as the same UK time, that working hours are checked in UK time (for example 16:30 UTC on the March Sunday is 17:30 UK time and is refused for an agent working until 17:30), and that a request asking the API for a different session time zone books exactly the same slot.

`tests/isolation.test.ts` creates two throwaway agencies with a user for every role, signs in as each user through the Supabase API and checks that:

- every response contains only the user's own agency's rows, and asking for the other agency's rows by id or by `agency_id` returns nothing;
- the role rules in the table above hold;
- inserts, updates and deletes through the API are refused for every role, including attempts to change one's own role or agency;
- requests without a login are refused for every table, and may call no function except the five applicant-link functions;
- every table in the `public` schema has row level security enabled, so a new table without policies fails the test.

Each test file creates its own throwaway data and removes it when it finishes; the demo data is not touched.

`tests/uk-time.test.ts` and `tests/calendar.test.ts` are unit tests of the calendar's time logic and need no stack. They check:

- that UK days start at the right UTC instant in winter and summer;
- that the clock-change days are 23 and 25 hours long, and their weeks 167 and 169 hours;
- that a viewing is placed on its UK date and time on both sides of a change (a late-evening summer viewing stays on its UK date);
- that weeks start on Monday;
- that only real dates are accepted from the URL;
- that agent ids from outside the admin's agency are ignored.

They give the same results when run with the computer set to another time zone, for example `TZ=America/New_York`.

`tests/live-changes.test.ts` checks which viewings the calendar marks after a live refresh: none on the first load or when nothing changed; new, moved, reassigned and cancelled ones otherwise.

`tests/realtime.test.ts` checks who hears about live changes. It creates two throwaway agencies and lets eight listeners subscribe to every change of `viewings`:

- the admin, both agents and the landlord of agency A;
- the admin, an agent and the landlord of agency B;
- a client with only the public key and no login.

It then books and cancels a viewing in agency A and checks that:

- agency A's admin, the viewing's agent and the property's landlord receive both changes with the row;
- A's other agent and everyone in agency B receive nothing at all;
- the client without a login receives only an empty "401 Unauthorized" notice, with no row data.

A second test pins down what a delete event contains (see [Known limitations](#known-limitations)).

`tests/applicant-link.test.ts` checks the applicant links described above through the API, calling the applicant functions without a login as an applicant would:

- only the token's SHA-256 hash is stored, and the link table cannot be read through the API, with or without a login;
- only staff of the viewing's agency can issue a link, and agents only for their own viewings;
- random, edited, shortened, lengthened, empty and malformed tokens, replaced links, expired links, and links to cancelled or started viewings all get the same 404 answer from all five functions, and change nothing;
- a link changes only its own viewing;
- confirming, cancelling and rescheduling work, rescheduling follows the booking rules, and a staff move clears the confirmation;
- the free times leave out the agent's other viewings, the property's other viewings, the viewing's own time and the agent's days off;
- an applicant action that is waiting for the viewing while staff replace its link is refused once the replacement is saved (the test holds the staff transaction open until the applicant's call is waiting);
- a bad token is refused even when there are no viewings at all and Postgres is not allowed to use indexes, so the check does not depend on how the query is run.

`tests/audit-log.test.ts` checks the audit log through the API:

- staff bookings, moves and cancellations are logged under the admin's or agent's name, with the before and after time and agent;
- a link sent by an agent is logged under the agent, and the applicant's confirm, reschedule and cancel under the applicant's name;
- refused changes and updates that change nothing write no entry, and changes made directly in SQL are logged as "System";
- admins read only their own agency's entries; agents and landlords read none; requests without a login are refused;
- inserts, updates and deletes through the API are refused, also for admins, and the database owner cannot update, delete or truncate entries either.

`tests/suggestions.test.ts` checks `suggest_viewings` through the API, with property coordinates set so that the travel times are known (15, 31 and 35 minutes):

- the travel time between two properties, and 0 for the same property;
- options lie inside the agent's working hours, the last one ending when the working day ends, and there are none on a day nobody works or on a past date;
- on the spring and autumn clock-change Sundays, 09:00 UK time is offered as 08:00 and 09:00 UTC;
- times when the agent or the property is busy are left out, and cancelled viewings do not block;
- a time too soon after a viewing at a property further away, or too close before the next one, is left out, and a further property needs a longer gap;
- for a time between two viewings, only the detour counts as extra travel;
- an option with less extra travel ranks above an earlier one;
- agents get options only for themselves, landlords and requests without a login are refused, and another agency's property is "not found".

`tests/calendar.test.ts` also checks the text that describes each option's travel.

`tests/applicant-email.test.ts` is a unit test of the applicant's email: it contains the UK time (also in summer time), the address, only the agent's first name and the link, and names or addresses cannot inject HTML into it.

### Browser tests

The browser tests use Playwright and drive the running app at http://localhost:3000 with the demo accounts. Each test runs twice, in a desktop browser and on a phone-sized screen (Pixel 7). The booking tests also connect to the database to count and remove their own viewings, so they need `.env.local` like the tests above.

```bash
npx playwright install chromium   # once
npm run env:local                 # if not done yet
npm run test:e2e
```

`e2e/auth.spec.ts` checks that:

- visitors who are not signed in see a home page at `/` that leads to the sign-in page, and any other page sends them to sign in;
- a wrong password shows a clear message;
- each role lands on its own page;
- an agent sees only their own viewings;
- a landlord sees no applicant names;
- opening the other role's page redirects;
- signing out ends the session;
- signing out in one browser leaves the same user signed in on another.

`e2e/calendar.spec.ts` checks that:

- phones open on the day view and larger screens on the week view;
- the previous, next and today buttons and the day/week switch go to the right dates;
- the clock-change week shows its note;
- an admin sees several agents and can narrow the calendar to one;
- each viewing sits in the row of its start time, and the seven day views together show exactly the viewings of the week.

`e2e/booking.spec.ts` books, moves and cancels viewings through the forms and checks that:

- a booking from a free slot appears in that slot of the calendar;
- double-clicking "Book viewing" creates exactly one viewing (counted in the database);
- a taken slot and a time outside the agent's hours show the database's message, and the form keeps every field, including the chosen property and agent;
- a moved viewing appears at its new time, and a cancelled one can no longer be moved;
- an agent books into their own diary and gets "not found" for another agent's viewing;
- a landlord cannot open the booking form or a viewing's page.

It books on a day six weeks ahead (one day for the desktop run and another for the phone run, so the two never compete) and deletes its own viewings before each test and at the end, so the demo data stays as it was.

`e2e/live.spec.ts` opens three windows. It checks that:

- an agent's booking and cancellation appear in the agency admin's open calendar without a reload, and the new viewing is marked as just changed there but not in the agent's own window;
- an admin of the other agency, watching the same day, receives no change message over the WebSocket at all;
- a click on "Next week" still takes effect while changes keep arriving every 300 ms and the page loads slowly (3 s). Before this was fixed, a live refresh replaced the navigation that was loading, and the click was lost.

`e2e/audit.spec.ts` checks that an admin who books and cancels a viewing sees "Booked", "Sent applicant link" and "Cancelled" for it on `/audit`, newest first, and that agents and landlords cannot open the page.

`e2e/suggestions.spec.ts` checks that an admin who asks for suggestions gets three options, that picking one fills in the agent and start time and keeps the applicant's name already typed, and that the booking is saved with exactly the picked agent and time (checked in the database). For an agent, the options show no agent name, and they disappear when the date is changed.

`e2e/applicant.spec.ts` follows the applicant's side, reading the emails from Mailpit's API. It checks that:

- booking a viewing emails the applicant a link, and the link opens the viewing without a login, with `Referrer-Policy: no-referrer`;
- the applicant can confirm, then move the viewing to another free time (its current time is not offered), then cancel it;
- the admin's open calendar shows the move and the cancellation without a reload;
- after cancelling, the same link shows "This link is not valid or has expired." with status 404;
- "Send link again" emails a new link, after which the old link, an edited copy of the new link and a made-up token all get the same 404 page, while the new link works.

The calendar, booking, auth and applicant files also check that the pages do not scroll sideways on either screen size.

## Design decisions and assumptions

### Decisions

- **The database is the security boundary.** Agency isolation and role rules are row level security policies and checks inside database functions. The pages and server actions only collect input and show results; sending a request another way, for example straight to the API with a user's token, meets the same rules. The service-role key, which bypasses row level security, is never given to the app.
- **Invariants are constraints, not checks in application code.** Overlaps are refused by exclusion constraints, which Postgres checks atomically as part of the write. A "check, then insert" in the app would let two simultaneous requests both pass the check.
- **Competing bookings queue.** A short transaction lock per agent and property makes simultaneous bookings for one slot run one after another, so the losers get an immediate 409 instead of waiting for each other.
- **Changes go through database functions.** `book_viewing`, `reschedule_viewing`, `cancel_viewing` and the applicant functions are the only way to write viewings. The API grants no direct inserts, updates or deletes.
- **The audit log is written by triggers,** in the same transaction as the change, so no caller can make a change without its entry, and nothing can edit or delete entries.
- **Suggestions are computed in SQL,** next to the working-hours check used by bookings, so there is one copy of that rule. They are advice: the booking is checked again.
- **Applicant links are random tokens stored only as hashes,** scoped to one viewing, with a fixed expiry. A new link replaces the old one, and every kind of bad link gets the same answer, so a failure tells an attacker nothing.
- **Times are stored in UTC and handled in UK time.** Working hours, day and week boundaries and every displayed time use `Europe/London`, whatever the time zone of the server or the device. The clock-change days are tested.
- **Self-hosted Supabase in Docker Compose,** so the whole system, including email, starts with one command, works offline and keeps no data outside the machine. Each copy generates its own credentials on first start.
- **Pages instead of dialogs** for booking and changing viewings: they work on phones, can be linked to and reloaded, and need no dialog library.

### Assumptions

- A viewing lasts 30 minutes and starts on the hour or half hour, UK time.
- An agent has at most one block of working hours per day of the week; there are no holidays or one-off changes.
- A property can have only one viewing at a time, even with different agents.
- An applicant is identified by email address within an agency and has no account. Two agencies can have the same applicant without sharing anything.
- Cancelled viewings are kept with the status "cancelled" and no longer block their slot; nothing is deleted.
- An applicant can move a viewing only to another free time with the same agent at the same property.
- Travel time between two properties is estimated from the straight-line distance at 15 km/h plus 10 minutes. An agent's first viewing of the day needs no travel time before it, because the app does not know where the agent starts the day.

## What broke and why

The problems found while building the app, why they happened and how they were fixed, are described in [WHAT_BROKE.md](WHAT_BROKE.md).

## Known limitations

- **Live updates without a login:** a client that has only the public key (which every page contains) and no login can subscribe to changes of `viewings`. For each change it receives an empty "401 Unauthorized" notice: no ids, agency, times or names, only the fact that some viewing somewhere changed. Signed-in users of other agencies do not receive even that.
- **Deleted viewings:** Realtime cannot check a deleted row against row level security, so a delete is sent to every signed-in subscriber that listens for deletes, carrying only the viewing's id. The app never deletes viewings (cancelling is an update, and no role may delete through the API), and its pages do not listen for deletes. Deletes only happen through SQL run by the database owner, for example when removing a whole agency.
- **Applicant links show busy times:** someone holding a valid link can ask for the free times on any date, and a refused reschedule says whether the agent or the property is busy. Together these show when that viewing's agent and property are busy, for as long as the link works. They show times only, not names, addresses or other applicants.
- **No rate limit on applicant links:** the applicant functions can be called without a login and are not rate limited. Tokens are 32 random bytes, so trying tokens until one works is not feasible, and each call is a single indexed lookup. The two read functions (`applicant_viewing`, `applicant_free_times`) also accept GET requests, which would put the token in the URL and so in the API gateway's access log; callers should use POST, the Supabase client's default.
- **Audit log and the database owner:** the database owner (`postgres`) cannot change entries while the protecting trigger is in place, but as the owner it could remove the trigger. The log protects against every API role, not against someone with full control of the database server.
- **Test runs leave audit entries:** the browser tests book and cancel viewings in the demo agency and remove those viewings afterwards, but their audit entries stay, because nothing can delete them. `docker compose down -v` followed by `docker compose up` starts again with a fresh log.
- **Travel time is an estimate:** it uses straight-line distance and a fixed speed, not roads, traffic or public transport. It is only used for suggestions: a booking made by hand is not checked for travel time, so staff can still book a tighter slot on purpose.
- **Suggestions on a quiet day:** when agents have no viewings that day, every free time adds no travel, so the earliest times win, and the three options can be the same agent at consecutive times.
- **Applicant emails:** the applicant is emailed when a viewing is booked or moved, but not when staff cancel it. Staff are not emailed about the applicant's changes; they see them in the calendar. The email is sent while the booking request waits; if the mail server is down, the request takes about 5 seconds longer before it reports that the email failed.
