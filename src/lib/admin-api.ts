import { getCurrentSession } from "@/lib/auth-session";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export async function adminAction<T>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  if (!SUPABASE_URL || !PUBLISHABLE_KEY) {
    throw new Error("La configuración de Supabase para el panel está incompleta");
  }
  const session = await getCurrentSession();
  if (!session?.access_token) throw new Error("Debes iniciar sesión");

  const response = await fetch(`${SUPABASE_URL}/functions/v1/admin-api`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: PUBLISHABLE_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, data }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;
  if (!response.ok) {
    throw new Error(result.error || `Admin API HTTP ${response.status}`);
  }
  return result;
}
