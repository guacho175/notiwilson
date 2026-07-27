#!/usr/bin/env node
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";
import {
  publicObjectUrl,
  r2ConfigFrom,
  uploadNewsImage,
  validateImage,
} from "../supabase/functions/_shared/r2-storage.mjs";

const TABLES = [
  "sent_items",
  "tech_news_items",
  "topic_news_items",
  "editorial_backlog",
  "editorial_articles",
];
const STORAGE_URL_FRAGMENT = "/storage/v1/object/public/";

function parseArgs(argv) {
  const values = new Map();
  for (const argument of argv) {
    if (!argument.startsWith("--")) continue;
    const [key, ...rest] = argument.slice(2).split("=");
    values.set(key, rest.length ? rest.join("=") : true);
  }
  const number = (key, fallback, maximum) => {
    const raw = values.get(key);
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > maximum) {
      throw new Error(`--${key} must be an integer between 1 and ${maximum}`);
    }
    return parsed;
  };
  const limitRaw = values.get("limit");
  const limit = limitRaw === "all" ? Number.POSITIVE_INFINITY : number("limit", 100, 100_000);
  return {
    help: values.has("help"),
    apply: values.has("apply"),
    dryRun: values.has("dry-run") || !values.has("apply"),
    validateOnly: values.has("validate-only"),
    rollback: values.has("rollback"),
    resume: values.has("resume"),
    retryErrors: values.has("retry-errors"),
    confirmLargeRun: values.has("confirm-large-run"),
    batchSize: number("batch-size", 25, 100),
    pauseMs: number("pause-ms", 250, 60_000),
    limit,
    stateFile: typeof values.get("state-file") === "string" ? values.get("state-file") : null,
    envFile: typeof values.get("env-file") === "string" ? values.get("env-file") : null,
    outputDir:
      typeof values.get("output-dir") === "string"
        ? values.get("output-dir")
        : "migration-results/r2-news-images",
  };
}

function usage() {
  console.log(`Uso:
  node scripts/migrate-news-images-to-r2.mjs --dry-run --limit=100
  node scripts/migrate-news-images-to-r2.mjs --validate-only --limit=100
  node scripts/migrate-news-images-to-r2.mjs --rollback --state-file=<manifest.jsonl>

Opciones:
  --env-file=.env.r2       Carga variables sin imprimir sus valores.
  --limit=N|all            Máximo global; 'all' exige --confirm-large-run.
  --batch-size=N           1-100, por defecto 25.
  --pause-ms=N             Pausa entre objetos, por defecto 250 ms.
  --retry-errors            Reprocesa errores del --state-file indicado.
  --output-dir=<ruta>       Directorio de manifiestos (ignorado por git).

El modo por defecto es dry-run. La copia de blobs desde Supabase esta deshabilitada para
proteger el egress. Las imagenes nuevas se escriben directamente en R2.`);
}

