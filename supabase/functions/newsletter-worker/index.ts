import {
  claimDelivery,
  completeDelivery,
  retryDelivery,
  type DeliveryItem,
} from "../_shared/delivery.ts";
import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient } from "../_shared/supabase.ts";

async function validateResend(key: string): Promise<Record<string, unknown>> {
  const response = await fetch("https://api.resend.com/domains?limit=1", {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 401) throw new Error("Resend API key is invalid");
  if (response.status === 403) {
    return { providerConfigured: true, validation: "restricted_api_key" };
  }
  if (!response.ok) throw new Error(`Resend validation HTTP ${response.status}`);
  return { providerConfigured: true, validation: "domains_endpoint_ok" };
}

async function sendEmail(
  key: string,
  from: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [String(payload.to || "")],
      subject: String(payload.subject || ""),
      html: String(payload.html || ""),
      text: String(payload.text || ""),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    message?: string;
  };
  if (!response.ok) throw new Error(data.message || `Resend HTTP ${response.status}`);
  return { providerConfigured: true, messageId: data.id || null };
}

async function processDelivery(item: DeliveryItem) {
  const requestedMode = item.payload.mode === "active" ? "active" : "shadow";
  const deliveryMode = Deno.env.get("DELIVERY_MODE") || "shadow";
  const key = Deno.env.get("RESEND_API_KEY") || "";
  const from = Deno.env.get("NEWSLETTER_FROM_EMAIL") || "";
  if (!item.payload.to || !item.payload.subject) {
    throw new Error("Email delivery is missing recipient or subject");
  }

  if (requestedMode !== "active" || deliveryMode !== "active") {
    if (!key) {
      return {
        status: "simulated" as const,
        result: {
          deliveryMode,
          providerConfigured: false,
          fromConfigured: Boolean(from),
          reason: "RESEND_API_KEY is not configured",
        },
      };
    }
    const validation = await validateResend(key);
    return {
      status: "simulated" as const,
      result: { deliveryMode, ...validation, fromConfigured: Boolean(from) },
    };
  }

  if (!key) throw new Error("RESEND_API_KEY is not configured");
  if (!from) throw new Error("NEWSLETTER_FROM_EMAIL is not configured");
  const result = await sendEmail(key, from, item.payload);
  return { status: "sent" as const, result };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }
  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const started = Date.now();
  const supabase = createAdminClient();
  const worker = `newsletter-worker:${crypto.randomUUID()}`;
  let item: DeliveryItem | null = null;
  try {
    item = await claimDelivery(supabase, worker, ["email"]);
    if (!item) return json({ ok: true, claimed: false });
    const completed = await processDelivery(item);
    await completeDelivery(supabase, worker, item.id, completed.status, completed.result);
    return json({
      ok: true,
      claimed: true,
      deliveryId: item.id,
      status: completed.status,
      result: completed.result,
      wallTimeMs: Date.now() - started,
    });
  } catch (error) {
    const message = errorMessage(error).slice(0, 1_000);
    let state = "unclaimed";
    if (item) {
      state = await retryDelivery(supabase, worker, item.id, message, true).catch(
        () => "retry_failed",
      );
    }
    return json(
      {
        ok: false,
        deliveryId: item?.id,
        state,
        error: message,
        wallTimeMs: Date.now() - started,
      },
      500,
    );
  }
});
