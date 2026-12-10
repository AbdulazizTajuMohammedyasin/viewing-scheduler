import { formatDateKey, formatUkTime, ukDateKey } from "@/lib/time/uk-time";

/** Why the applicant gets the email. */
export type LinkReason = "booked" | "moved" | "resent";

export interface ApplicantEmailInput {
  reason: LinkReason;
  applicantName: string;
  startsAt: string;
  endsAt: string;
  address: string;
  postcode: string;
  agentName: string;
  /** The applicant's link, e.g. http://localhost:3000/v/<token>. */
  link: string;
}

export interface Email {
  subject: string;
  text: string;
  html: string;
}

const INTRO: Record<LinkReason, string> = {
  booked: "Your property viewing is booked.",
  moved: "Your property viewing has been moved to a new time.",
  resent: "Here is a new link for your property viewing.",
};

const SUBJECT: Record<LinkReason, string> = {
  booked: "Viewing booked",
  moved: "Viewing moved",
  resent: "Your viewing link",
};

const ACTION = "Use this link to confirm that you will attend, choose another time or cancel:";
const NOTE =
  "The link works until the viewing starts, for 14 days at most, and only for this viewing. " +
  "Please do not share it. If you get a newer email about this viewing, use the link in that one.";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** The email with the applicant's link, as plain text and HTML. Times are UK time. */
export function applicantEmail(input: ApplicantEmailInput): Email {
  const date = formatDateKey(ukDateKey(input.startsAt), "long");
  const when = `${date}, ${formatUkTime(input.startsAt)}–${formatUkTime(input.endsAt)} (UK time)`;
  const where = `${input.address}, ${input.postcode}`;
  // Applicants see only the agent's first name (as on their page).
  const agent = input.agentName.trim().split(/\s+/)[0];

  const text = [
    `Hello ${input.applicantName},`,
    "",
    INTRO[input.reason],
    "",
    `When: ${when}`,
    `Where: ${where}`,
    `Agent: ${agent}`,
    "",
    ACTION,
    input.link,
    "",
    NOTE,
    "",
  ].join("\n");

  const e = escapeHtml;
  const html = [
    `<p>Hello ${e(input.applicantName)},</p>`,
    `<p>${e(INTRO[input.reason])}</p>`,
    `<p>When: ${e(when)}<br>Where: ${e(where)}<br>Agent: ${e(agent)}</p>`,
    `<p>${e(ACTION)}<br><a href="${e(input.link)}">${e(input.link)}</a></p>`,
    `<p>${e(NOTE)}</p>`,
  ].join("\n");

  return { subject: `${SUBJECT[input.reason]}: ${where}, ${date} ${formatUkTime(input.startsAt)}`, text, html };
}
