import { createAdminClient } from "../_shared/supabase.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

async function sha256(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4_096) return json({ ok: false, error: "Solicitud demasiado grande." }, 413);

  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") {
    return json({ ok: false, error: "Solicitud invalida." }, 400);
  }

  const action = input.action === "unsubscribe" ? "unsubscribe" : "subscribe";
  const supabase = createAdminClient();
  const keyHash = await sha256(`${clientIp(request)}\nnewsletter:${action}`);
  const { data: rateLimit, error: rateError } = await supabase.rpc(
    "consume_public_api_rate_limit",
    { p_key_hash: keyHash, p_window_seconds: 3_600, p_max_requests: 8 },
  );
  if (rateError) return json({ ok: false, error: "No se pudo validar la solicitud." }, 503);
  if (rateLimit?.[0]?.allowed === false) {
    return json({ ok: false, error: "Demasiados intentos. Intenta nuevamente mas tarde." }, 429);
  }

  if (action === "unsubscribe") {
    const token = typeof input.token === "string" ? input.token.trim() : "";
    if (!UUID_PATTERN.test(token)) return json({ ok: false, error: "Enlace invalido." }, 400);
    const { error } = await supabase
      .from("newsletter_subscribers")
      .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() })
      .eq("unsubscribe_token", token);
    if (error) return json({ ok: false, error: "No se pudo cancelar la suscripcion." }, 500);
    return json({ ok: true, message: "Tu suscripcion fue cancelada." });
  }

  // Campo trampa invisible para bots. Se responde como exito para no revelar el filtro.
  if (typeof input.company === "string" && input.company.trim()) {
    return json({ ok: true, message: "Revisa tu correo para recibir los proximos resumenes." });
  }

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const frequency = input.frequency === "once_daily" ? "once_daily" : "twice_daily";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return json({ ok: false, error: "Ingresa un correo valido." }, 400);
  }

  const { error } = await supabase.from("newsletter_subscribers").upsert(
    {
      email,
      email_normalized: email,
      frequency,
      status: "active",
      subscribed_at: new Date().toISOString(),
      unsubscribed_at: null,
    },
    { onConflict: "email_normalized" },
  );
  if (error) return json({ ok: false, error: "No se pudo guardar la suscripcion." }, 500);

  return json({
    ok: true,
    message:
      frequency === "twice_daily"
        ? "Listo. Recibiras el resumen Tech en la manana y en la tarde."
        : "Listo. Recibiras el resumen Tech cada manana.",
  });
});