async function loadEnvFile(file) {
  if (!file) return;
  const content = await readFile(path.resolve(file), "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]]) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function appendJson(file, value) {
  await appendFile(file, `${JSON.stringify(value)}\n`, "utf8");
}

async function readJsonLines(file) {
  const content = await readFile(path.resolve(file), "utf8");
  return content
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function safeRecord(row) {
  return {
    id: String(row.id),
    image_url: String(row.image_url || ""),
    image_storage_key: row.image_storage_key ? String(row.image_storage_key) : null,
    image_storage_provider: row.image_storage_provider ? String(row.image_storage_provider) : null,
  };
}

async function downloadSourceImage(url) {
  if (url.includes(STORAGE_URL_FRAGMENT) || /\.supabase\.co\/storage\/v1\/object\//i.test(url)) {
    throw new Error(
      "Supabase Storage downloads are disabled to protect egress. Regenerate from an image provider instead.",
    );
  }
  const response = await fetch(url, {
    headers: { Accept: "image/webp,image/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Source image HTTP ${response.status}`);
  const length = Number(response.headers.get("content-length") || 0);
  if (length > 8 * 1024 * 1024) throw new Error("Source image exceeds the 8 MiB migration limit");
  const body = await response.arrayBuffer();
  const validated = validateImage(body, {
    contentType: response.headers.get("content-type") || undefined,
  });
  return validated;
}

async function candidatePage(supabase, table, options, afterId) {
  const columns = "id,image_url,image_storage_key,image_storage_provider,image_migrated_at";
  let query = supabase.from(table).select(columns).not("image_url", "is", null).order("id");
  if (options.validateOnly) {
    query = query.eq("image_storage_provider", "r2");
  } else {
    query = query
      .like("image_url", `%${STORAGE_URL_FRAGMENT}%`)
      .or("image_storage_provider.is.null,image_storage_provider.neq.r2");
  }
  if (afterId) query = query.gt("id", afterId);
  return query.range(0, options.batchSize - 1);
}

async function rollback(supabase, options, manifestFile) {
  const records = (await readJsonLines(options.stateFile)).filter(
    (record) => record.status === "migrated" && record.oldUrl && record.newUrl,
  );
  let restored = 0;
  for (const record of records.slice(
    0,
    Number.isFinite(options.limit) ? options.limit : undefined,
  )) {
    if (!TABLES.includes(record.table)) continue;
    const { data: restoredRow, error } = await supabase
      .from(record.table)
      .update({
        image_url: record.oldUrl,
        image_storage_key: null,
        image_storage_provider: "supabase",
        image_migrated_at: null,
      })
      .eq("id", record.id)
      .eq("image_url", record.newUrl)
      .select("id")
      .maybeSingle();
    if (error || !restoredRow) {
      await appendJson(manifestFile, {
        ...record,
        status: "rollback-error",
        error: error?.message || "Current URL no longer matches the migration manifest",
      });
      continue;
    }
    restored += 1;
    await appendJson(manifestFile, {
      ...record,
      status: "rolled-back",
      at: new Date().toISOString(),
    });
  }
  return { restored, candidates: records.length };
}

async function migrateRecord({ supabase, r2, table, row, options, manifestFile }) {
  const record = safeRecord(row);
  if (options.validateOnly) {
    const expectedUrl = record.image_storage_key
      ? publicObjectUrl(r2, record.image_storage_key)
      : record.image_url;
    const response = await fetch(expectedUrl, { method: "HEAD", cache: "no-store" });
    const status = response.ok ? "valid" : "validation-error";
    await appendJson(manifestFile, {
      table,
      id: record.id,
      status,
      url: expectedUrl,
      httpStatus: response.status,
    });
    return status;
  }
  if (options.dryRun) {
    await appendJson(manifestFile, {
      table,
      id: record.id,
      status: "dry-run-candidate",
      oldUrl: record.image_url,
    });
    return "dry-run-candidate";
  }

  let uploaded = null;
  try {
    const image = await downloadSourceImage(record.image_url);
    uploaded = await uploadNewsImage({
      config: r2,
      body: image.data,
      contentType: image.contentType,
      identifier: `${table}-${record.id}`,
      prefix: "noticias/migradas",
      verifyPublic: true,
    });
    const migratedAt = new Date().toISOString();
    const { data: updated, error } = await supabase
      .from(table)
      .update({
        image_url: uploaded.publicUrl,
        image_storage_key: uploaded.key,
        image_storage_provider: "r2",
        image_migrated_at: migratedAt,
      })
      .eq("id", record.id)
      .eq("image_url", record.image_url)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`Database update: ${error.message}`);
    if (!updated)
      throw new Error("Database update skipped because the source URL changed concurrently");
    await appendJson(manifestFile, {
      table,
      id: record.id,
      status: "migrated",
      oldUrl: record.image_url,
      newUrl: uploaded.publicUrl,
      key: uploaded.key,
      sizeBytes: uploaded.sizeBytes,
      contentType: uploaded.contentType,
      checksumSha256: uploaded.checksumSha256,
      alreadyExisted: uploaded.alreadyExisted,
      migratedAt,
    });
    return "migrated";
  } catch (error) {
    await appendJson(manifestFile, {
      table,
      id: record.id,
      status: "error",
      oldUrl: record.image_url,
      pendingR2Key: uploaded?.key || null,
      pendingR2Url: uploaded?.publicUrl || null,
      error: error instanceof Error ? error.message : String(error),
    });
    return "error";
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();
  if (options.apply && !options.validateOnly && !options.rollback) {
    throw new Error(
      "Legacy Supabase-to-R2 copying is disabled to protect egress. New images already upload directly to R2.",
    );
  }
  if (options.rollback && !options.stateFile) throw new Error("--rollback requires --state-file");
  if (options.retryErrors && !options.stateFile)
    throw new Error("--retry-errors requires --state-file");
  if (!Number.isFinite(options.limit) && !options.confirmLargeRun) {
    throw new Error("--limit=all requires --confirm-large-run after reviewing the dry-run volume");
  }
  await loadEnvFile(options.envFile);
  const supabase = createClient(required("SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const r2 =
    options.dryRun && !options.validateOnly && !options.apply
      ? null
      : r2ConfigFrom((name) => process.env[name]);
  const outputDir = path.resolve(options.outputDir);
  await mkdir(outputDir, { recursive: true });
  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const manifestFile = path.join(
    outputDir,
    `${options.rollback ? "rollback" : "migration"}-${runId}.jsonl`,
  );
  const summaryFile = path.join(outputDir, `summary-${runId}.json`);
  await writeFile(manifestFile, "", { flag: "wx" });

  console.log(
    JSON.stringify({
      mode: options.rollback
        ? "rollback"
        : options.validateOnly
          ? "validate-only"
          : options.dryRun
            ? "dry-run"
            : "apply",
      limit: Number.isFinite(options.limit) ? options.limit : "all",
      batchSize: options.batchSize,
      manifestFile,
      warning:
        options.apply && !options.dryRun
          ? "La copia de blobs historicos desde Supabase esta deshabilitada."
          : undefined,
    }),
  );

  if (options.rollback) {
    const result = await rollback(supabase, options, manifestFile);
    await writeFile(summaryFile, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ...result, summaryFile }));
    return;
  }

  const counts = {};
  let processed = 0;
  if (options.retryErrors) {
    const retryRecords = (await readJsonLines(options.stateFile)).filter(
      (record) => record.status === "error" && TABLES.includes(record.table),
    );
    for (const retry of retryRecords.slice(
      0,
      Number.isFinite(options.limit) ? options.limit : undefined,
    )) {
      const result = await supabase
        .from(retry.table)
        .select("id,image_url,image_storage_key,image_storage_provider,image_migrated_at")
        .eq("id", retry.id)
        .maybeSingle();
      if (result.error || !result.data) {
        await appendJson(manifestFile, {
          ...retry,
          status: "retry-skipped",
          error: result.error?.message || "Record no longer exists",
        });
        continue;
      }
      const status = await migrateRecord({
        supabase,
        r2,
        table: retry.table,
        row: result.data,
        options,
        manifestFile,
      });
      counts[status] = (counts[status] || 0) + 1;
      processed += 1;
      if (!options.dryRun) await sleep(options.pauseMs);
    }
  }

  for (const table of options.retryErrors ? [] : TABLES) {
    let afterId = null;
    while (processed < options.limit) {
      const requested = Math.min(options.batchSize, options.limit - processed);
      const page = await candidatePage(
        supabase,
        table,
        { ...options, batchSize: requested },
        afterId,
      );
      if (page.error) throw new Error(`${table}: ${page.error.message}`);
      const rows = page.data || [];
      if (!rows.length) break;
      afterId = rows.at(-1).id;
      for (const row of rows) {
        const status = await migrateRecord({
          supabase,
          r2,
          table,
          row,
          options,
          manifestFile,
        });
        counts[status] = (counts[status] || 0) + 1;
        processed += 1;
        if (processed >= options.limit) break;
        if (!options.dryRun) await sleep(options.pauseMs);
      }
      if (rows.length < requested) break;
    }
    if (processed >= options.limit) break;
  }

  const summary = {
    completedAt: new Date().toISOString(),
    processed,
    counts,
    manifestFile,
    originalsDeleted: 0,
  };
  await writeFile(summaryFile, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ...summary, summaryFile }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
