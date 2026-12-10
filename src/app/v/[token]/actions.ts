"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";

/**
 * The applicant's actions: confirm, move, cancel. There is no login; each
 * action passes the token from the link to a database function, which checks
 * it on every call and can only touch that one viewing. Moving follows the
 * same rules as staff moves (working hours, half-hour grid, no overlaps).
 */

export interface ApplicantFormState {
  error?: string;
  cancelled?: boolean;
}

// Codes the applicant functions raise on purpose; their messages are written for people.
// PT404 bad link, PT409 time taken, P0001 invalid time.
const USER_FACING_CODES = new Set(["PT404", "PT409", "P0001"]);

function messageFor(error: PostgrestError): string {
  if (USER_FACING_CODES.has(error.code)) return error.message;
  console.error("Applicant action failed", error.code, error.message); // never the token
  return "Something went wrong. Please try again.";
}

function tokenFrom(formData: FormData): string {
  return String(formData.get("token") ?? "");
}

function pageAfter(token: string, done: "confirmed" | "moved"): string {
  return `/v/${encodeURIComponent(token)}?done=${done}`;
}

export async function confirmAttendance(_previous: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  const token = tokenFrom(formData);
  const { error } = await createSupabaseAnonClient().rpc("applicant_confirm", { p_token: token });
  if (error) return { error: messageFor(error) };
  redirect(pageAfter(token, "confirmed"));
}

export async function rescheduleAttendance(_previous: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  const token = tokenFrom(formData);
  const startsAt = String(formData.get("starts_at") ?? "");
  if (!startsAt || Number.isNaN(Date.parse(startsAt))) return { error: "Choose one of the free times." };
  const { error } = await createSupabaseAnonClient().rpc("applicant_reschedule", {
    p_token: token,
    p_starts_at: startsAt,
  });
  if (error) return { error: messageFor(error) };
  redirect(pageAfter(token, "moved"));
}

/** After cancelling, the link no longer works, so the page shows the result instead of reloading. */
export async function cancelAttendance(_previous: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  const { error } = await createSupabaseAnonClient().rpc("applicant_cancel", { p_token: tokenFrom(formData) });
  if (error) return { error: messageFor(error) };
  return { cancelled: true };
}
