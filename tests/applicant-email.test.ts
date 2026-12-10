// The applicant's email: content, UK times, and that names cannot inject HTML.
// A unit test; needs no stack.
import { describe, expect, it } from "vitest";
import { applicantEmail, type ApplicantEmailInput } from "@/lib/mail/applicant-email";

const LINK = "http://localhost:3000/v/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd";

const base: ApplicantEmailInput = {
  reason: "booked",
  applicantName: "Sam Applicant",
  startsAt: "2027-01-12T10:00:00Z", // winter: UK time = UTC
  endsAt: "2027-01-12T10:30:00Z",
  address: "12 Test Street",
  postcode: "E1 1AA",
  agentName: "Tom Fletcher",
  link: LINK,
};

describe("applicant email", () => {
  it("contains the time, place, agent's first name and the link, in text and HTML", () => {
    const email = applicantEmail(base);
    expect(email.text).toContain("Hello Sam Applicant,");
    expect(email.text).toContain("When: Tuesday 12 January 2027, 10:00–10:30 (UK time)");
    expect(email.text).toContain("Where: 12 Test Street, E1 1AA");
    expect(email.text).toContain("Agent: Tom\n");
    expect(email.text).not.toContain("Fletcher");
    expect(email.text).toContain(`\n${LINK}\n`);
    expect(email.text).toContain("until the viewing starts, for 14 days at most");
    expect(email.html).toContain(`<a href="${LINK}">${LINK}</a>`);
    expect(email.html).not.toContain("Fletcher");
  });

  it("shows UK summer time, not UTC", () => {
    const email = applicantEmail({ ...base, startsAt: "2027-06-15T09:00:00Z", endsAt: "2027-06-15T09:30:00Z" });
    expect(email.text).toContain("When: Tuesday 15 June 2027, 10:00–10:30 (UK time)");
  });

  it("has a subject for each reason", () => {
    expect(applicantEmail(base).subject).toBe("Viewing booked: 12 Test Street, E1 1AA, Tuesday 12 January 2027 10:00");
    expect(applicantEmail({ ...base, reason: "moved" }).subject).toMatch(/^Viewing moved: /);
    expect(applicantEmail({ ...base, reason: "resent" }).subject).toMatch(/^Your viewing link: /);
    expect(applicantEmail({ ...base, reason: "moved" }).text).toContain("has been moved to a new time");
  });

  it("escapes names and addresses in the HTML version", () => {
    const email = applicantEmail({
      ...base,
      applicantName: `<script>alert("x")</script> & 'Bob'`,
      address: `<img src=x onerror=alert(1)>`,
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Bob&#39;");
    expect(email.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
