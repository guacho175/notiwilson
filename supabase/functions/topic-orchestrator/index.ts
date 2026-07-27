import { json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient } from "../_shared/supabase.ts";
import { TOPIC_CONFIGS } from "../_shared/topic-feeds.ts";

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }
  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const input = await request.json().catch(() => ({}));
  const mode = input?.mode === "active" ? "active" : "shadow";
  if (mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    return json({ ok: false, error: "Active pipelines are disabled" }, 409);
  }
  const topics = Array.isArray(input?.topics)
    ? input.topics.filter(
        (topic: unknown): topic is string =>
          typeof topic === "string" && Boolean(TOPIC_CONFIGS[topic]),
      )
    : Object.keys(TOPIC_CONFIGS);
  const itemLimit = Math.min(Math.max(Number(input?.itemLimit) || 4, 1), 12);
  if (topics.length === 0) {
    return json({ ok: false, error: "No valid topics were requested" }, 400);
  }

  const idempotencyKey =
    typeof input?.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 200)
      : `topic-news:${mode}:manual:${Date.now()}`;
  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from("pipeline_runs")
    .select("id,status,mode,idempotency_key,created_at")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existing) return json({ ok: true, deduplicated: true, run: existing }, 200);

  const { data: run, error: runError } = await supabase
    .from("pipeline_runs")
    .insert({
      pipeline: "topic-news",
      mode,
      idempotency_key: idempotencyKey,
      status: "queued",
    })
    .select("id,status,mode,idempotency_key,created_at")
    .single();
  if (runError) return json({ ok: false, error: runError.message }, 500);

  const { error: jobsError } = await supabase.from("pipeline_jobs").insert(
    topics.map((topic) => ({
      run_id: run.id,
      job_type: "topic-rss",
      idempotency_key: `${run.id}:topic-rss:${topic}`,
      payload: { topic, itemLimit },
      priority: 10,
      max_attempts: 5,
    })),
  );
  if (jobsError) {
    await supabase
      .from("pipeline_runs")
      .update({
        status: "failed",
        errors: [{ stage: "enqueue", message: jobsError.message }],
        completed_at: new Date().toISOString(),
      })
      .eq("id", run.id);
    return json({ ok: false, runId: run.id, error: jobsError.message }, 500);
  }

  return json({ ok: true, deduplicated: false, run, topics, itemLimit }, 202);
});
