type SubscriptionFrequency = "once_daily" | "twice_daily";

type SubscriptionResponse = {
  ok: boolean;
  message?: string;
  error?: string;
};

function endpointUrl() {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, "");
  if (!supabaseUrl) throw new Error("El servicio de suscripciones no esta configurado.");
  return `${supabaseUrl}/functions/v1/newsletter-subscriptions`;
}

async function requestSubscription(body: Record<string, unknown>) {
  const response = await fetch(endpointUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as SubscriptionResponse;
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || "No se pudo completar la solicitud.");
  }
  return payload;
}

export function subscribeToNewsletter(input: {
  email: string;
  frequency: SubscriptionFrequency;
  company?: string;
}) {
  return requestSubscription({ action: "subscribe", ...input });
}

export function unsubscribeFromNewsletter(token: string) {
  return requestSubscription({ action: "unsubscribe", token });
}
