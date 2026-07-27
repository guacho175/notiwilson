import { acquireEditorialImage, generateBrandedEditorialImage } from "../_shared/images.ts";
import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import {
  claimOne,
  completeJob,
  finishRunIfIdle,
  retryJob,
  type PipelineJob,
} from "../_shared/queue.ts";
import { createAdminClient, type AdminClient } from "../_shared/supabase.ts";
import { deleteR2Object, r2ConfigFrom, uploadNewsImage } from "../_shared/r2-storage.mjs";

const JOB_TYPES = ["image-acquire", "historical-image-regenerate"];
const HISTORICAL_TABLES = new Set(["tech_news_items", "topic_news_items", "sent_items"]);

type HistoricalAsset = {
  provider: string;
  provider_asset_key: string;
  source_url: string | null;
  attribution: string | null;
  license: string | null;
  r2_key: string;
  r2_url: string;
};

async function unavailableAssetKeys(supabase: AdminClient, assetKeys: string[]) {
  if (assetKeys.length === 0) return new Set<string>();
  const { data, error } = await supabase
    .from("news_image_assets")
    .select("provider_asset_key")
    .in("provider_asset_key", assetKeys);
  if (error) throw new Error(`historical image asset lookup: ${error.message}`);
  return new Set((data || []).map((row) => String(row.provider_asset_key)));
}

async function applyHistoricalAsset(
  supabase: AdminClient,
  contentHash: string,
  asset: HistoricalAsset,
  sourceSentItemId: string | null,
) {
  const migratedAt = new Date().toISOString();
  const editorialUpdate = {
    image_url: asset.r2_url,
    image_storage_key: asset.r2_key,
    image_storage_provider: "r2",
    image_migrated_at: migratedAt,
    image_provider: asset.provider,
    image_attribution: asset.attribution,
    image_generated_at: migratedAt,
    last_failure_reason: null,
    next_retry_at: null,
  };
  const sentUpdate = {
    image_url: asset.r2_url,
    image_storage_key: asset.r2_key,
    image_storage_provider: "r2",
    image_migrated_at: migratedAt,
  };
  const updates = await Promise.all([
    supabase.from("tech_news_items").update(editorialUpdate).eq("content_hash", contentHash),
    supabase.from("topic_news_items").update(editorialUpdate).eq("content_hash", contentHash),
    supabase.from("sent_items").update(sentUpdate).eq("content_hash", contentHash),
    sourceSentItemId
      ? supabase.from("sent_items").update(sentUpdate).eq("id", sourceSentItemId)
      : Promise.resolve({ error: null }),
  ]);
  const failed = updates.find((result) => result.error);
  if (failed?.error) throw new Error(`historical image projection update: ${failed.error.message}`);
}

