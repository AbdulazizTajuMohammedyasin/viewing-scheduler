import type { ReactNode } from "react";

/** Shared look of the viewing forms; 16px text so phones do not zoom into fields. */
export const inputClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base shadow-soft outline-none transition-[border-color,box-shadow] hover:border-foreground/25 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-mark/70";

export function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Half-hour start times a person might choose; the agent's working hours are checked by the database. */
export const START_TIMES = Array.from({ length: 28 }, (_, i) => {
  const minutes = 7 * 60 + i * 30; // 07:00 … 20:30
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

export function TimeSelect({ id, defaultValue }: { id: string; defaultValue?: string }) {
  return (
    <select id={id} name="time" required defaultValue={defaultValue ?? ""} className={inputClass}>
      <option value="" disabled>
        Choose
      </option>
      {START_TIMES.map((time) => (
        <option key={time} value={time}>
          {time}
        </option>
      ))}
    </select>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive">
      {message}
    </p>
  );
}
