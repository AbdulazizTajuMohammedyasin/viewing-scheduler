import type pg from "pg";
import { dbPool } from "../tests/helpers/stack";

// Browser tests that book real viewings in the demo agency give their
// applicants addresses starting with a test-specific prefix, and remove those
// viewings and applicants again with this. Needs .env.local (npm run env:local).

export { dbPool };

export async function removeTestBookings(db: pg.Pool, prefix: string): Promise<void> {
  await db.query(
    `delete from public.viewings where applicant_id in
       (select id from public.applicants where email like $1)`,
    [`${prefix}%`],
  );
  await db.query("delete from public.applicants where email like $1", [`${prefix}%`]);
}
