import { json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient } from "../_shared/supabase.ts";
import { escapeTelegramHtml } from "../_shared/telegram.ts";

type Frequency = "daily" | "weekly";
type Edition = "morning" | "evening";
type NewsletterItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  summary: string | null;
  category: string | null;
  signal_level: string;
  signal_score: number;
  sent_at: string;
};

const SIGNAL_RANK: Record<string, number> = { low: 0, medium: 1, high: 2 };
const CHILE_TIME_ZONE = "America/Santiago";
const PUBLIC_SITE_URL = (
  Deno.env.get("PUBLIC_SITE_URL") || "https://notiwilson.orbynexdigital.cl"
).replace(/\/+$/, "");

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function chileDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CHILE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function addCalendarDay(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function chileLocalToUtc(dateKey: string, hour: number): string {
  const reference = new Date(`${dateKey}T${String(hour).padStart(2, "0")}:00:00.000Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CHILE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(reference);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value || 0);
  const representedAsUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  const offset = representedAsUtc - reference.getTime();
  return new Date(reference.getTime() - offset).toISOString();
}

function newsletterWindow(frequency: Frequency, edition: Edition, now = new Date()) {
  if (frequency === "weekly") {
    return {
      since: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      until: now.toISOString(),
      periodKey: newsletterPeriodKey(frequency, now),
    };
  }

  const dateKey = chileDateKey(now);
  return edition === "morning"
    ? {
        since: chileLocalToUtc(addCalendarDay(dateKey, -1), 19),
        until: chileLocalToUtc(dateKey, 9),
        periodKey: `${dateKey}:morning`,
      }
    : {
        since: chileLocalToUtc(dateKey, 9),
        until: chileLocalToUtc(dateKey, 19),
        periodKey: `${dateKey}:evening`,
      };
}

function newsletterPeriodKey(frequency: Frequency, now = new Date()): string {
  if (frequency === "daily") return chileDateKey(now);
  const monday = new Date(now);
  monday.setUTCHours(0, 0, 0, 0);
  const isoWeekday = monday.getUTCDay() || 7;
  monday.setUTCDate(monday.getUTCDate() - isoWeekday + 1);
  return `week-${monday.toISOString().slice(0, 10)}`;
}

function buildEmail(items: NewsletterItem[], title: string, unsubscribeToken?: string | null) {
  const rows = items
    .map(
      (item) =>
        `<li style="margin:0 0 16px 0">` +
        `<strong>${escapeHtml(item.title)}</strong>` +
        `<div style="color:#64748b;font-size:12px">` +
        `${escapeHtml(item.source)} · ${escapeHtml(item.category || "Otros")} · ` +
        `señal ${escapeHtml(item.signal_level)}</div>` +
        (item.summary ? `<p style="margin:6px 0">${escapeHtml(item.summary)}</p>` : "") +
        `<a href="${escapeHtml(item.url)}">Leer fuente</a></li>`,
    )
    .join("");
  const unsubscribeUrl = unsubscribeToken
    ? `${PUBLIC_SITE_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
    : null;
  const footer = unsubscribeUrl
    ? `<p style="margin-top:28px;color:#64748b;font-size:12px">` +
      `Recibes este correo porque te suscribiste al resumen público de NotiWilson. ` +
      `<a href="${escapeHtml(unsubscribeUrl)}">Cancelar suscripción</a>.</p>`
    : "";
  const html =
    `<div style="font-family:Inter,Arial,sans-serif;line-height:1.5;color:#0f172a">` +
    `<h1 style="font-size:22px;margin:0 0 12px">${escapeHtml(title)}</h1>` +
    `<p style="color:#475569">Noticias Tech relevantes, priorizadas por nivel de señal.</p>` +
    `<ol style="padding-left:20px">${rows}</ol>${footer}</div>`;
  const text = [
    title,
    "",
    ...items.flatMap((item, index) => [
      `${index + 1}. ${item.title}`,
      `${item.source} · ${item.category || "Otros"} · señal ${item.signal_level}`,
      item.summary || "",
      item.url,
      "",
    ]),
    ...(unsubscribeUrl ? [`Cancelar suscripción: ${unsubscribeUrl}`] : []),
  ].join("\n");
  return { html, text };
}

function buildTelegram(items: NewsletterItem[], title: string): string {
  const body = items
    .slice(0, 12)
    .map(
      (item) =>
        `• <b>${escapeTelegramHtml(item.title)}</b>\n` +
        `${escapeTelegramHtml(item.summary || "")}\n` +
        escapeTelegramHtml(item.url),
    )
    .join("\n\n");
  return `<b>${escapeTelegramHtml(title)}</b>\n\n${body}`.slice(0, 4_000);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const input = await request.json().catch(() => ({}));
  const frequency: Frequency = input?.frequency === "weekly" ? "weekly" : "daily";
  const edition: Edition = input?.edition === "evening" ? "evening" : "morning";
  const mode = input?.mode === "active" ? "active" : "shadow";
  const idempotencySuffix =
    typeof input?.idempotencySuffix === "string"
      ? input.idempotencySuffix.replace(/[^a-zA-Z0-9:_-]/g, "").slice(0, 100)
      : "";
  if (mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    return json({ ok: false, error: "Active pipelines are disabled" }, 409);
  }

  const supabase = createAdminClient();
  const window = newsletterWindow(frequency, edition);
  const preferenceQuery = supabase
    .from("user_newsletter_preferences")
    .select("user_id,email,email_enabled,telegram_enabled,frequency,categories,min_signal_level")
    .neq("frequency", "none");
  const subscriberQuery =
    frequency === "daily"
      ? supabase
          .from("newsletter_subscribers")
          .select("id,email,email_normalized,frequency,unsubscribe_token")
          .eq("status", "active")
      : Promise.resolve({ data: [], error: null });
  const itemQuery = supabase
    .from("sent_items")
    .select("id,title,url,source,summary,category,signal_level,signal_score,sent_at")
    .gte("sent_at", window.since)
    .lt("sent_at", window.until)
    .order("signal_score", { ascending: false })
    .limit(100);

  const [preferencesResult, subscribersResult, itemsResult] = await Promise.all([
    preferenceQuery,
    subscriberQuery,
    itemQuery,
  ]);
  if (preferencesResult.error)
    return json({ ok: false, error: preferencesResult.error.message }, 500);
  if (subscribersResult.error)
    return json({ ok: false, error: subscribersResult.error.message }, 500);
  if (itemsResult.error) return json({ ok: false, error: itemsResult.error.message }, 500);

  const items = (itemsResult.data || []) as NewsletterItem[];
  if (items.length === 0) {
    return json({ ok: true, mode, frequency, edition, candidateItems: 0, deliveriesQueued: 0 });
  }

  const title =
    frequency === "weekly"
      ? "Resumen semanal NotiWilson"
      : edition === "morning"
        ? "Resumen Tech de la mañana"
        : "Resumen Tech de la tarde";
  const periodKey = [window.periodKey, idempotencySuffix].filter(Boolean).join(":");
  const outbox: Array<Record<string, unknown>> = [];
  const queuedEmails = new Set<string>();

  for (const preference of preferencesResult.data || []) {
    if (preference.frequency !== frequency && preference.frequency !== "both") continue;
    const categories = Array.isArray(preference.categories) ? preference.categories : [];
    const minimum = SIGNAL_RANK[preference.min_signal_level] ?? 0;
    const filtered = items
      .filter((item) => categories.length === 0 || categories.includes(item.category || "Otros"))
      .filter((item) => (SIGNAL_RANK[item.signal_level] ?? 0) >= minimum)
      .slice(0, 20);
    if (filtered.length === 0) continue;

    const normalizedEmail = String(preference.email || "")
      .trim()
      .toLowerCase();
    if (preference.email_enabled && normalizedEmail && !queuedEmails.has(normalizedEmail)) {
      const email = buildEmail(filtered, title);
      queuedEmails.add(normalizedEmail);
      outbox.push({
        channel: "email",
        idempotency_key: `newsletter:${frequency}:${periodKey}:user:${preference.user_id}:email:${mode}`,
        payload: {
          mode,
          deliveryType: "newsletter",
          userId: preference.user_id,
          to: normalizedEmail,
          subject: `${title}: ${filtered.length} noticias`,
          ...email,
        },
        max_attempts: 5,
      });
    }

    // El cambio solicitado es solo para correo. Telegram conserva un resumen diario matinal.
    if (preference.telegram_enabled && (frequency === "weekly" || edition === "morning")) {
      outbox.push({
        channel: "telegram",
        idempotency_key: `newsletter:${frequency}:${periodKey}:user:${preference.user_id}:telegram:${mode}`,
        payload: {
          mode,
          deliveryType: "newsletter",
          userId: preference.user_id,
          text: buildTelegram(filtered, title),
        },
        max_attempts: 5,
      });
    }
  }

  if (frequency === "daily") {
    for (const subscriber of subscribersResult.data || []) {
      if (edition === "evening" && subscriber.frequency !== "twice_daily") continue;
      const normalizedEmail = String(subscriber.email_normalized || subscriber.email)
        .trim()
        .toLowerCase();
      if (!normalizedEmail || queuedEmails.has(normalizedEmail)) continue;
      const filtered = items.slice(0, 20);
      if (filtered.length === 0) continue;
      const email = buildEmail(filtered, title, subscriber.unsubscribe_token);
      queuedEmails.add(normalizedEmail);
      outbox.push({
        channel: "email",
        idempotency_key: `newsletter:${frequency}:${periodKey}:subscriber:${subscriber.id}:email:${mode}`,
        payload: {
          mode,
          deliveryType: "newsletter",
          subscriberId: subscriber.id,
          to: normalizedEmail,
          subject: `${title}: ${filtered.length} noticias`,
          ...email,
        },
        max_attempts: 5,
      });
    }
  }

  if (outbox.length > 0) {
    const { error } = await supabase
      .from("delivery_outbox")
      .upsert(outbox, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (error) return json({ ok: false, error: error.message }, 500);
  }
  return json({
    ok: true,
    mode,
    frequency,
    edition,
    window,
    preferences: preferencesResult.data?.length || 0,
    subscribers: subscribersResult.data?.length || 0,
    candidateItems: items.length,
    deliveriesQueued: outbox.length,
  });
});
