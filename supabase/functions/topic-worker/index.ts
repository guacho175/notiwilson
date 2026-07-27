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
import { fetchTopicFeeds, TOPIC_CONFIGS } from "../_shared/topic-feeds.ts";

const JOB_TYPES = ["topic-rss", "topic-enrich"];

function isPermanentArticleError(message: string): boolean {
  return (
    message.startsWith("Readability extracted only ") ||
    message.startsWith("Unsupported article content type:") ||
    message === "Article HTML exceeds 5 MB"
  );
}

async function processTopicRss(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const topic = typeof job.payload.topic === "string" ? job.payload.topic : "";
  const config = TOPIC_CONFIGS[topic];
  if (!config) throw new Error(`Unknown topic ${topic}`);
  const itemLimit = Math.min(Math.max(Number(job.payload.itemLimit) || 4, 1), 12);
  const fetched = await fetchTopicFeeds(topic, itemLimit * 3);
  const hashes = fetched.items.map((item) => item.hash);
  const existing = new Set<string>();

  if (hashes.length > 0) {
    const [{ data: finalRows }, { data: backlogRows }] = await Promise.all([
      supabase.from("topic_news_items").select("content_hash").in("content_hash", hashes),
      supabase.from("editorial_backlog").select("content_hash").in("content_hash", hashes),
    ]);
    for (const row of [...(finalRows || []), ...(backlogRows || [])]) {
      existing.add(row.content_hash);
    }
  }
  const fresh = fetched.items.filter((item) => !existing.has(item.hash)).slice(0, itemLimit);

  if (fresh.length > 0) {
    const { error } = await supabase.from("pipeline_items").upsert(
      fresh.map((item) => ({
        run_id: job.run_id,
        item_type: `topic:${topic}`,
        source_key: item.hash,
        source: item.source,
        title: item.title,
        url: item.url,
        published_at: item.publishedAt,
        state: "pending_extract",
        raw_payload: {
          topic,
          query: config.query,
          country: config.country,
          language: config.language,
          description: item.description,
          provider: "rss_direct",
          feedFocused: item.feedFocused,
        },
      })),
      { onConflict: "run_id,item_type,source_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(`pipeline_items: ${error.message}`);
  }

  const { data: rows, error: rowsError } = await supabase
    .from("pipeline_items")
    .select("id,source_key")
    .eq("run_id", job.run_id)
    .eq("item_type", `topic:${topic}`)
    .eq("state", "pending_extract")
    .order("created_at", { ascending: true })
    .limit(itemLimit);
  if (rowsError) throw new Error(`topic items load: ${rowsError.message}`);

  for (const row of rows || []) {
    const { error } = await supabase.from("pipeline_jobs").upsert(
      {
        run_id: job.run_id,
        job_type: "topic-enrich",
        idempotency_key: `${job.run_id}:topic-enrich:${row.source_key}`,
        payload: { itemId: row.id },
        priority: 20,
        max_attempts: 5,
      },
      { onConflict: "idempotency_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(`topic enrich enqueue: ${error.message}`);
  }
  await supabase
    .from("pipeline_runs")
    .update({
      status: "processing",
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", job.run_id);

  return {
    topic,
    fetched: fetched.items.length,
    feedErrors: fetched.errors,
    fresh: fresh.length,
    enrichJobs: rows?.length || 0,
  };
}

async function processTopicEnrich(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const itemId = typeof job.payload.itemId === "string" ? job.payload.itemId : "";
  if (!itemId) throw new Error("topic-enrich has no itemId");
  const [{ data: item, error: itemError }, { data: run, error: runError }] = await Promise.all([
    supabase
      .from("pipeline_items")
      .select("id,source_key,source,title,url,published_at,raw_payload")
      .eq("id", itemId)
      .eq("run_id", job.run_id)
      .single(),
    supabase.from("pipeline_runs").select("mode").eq("id", job.run_id).single(),
  ]);
  if (itemError) throw new Error(`topic item: ${itemError.message}`);
  if (runError) throw new Error(`pipeline run: ${runError.message}`);
  if (run.mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    throw new Error("Active pipeline processing is disabled");
  }

  const source = await extractArticle(item.url);
  const topic = String(item.raw_payload.topic || "");
  const query = String(item.raw_payload.query || "");
  const ai = await callGeminiTool({
    supabase,
    timeoutMs: 45_000,
    temperature: 0.35,
    maxTokens: 2_500,
    messages: [
      {
        role: "system",
        content:
          "Eres periodista editor en espanol. Redacta una noticia propia, neutral y original " +
          "de 420 a 550 palabras en 5-7 parrafos. Usa solo hechos del texto fuente, no inventes " +
          "ni copies frases. No menciones la IA ni el texto proporcionado. Devuelve metadatos SEO, " +
          "categoria, nivel de senal e image_keywords en ingles.",
      },
      {
        role: "user",
        content: `Tema: ${topic}\nBusqueda: ${query}\nMedio: ${item.source}\nURL: ${source.canonicalUrl}\n\nTexto fuente:\n${source.text}`,
      },
    ],
    tool: {
      name: "topic_article",
      description: "Redacta un articulo editorial propio.",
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
        state: "rejected",
        last_error: validated.reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id);
    return { itemId, status: "rejected", reason: validated.reason, model: ai.tag };
  }

  const article = validated.article;
  const output = {
    topic,
    query,
    country: item.raw_payload.country || null,
    language: item.raw_payload.language || "es",
    provider: "rss_direct",
    title: article.title,
    url: item.url,
    source: item.source,
    summary: article.summary,
    category: article.category,
    published_at: item.published_at,
    content_hash: item.source_key,
    signal_level: article.signal_level,
    signal_score: article.signal_score,
    signal_reason: article.signal_reason,
    source_canonical_url: source.canonicalUrl,
    source_author: source.author,
    source_word_count: source.wordCount,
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
        output_type: `topic:${topic}`,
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
        raw_metadata: {},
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
      payload: { itemId: item.id, outputType: `topic:${topic}` },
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
  const worker = `topic-worker:${crypto.randomUUID()}`;
  let job: PipelineJob | null = null;
  try {
    job = await claimOne(supabase, worker, JOB_TYPES);
    if (!job) return json({ ok: true, claimed: false }, 200);
    const result =
      job.job_type === "topic-rss"
        ? await processTopicRss(supabase, job)
        : await processTopicEnrich(supabase, job);
    await completeJob(supabase, worker, job.id, result);
    await finishRunIfIdle(supabase, job.run_id);
    return json({
      ok: true,
      claimed: true,
      jobId: job.id,
      jobType: job.job_type,
      runId: job.run_id,
      wallTimeMs: Date.now() - started,
      result,
    });
  } catch (error) {
    const message = errorMessage(error).slice(0, 1_000);
    let state = "unclaimed";
    if (job) {
      const itemId = String(job.payload.itemId || "");
      if (job.job_type === "topic-enrich" && itemId && isPermanentArticleError(message)) {
        await supabase
          .from("pipeline_items")
          .update({
            state: "rejected",
            last_error: message,
            updated_at: new Date().toISOString(),
          })
          .eq("id", itemId);
        await completeJob(supabase, worker, job.id, {
          itemId,
          status: "rejected",
          reason: message,
        });
        await finishRunIfIdle(supabase, job.run_id);
        return json({
          ok: true,
          claimed: true,
          jobId: job.id,
          jobType: job.job_type,
          runId: job.run_id,
          wallTimeMs: Date.now() - started,
          result: { itemId, status: "rejected", reason: message },
        });
      }
      await supabase
        .from("pipeline_items")
        .update({ last_error: message, updated_at: new Date().toISOString() })
        .eq("id", itemId);
      state = await retryJob(supabase, worker, job.id, message, true).catch(() => "retry_failed");
      await finishRunIfIdle(supabase, job.run_id).catch(() => false);
    }
    console.error(
      JSON.stringify({
        event: "topic_worker_failed",
        jobId: job?.id,
        jobType: job?.job_type,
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
        jobType: job?.job_type,
        runId: job?.run_id,
        state,
        error: message,
      },
      500,
    );
  }
});
