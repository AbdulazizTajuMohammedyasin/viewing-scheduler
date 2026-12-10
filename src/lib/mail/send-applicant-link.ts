import "server-only";
import nodemailer from "nodemailer";
import { viewingById } from "@/lib/data/viewings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { applicantEmail, type LinkReason } from "./applicant-email";

const FROM = "Viewing Scheduler <no-reply@viewing-scheduler.test>";

function mailSettings(): { host: string; port: number; appUrl: string } {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const appUrl = process.env.APP_PUBLIC_URL;
  if (!host || !Number.isInteger(port) || !appUrl) {
    throw new Error("SMTP_HOST, SMTP_PORT and APP_PUBLIC_URL must be set (see .env.example).");
  }
  return { host, port, appUrl };
}

/**
 * Creates a new link for a viewing and emails it to the applicant. Called by
 * the staff actions after a booking or a move, and by "Send link again".
 *
 * The link is issued by the database (issue_applicant_link) as the logged-in
 * staff member, so the same rules apply: same agency, agents only for their
 * own viewings. The token exists in readable form only here, on its way into
 * the email; it is never logged or stored.
 *
 * Returns false if the email could not be sent. The booking or move itself is
 * already saved and stays saved; the staff member is told and can send the
 * link again.
 */
export async function sendApplicantLink(viewingId: string, reason: LinkReason): Promise<boolean> {
  try {
    const settings = mailSettings();
    const supabase = await createSupabaseServerClient();
    const { data: token, error } = await supabase.rpc("issue_applicant_link", { p_viewing_id: viewingId });
    if (error || typeof token !== "string") {
      throw new Error(`issue_applicant_link failed: ${error?.code ?? "no token"} ${error?.message ?? ""}`);
    }

    const viewing = await viewingById(viewingId);
    if (!viewing?.applicantEmail || !viewing.applicantName) throw new Error("viewing not readable");

    const email = applicantEmail({
      reason,
      applicantName: viewing.applicantName,
      startsAt: viewing.startsAt,
      endsAt: viewing.endsAt,
      address: viewing.propertyAddress,
      postcode: viewing.propertyPostcode,
      agentName: viewing.agentName,
      link: new URL(`/v/${token}`, settings.appUrl).toString(),
    });

    const transport = nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: false,
      // Fail within seconds if the mail server is down, instead of holding up the page.
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
    await transport.sendMail({ from: FROM, to: viewing.applicantEmail, ...email });
    return true;
  } catch (error) {
    console.error(`Applicant link for viewing ${viewingId} not sent:`, error instanceof Error ? error.message : error);
    return false;
  }
}