async function processHistoricalImage(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const table = typeof job.payload.table === "string" ? job.payload.table : "";
  const id = typeof job.payload.id === "string" ? job.payload.id : "";
  const expectedHash = typeof job.payload.contentHash === "string" ? job.payload.contentHash : "";
  if (!HISTORICAL_TABLES.has(table) || !id || !expectedHash) {
    throw new Error("Invalid historical image job payload");
  }

  const columns =
    table === "sent_items"
      ? "id,content_hash,title,category,image_url,image_storage_provider"
      : table === "tech_news_items"
        ? "id,content_hash,title,article_title,category,image_keywords,image_url,image_storage_provider,source_sent_item_id"
        : "id,content_hash,title,article_title,category,image_keywords,image_url,image_storage_provider,country,topic";
  const { data: row, error: rowError } = await supabase
    .from(table)
    .select(columns)
    .eq("id", id)
    .eq("content_hash", expectedHash)
    .maybeSingle();
  if (rowError) throw new Error(`historical image source: ${rowError.message}`);
  if (!row) return { status: "source-missing", table, id, contentHash: expectedHash };

  const record = row as unknown as Record<string, unknown>;
  const sourceSentItemId =
    typeof record.source_sent_item_id === "string" ? record.source_sent_item_id : null;
  if (
    record.image_storage_provider === "r2" ||
    (typeof record.image_url === "string" &&
      record.image_url.startsWith("https://medianotiwilson.galindezdev.lat/"))
  ) {
    return { status: "already-r2", table, id, contentHash: expectedHash };
  }

  const { data: existingAsset, error: existingError } = await supabase
    .from("news_image_assets")
    .select("provider,provider_asset_key,source_url,attribution,license,r2_key,r2_url")
    .eq("content_hash", expectedHash)
    .maybeSingle();
  if (existingError) throw new Error(`historical image checkpoint: ${existingError.message}`);
  if (existingAsset) {
    await applyHistoricalAsset(
      supabase,
      expectedHash,
      existingAsset as HistoricalAsset,
      sourceSentItemId,
    );
    return {
      status: "checkpoint-restored",
      table,
      id,
      contentHash: expectedHash,
      provider: existingAsset.provider,
      storagePath: existingAsset.r2_key,
    };
  }

  const keywords =
    typeof record.image_keywords === "string"
      ? record.image_keywords
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
          .slice(0, 2)
      : [];
  const title = String(record.article_title || record.title || "").trim();
  const category = String(record.category || "").trim();
  const geographicContext = String(record.country || record.topic || "").trim();
  const queries = [...keywords, title, [category, geographicContext].filter(Boolean).join(" ")]
    .map((value) => value.replace(/\s+/g, " ").trim().slice(0, 120))
    .filter((value, index, values) => value && values.indexOf(value) === index)
    .slice(0, 3);

  const acquired: Awaited<ReturnType<typeof acquireEditorialImage>> = {
    image: null,
    errors: [],
  };
  for (const query of queries) {
    const attempt = await acquireEditorialImage(query, expectedHash, {
      includeBrandedFallback: false,
      providers: ["pexels", "wikimedia"],
      findUnavailableAssetKeys: (assetKeys) => unavailableAssetKeys(supabase, assetKeys),
    });
    acquired.errors.push(...attempt.errors.map((message) => `${query}: ${message}`));
    if (attempt.image) {
      acquired.image = attempt.image;
      break;
    }
  }
  if (!acquired.image) {
    acquired.image = generateBrandedEditorialImage(
      queries[0] || category || "Actualidad",
      expectedHash,
    );
  }

  const config = r2ConfigFrom((name: string) => Deno.env.get(name));
  const uploaded = await uploadNewsImage({
    config,
    body: acquired.image.bytes,
    contentType: acquired.image.contentType,
    identifier: expectedHash,
    prefix: "noticias/historicas",
    verifyPublic: true,
  });
  const asset: HistoricalAsset = {
    provider: acquired.image.provider,
    provider_asset_key: acquired.image.assetKey,
    source_url: acquired.image.sourceUrl,
    attribution: acquired.image.attribution,
    license: acquired.image.license,
    r2_key: uploaded.key,
    r2_url: uploaded.publicUrl,
  };
  const { error: assetError } = await supabase.from("news_image_assets").insert({
    content_hash: expectedHash,
    ...asset,
  });
  if (assetError) {
    if (!uploaded.alreadyExisted) {
      await deleteR2Object(config, uploaded.key).catch(() => undefined);
    }
    throw new Error(`historical image checkpoint insert: ${assetError.message}`);
  }

  await applyHistoricalAsset(supabase, expectedHash, asset, sourceSentItemId);
  return {
    status: "regenerated",
    table,
    id,
    contentHash: expectedHash,
    provider: asset.provider,
    providerAssetKey: asset.provider_asset_key,
    storagePath: asset.r2_key,
    bytes: acquired.image.bytes.byteLength,
    errors: acquired.errors,
  };
}

