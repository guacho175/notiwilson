import { json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient } from "../_shared/supabase.ts";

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
  const itemLimit = Math.min(Math.max(Number(input?.itemLimit) || 4, 1), 12);
  const idempotencyKey =
    typeof input?.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 200)
      : `tech-editorial:${mode}:manual:${Date.now()}`;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from("pipeline_runs")
    .select("id,status,mode,idempotency_key,created_at")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existing) return json({ ok: true, deduplicated: true, run: existing });

  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: pool, error: poolError } = await supabase
    .from("sent_items")
    .select(
      "id,content_hash,title,url,source,summary,category,signal_level,signal_score,signal_reason,sent_at",
    )
    .in("signal_level", ["high", "medium"])
    .gte("signal_score", 70)
    .gte("sent_at", cutoff)
    .order("signal_score", { ascending: false })
    .order("sent_at", { ascending: false })
    .limit(100);
  if (poolError) return json({ ok: false, error: poolError.message }, 500);

  const hashes = (pool || []).map((item) => item.content_hash);
  const excluded = new Set<string>();
  if (hashes.length > 0) {
    const [{ data: finalRows }, { data: backlogRows }] = await Promise.all([
      supabase.from("tech_news_items").select("content_hash").in("content_hash", hashes),
      supabase
        .from("editorial_backlog")
        .select("content_hash")
        .eq("topic", "tech")
        .in("content_hash", hashes),
    ]);
    for (const row of [...(finalRows || []), ...(backlogRows || [])]) {
      excluded.add(row.content_hash);
    }
  }
  const candidates = (pool || [])
    .filter((item) => !excluded.has(item.content_hash))
    .slice(0, itemLimit);

  const { data: run, error: runError } = await supabase
    .from("pipeline_runs")
    .insert({
      pipeline: "tech-editorial",
      mode,
      idempotency_key: idempotencyKey,
      status: candidates.length > 0 ? "processing" : "completed",
      started_at: new Date().toISOString(),
      completed_at: candidates.length > 0 ? null : new Date().toISOString(),
      metrics: { candidatePool: pool?.length || 0, selected: candidates.length },
    })
    .select("id,status,mode,idempotency_key,created_at")
    .single();
  if (runError) return json({ ok: false, error: runError.message }, 500);
  if (candidates.length === 0) {
    return json({
      ok: true,
      deduplicated: false,
      run,
      candidatePool: pool?.length || 0,
      selected: 0,
    });
  }

  const { data: items, error: itemError } = await supabase
    .from("pipeline_items")
    .insert(
      candidates.map((item) => ({
        run_id: run.id,
        item_type: "tech-short",
        source_key: item.content_hash,
        source: item.source,
        title: item.title,
        url: item.url,
        published_at: item.sent_at,
        state: "accepted",
        raw_payload: { source_sent_item_id: item.id },
        output: {
          title: item.title,
          url: item.url,
          source: item.source,
          summary: item.summary,
          category: item.category,
          content_hash: item.content_hash,
          signal_level: item.signal_level,
          signal_score: item.signal_score,
          signal_reason: item.signal_reason,
          source_sent_item_id: item.id,
        },
      })),
    )
    .select("id,source_key");
  if (itemError) {
    await supabase
      .from("pipeline_runs")
      .update({
        status: "failed",
        errors: [{ stage: "pipeline_items", message: itemError.message }],
        completed_at: new Date().toISOString(),
      })
      .eq("id", run.id);
    return json({ ok: false, runId: run.id, error: itemError.message }, 500);
  }

  const { error: jobsError } = await supabase.from("pipeline_jobs").insert(
    (items || []).map((item) => ({
      run_id: run.id,
      job_type: "tech-editorial",
      idempotency_key: `${run.id}:tech-editorial:${item.source_key}`,
      payload: { itemId: item.id },
      priority: 25,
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

  return json(
    {
      ok: true,
      deduplicated: false,
      run,
      candidatePool: pool?.length || 0,
      selected: items?.length || 0,
    },
    202,
  );
});
