"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface LoginState {
  error?: string;
  email?: string;
}

/** Signs in with email and password; the session is stored in a cookie. */
export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    return { error: "Enter your email address and password.", email };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Same message for an unknown email and a wrong password.
    const message =
      error.status === 400
        ? "That email address and password do not match an account."
        : "Signing in is not possible right now. Please try again in a moment.";
    return { error: message, email };
  }
  redirect("/");
}

/**
 * Signs out this browser only. Supabase's default ("global") would end the
 * user's sessions on every device too.
 */
export async function logout(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
