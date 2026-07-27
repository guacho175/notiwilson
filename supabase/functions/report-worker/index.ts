import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import { callGeminiTool } from "../_shared/gemini.ts";
import {
  claimOne,
  completeJob,
  finishRunIfIdle,
  retryJob,
  type PipelineJob,
} from "../_shared/queue.ts";
import { contentHash, fetchTechFeeds } from "../_shared/rss.ts";
import { createAdminClient, type AdminClient } from "../_shared/supabase.ts";
import { buildReportMessages } from "../_shared/telegram.ts";

const JOB_TYPES = ["tech-rss", "tech-classify"];
const REPORT_SYSTEM_PROMPT =
  "Eres editor de un boletin de tecnologia en espanol. Clasifica cada noticia de forma exigente. " +
  "Prioriza IA, modelos, agentes, cloud, seguridad, hardware y movimientos de grandes empresas. " +
  "No inventes datos. Devuelve titulo traducido, resumen breve, categoria, relevancia y nivel de senal.";
const ITEM_PROPERTIES = {
  title_es: { type: "string" },
  summary: { type: "string" },
  category: { type: "string", enum: ["IA", "Cloud", "Eventos", "Otros"] },
  is_tech: { type: "boolean" },
  signal_level: { type: "string", enum: ["high", "medium", "low"] },
  signal_score: { type: "integer", minimum: 0, maximum: 100 },
  signal_reason: { type: "string" },
};
const ITEM_REQUIRED = [
  "title_es",
  "summary",
  "category",
  "is_tech",
  "signal_level",
  "signal_score",
  "signal_reason",
];
const CHILE_TIME_ZONE = "America/Santiago";

type DigestSourceItem = {
  title: string;
  summary: string | null;
  category: string | null;
  signal_score: number;
};

function chileDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CHILE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addCalendarDay(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function chileMidnightUtc(dateKey: string) {
  const reference = new Date(`${dateKey}T00:00:00.000Z`);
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
  return new Date(reference.getTime() - (representedAsUtc - reference.getTime())).toISOString();
}

function fallbackDailyDigest(items: DigestSourceItem[]) {
  const highlights = items.slice(0, 4).map((item) => item.title);
  return {
    summary:
      items.length === 1
        ? `La noticia tecnológica más relevante de la jornada es: ${highlights[0]}.`
        : `La jornada tecnológica está marcada por ${highlights.join("; ")}.`,
    highlights,
    model: "fallback",
  };
}

async function upsertDailyDigest(supabase: AdminClient) {
  const date = chileDateKey();
  const startIso = chileMidnightUtc(date);
  const endIso = chileMidnightUtc(addCalendarDay(date, 1));
  const { data, error } = await supabase
    .from("sent_items")
    .select("title,summary,category,signal_score")
    .gte("sent_at", startIso)
    .lt("sent_at", endIso)
    .order("signal_score", { ascending: false })
    .limit(40);
  if (error) throw new Error(`daily digest select: ${error.message}`);

  const items = (data || []) as DigestSourceItem[];
  if (items.length === 0) return null;
  let digest = fallbackDailyDigest(items);

  try {
    const ai = await callGeminiTool({
      supabase,
      timeoutMs: 35_000,
      maxAttempts: 4,
      temperature: 0.2,
      maxTokens: 900,
      messages: [
        {
          role: "system",
          content:
            "Eres editor ejecutivo de tecnología. Resume en español la jornada sin inventar datos. " +
            "Explica tendencias y relevancia en un párrafo claro, y selecciona hasta cuatro titulares clave.",
        },
        {
          role: "user",
          content: items
            .slice(0, 15)
            .map(
              (item, index) =>
                `${index + 1}. ${item.title}\nCategoría: ${item.category || "Otros"}\nResumen: ${item.summary || "Sin resumen"}`,
            )
            .join("\n\n"),
        },
      ],
      tool: {
        name: "daily_digest",
        description: "Genera el resumen ejecutivo tecnológico del día.",
        parameters: {
          type: "object",
          properties: {
            summary: { type: "string" },
            highlights: { type: "array", items: { type: "string" }, maxItems: 4 },
          },
          required: ["summary", "highlights"],
          additionalProperties: false,
        },
      },
    });
    const parsed = ai.parsed as { summary?: unknown; highlights?: unknown };
    if (typeof parsed.summary === "string" && Array.isArray(parsed.highlights)) {
      digest = {
        summary: parsed.summary.trim().slice(0, 900),
        highlights: parsed.highlights
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 4),
        model: ai.tag,
      };
    }
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "daily_digest_ai_fallback",
        date,
        message: errorMessage(error).slice(0, 300),
      }),
    );
  }

  const { error: upsertError } = await supabase.from("daily_digests").upsert(
    {
      digest_date: date,
      summary: digest.summary,
      highlights: digest.highlights,
      model: digest.model,
      generated_at: new Date().toISOString(),
    },
    { onConflict: "digest_date" },
  );
  if (upsertError) throw new Error(`daily digest upsert: ${upsertError.message}`);
  return { date, model: digest.model, highlights: digest.highlights.length };
}

