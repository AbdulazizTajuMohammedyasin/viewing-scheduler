"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { afterChangeHref, viewingHref } from "@/lib/calendar/calendar";
import type { Suggestion } from "@/lib/calendar/suggestions";
import { suggestViewings } from "@/lib/data/suggestions";
import { sendApplicantLink } from "@/lib/mail/send-applicant-link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseDateKey, parseHalfHour, ukDateKey, ukInstant, ukToday } from "@/lib/time/uk-time";

/**
 * Form actions for booking, moving and cancelling. They only collect the
 * input and call the database functions (book_viewing, reschedule_viewing,
 * cancel_viewing) with the user's own login. Every rule (role, agency,
 * working hours, overlaps, past times) is checked there, inside the
 * database, so these actions cannot bypass them; their messages are shown as
 * they are.
 *
 * After a booking or a move, the applicant is emailed a new link (see
 * sendApplicantLink). If that email fails, the change stays saved and the
 * notice says so.
 */

export interface FormState {
  error?: string;
  /** The submitted values, to fill the form in again after an error. */
  values?: Record<string, string>;
}

// Error codes the booking functions raise on purpose; their messages are written for users.
// PT409 slot taken, PT404 not found, 42501 not allowed, P0001 invalid input.
const USER_FACING_CODES = new Set(["PT409", "PT404", "42501", "P0001"]);

function messageFor(error: PostgrestError): string {
  if (USER_FACING_CODES.has(error.code)) return error.message;
  console.error("Viewing change failed", error.code, error.message);
  return "The change could not be saved. Please try again.";
}

function read(formData: FormData, names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, String(formData.get(name) ?? "").trim()]));
}

export async function bookViewing(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser(["admin", "agent"]);
  const values = read(formData, ["property", "agent", "date", "time", "name", "email", "phone"]);
  // An agent books into their own diary (the database refuses anything else anyway).
  const agentId = user.role === "agent" ? user.id : values.agent;
  const date = parseDateKey(values.date);
  const time = parseHalfHour(values.time);

  if (!values.property) return { error: "Choose a property.", values };
  if (!agentId) return { error: "Choose an agent.", values };
  if (!date || !time) return { error: "Choose a date and a start time.", values };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("book_viewing", {
    p_property_id: values.property,
    p_agent_id: agentId,
    p_starts_at: ukInstant(date, time).toISOString(),
    p_applicant_name: values.name,
    p_applicant_email: values.email,
    p_applicant_phone: values.phone || null,
  });
  if (error) return { error: messageFor(error), values };
  const sent = await sendApplicantLink((data as { id: string }).id, "booked");
  redirect(afterChangeHref(date, sent ? "booked" : "bookedNoEmail", ukToday()));
}

export interface SuggestResult {
  suggestions?: Suggestion[];
  error?: string;
}

const PROPERTY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The booking form's "Suggest times" button: the top three agent and time
 * options for the chosen property and date. The database decides which agents
 * this user may get options for.
 */
export async function suggestTimes(propertyId: string, date: string): Promise<SuggestResult> {
  await requireUser(["admin", "agent"]);
  const day = parseDateKey(date);
  if (!PROPERTY_ID.test(propertyId)) return { error: "Choose a property first." };
  if (!day) return { error: "Choose a date first." };
  const { suggestions, error } = await suggestViewings(propertyId, day);
  if (error) {
    if (USER_FACING_CODES.has(error.code)) return { error: error.message };
    console.error("Suggestions failed", error.code, error.message);
    return { error: "Suggestions could not be loaded. Please try again." };
  }
  return { suggestions };
}

export async function moveViewing(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser(["admin", "agent"]);
  const values = read(formData, ["id", "date", "time", "agent"]);
  const date = parseDateKey(values.date);
  const time = parseHalfHour(values.time);
  if (!date || !time) return { error: "Choose a date and a start time.", values };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reschedule_viewing", {
    p_viewing_id: values.id,
    p_starts_at: ukInstant(date, time).toISOString(),
    // Only admins choose the agent; null keeps the current one.
    p_agent_id: user.role === "admin" && values.agent ? values.agent : null,
  });
  if (error) return { error: messageFor(error), values };
  // The applicant confirmed the old time (if at all); they get a new link for the new one.
  const sent = await sendApplicantLink(values.id, "moved");
  redirect(afterChangeHref(date, sent ? "moved" : "movedNoEmail", ukToday()));
}

export async function cancelViewing(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireUser(["admin", "agent"]);
  const values = read(formData, ["id"]);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("cancel_viewing", { p_viewing_id: values.id });
  if (error) return { error: messageFor(error), values };
  const startsAt = (data as { starts_at: string }).starts_at;
  redirect(afterChangeHref(ukDateKey(startsAt), "cancelled", ukToday()));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Send link again" on a viewing's page: a new link, and earlier ones stop working. */
export async function resendApplicantLink(formData: FormData): Promise<void> {
  await requireUser(["admin", "agent"]);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect("/calendar");
  const sent = await sendApplicantLink(id, "resent");
  redirect(`${viewingHref(id)}?notice=${sent ? "linkSent" : "linkNotSent"}`);
}
