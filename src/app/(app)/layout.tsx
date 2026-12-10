import Link from "next/link";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth/current-user";

const ROLE_LABEL = { admin: "Agency admin", agent: "Agent", landlord: "Landlord" } as const;

/** Header for every signed-in page: agency, user, role, (admins) the audit log, and sign out. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.agencyName}</p>
            <p className="truncate text-xs text-muted-foreground">
              {user.fullName} · {ROLE_LABEL[user.role]}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {user.role === "admin" && (
              <nav aria-label="Main" className="flex items-center">
                <Link href="/calendar" className="rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  Calendar
                </Link>
                <Link href="/audit" className="rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  Audit log
                </Link>
              </nav>
            )}
            <form action={logout}>
              <Button type="submit" variant="outline" size="sm">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
