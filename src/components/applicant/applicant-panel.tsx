"use client";

import Form from "next/form";
import { useActionState, useState } from "react";
import {
  cancelAttendance,
  confirmAttendance,
  rescheduleAttendance,
  type ApplicantFormState,
} from "@/app/v/[token]/actions";
import { Field, FormError, inputClass } from "@/components/calendar/form-fields";
import { Button } from "@/components/ui/button";
import type { ApplicantViewing } from "@/lib/data/applicant";
import { formatDateKey, formatUkTime, ukDateKey, type DateKey } from "@/lib/time/uk-time";

const big = "h-11 text-base";

/**
 * Everything the applicant can do with their link: see the viewing, confirm,
 * choose another free time, or cancel. Built for phones first; all three
 * actions are plain forms.
 */
export function ApplicantPanel({
  token,
  viewing,
  today,
  date,
  freeTimes,
  done,
}: {
  token: string;
  viewing: ApplicantViewing;
  today: DateKey;
  /** The date the applicant asked for free times on, if any. */
  date: DateKey | null;
  freeTimes: string[] | null;
  /** Confirmation after the last action, if any. */
  done: string | null;
}) {
  const [cancelState, cancelAction, cancelling] = useActionState<ApplicantFormState, FormData>(cancelAttendance, {});
  const when = `${formatDateKey(ukDateKey(viewing.startsAt), "long")}, ${formatUkTime(viewing.startsAt)}–${formatUkTime(viewing.endsAt)}`;
  const where = `${viewing.addressLine}, ${viewing.city}, ${viewing.postcode}`;

  if (cancelState.cancelled) {
    return (
      <section className="flex flex-col gap-3">
        <h1 className="text-3xl tracking-tight">Your viewing has been cancelled</h1>
        <p role="status" className="text-sm">
          The viewing at {where} on {when} (UK time) is cancelled. You can close this page.
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl tracking-tight">Your viewing</h1>
        <p className="text-sm text-muted-foreground">{viewing.agencyName}</p>
      </div>
      {done && (
        <p role="status" className="rounded-md border border-mark bg-mark/40 px-3 py-2 text-sm">
          {done}
        </p>
      )}

      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] rounded-lg border bg-card px-5 text-sm [&>*]:border-t [&>*]:py-2.5 [&>*:nth-child(-n+2)]:border-t-0">
        <dt className="text-muted-foreground">When</dt>
        <dd>
          {when} <span className="text-muted-foreground">(UK time)</span>
        </dd>
        <dt className="text-muted-foreground">Where</dt>
        <dd>{where}</dd>
        <dt className="text-muted-foreground">Agent</dt>
        <dd>{viewing.agentFirstName}</dd>
        <dt className="text-muted-foreground">Attending</dt>
        <dd>{viewing.confirmedAt ? "Confirmed" : "Not confirmed yet"}</dd>
      </dl>

      {!viewing.confirmedAt && <ConfirmForm token={token} />}

      <section aria-labelledby="move-heading" className="flex flex-col gap-3 rounded-lg border bg-card p-5 sm:p-6">
        <h2 id="move-heading" className="text-lg">
          Choose another time
        </h2>
        <Form action={`/v/${token}`} className="flex flex-col gap-3">
          <Field id="move-date" label="Date">
            <input id="move-date" name="date" type="date" required min={today} defaultValue={date ?? ""} className={inputClass} />
          </Field>
          <Button type="submit" variant="outline" size="lg" className={`${big} self-start`}>
            Show free times
          </Button>
        </Form>
        {date && freeTimes && <FreeTimes token={token} date={date} freeTimes={freeTimes} />}
      </section>

      <section aria-label="Cancel" className="rounded-lg border bg-card p-5 sm:p-6">
        <CancelForm token={token} action={cancelAction} pending={cancelling} error={cancelState.error} />
      </section>
    </div>
  );
}

function ConfirmForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<ApplicantFormState, FormData>(confirmAttendance, {});
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="token" value={token} />
      <FormError message={state.error} />
      <Button type="submit" size="lg" className={`${big} self-start`} disabled={pending}>
        {pending ? "Confirming…" : "Confirm I will attend"}
      </Button>
    </form>
  );
}

function FreeTimes({ token, date, freeTimes }: { token: string; date: DateKey; freeTimes: string[] }) {
  const [state, formAction, pending] = useActionState<ApplicantFormState, FormData>(rescheduleAttendance, {});
  const day = formatDateKey(date, "long");

  if (freeTimes.length === 0) {
    return <p className="text-sm">There are no free times on {day}. Please try another day.</p>;
  }
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm text-muted-foreground">Free times on {day} (UK time)</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {freeTimes.map((startsAt) => (
            <label
              key={startsAt}
              className="flex h-11 cursor-pointer items-center justify-center rounded-md border border-input bg-card text-base hover:bg-muted has-[:checked]:border-foreground has-[:checked]:bg-mark has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
            >
              <input type="radio" name="starts_at" value={startsAt} required className="sr-only" />
              {formatUkTime(startsAt)}
            </label>
          ))}
        </div>
      </fieldset>
      <FormError message={state.error} />
      <Button type="submit" size="lg" className={`${big} self-start`} disabled={pending}>
        {pending ? "Moving…" : "Move my viewing"}
      </Button>
    </form>
  );
}

function CancelForm({
  token,
  action,
  pending,
  error,
}: {
  token: string;
  action: (formData: FormData) => void;
  pending: boolean;
  error?: string;
}) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button variant="destructive" size="lg" className={big} onClick={() => setConfirming(true)}>
        Cancel viewing
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-4">
      <input type="hidden" name="token" value={token} />
      <p className="text-sm">Cancel this viewing? This cannot be undone with this link.</p>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" size="lg" className={big} disabled={pending}>
          {pending ? "Cancelling…" : "Yes, cancel viewing"}
        </Button>
        <Button type="button" variant="outline" size="lg" className={big} disabled={pending} onClick={() => setConfirming(false)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}
