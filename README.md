# Viewing Scheduler

A web app for letting agencies to book and manage property viewings. Several agencies share one deployment, and each agency only sees its own data.

## Status

Early development. The Next.js project is set up, but none of the features below are implemented yet. This README is updated as each part is finished and tested.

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

At this stage only the Next.js app exists, so it runs directly with Node.js. Once the database and services are added, this section will be replaced by a `docker compose up` setup.

Requirements: Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

The app is then available at http://localhost:3000.
