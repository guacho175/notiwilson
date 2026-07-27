import { json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type Mode = "shadow" | "active";

function defaultIdempotencyKey(slot: string, mode: Mode): string {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return `tech-digest:${mode}:${date}:${slot}`;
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

  const slot =
    typeof input?.slot === "string" && input.slot.trim()
      ? input.slot.trim().slice(0, 40)
      : "manual";
  const itemLimit = Math.min(Math.max(Number(input?.itemLimit) || 40, 1), 40);
  const idempotencyKey =
    typeof input?.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 200)
      : defaultIdempotencyKey(slot, mode);
  const supabase = createAdminClient();

  const { data: existing } = await supabase
    .from("pipeline_runs")
    .select("id,status,mode,idempotency_key,created_at")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existing) {
    return json({ ok: true, deduplicated: true, run: existing }, 200);
  }

  const { data: run, error: runError } = await supabase
    .from("pipeline_runs")
    .insert({
      pipeline: "tech-digest",
      mode,
      idempotency_key: idempotencyKey,
      status: "queued",
    })
    .select("id,status,mode,idempotency_key,created_at")
    .single();
  if (runError) {
    if (runError.code === "23505") {
      const { data: raced } = await supabase
        .from("pipeline_runs")
        .select("id,status,mode,idempotency_key,created_at")
        .eq("idempotency_key", idempotencyKey)
        .single();
      return json({ ok: true, deduplicated: true, run: raced }, 200);
    }
    return json({ ok: false, error: runError.message }, 500);
  }

  const { error: jobError } = await supabase.from("pipeline_jobs").insert({
    run_id: run.id,
    job_type: "tech-rss",
    idempotency_key: `${run.id}:tech-rss`,
    payload: { perFeedLimit: 4, maxAgeHours: 24, maxCandidates: itemLimit },
    priority: 10,
    max_attempts: 5,
  });
  if (jobError) {
    await supabase
      .from("pipeline_runs")
      .update({
        status: "failed",
        errors: [{ stage: "enqueue", message: jobError.message }],
        completed_at: new Date().toISOString(),
      })
      .eq("id", run.id);
    return json({ ok: false, runId: run.id, error: jobError.message }, 500);
  }

  console.info(
    JSON.stringify({
      event: "report_orchestrated",
      runId: run.id,
      mode,
      idempotencyKey,
      itemLimit,
    }),
  );
  return json({ ok: true, deduplicated: false, run, itemLimit }, 202);
});
