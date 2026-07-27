import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import {
  claimOne,
  completeJob,
  finishRunIfIdle,
  retryJob,
  type PipelineJob,
} from "../_shared/queue.ts";
import { createAdminClient, type AdminClient } from "../_shared/supabase.ts";

const JOB_TYPES = ["promotion"];

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function topicRow(output: Record<string, unknown>) {
  return {
    topic: String(output.topic || "unknown"),
    query: String(output.query || output.topic || ""),
    country: nullableString(output.country),
    language: String(output.language || "es"),
    provider: String(output.provider || "rss_direct"),
    title: String(output.title || output.article_title || ""),
    url: String(output.url || ""),
    source: String(output.source || "Unknown"),
    summary: nullableString(output.summary),
    category: String(output.category || "Otros"),
    image_url: nullableString(output.image_url),
    image_storage_key: nullableString(output.image_storage_key),
    image_storage_provider: nullableString(output.image_storage_provider),
    image_migrated_at: output.image_url ? new Date().toISOString() : null,
    published_at: nullableString(output.published_at),
    content_hash: String(output.content_hash || ""),
    signal_level: String(output.signal_level || "medium"),
    signal_score: Number(output.signal_score || 50),
    signal_reason: nullableString(output.signal_reason),
    raw_metadata: {},
    slug: nullableString(output.slug),
    article_title: nullableString(output.article_title),
    article_summary: nullableString(output.article_summary),
    article_body: nullableString(output.article_body),
    article_word_count: Number(output.article_word_count || 0) || null,
    source_canonical_url: nullableString(output.source_canonical_url),
    source_author: nullableString(output.source_author),
    source_word_count: Number(output.source_word_count || 0) || null,
    seo_title: nullableString(output.seo_title),
    seo_description: nullableString(output.seo_description),
    enriched_at: nullableString(output.enriched_at),
    ai_model: nullableString(output.ai_model),
    enrichment_error: null,
    image_provider: nullableString(output.image_provider),
    image_attribution: nullableString(output.image_attribution),
    image_keywords: nullableString(output.image_keywords),
    image_generated_at: nullableString(output.image_generated_at),
    retry_count: 0,
    last_attempt_at: new Date().toISOString(),
    next_retry_at: null,
    last_failure_reason: null,
  };
}

function techRow(output: Record<string, unknown>) {
  return {
    content_hash: String(output.content_hash || ""),
    source_sent_item_id: nullableString(output.source_sent_item_id),
    title: String(output.title || output.article_title || ""),
    url: String(output.url || ""),
    source: String(output.source || "Unknown"),
    summary: nullableString(output.summary),
    category: String(output.category || "Otros"),
    signal_level: String(output.signal_level || "medium"),
    signal_score: Number(output.signal_score || 50),
    signal_reason: nullableString(output.signal_reason),
    slug: nullableString(output.slug),
    article_title: nullableString(output.article_title),
    article_summary: nullableString(output.article_summary),
    article_body: nullableString(output.article_body),
    article_word_count: Number(output.article_word_count || 0) || null,
    source_canonical_url: nullableString(output.source_canonical_url),
    source_author: nullableString(output.source_author),
    source_word_count: Number(output.source_word_count || 0) || null,
    source_published_at: nullableString(output.source_published_at),
    seo_title: nullableString(output.seo_title),
    seo_description: nullableString(output.seo_description),
    enriched_at: nullableString(output.enriched_at),
    ai_model: nullableString(output.ai_model),
    enrichment_error: null,
    image_url: nullableString(output.image_url),
    image_storage_key: nullableString(output.image_storage_key),
    image_storage_provider: nullableString(output.image_storage_provider),
    image_migrated_at: output.image_url ? new Date().toISOString() : null,
    image_provider: nullableString(output.image_provider),
    image_attribution: nullableString(output.image_attribution),
    image_keywords: nullableString(output.image_keywords),
    image_generated_at: nullableString(output.image_generated_at),
    retry_count: 0,
    last_attempt_at: new Date().toISOString(),
    next_retry_at: null,
    last_failure_reason: null,
  };
}

async function processPromotion(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const itemId = typeof job.payload.itemId === "string" ? job.payload.itemId : "";
  const outputType = typeof job.payload.outputType === "string" ? job.payload.outputType : "";
  if (!itemId) throw new Error("promotion has no itemId");

  const [{ data: item, error: itemError }, { data: run, error: runError }] = await Promise.all([
    supabase
      .from("pipeline_items")
      .select("id,source_key,output")
      .eq("id", itemId)
      .eq("run_id", job.run_id)
      .single(),
    supabase.from("pipeline_runs").select("mode").eq("id", job.run_id).single(),
  ]);
  if (itemError) throw new Error(`promotion item: ${itemError.message}`);
  if (runError) throw new Error(`pipeline run: ${runError.message}`);
  if (run.mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    throw new Error("Active pipeline processing is disabled");
  }

  const output = (item.output || {}) as Record<string, unknown>;
  const isTech = outputType === "tech-editorial" || output.topic === "tech";
  const destination = isTech ? "tech_news_items" : "topic_news_items";
  const row = isTech ? techRow(output) : topicRow(output);
  if (!row.content_hash || !row.url || !row.title) {
    throw new Error("Promotion output is missing required fields");
  }

  if (run.mode === "shadow") {
    const { error } = await supabase.from("migration_shadow_outputs").upsert(
      {
        run_id: job.run_id,
        pipeline_item_id: item.id,
        output_type: `promotion:${destination}`,
        source_key: item.source_key,
        payload: { destination, row },
      },
      { onConflict: "run_id,output_type,source_key" },
    );
    if (error) throw new Error(`promotion shadow output: ${error.message}`);
  } else {
    const { error } = await supabase.from(destination).upsert(row, { onConflict: "content_hash" });
    if (error) throw new Error(`promotion ${destination}: ${error.message}`);
    const { error: cleanupError } = await supabase
      .from("editorial_backlog")
      .delete()
      .eq("content_hash", item.source_key);
    if (cleanupError) throw new Error(`promotion cleanup: ${cleanupError.message}`);
  }

  await supabase
    .from("pipeline_items")
    .update({ state: "promoted", updated_at: new Date().toISOString() })
    .eq("id", item.id);

  return {
    itemId,
    destination,
    mode: run.mode,
    imageStatus: nullableString(output.image_status),
  };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }
  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const started = Date.now();
  const supabase = createAdminClient();
  const worker = `promotion-worker:${crypto.randomUUID()}`;
  let job: PipelineJob | null = null;

  try {
    job = await claimOne(supabase, worker, JOB_TYPES);
    if (!job) return json({ ok: true, claimed: false });
    const result = await processPromotion(supabase, job);
    await completeJob(supabase, worker, job.id, result);
    await finishRunIfIdle(supabase, job.run_id);
    return json({
      ok: true,
      claimed: true,
      jobId: job.id,
      runId: job.run_id,
      wallTimeMs: Date.now() - started,
      result,
    });
  } catch (error) {
    const message = errorMessage(error).slice(0, 1_000);
    let state = "unclaimed";
    if (job) {
      state = await retryJob(supabase, worker, job.id, message, true).catch(() => "retry_failed");
      await finishRunIfIdle(supabase, job.run_id).catch(() => false);
    }
    console.error(
      JSON.stringify({
        event: "promotion_worker_failed",
        jobId: job?.id,
        runId: job?.run_id,
        state,
        message,
        wallTimeMs: Date.now() - started,
      }),
    );
    return json(
      {
        ok: false,
        jobId: job?.id,
        runId: job?.run_id,
        state,
        error: message,
      },
      500,
    );
  }
});
