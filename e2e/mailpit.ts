import { expect } from "@playwright/test";

// Reads the emails the app sent, from the stack's fake inbox (Mailpit) over its
// HTTP API. Nothing leaves the machine; addresses are @example.com.

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

export interface Mail {
  subject: string;
  text: string;
  /** The applicant link in the email, if any. */
  link: string | null;
}

const searchUrl = (address: string) => `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`;

/** All emails to an address, oldest first. */
export async function mailsTo(address: string): Promise<Mail[]> {
  const response = await fetch(searchUrl(address));
  if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`);
  const { messages } = (await response.json()) as { messages: { ID: string; Created: string }[] };
  const oldestFirst = [...messages].sort((a, b) => a.Created.localeCompare(b.Created));
  return Promise.all(
    oldestFirst.map(async ({ ID }) => {
      const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${ID}`)).json()) as { Subject: string; Text: string };
      return {
        subject: message.Subject,
        text: message.Text,
        link: message.Text.match(/https?:\/\/\S+\/v\/[A-Za-z0-9_-]{43}/)?.[0] ?? null,
      };
    }),
  );
}

/** Waits until exactly `count` emails to the address have arrived, and returns them. */
export async function waitForMails(address: string, count: number): Promise<Mail[]> {
  let mails: Mail[] = [];
  await expect
    .poll(async () => (mails = await mailsTo(address)).length, { timeout: 10_000, message: `emails to ${address}` })
    .toBe(count);
  return mails;
}

/** Removes the emails to an address from the fake inbox. */
export async function deleteMailsTo(address: string): Promise<void> {
  await fetch(searchUrl(address), { method: "DELETE" });
}
