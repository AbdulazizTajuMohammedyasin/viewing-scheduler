import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuditAction = "booked" | "moved" | "cancelled" | "confirmed" | "link_sent";
export type AuditActorType = "staff" | "applicant" | "system";

interface AuditState {
  starts_at: string;
  agent: string | null;
}

export interface AuditEntry {
  id: number;
  occurredAt: string;
  actorType: AuditActorType;
  actorName: string;
  action: AuditAction;
  viewingId: string;
  property: string | null;
  before: AuditState | null;
  after: AuditState | null;
}

interface AuditRow {
  id: number;
  occurred_at: string;
  actor_type: AuditActorType;
  actor_name: string;
  action: AuditAction;
  viewing_id: string;
  details: { property?: string | null; before?: AuditState; after?: AuditState };
}

/**
 * The newest audit entries the logged-in user may read. Row-level security
 * returns only the user's own agency, and only to admins; this function adds
 * no filter of its own.
 */
export async function recentAuditEntries(limit = 200): Promise<AuditEntry[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("audit_log")
    .select("id, occurred_at, actor_type, actor_name, action, viewing_id, details")
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load the audit log: ${error.message}`);
  return (data as AuditRow[]).map((row) => ({
    id: row.id,
    occurredAt: row.occurred_at,
    actorType: row.actor_type,
    actorName: row.actor_name,
    action: row.action,
    viewingId: row.viewing_id,
    property: row.details.property ?? null,
    before: row.details.before ?? null,
    after: row.details.after ?? null,
  }));
}
