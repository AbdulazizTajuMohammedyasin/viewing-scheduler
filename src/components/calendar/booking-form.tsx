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
    // Wide screens: the form on the left, suggestions beside it. Phones: one column,
    // with the suggestions right after the date and time they depend on.
    <form
      ref={formRef}
      action={formAction}
      onSubmit={onSubmit}
      className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <section aria-labelledby="when-heading" className="rise rounded-xl border bg-card shadow-soft lg:col-start-1 lg:row-start-1">
        <div className="border-b px-5 py-4 sm:px-6">
          <h2 id="when-heading" className="text-lg">When and where</h2>
          <p className="text-sm text-muted-foreground">Viewings last 30 minutes. Times are UK time.</p>
        </div>
        <div className="flex flex-col gap-4 p-5 sm:p-6">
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
        </div>
      </section>

      <aside
        className="rise rounded-xl border bg-card p-5 shadow-soft sm:p-6 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <SuggestTimes formRef={formRef} showAgent={!ownName} />
      </aside>

      <section
        aria-labelledby="applicant-heading"
        className="rise rounded-xl border bg-card shadow-soft lg:col-start-1 lg:row-start-2"
        style={{ "--i": 2 } as React.CSSProperties}
      >
        <div className="border-b px-5 py-4 sm:px-6">
          <h2 id="applicant-heading" className="text-lg">Applicant</h2>
          <p className="text-sm text-muted-foreground">They get an email with a link to confirm, move or cancel.</p>
        </div>
        <fieldset className="flex flex-col gap-4 p-5 sm:p-6">
          <legend className="sr-only">Applicant</legend>
          <Field id="name" label="Name">
            <input id="name" name="name" required autoComplete="off" defaultValue={v.name} className={inputClass} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
            <Field id="email" label="Email address">
              <input id="email" name="email" type="email" required autoComplete="off" defaultValue={v.email} className={inputClass} />
            </Field>
            <Field id="phone" label="Phone (optional)">
              <input id="phone" name="phone" type="tel" autoComplete="off" defaultValue={v.phone} className={inputClass} />
            </Field>
          </div>
        </fieldset>
        <div className="flex flex-col gap-3 rounded-b-xl border-t bg-muted/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
          <FormError message={state.error} />
          <Button type="submit" size="lg" className="h-11 px-6 text-base" disabled={pending}>
            {pending ? "Booking…" : "Book viewing"}
          </Button>
        </div>
      </section>
    </form>
  );
}
