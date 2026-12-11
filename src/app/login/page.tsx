import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser, homeFor } from "@/lib/auth/current-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logout } from "./actions";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Viewing Scheduler" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));

  // Logged in, but the login has no profile (no agency): say so instead of looping.
  const supabase = await createSupabaseServerClient();
  const {
    data: { user: session },
  } = await supabase.auth.getUser();

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-lg border bg-card p-6 sm:p-8">
        <h1 className="text-3xl tracking-tight">Viewing Scheduler</h1>
        <p className="mt-1 mb-6 text-sm text-muted-foreground">Sign in to manage property viewings.</p>
        {session ? (
          <div className="flex flex-col gap-4">
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {session.email} is not linked to an agency. Ask your agency admin to add you.
            </p>
            <form action={logout}>
              <Button type="submit" variant="outline" className="h-11 w-full text-base">
                Sign out
              </Button>
            </form>
          </div>
        ) : (
          <LoginForm />
        )}
      </div>
    </main>
  );
}
