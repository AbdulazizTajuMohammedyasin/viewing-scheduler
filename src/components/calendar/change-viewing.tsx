"use client";

import { useActionState, useState } from "react";
import { cancelViewing, moveViewing, type FormState } from "@/app/(app)/calendar/actions";
import { Field, FormError, inputClass, TimeSelect } from "@/components/calendar/form-fields";
import { useKeptForm } from "@/components/calendar/use-kept-form";
import { Button } from "@/components/ui/button";

/** Move a viewing to another time (and, for admins, another agent). */
export function MoveForm({
  viewingId,
  date,
  time,
  agentId,
  agents,
}: {
  viewingId: string;
  date: string;
  time: string;
  agentId: string;
  /** Agents an admin can hand the viewing to; empty for agents. */
  agents: { id: string; fullName: string }[];
}) {
  const { state, formAction, pending, onSubmit } = useKeptForm(moveViewing);
  const v = state.values ?? { date, time, agent: agentId };

  return (
    <form action={formAction} onSubmit={onSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={viewingId} />
      <div className="grid grid-cols-2 gap-3">
        <Field id="move-date" label="New date">
          <input id="move-date" name="date" type="date" required defaultValue={v.date} className={inputClass} />
        </Field>
        <Field id="move-time" label="New start time">
          <TimeSelect id="move-time" defaultValue={v.time} />
        </Field>
      </div>
      {agents.length > 0 && (
        <Field id="move-agent" label="Agent">
          <select id="move-agent" name="agent" defaultValue={v.agent} className={inputClass}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.fullName}
              </option>
            ))}
          </select>
        </Field>
      )}
      <FormError message={state.error} />
      <Button type="submit" variant="outline" size="lg" className="h-11 self-start px-5 text-base" disabled={pending}>
        {pending ? "Moving…" : "Move viewing"}
      </Button>
    </form>
  );
}

/** Cancel with a second, explicit confirmation step. */
export function CancelViewing({ viewingId }: { viewingId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(cancelViewing, {});

  if (!confirming) {
    return (
      <Button variant="destructive" size="lg" className="h-11 text-base" onClick={() => setConfirming(true)}>
        Cancel viewing
      </Button>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-4">
      <input type="hidden" name="id" value={viewingId} />
      <p className="text-sm">Cancel this viewing? Its time becomes free for other bookings.</p>
      <FormError message={state.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" size="lg" className="h-11 text-base" disabled={pending}>
          {pending ? "Cancelling…" : "Yes, cancel viewing"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 text-base"
          disabled={pending}
          onClick={() => setConfirming(false)}
        >
          Keep it
        </Button>
      </div>
    </form>
  );
}
