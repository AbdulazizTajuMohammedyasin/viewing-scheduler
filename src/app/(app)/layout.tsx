import { Button } from "@/components/ui/button";
import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth/current-user";

const ROLE_LABEL = { admin: "Agency admin", agent: "Agent", landlord: "Landlord" } as const;

/** Header for every signed-in page: agency, user, role and sign out. */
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
          <form action={logout}>
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
