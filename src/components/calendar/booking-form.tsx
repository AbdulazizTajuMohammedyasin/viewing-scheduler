"use client";

import { useRef } from "react";
import { bookViewing } from "@/app/(app)/calendar/actions";
import { Field, FormError, inputClass, TimeSelect } from "@/components/calendar/form-fields";
import { SuggestTimes } from "@/components/calendar/suggest-times";
import { useKeptForm } from "@/components/calendar/use-kept-form";
import { Button } from "@/components/ui/button";

/**
 * New viewing. The submit button is disabled while the request runs; a second
 * request for the same slot would be refused by the database anyway.
 */
export function BookingForm({
  properties,
  agents,
  ownName,
  initial,
}: {
  properties: { id: string; label: string }[];
  /** Agents to choose from (admins); empty for an agent, who books into their own diary. */
  agents: { id: string; fullName: string }[];
  /** The signed-in agent's name, when they book for themselves. */
  ownName: string | null;
  initial: Record<string, string>;
}) {
  const { state, formAction, pending, onSubmit } = useKeptForm(bookViewing);
  const v = state.values ?? initial;
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} className="flex flex-col gap-4 rounded-lg border bg-card p-5 sm:p-6">
      <Field id="property" label="Property">
        <select id="property" name="property" required defaultValue={v.property ?? ""} className={inputClass}>
          <option value="" disabled>
            Choose a property
          </option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>

      {ownName ? (
        <p className="text-sm">
          <span className="text-muted-foreground">Agent:</span> {ownName} (your diary)
        </p>
      ) : (
        <Field id="agent" label="Agent">
          <select id="agent" name="agent" required defaultValue={v.agent ?? ""} className={inputClass}>
            <option value="" disabled>
              Choose an agent
            </option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.fullName}
              </option>
            ))}
          </select>
        </Field>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field id="date" label="Date">
          <input id="date" name="date" type="date" required defaultValue={v.date} className={inputClass} />
        </Field>
        <Field id="time" label="Start time">
          <TimeSelect id="time" defaultValue={v.time} />
        </Field>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">Viewings last 30 minutes. Times are UK time.</p>
      <SuggestTimes formRef={formRef} showAgent={!ownName} />

      <div className="border-t pt-5">
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-4 text-lg">Applicant</legend>
          <Field id="name" label="Name">
            <input id="name" name="name" required autoComplete="off" defaultValue={v.name} className={inputClass} />
          </Field>
          <Field id="email" label="Email address">
            <input id="email" name="email" type="email" required autoComplete="off" defaultValue={v.email} className={inputClass} />
          </Field>
          <Field id="phone" label="Phone (optional)">
            <input id="phone" name="phone" type="tel" autoComplete="off" defaultValue={v.phone} className={inputClass} />
          </Field>
        </fieldset>
      </div>

      <FormError message={state.error} />
      <Button type="submit" size="lg" className="h-11 self-start px-6 text-base" disabled={pending}>
        {pending ? "Booking…" : "Book viewing"}
      </Button>
    </form>
  );
}
