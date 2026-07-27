import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type Mode = "shadow" | "active";
type Slot =
  | "morning"
  | "evening"
  | "morning-newsletter"
  | "evening-newsletter"
  | "weekly-newsletter";

const VALID_SLOTS = new Set<Slot>([
  "morning",
  "evening",
  "morning-newsletter",
  "evening-newsletter",
  "weekly-newsletter",
]);

function localClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value || "";
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    weekday: value("weekday"),
    hour: Number(value("hour")),
    minute: Number(value("minute")),
  };
}

function dueSlots(clock: ReturnType<typeof localClock>): Slot[] {
  if (clock.minute >= 5) return [];
  if (clock.hour === 8) return ["morning"];
  if (clock.hour === 18) return ["evening"];
  if (clock.hour === 9) {
    return clock.weekday === "Mon"
      ? ["morning-newsletter", "weekly-newsletter"]
      : ["morning-newsletter"];
  }
  if (clock.hour === 19) return ["evening-newsletter"];
  return [];
}

async function invoke(functionName: string, serviceRole: string, body: Record<string, unknown>) {
  const baseUrl = Deno.env.get("SUPABASE_URL");
  if (!baseUrl) throw new Error("SUPABASE_URL is not configured");
  const response = await fetch(`${baseUrl}/functions/v1/${functionName}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceRole}`,
      apikey: serviceRole,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(55_000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(
      typeof payload.error === "string"
        ? `${functionName}: ${payload.error}`
        : `${functionName}: HTTP ${response.status}`,
    );
  }
  return { functionName, status: response.status, payload };
}

async function dispatchSlot(
  slot: Slot,
  mode: Mode,
  date: string,
  serviceRole: string,
  manualRunKey: string | null,
) {
  if (slot === "morning" || slot === "evening") {
    const suffix = manualRunKey ? `${date}:${slot}:manual:${manualRunKey}` : `${date}:${slot}`;
    const [report, topics] = await Promise.all([
      invoke("report-orchestrator", serviceRole, {
        mode,
        slot,
        itemLimit: 40,
        idempotencyKey: `tech-digest:${mode}:${suffix}`,
      }),
      invoke("topic-orchestrator", serviceRole, {
        mode,
        itemLimit: 4,
        idempotencyKey: `topic-news:${mode}:${suffix}`,
      }),
    ]);
    return { slot, calls: [report, topics] };
  }

  const frequency = slot === "weekly-newsletter" ? "weekly" : "daily";
  const edition = slot === "evening-newsletter" ? "evening" : "morning";
  const newsletter = await invoke("newsletter-orchestrator", serviceRole, {
    mode,
    frequency,
    edition,
    ...(manualRunKey ? { idempotencySuffix: `manual:${manualRunKey}` } : {}),
  });
  return { slot, calls: [newsletter] };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }
  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const input = await request.json().catch(() => ({}));
  const mode: Mode = input?.mode === "active" ? "active" : "shadow";
  if (mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    return json({ ok: false, error: "Active pipelines are disabled" }, 409);
  }

  const clock = localClock();
  const forcedSlot =
    typeof input?.forceSlot === "string" && VALID_SLOTS.has(input.forceSlot as Slot)
      ? (input.forceSlot as Slot)
      : null;
  const slots = forcedSlot ? [forcedSlot] : dueSlots(clock);
  const supabase = createAdminClient();
  const { data: historicalImages, error: historicalImagesError } = await supabase.rpc(
    "enqueue_historical_image_regeneration",
    { p_target_pending: 30 },
  );
  if (historicalImagesError) {
    console.error(
      JSON.stringify({
        event: "historical_image_enqueue_failed",
        message: historicalImagesError.message,
      }),
    );
  }
  if (slots.length === 0) {
    return json({
      ok: true,
      dispatched: false,
      mode,
      clock,
      slots: [],
      historicalImages: historicalImagesError
        ? { ok: false, error: historicalImagesError.message }
        : historicalImages,
    });
  }

  // Propaga el JWT service_role que ya validó el gateway. La variable
  // SUPABASE_SERVICE_ROLE_KEY del runtime puede usar el formato `sb_secret_*`,
  // que sirve para PostgREST pero no como JWT de otra Edge Function.
  const authorization = request.headers.get("authorization") || "";
  const serviceRole = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!serviceRole) {
    return json({ ok: false, error: "Validated service role JWT is unavailable" }, 500);
  }

  try {
    const results = [];
    const manualRunKey = forcedSlot ? crypto.randomUUID() : null;
    for (const slot of slots) {
      results.push(await dispatchSlot(slot, mode, clock.date, serviceRole, manualRunKey));
    }
    return json({
      ok: true,
      dispatched: true,
      mode,
      clock,
      forced: Boolean(forcedSlot),
      manualRunKey,
      historicalImages: historicalImagesError
        ? { ok: false, error: historicalImagesError.message }
        : historicalImages,
      results,
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error), mode, clock, slots }, 500);
  }
});
