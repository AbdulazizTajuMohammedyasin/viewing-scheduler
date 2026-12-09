# Viewing Scheduler

A web app for letting agencies to book and manage property viewings. Several agencies share one deployment, and each agency only sees its own data.

## Status

Early development. The Supabase backend runs locally in Docker and the Next.js project is set up, but none of the features below are implemented yet. This README is updated as each part is finished and tested.

## Planned features

- Three roles: agency admin (whole agency), agent (own diary) and landlord (read-only view of their own properties).
- Agency data isolation enforced in the database with Postgres row level security.
- Day and week calendar for creating, moving and cancelling viewings, updating live across open browser windows.
- Suggestions for the best three agent and time options for a property on a given day, taking working hours, the 30 minute viewing length and travel time between properties into account.
- No double bookings, including when several booking requests arrive at the same moment.
- Password-free links for applicants to confirm, reschedule or cancel a viewing. Links expire and only work for that one viewing.
- Audit log of who changed what and when, visible to agency admins.
- One-command local start with `docker compose up`, including demo data for two agencies.

## Tech stack

- Next.js 16 (App Router) with TypeScript
- Tailwind CSS and shadcn/ui
- Supabase: Postgres, Auth and Realtime (not yet integrated)

## Running locally

The backend runs in Docker. The Next.js app currently runs on the host; running it in Docker as well, so that `docker compose up` starts everything, is planned.

Requirements: Docker with Compose v2.20 or newer, and Node.js 20.9 or newer.

```bash
docker compose up -d     # Postgres, Auth, REST API, Realtime and the API gateway
npm install
npm run env:local        # writes .env.local with this clone's keys
npm run dev
```

The app is available at http://localhost:3000 and the Supabase API at http://localhost:8000. Postgres listens on localhost:54322. All ports are bound to localhost only.

On first start, a one-off `secrets` container generates the passwords, JWT secret and API keys for your copy of the project and stores them in a Docker volume. No credentials are committed to the repository, and two clones never share credentials.

`docker compose down` stops the stack and keeps data and credentials. `docker compose down -v` deletes both; the next start generates new credentials, so run `npm run env:local` again afterwards.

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
