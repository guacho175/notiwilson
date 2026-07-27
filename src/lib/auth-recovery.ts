import { createClient } from "@supabase/supabase-js";

type AuthErrorPayload = {
  error_description?: string;
  message?: string;
  msg?: string;
};

function getSupabaseConfig() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url || !publishableKey) {
    throw new Error("Falta la configuración de Supabase.");
  }

  if (!/^[\x20-\x7E]+$/.test(publishableKey)) {
    throw new Error("La clave pública de Supabase contiene caracteres inválidos.");
  }

  return { publishableKey, url: url.replace(/\/$/, "") };
}

export async function requestPasswordRecovery(email: string, redirectTo: string) {
  const { publishableKey, url } = getSupabaseConfig();
  const endpoint = new URL("/auth/v1/recover", url);
  endpoint.searchParams.set("redirect_to", redirectTo);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: email.trim() }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as AuthErrorPayload | null;
    throw new Error(
      payload?.error_description ??
        payload?.message ??
        payload?.msg ??
        "No se pudo enviar el enlace de recuperación.",
    );
  }
}

export function createRecoveryClient() {
  const { publishableKey, url } = getSupabaseConfig();

  return createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

export async function establishRecoverySession(client: ReturnType<typeof createRecoveryClient>) {
  const currentUrl = new URL(window.location.href);
  const query = currentUrl.searchParams;
  const hash = new URLSearchParams(currentUrl.hash.slice(1));
  const errorDescription = query.get("error_description") ?? hash.get("error_description");

  if (errorDescription) {
    throw new Error(errorDescription);
  }

  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  const tokenHash = query.get("token_hash") ?? hash.get("token_hash");
  const type = query.get("type") ?? hash.get("type");
  const code = query.get("code");

  let error: Error | null;

  if (accessToken && refreshToken) {
    ({ error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    }));
  } else if (tokenHash && type === "recovery") {
    ({ error } = await client.auth.verifyOtp({
      token_hash: tokenHash,
      type: "recovery",
    }));
  } else if (code) {
    ({ error } = await client.auth.exchangeCodeForSession(code));
  } else {
    throw new Error("El enlace de recuperación no contiene una sesión válida.");
  }

  if (error) {
    throw error;
  }

  window.history.replaceState(window.history.state, "", currentUrl.pathname);
}
