"use client";

import { useEffect, useState, useTransition, type RefObject } from "react";
import { suggestTimes } from "@/app/(app)/calendar/actions";
import { FormError } from "@/components/calendar/form-fields";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { travelNote, type Suggestion } from "@/lib/calendar/suggestions";
import { formatUkTime } from "@/lib/time/uk-time";

/**
 * "Suggest times" inside the booking form: asks the database for the three best
 * agent and time options for the property and date already chosen in the form,
 * and fills in the agent and start time when one is picked. The rest of the
 * form (applicant details) is left as typed. The options are advice only: the
 * booking itself is checked again by the database.
 */
export function SuggestTimes({ formRef, showAgent }: { formRef: RefObject<HTMLFormElement | null>; showAgent: boolean }) {
  const [result, setResult] = useState<{ date: string; suggestions: Suggestion[] } | null>(null);
  const [error, setError] = useState<string>();
  const [picked, setPicked] = useState<Suggestion | null>(null);
  const [pending, startTransition] = useTransition();

  const field = (name: string) => formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;

  // Options for another property or date would be wrong: drop them when either changes.
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const onChange = (event: Event) => {
      const name = (event.target as HTMLInputElement).name;
      if (name === "property" || name === "date") {
        setResult(null);
        setPicked(null);
        setError(undefined);
      }
    };
    form.addEventListener("change", onChange);
    return () => form.removeEventListener("change", onChange);
  }, [formRef]);

  function ask() {
    const property = field("property")?.value ?? "";
    const date = field("date")?.value ?? "";
    setPicked(null);
    startTransition(async () => {
      const answer = await suggestTimes(property, date);
      setError(answer.error);
      setResult(answer.suggestions ? { date, suggestions: answer.suggestions } : null);
    });
  }

  function pick(suggestion: Suggestion, date: string) {
    const set = (name: string, value: string) => {
      const element = field(name);
      if (element) element.value = value;
    };
    set("date", date);
    set("time", formatUkTime(suggestion.startsAt));
    if (showAgent) set("agent", suggestion.agentId);
    setPicked(suggestion);
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg">Suggested times</h2>
        <p className="text-sm text-muted-foreground">
          The three best times for this property and date, leaving the agent time to travel between viewings.
        </p>
      </div>
      <Button type="button" variant="outline" size="lg" className="h-11 w-full" onClick={ask} disabled={pending}>
        <Sparkles aria-hidden="true" className={pending ? "animate-spin motion-reduce:animate-none" : undefined} />
        {pending ? "Finding times…" : "Suggest times"}
      </Button>
      <FormError message={error} />

      {result &&
        (result.suggestions.length === 0 ? (
          <p className="text-sm">No free times with enough travel time on this date. Try another date.</p>
        ) : (
          <ol aria-label="Suggested times" className="flex flex-col gap-2">
            {result.suggestions.map((s, i) => {
              const isPicked = picked?.agentId === s.agentId && picked.startsAt === s.startsAt;
              return (
                <li key={`${s.agentId}-${s.startsAt}`} className="rise" style={{ "--i": i } as React.CSSProperties}>
                  <button
                    type="button"
                    aria-pressed={isPicked}
                    onClick={() => pick(s, result.date)}
                    className="group/option relative w-full rounded-lg border bg-card py-3 pr-3 pl-11 text-left transition-[border-color,background-color,box-shadow,translate] hover:-translate-y-px hover:border-foreground/25 hover:shadow-lift focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-foreground aria-pressed:bg-mark/30 motion-reduce:hover:translate-y-0"
                  >
                    <span className="block text-base font-semibold">
                      {formatUkTime(s.startsAt)}
                      {showAgent && ` · ${s.agentName}`}
                    </span>
                    <span className="block text-sm text-muted-foreground">{travelNote(s)}</span>
                    <b
                      aria-hidden="true"
                      className="absolute top-3.5 left-3 flex size-6 items-center justify-center rounded-md bg-muted text-xs font-semibold group-aria-pressed/option:bg-foreground group-aria-pressed/option:text-mark"
                    >
                      {i + 1}
                    </b>
                  </button>
                </li>
              );
            })}
          </ol>
        ))}

      {picked && (
        <p role="status" className="text-sm">
          Filled in: {showAgent ? `${picked.agentName} at ` : ""}
          {formatUkTime(picked.startsAt)}.
        </p>
      )}
    </div>
  );
}
