import { extractArticle } from "../_shared/article.ts";
import {
  EDITORIAL_ARTICLE_PROPERTIES,
  EDITORIAL_ARTICLE_REQUIRED,
  validateEditorialArticle,
} from "../_shared/editorial.ts";
import { callGeminiTool } from "../_shared/gemini.ts";
import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import {
  claimOne,
  completeJob,
  finishRunIfIdle,
  retryJob,
  type PipelineJob,
} from "../_shared/queue.ts";
import { createAdminClient, type AdminClient } from "../_shared/supabase.ts";

const JOB_TYPES = ["tech-editorial"];

function isPermanentArticleError(message: string): boolean {
  return (
    message.startsWith("Readability extracted only ") ||
    message.startsWith("Unsupported article content type:") ||
    message === "Article HTML exceeds 5 MB"
  );
}

async function rejectItem(
  supabase: AdminClient,
  job: PipelineJob,
  worker: string,
  itemId: string,
  reason: string,
) {
  await supabase
    .from("pipeline_items")
    .update({
      state: "editorial_rejected",
      last_error: reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", itemId);
  await completeJob(supabase, worker, job.id, {
    itemId,
    status: "rejected",
    reason,
  });
  await finishRunIfIdle(supabase, job.run_id);
}

async function processEditorial(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const itemId = typeof job.payload.itemId === "string" ? job.payload.itemId : "";
  if (!itemId) throw new Error("tech-editorial has no itemId");

  const [{ data: item, error: itemError }, { data: run, error: runError }] = await Promise.all([
    supabase
      .from("pipeline_items")
      .select("id,source_key,source,title,url,published_at,output")
      .eq("id", itemId)
      .eq("run_id", job.run_id)
      .single(),
    supabase.from("pipeline_runs").select("mode").eq("id", job.run_id).single(),
  ]);
  if (itemError) throw new Error(`tech item: ${itemError.message}`);
  if (runError) throw new Error(`pipeline run: ${runError.message}`);
  if (run.mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    throw new Error("Active pipeline processing is disabled");
  }

  const source = await extractArticle(item.url);
  const sourceOutput = (item.output || {}) as Record<string, unknown>;
  const ai = await callGeminiTool({
    supabase,
    timeoutMs: 45_000,
    temperature: 0.3,
    maxTokens: 2_500,
    messages: [
      {
        role: "system",
        content:
          "Eres periodista especializado en tecnologia. Redacta en espanol un articulo " +
          "propio, neutral y preciso de 420 a 550 palabras en 5-7 parrafos. Usa solo hechos " +
          "de la fuente, explica por que importa y no copies frases. No menciones la IA ni " +
          "el texto proporcionado. Devuelve metadatos SEO, senal editorial e image_keywords " +
          "visuales en ingles.",
      },
      {
        role: "user",
        content:
          `Categoria inicial: ${String(sourceOutput.category || "Otros")}\n` +
          `Medio: ${item.source}\nURL: ${source.canonicalUrl}\n\n` +
          `Texto fuente:\n${source.text}`,
      },
    ],
    tool: {
      name: "tech_editorial_article",
      description: "Redacta un articulo editorial tecnologico propio.",
      parameters: {
        type: "object",
        properties: EDITORIAL_ARTICLE_PROPERTIES,
        required: EDITORIAL_ARTICLE_REQUIRED,
        additionalProperties: false,
      },
    },
  });

  const validated = validateEditorialArticle(ai.parsed, source);
  if (!validated.ok) {
    await supabase
      .from("pipeline_items")
      .update({
        state: "editorial_rejected",
        last_error: validated.reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id);
    return {
      itemId,
      status: "rejected",
      reason: validated.reason,
      model: ai.tag,
    };
  }

  let sourceSentItemId: string | null = null;
  if (run.mode === "active") {
    const { data } = await supabase
      .from("sent_items")
      .select("id")
      .eq("content_hash", item.source_key)
      .maybeSingle();
    sourceSentItemId = data?.id || null;
  }

  const article = validated.article;
  const output = {
    topic: "tech",
    query: "tech",
    provider: "rss_direct",
    title: article.title,
    url: item.url,
    source: item.source,
    summary: article.summary,
    category: article.category,
    content_hash: item.source_key,
    signal_level: article.signal_level,
    signal_score: article.signal_score,
    signal_reason: article.signal_reason,
    source_sent_item_id: sourceSentItemId,
    source_canonical_url: source.canonicalUrl,
    source_author: source.author,
    source_word_count: source.wordCount,
    source_published_at: source.publishedAt || item.published_at,
    slug: `${article.slug}-${item.source_key.slice(0, 6)}`,
    article_title: article.title,
    article_summary: article.summary,
    article_body: article.body,
    article_word_count: article.word_count,
    seo_title: article.seo_title,
    seo_description: article.seo_description,
    image_keywords: article.image_keywords,
    enriched_at: new Date().toISOString(),
    ai_model: ai.tag,
  };

  await supabase
    .from("pipeline_items")
    .update({ state: "accepted", output, updated_at: new Date().toISOString() })
    .eq("id", item.id);

  if (run.mode === "shadow") {
    const { error } = await supabase.from("migration_shadow_outputs").upsert(
      {
        run_id: job.run_id,
        pipeline_item_id: item.id,
        output_type: "tech-editorial",
        source_key: item.source_key,
        payload: output,
      },
      { onConflict: "run_id,output_type,source_key" },
    );
    if (error) throw new Error(`shadow output: ${error.message}`);
  } else {
    const { error } = await supabase.from("editorial_backlog").upsert(
      {
        ...output,
        article_status: "ready",
        image_status: "pending",
        image_url: null,
        retry_count: 0,
        last_attempt_at: new Date().toISOString(),
      },
      { onConflict: "content_hash" },
    );
    if (error) throw new Error(`editorial_backlog: ${error.message}`);
  }

  const { error: imageJobError } = await supabase.from("pipeline_jobs").upsert(
    {
      run_id: job.run_id,
      job_type: "image-acquire",
      idempotency_key: `${job.run_id}:image-acquire:${item.source_key}`,
      payload: { itemId: item.id, outputType: "tech-editorial" },
      priority: 30,
      max_attempts: 5,
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true },
  );
  if (imageJobError) throw new Error(`image enqueue: ${imageJobError.message}`);

  return {
    itemId,
    status: "accepted",
    words: article.word_count,
    model: ai.tag,
    mode: run.mode,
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
  const worker = `tech-editorial-worker:${crypto.randomUUID()}`;
  let job: PipelineJob | null = null;

  try {
    job = await claimOne(supabase, worker, JOB_TYPES);
    if (!job) return json({ ok: true, claimed: false });
    const result = await processEditorial(supabase, job);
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
    if (
      job &&
      job.job_type === "tech-editorial" &&
      typeof job.payload.itemId === "string" &&
      isPermanentArticleError(message)
    ) {
      await rejectItem(supabase, job, worker, job.payload.itemId, message);
      return json({
        ok: true,
        claimed: true,
        jobId: job.id,
        runId: job.run_id,
        wallTimeMs: Date.now() - started,
        result: {
          itemId: job.payload.itemId,
          status: "rejected",
          reason: message,
        },
      });
    }

    let state = "unclaimed";
    if (job) {
      state = await retryJob(supabase, worker, job.id, message, true).catch(() => "retry_failed");
      await finishRunIfIdle(supabase, job.run_id).catch(() => false);
    }
    console.error(
      JSON.stringify({
        event: "tech_editorial_worker_failed",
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