async function processImage(
  supabase: AdminClient,
  job: PipelineJob,
): Promise<Record<string, unknown>> {
  const itemId = typeof job.payload.itemId === "string" ? job.payload.itemId : "";
  const outputType =
    typeof job.payload.outputType === "string" ? job.payload.outputType : "editorial";
  if (!itemId) throw new Error("image-acquire has no itemId");

  const [{ data: item, error: itemError }, { data: run, error: runError }] = await Promise.all([
    supabase
      .from("pipeline_items")
      .select("id,source_key,title,output")
      .eq("id", itemId)
      .eq("run_id", job.run_id)
      .single(),
    supabase.from("pipeline_runs").select("mode").eq("id", job.run_id).single(),
  ]);
  if (itemError) throw new Error(`image item: ${itemError.message}`);
  if (runError) throw new Error(`pipeline run: ${runError.message}`);
  if (run.mode === "active" && Deno.env.get("PIPELINE_ACTIVE_ENABLED") !== "true") {
    throw new Error("Active pipeline processing is disabled");
  }

  const output = (item.output || {}) as Record<string, unknown>;
  const keywords = String(output.image_keywords || "");
  const topic = String(output.topic || "");
  const topicFallback =
    topic === "tech"
      ? "technology innovation"
      : topic.includes("terremoto")
        ? "earthquake seismograph"
        : topic.includes("chile")
          ? "Chile Santiago"
          : "journalism news";
  const keywordQueries = keywords
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 3);
  const queries = [
    ...keywordQueries,
    String(output.article_title || output.title || item.title || ""),
    String(output.category || ""),
    topicFallback,
  ]
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter((value, index, values) => value && values.indexOf(value) === index);
  const acquired: Awaited<ReturnType<typeof acquireEditorialImage>> = {
    image: null,
    errors: [],
  };
  for (const query of queries) {
    const attempt = await acquireEditorialImage(query, item.source_key, {
      includeBrandedFallback: false,
    });
    acquired.errors.push(...attempt.errors.map((message) => `${query}: ${message}`));
    if (attempt.image) {
      acquired.image = attempt.image;
      break;
    }
  }
  if (!acquired.image) {
    acquired.image = generateBrandedEditorialImage(queries[0] || topicFallback, item.source_key);
  }
  let imageUrl: string | null = null;
  let storagePath: string | null = null;
  let imageChecksum: string | null = null;
  let storageConfig: ReturnType<typeof r2ConfigFrom> | null = null;
  let uploadedAlreadyExisted = false;
  let uploadError: string | null = null;

  if (acquired.image) {
    try {
      const config = r2ConfigFrom((name: string) => Deno.env.get(name));
      storageConfig = config;
      const uploaded = await uploadNewsImage({
        config,
        body: acquired.image.bytes,
        contentType: acquired.image.contentType,
        identifier: item.source_key,
        prefix: run.mode === "shadow" ? `shadow/${job.run_id}` : "noticias",
        verifyPublic: true,
      });
      storagePath = uploaded.key;
      imageUrl = uploaded.publicUrl;
      imageChecksum = uploaded.checksumSha256;
      uploadedAlreadyExisted = uploaded.alreadyExisted;
    } catch (error) {
      uploadError = error instanceof Error ? error.message : String(error);
    }
  }

  const imageOutput = {
    ...output,
    image_status: imageUrl ? "ready" : "failed",
    image_url: imageUrl,
    image_storage_key: storagePath,
    image_storage_provider: imageUrl ? "r2" : null,
    image_checksum_sha256: imageChecksum,
    image_provider: imageUrl ? acquired.image?.provider || null : null,
    image_attribution: imageUrl ? acquired.image?.attribution || null : null,
    image_license: imageUrl ? acquired.image?.license || null : null,
    image_source_url: imageUrl ? acquired.image?.sourceUrl || null : null,
    image_generated_at: new Date().toISOString(),
  };
  const errors = [...acquired.errors, ...(uploadError ? [`storage: ${uploadError}`] : [])];

  const { error: pipelineItemError } = await supabase
    .from("pipeline_items")
    .update({
      output: imageOutput,
      last_error: errors.length ? errors.join(" | ").slice(0, 1000) : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", item.id);
  if (pipelineItemError) {
    if (storageConfig && storagePath && !uploadedAlreadyExisted) {
      await deleteR2Object(storageConfig, storagePath).catch((cleanupError: unknown) =>
        console.error(
          "r2_orphan_cleanup_failed",
          cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
        ),
      );
    }
    throw new Error(`pipeline item image update: ${pipelineItemError.message}`);
  }

  if (run.mode === "shadow") {
    const { error } = await supabase.from("migration_shadow_outputs").upsert(
      {
        run_id: job.run_id,
        pipeline_item_id: item.id,
        output_type: `image:${outputType}`,
        source_key: item.source_key,
        payload: {
          ...imageOutput,
          storage_path: storagePath,
          acquisition_errors: errors,
        },
      },
      { onConflict: "run_id,output_type,source_key" },
    );
    if (error) throw new Error(`image shadow output: ${error.message}`);
  } else {
    const { error } = await supabase
      .from("editorial_backlog")
      .update({
        image_status: imageUrl ? "ready" : "failed",
        image_url: imageUrl,
        image_storage_key: storagePath,
        image_storage_provider: imageUrl ? "r2" : null,
        image_migrated_at: imageUrl ? new Date().toISOString() : null,
        image_provider: imageUrl ? acquired.image?.provider || null : null,
        image_attribution: imageUrl ? acquired.image?.attribution || null : null,
        image_generated_at: new Date().toISOString(),
      })
      .eq("content_hash", item.source_key);
    if (error) throw new Error(`editorial image update: ${error.message}`);

    // El dashboard público y el privado leen sent_items. Conservamos allí la misma
    // imagen editorial para que no dependa de fallbacks remotos ni cambie entre vistas.
    if (outputType === "tech-editorial" && imageUrl) {
      const sourceSentItemId =
        typeof imageOutput.source_sent_item_id === "string"
          ? imageOutput.source_sent_item_id
          : null;
      const update = supabase.from("sent_items").update({
        image_url: imageUrl,
        image_storage_key: storagePath,
        image_storage_provider: "r2",
        image_migrated_at: new Date().toISOString(),
      });
      const { error: sentItemError } = sourceSentItemId
        ? await update.eq("id", sourceSentItemId)
        : await update.eq("content_hash", item.source_key);
      if (sentItemError) throw new Error(`sent_items image update: ${sentItemError.message}`);
    }
  }

  const { error: promotionError } = await supabase.from("pipeline_jobs").upsert(
    {
      run_id: job.run_id,
      job_type: "promotion",
      idempotency_key: `${job.run_id}:promotion:${item.source_key}`,
      payload: { itemId: item.id, outputType },
      priority: 40,
      max_attempts: 5,
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true },
  );
  if (promotionError) throw new Error(`promotion enqueue: ${promotionError.message}`);

  return {
    itemId,
    status: imageUrl ? "ready" : "failed",
    provider: acquired.image?.provider || null,
    bytes: acquired.image?.bytes.byteLength || 0,
    storagePath,
    errors,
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
  const worker = `image-worker:${crypto.randomUUID()}`;
  let job: PipelineJob | null = null;

  try {
    job = await claimOne(supabase, worker, JOB_TYPES);
    if (!job) return json({ ok: true, claimed: false });
    const result =
      job.job_type === "historical-image-regenerate"
        ? await processHistoricalImage(supabase, job)
        : await processImage(supabase, job);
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
        event: "image_worker_failed",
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
