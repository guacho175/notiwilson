import { Readability } from "npm:@mozilla/readability@0.6.0";
import { createClient } from "npm:@supabase/supabase-js@2.104.1";
import { parseHTML } from "npm:linkedom@0.18.12";
import { configuredGeminiModels, supportsSamplingParameters } from "../_shared/gemini.ts";
import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";

const DEFAULT_FEED = "https://blog.cloudflare.com/rss/";
const ALLOWED_FEEDS = new Set([
  "https://blog.cloudflare.com/rss/",
  "https://openai.com/news/rss.xml",
  "https://deepmind.google/blog/rss.xml",
]);
const STORAGE_BUCKET = "migration-artifacts";
const MAX_HTML_BYTES = 4_000_000;
const MAX_IMAGE_BYTES = 5_000_000;
const USER_AGENT = "SmartFeedReporter-MigrationSpike/1.0 (+https://github.com/notiwilson)";

type Stage = "bootstrap" | "rss" | "article" | "extract" | "gemini" | "storage" | "persist";

type FeedItem = {
  title: string;
  url: string;
};

type ExtractedArticle = {
  canonicalUrl: string;
  title: string;
  text: string;
  wordCount: number;
  imageUrl: string | null;
};

type GeminiResult = {
  model: string;
  summary: string;
};

type UploadedImage = {
  path: string;
  contentType: string;
  bytes: number;
  source: "article" | "generated";
};

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function memoryUsage(): Record<string, number> {
  const usage = Deno.memoryUsage();
  return {
    rss: usage.rss,
    heapTotal: usage.heapTotal,
    heapUsed: usage.heapUsed,
    external: usage.external,
  };
}

function decodeXml(value: string): string {
  return value
    .replace(/^<!\[CDATA\[|\]\]>$/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function parseFirstFeedItem(xml: string): FeedItem {
  const rssItem = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/i)?.[0];
  if (rssItem) {
    const title = tag(rssItem, "title");
    const url = tag(rssItem, "link");
    if (title && url) return { title, url };
  }

  const atomEntry = xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/i)?.[0];
  if (atomEntry) {
    const title = tag(atomEntry, "title");
    const alternate =
      atomEntry.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i)?.[1] ??
      atomEntry.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ??
      "";
    if (title && alternate) return { title, url: decodeXml(alternate) };
  }

  throw new Error("The feed did not contain a usable RSS or Atom item");
}

