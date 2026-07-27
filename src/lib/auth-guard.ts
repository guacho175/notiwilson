import { redirect } from "@tanstack/react-router";
import { getCurrentSession } from "@/lib/auth-session";

export async function requireSession() {
  const session = await getCurrentSession(true).catch(() => null);

  if (!session) {
    throw redirect({ to: "/login" });
  }

  return { session };
}
