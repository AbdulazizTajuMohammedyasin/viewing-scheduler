import { redirect } from "next/navigation";
import { homeFor, requireUser } from "@/lib/auth/current-user";

/** Sends each user to the start page of their role. */
export default async function Home() {
  const user = await requireUser();
  redirect(homeFor(user.role));
}