async function fetchText(
  url: string,
  accept: string,
  timeoutMs: number,
): Promise<{
  text: string;
  finalUrl: string;
}> {
  const response = await fetch(url, {
    headers: {
      Accept: accept,
      "User-Agent": USER_AGENT,
    },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}`);

  const contentLength = Number(response.headers.get("content-length") || "0");
  if (contentLength > MAX_HTML_BYTES)
    throw new Error(`Response is too large: ${contentLength} bytes`);

  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_HTML_BYTES) {
    throw new Error(`Response exceeded ${MAX_HTML_BYTES} bytes`);
  }
  return { text, finalUrl: response.url || url };
}

function metaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeXml(match[1]);
  }
  return null;
}

function extractArticle(html: string, finalUrl: string): ExtractedArticle {
  const { document } = parseHTML(html);
  const parsed = new Readability(document as unknown as Document, {
    charThreshold: 400,
  }).parse();
  const text = (parsed?.textContent || "").replace(/\s+/g, " ").trim();
  const wordCount = text ? text.split(/\s+/).length : 0;
  if (wordCount < 120) throw new Error(`Readability extracted only ${wordCount} words`);

  const canonicalHref =
    document.querySelector('link[rel="canonical"]')?.getAttribute("href") || finalUrl;
  const canonicalUrl = new URL(canonicalHref, finalUrl).toString();
  const rawImage =
    metaContent(html, "og:image") ||
    metaContent(html, "twitter:image") ||
    document.querySelector("article img")?.getAttribute("src") ||
    null;

  return {
    canonicalUrl,
    title: parsed?.title?.trim() || document.title || "",
    text: text.slice(0, 12_000),
    wordCount,
    imageUrl: rawImage ? new URL(rawImage, finalUrl).toString() : null,
  };
}

async function callGemini(article: ExtractedArticle): Promise<GeminiResult> {
  const apiKey = env("GOOGLE_GENERATIVE_AI_KEY");
  const models = configuredGeminiModels();
  const failures: string[] = [];

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text:
                      "Resume en español el siguiente artículo en 2 oraciones. " +
                      "No inventes información. Devuelve solo el resumen.\n\n" +
                      `Título: ${article.title}\n\nTexto: ${article.text.slice(0, 8_000)}`,
                  },
                ],
              },
            ],
            generationConfig: {
              ...(supportsSamplingParameters(model) ? { temperature: 0.1 } : {}),
              maxOutputTokens: 220,
            },
          }),
          signal: AbortSignal.timeout(45_000),
        },
      );

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240).replace(/\s+/g, " ");
        failures.push(`${model}: HTTP ${response.status} ${detail}`);
        continue;
      }

      const payload = await response.json();
      const summary = payload?.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "")
        .join("")
        .trim();
      if (!summary) {
        failures.push(`${model}: empty response`);
        continue;
      }
      return { model, summary: summary.slice(0, 1_000) };
    } catch (error) {
      failures.push(`${model}: ${errorMessage(error).slice(0, 240)}`);
    }
  }

  throw new Error(failures.join(" | "));
}

function contentTypeExtension(contentType: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("gif")) return "gif";
  if (contentType.includes("svg")) return "svg";
  return "jpg";
}

function fallbackSvg(title: string): Uint8Array {
  const safeTitle = title
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .slice(0, 90);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">` +
    `<rect width="1200" height="630" fill="#0f172a"/>` +
    `<text x="70" y="250" fill="#e2e8f0" font-family="Arial" font-size="42">Edge spike</text>` +
    `<text x="70" y="330" fill="#7dd3fc" font-family="Arial" font-size="28">${safeTitle}</text>` +
    `</svg>`;
  return new TextEncoder().encode(svg);
}

async function acquireImage(article: ExtractedArticle): Promise<{
  bytes: Uint8Array;
  contentType: string;
  source: "article" | "generated";
}> {
  if (article.imageUrl) {
    try {
      const response = await fetch(article.imageUrl, {
        headers: { "User-Agent": USER_AGENT, Accept: "image/*" },
        signal: AbortSignal.timeout(20_000),
      });
      const contentType = response.headers.get("content-type") || "";
      const contentLength = Number(response.headers.get("content-length") || "0");
      if (response.ok && contentType.startsWith("image/") && contentLength <= MAX_IMAGE_BYTES) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES) {
          return { bytes, contentType, source: "article" };
        }
      }
    } catch {
      // A deterministic SVG still validates the complete Storage upload path.
    }
  }

  return {
    bytes: fallbackSvg(article.title),
    contentType: "image/svg+xml",
    source: "generated",
  };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const startedAt = Date.now();
  const stageDurations: Record<string, number> = {};
  const memoryStart = memoryUsage();
  let stage: Stage = "bootstrap";
  let runId = crypto.randomUUID();
  let feedUrl = DEFAULT_FEED;

  const supabase = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const input = await request.json().catch(() => ({}));
    if (typeof input?.feedUrl === "string") feedUrl = input.feedUrl.trim();
    if (!ALLOWED_FEEDS.has(feedUrl)) {
      return json({ ok: false, error: "Feed URL is not allowlisted" }, 400);
    }

    const { data: inserted, error: insertError } = await supabase
      .from("edge_spike_runs")
      .insert({ feed_url: feedUrl })
      .select("id")
      .single();
    if (insertError) throw new Error(`Could not create evidence row: ${insertError.message}`);
    runId = inserted.id;

    const timed = async <T>(name: Stage, task: () => Promise<T>): Promise<T> => {
      stage = name;
      const started = performance.now();
      try {
        return await task();
      } finally {
        stageDurations[name] = Math.round(performance.now() - started);
      }
    };

    const feed = await timed("rss", async () => {
      const { text } = await fetchText(
        feedUrl,
        "application/rss+xml, application/atom+xml, application/xml, text/xml",
        20_000,
      );
      return parseFirstFeedItem(text);
    });

    const fetchedArticle = await timed("article", () =>
      fetchText(feed.url, "text/html,application/xhtml+xml", 20_000),
    );
    const article = await timed("extract", async () =>
      extractArticle(fetchedArticle.text, fetchedArticle.finalUrl),
    );
    const gemini = await timed("gemini", () => callGemini(article));

    const uploaded = await timed("storage", async (): Promise<UploadedImage> => {
      const acquired = await acquireImage(article);
      const path = `edge-spike/${runId}.${contentTypeExtension(acquired.contentType)}`;
      const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, acquired.bytes, {
        contentType: acquired.contentType,
        upsert: false,
      });
      if (error) throw new Error(`Storage upload failed: ${error.message}`);
      return {
        path,
        contentType: acquired.contentType,
        bytes: acquired.bytes.byteLength,
        source: acquired.source,
      };
    });

    stage = "persist";
    const wallTimeMs = Date.now() - startedAt;
    const memoryEnd = memoryUsage();
    const { error: updateError } = await supabase
      .from("edge_spike_runs")
      .update({
        status: "succeeded",
        rss_title: feed.title,
        rss_item_url: feed.url,
        canonical_url: article.canonicalUrl,
        extracted_title: article.title,
        extracted_word_count: article.wordCount,
        ai_provider: "google",
        ai_model: gemini.model,
        ai_summary: gemini.summary,
        storage_bucket: STORAGE_BUCKET,
        storage_path: uploaded.path,
        storage_content_type: uploaded.contentType,
        storage_bytes: uploaded.bytes,
        wall_time_ms: wallTimeMs,
        stage_durations_ms: stageDurations,
        memory_start: memoryStart,
        memory_end: memoryEnd,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runId);
    if (updateError) throw new Error(`Could not persist evidence: ${updateError.message}`);

    console.info(
      JSON.stringify({
        event: "edge_spike_succeeded",
        runId,
        wallTimeMs,
        stageDurations,
        imageSource: uploaded.source,
        imageBytes: uploaded.bytes,
        extractedWords: article.wordCount,
        model: gemini.model,
        memoryStart,
        memoryEnd,
      }),
    );

    return json({
      ok: true,
      runId,
      feed: { title: feed.title, url: feed.url },
      extraction: {
        canonicalUrl: article.canonicalUrl,
        title: article.title,
        wordCount: article.wordCount,
      },
      gemini: { model: gemini.model, summary: gemini.summary },
      storage: {
        bucket: STORAGE_BUCKET,
        path: uploaded.path,
        contentType: uploaded.contentType,
        bytes: uploaded.bytes,
        source: uploaded.source,
      },
      metrics: { wallTimeMs, stageDurations, memoryStart, memoryEnd },
    });
  } catch (error) {
    const message = errorMessage(error).slice(0, 1_000);
    const wallTimeMs = Date.now() - startedAt;
    const memoryEnd = memoryUsage();
    console.error(
      JSON.stringify({
        event: "edge_spike_failed",
        runId,
        stage,
        message,
        wallTimeMs,
        stageDurations,
        memoryStart,
        memoryEnd,
      }),
    );

    await supabase
      .from("edge_spike_runs")
      .update({
        status: "failed",
        wall_time_ms: wallTimeMs,
        stage_durations_ms: stageDurations,
        memory_start: memoryStart,
        memory_end: memoryEnd,
        error_stage: stage,
        error_message: message,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runId);

    return json({ ok: false, runId, stage, error: message }, 500);
  }
});