function numberPayload(
  payload: Record<string, unknown>,
  key: string,
  fallback: number,
  minimum: number,
  maximum: number,
) {
  const value = Number(payload[key]);
  return Number.isFinite(value)
    ? Math.min(Math.max(Math.trunc(value), minimum), maximum)
    : fallback;
}

async function processRss(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const perFeedLimit = numberPayload(job.payload, "perFeedLimit", 4, 1, 8);
  const maxAgeHours = numberPayload(job.payload, "maxAgeHours", 24, 1, 72);
  const maxCandidates = numberPayload(job.payload, "maxCandidates", 40, 1, 40);
  const fetched = await fetchTechFeeds(perFeedLimit);
  const cutoff = Date.now() - maxAgeHours * 3_600_000;
  const seen = new Set<string>();
  const candidates = [];

  for (const item of fetched.items) {
    if (item.publishedAt && new Date(item.publishedAt).getTime() < cutoff) continue;
    const hash = await contentHash(item.title, item.url);
    if (seen.has(hash)) continue;
    seen.add(hash);
    candidates.push({ ...item, hash });
  }

  const hashes = candidates.map((item) => item.hash);
  const existing = new Set<string>();
  for (let index = 0; index < hashes.length; index += 100) {
    const { data, error } = await supabase
      .from("sent_items")
      .select("content_hash")
      .in("content_hash", hashes.slice(index, index + 100));
    if (error) throw new Error(`sent_items dedupe: ${error.message}`);
    for (const row of data || []) existing.add(row.content_hash);
  }
  const fresh = candidates.filter((item) => !existing.has(item.hash)).slice(0, maxCandidates);

  if (fresh.length > 0) {
    const { error } = await supabase.from("pipeline_items").upsert(
      fresh.map((item) => ({
        run_id: job.run_id,
        item_type: "tech-short",
        source_key: item.hash,
        source: item.source,
        title: item.title,
        url: item.url,
        published_at: item.publishedAt,
        state: "pending_ai",
        raw_payload: { description: item.description },
      })),
      { onConflict: "run_id,item_type,source_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(`pipeline_items insert: ${error.message}`);
  }

  const { data: itemRows, error: itemsError } = await supabase
    .from("pipeline_items")
    .select("id")
    .eq("run_id", job.run_id)
    .eq("item_type", "tech-short")
    .eq("state", "pending_ai")
    .order("created_at", { ascending: true });
  if (itemsError) throw new Error(`pipeline_items select: ${itemsError.message}`);

  const itemIds = (itemRows || []).map((row) => row.id);
  for (let index = 0; index < itemIds.length; index += 8) {
    const chunkNumber = Math.floor(index / 8);
    const { error } = await supabase.from("pipeline_jobs").upsert(
      {
        run_id: job.run_id,
        job_type: "tech-classify",
        idempotency_key: `${job.run_id}:tech-classify:${chunkNumber}`,
        payload: { itemIds: itemIds.slice(index, index + 8) },
        priority: 20,
        max_attempts: 5,
      },
      { onConflict: "idempotency_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(`classify enqueue: ${error.message}`);
  }

  await supabase
    .from("pipeline_runs")
    .update({
      status: "processing",
      started_at: new Date().toISOString(),
      metrics: {
        rssFetched: fetched.items.length,
        rssErrors: fetched.errors.length,
        freshCandidates: fresh.length,
        classifyJobs: Math.ceil(itemIds.length / 8),
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", job.run_id);

  return {
    fetched: fetched.items.length,
    feedErrors: fetched.errors,
    fresh: fresh.length,
    classifyJobs: Math.ceil(itemIds.length / 8),
  };
}

type ClassifiedItem = {
  index: number;
  title_es: string;
  summary: string;
  category: "IA" | "Cloud" | "Eventos" | "Otros";
  is_tech: boolean;
  signal_level: "high" | "medium" | "low";
  signal_score: number;
  signal_reason: string;
};

function validateClassified(value: unknown): ClassifiedItem[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as { items?: unknown }).items)) {
    throw new Error("Gemini returned an invalid batch");
  }
  return (value as { items: ClassifiedItem[] }).items.filter(
    (item) =>
      Number.isInteger(item.index) &&
      typeof item.title_es === "string" &&
      typeof item.summary === "string" &&
      typeof item.is_tech === "boolean" &&
      Number.isInteger(item.signal_score),
  );
}

async function processClassify(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const requestedIds = Array.isArray(job.payload.itemIds)
    ? job.payload.itemIds.filter((id): id is string => typeof id === "string").slice(0, 8)
    : [];
  if (requestedIds.length === 0) throw new Error("tech-classify has no itemIds");

  const { data: run, error: runError } = await supabase
    .from("pipeline_runs")
    .select("mode")
    .eq("id", job.run_id)
    .single();
  if (runError) throw new Error(`pipeline run: ${runError.message}`);
  if (run.mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    throw new Error("Active pipeline processing is disabled");
  }

  const { data: rows, error: rowsError } = await supabase
    .from("pipeline_items")
    .select("id,source_key,source,title,url,raw_payload")
    .in("id", requestedIds)
    .eq("run_id", job.run_id);
  if (rowsError) throw new Error(`pipeline item load: ${rowsError.message}`);
  if (!rows?.length) return { processed: 0, accepted: 0 };

  const userContent = rows
    .map(
      (row, index) =>
        `### Noticia ${index}\nTitulo: ${row.title}\nFuente: ${row.source}\nURL: ${row.url}\nDescripcion: ${String(row.raw_payload?.description || "").slice(0, 1500)}`,
    )
    .join("\n\n");
  const ai = await callGeminiTool({
    supabase,
    timeoutMs: 45_000,
    messages: [
      {
        role: "system",
        content: `${REPORT_SYSTEM_PROMPT} Devuelve un item por cada noticia y conserva su index.`,
      },
      { role: "user", content: userContent },
    ],
    tool: {
      name: "report_items",
      description: "Clasifica un lote de noticias tecnologicas.",
      parameters: {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                index: { type: "integer", minimum: 0 },
                ...ITEM_PROPERTIES,
              },
              required: ["index", ...ITEM_REQUIRED],
              additionalProperties: false,
            },
          },
        },
        required: ["items"],
        additionalProperties: false,
      },
    },
  });
  const classified = validateClassified(ai.parsed);
  let accepted = 0;
  const acceptedOutputs: Array<{
    title: string;
    url: string;
    summary: string;
    category: string;
  }> = [];

  for (const result of classified) {
    const row = rows[result.index];
    if (!row) continue;
    const isAccepted =
      result.is_tech &&
      ["high", "medium"].includes(result.signal_level) &&
      result.signal_score >= 70;
    const output = {
      title: result.title_es.trim().slice(0, 200),
      url: row.url,
      source: row.source,
      summary: result.summary.trim().slice(0, 500),
      category: result.category,
      content_hash: row.source_key,
      signal_level: result.signal_level,
      signal_score: result.signal_score,
      signal_reason: result.signal_reason.trim().slice(0, 180),
      ai_model: ai.tag,
    };

    const { error: updateError } = await supabase
      .from("pipeline_items")
      .update({
        state: isAccepted ? "accepted" : "filtered",
        output,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    if (updateError) throw new Error(`pipeline item update: ${updateError.message}`);

    if (!isAccepted) continue;
    accepted += 1;
    acceptedOutputs.push({
      title: output.title,
      url: output.url,
      summary: output.summary,
      category: output.category,
    });
    if (run.mode === "shadow") {
      const { error: shadowError } = await supabase.from("migration_shadow_outputs").upsert(
        {
          run_id: job.run_id,
          pipeline_item_id: row.id,
          output_type: "tech-short",
          source_key: row.source_key,
          payload: output,
        },
        { onConflict: "run_id,output_type,source_key" },
      );
      if (shadowError) throw new Error(`shadow output: ${shadowError.message}`);
    } else {
      const { ai_model: _aiModel, ...sentItem } = output;
      const { error: persistError } = await supabase
        .from("sent_items")
        .upsert(sentItem, { onConflict: "content_hash", ignoreDuplicates: true });
      if (persistError) throw new Error(`sent_items persist: ${persistError.message}`);
    }

    const { error: editorialJobError } = await supabase.from("pipeline_jobs").upsert(
      {
        run_id: job.run_id,
        job_type: "tech-editorial",
        idempotency_key: `${job.run_id}:tech-editorial:${row.source_key}`,
        payload: { itemId: row.id },
        priority: 25,
        max_attempts: 5,
      },
      { onConflict: "idempotency_key", ignoreDuplicates: true },
    );
    if (editorialJobError) {
      throw new Error(`tech editorial enqueue: ${editorialJobError.message}`);
    }
  }

  const messages = buildReportMessages(acceptedOutputs);
  if (messages.length > 0) {
    const { error } = await supabase.from("delivery_outbox").upsert(
      messages.map((text, index) => ({
        run_id: job.run_id,
        channel: "telegram",
        idempotency_key: `${job.run_id}:${job.id}:telegram:${index}`,
        payload: {
          mode: run.mode,
          deliveryType: "report",
          text,
        },
        max_attempts: 5,
      })),
      { onConflict: "idempotency_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(`telegram outbox: ${error.message}`);
  }

  return {
    processed: rows.length,
    accepted,
    telegramMessages: messages.length,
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
  const worker = `report-worker:${crypto.randomUUID()}`;
  let job: PipelineJob | null = null;

  try {
    job = await claimOne(supabase, worker, JOB_TYPES);
    if (!job) return json({ ok: true, claimed: false }, 200);

    const result =
      job.job_type === "tech-rss"
        ? await processRss(supabase, job)
        : await processClassify(supabase, job);
    await completeJob(supabase, worker, job.id, result);
    const runFinished = await finishRunIfIdle(supabase, job.run_id);
    let dailyDigest: Record<string, unknown> | null = null;
    if (runFinished) {
      const { data: run } = await supabase
        .from("pipeline_runs")
        .select("mode")
        .eq("id", job.run_id)
        .maybeSingle();
      if (run?.mode === "active") {
        dailyDigest = await upsertDailyDigest(supabase).catch((error) => ({
          error: errorMessage(error).slice(0, 300),
        }));
      }
    }

    const wallTimeMs = Date.now() - started;
    console.info(
      JSON.stringify({
        event: "report_worker_completed",
        worker,
        jobId: job.id,
        jobType: job.job_type,
        runId: job.run_id,
        wallTimeMs,
        result,
        dailyDigest,
      }),
    );
    return json({
      ok: true,
      claimed: true,
      jobId: job.id,
      jobType: job.job_type,
      runId: job.run_id,
      wallTimeMs,
      result,
      dailyDigest,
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
        event: "report_worker_failed",
        worker,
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
