"use client";

import { useFormStatus } from "react-dom";
import { resendApplicantLink } from "@/app/(app)/calendar/actions";
import { Button } from "@/components/ui/button";

function SendButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" disabled={pending} className="self-start">
      {pending ? "Sending…" : "Send link again"}
    </Button>
  );
}

/** Emails the applicant a new link; earlier links stop working. */
export function SendLinkForm({ viewingId }: { viewingId: string }) {
  return (
    <form action={resendApplicantLink} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={viewingId} />
      <SendButton />
    </form>
  );
}
