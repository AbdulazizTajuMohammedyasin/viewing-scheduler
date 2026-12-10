import { startTransition, useActionState, type FormEvent } from "react";
import type { FormState } from "@/app/(app)/calendar/actions";

/**
 * useActionState for a form that keeps what the user entered after an error.
 * React resets a form after its `action` runs, and a <select> then falls back
 * to its first default, so a refused booking would lose the chosen property.
 * With JavaScript, `onSubmit` sends the form without that reset; without
 * JavaScript, the form still posts through `action` and the server action
 * runs the same way.
 */
export function useKeptForm(action: (state: FormState, formData: FormData) => Promise<FormState>) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return { state, formAction, pending, onSubmit };
}
