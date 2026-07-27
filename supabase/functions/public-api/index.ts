import { createClient } from "npm:@supabase/supabase-js@2.104.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};
const NO_STORE = "no-store";
const LIST_CACHE = "public, max-age=60, s-maxage=60, stale-while-revalidate=300";
const EDITORIAL_LIST_CACHE = "public, max-age=600, s-maxage=600, stale-while-revalidate=1200";
const DETAIL_CACHE = "public, max-age=300, s-maxage=600, stale-while-revalidate=1200";
const READER_CACHE = "public, max-age=300, s-maxage=300, stale-while-revalidate=900";
const DEFAULT_TOPIC = {
  chile: "chile-actualidad",
};
const EDITORIAL_COUNTRY = {
  chile: "CL",
  venezuela: "VE",
} as const;
const SIGNAL_VALUES = new Set(["high", "medium", "low"]);
const TECH_LIST_COLUMNS =
  "id,slug,title,article_title,summary,article_summary,article_word_count,category,source,source_author,source_canonical_url,url,image_url,source_published_at,enriched_at,seo_title,seo_description,published_at,updated_at,byline,tags,excerpt,primary_keyword,secondary_keywords,image_alt,og_title,og_description,canonical_url,sources,related_articles";
const TOPIC_EDITORIAL_LIST_COLUMNS =
  "id,slug,title,article_title,summary,article_summary,article_word_count,category,country,language,source,source_author,source_canonical_url,url,image_url,published_at,enriched_at,seo_title,seo_description";
const TOPIC_COLUMNS =
  "id,topic,title,url,source,summary,category,image_url,published_at,found_at,country,language,signal_level,signal_score,signal_reason";
const NEWS_COLUMNS =
  "id,title,url,source,summary,category,sent_at,image_url,signal_level,signal_score,signal_reason";
const CHILE_TIME_ZONE = "America/Santiago";

export function isLegacySupabaseStorageUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.length === 0) return false;
  const candidates = [value];
  try {
    candidates.push(decodeURIComponent(value));
  } catch {
    // An invalid encoded URL cannot hide a valid public Supabase Storage path.
  }
  return candidates.some((candidate) =>
    /(?:^|\/\/)[^/?#]*\.supabase\.co\/storage\/v1\/object\//i.test(candidate),
  );
}

function sanitizePublicPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizePublicPayload);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      key,
      key === "image_url" && isLegacySupabaseStorageUrl(entry)
        ? null
        : sanitizePublicPayload(entry),
    ]),
  );
}

function json(body: unknown, status = 200, cacheControl = NO_STORE, extra?: HeadersInit) {
  const headers = new Headers(extra);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", cacheControl);
  return new Response(JSON.stringify(sanitizePublicPayload(body)), { status, headers });
}

function xml(body: string, cacheControl = EDITORIAL_LIST_CACHE) {
  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", "application/xml; charset=utf-8");
  headers.set("Cache-Control", cacheControl);
  return new Response(body, { status: 200, headers });
}

export function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function readPositiveInt(value: string | null, fallback: number, maximum: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

function readText(value: string | null, maximum: number): string | null {
  const text = value?.trim();
  return text ? text.slice(0, maximum) : null;
}

function readSearch(value: string | null, maximum = 100): string | null {
  const text = readText(value, maximum);
  if (!text) return null;
  return (
    text
      .replace(/[^\p{L}\p{N}\s._-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim() || null
  );
}

function readDate(value: string | null, param: string, endOfDay = false) {
  const text = value?.trim();
  if (!text) return { iso: null as string | null, error: null as string | null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return {
      iso: `${text}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`,
      error: null,
    };
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    return {
      iso: null,
      error: `Parametro '${param}' invalido. Usa YYYY-MM-DD o ISO 8601.`,
    };
  }
  return { iso: date.toISOString(), error: null };
}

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
  const offset = representedAsUtc - reference.getTime();
  return new Date(reference.getTime() - offset).toISOString();
}

function readDateKey(value: string | null) {
  const dateKey = value?.trim() || chileDateKey();
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : null;
}

function routePath(url: URL): string {
  const marker = "/public-api";
  const markerIndex = url.pathname.indexOf(marker);
  if (markerIndex >= 0) return url.pathname.slice(markerIndex + marker.length) || "/";
  return url.pathname.replace(/^\/api\/public/, "") || "/";
}

function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

async function sha256(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function mapTechList(row: Record<string, unknown>) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.article_title || row.title,
    article_title: row.article_title,
    summary: row.article_summary || row.summary,
    article_summary: row.article_summary,
    article_word_count: row.article_word_count,
    category: row.category,
    source: row.source,
    source_author: row.source_author,
    source_url: row.source_canonical_url || row.url,
    image_url: row.image_url,
    published_at: row.published_at || row.source_published_at,
    generated_at: row.enriched_at,
    updated_at: row.updated_at,
    seo_title: row.seo_title,
    seo_description: row.seo_description,
    byline: row.byline,
    tags: row.tags,
    excerpt: row.excerpt,
    primary_keyword: row.primary_keyword,
    secondary_keywords: row.secondary_keywords,
    image_alt: row.image_alt,
    og_title: row.og_title,
    og_description: row.og_description,
    canonical_url: row.canonical_url,
    sources: row.sources,
    related_articles: row.related_articles,
  };
}

function mapTopicEditorialList(row: Record<string, unknown>) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.article_title || row.title,
    article_title: row.article_title,
    summary: row.article_summary || row.summary,
    article_summary: row.article_summary,
    article_word_count: row.article_word_count,
    category: row.category,
    country: row.country,
    language: row.language,
    image_url: row.image_url,
    published_at: row.published_at,
    generated_at: row.enriched_at,
    seo_title: row.seo_title,
    seo_description: row.seo_description,
  };
}

function missingSchema(message: string): boolean {
  const normalized = message.toLowerCase();
  return [
    "schema cache",
    "article_status",
    "article_body",
    "article_title",
    "does not exist",
    "column",
  ].some((fragment) => normalized.includes(fragment));
}

function createAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) throw new Error("Supabase runtime credentials are unavailable");
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function checkRateLimit(
  request: Request,
  path: string,
  supabase: ReturnType<typeof createAdminClient>,
): Promise<Response | null> {
  const keyHash = await sha256(`${clientIp(request)}\n${path.split("/")[1] || "root"}`);
  const { data, error } = await supabase.rpc("consume_public_api_rate_limit", {
    p_key_hash: keyHash,
    p_window_seconds: 60,
    p_max_requests: 60,
  });
  if (error) {
    console.error("public-api rate limit error", error.message);
    return json({ ok: false, error: "No se pudo validar el limite de solicitudes." }, 503);
  }
  const result = data?.[0];
  if (result?.allowed !== false) return null;
  const retryAfter = Math.max(
    Math.ceil((new Date(result.reset_at).getTime() - Date.now()) / 1000),
    1,
  );
  return json(
    { ok: false, error: "Demasiadas peticiones. Por favor, intente mas tarde." },
    429,
    NO_STORE,
    { "Retry-After": String(retryAfter) },
  );
}

async function listEditorial(
  url: URL,
  supabase: ReturnType<typeof createAdminClient>,
  kind: "tech" | "chile" | "venezuela",
) {
  const page = readPositiveInt(url.searchParams.get("page"), 1, 1000);
  const limit = readPositiveInt(url.searchParams.get("limit"), 20, 100);
  const offset = (page - 1) * limit;
  const category = readText(url.searchParams.get("category"), 80);
  const isTech = kind === "tech";
  const table: string = isTech ? "tech_news_items" : "topic_news_items";
  const columns: string = isTech ? TECH_LIST_COLUMNS : TOPIC_EDITORIAL_LIST_COLUMNS;

  let query = supabase
    .from(table)
    .select(columns)
    .order("found_at", { ascending: false })
    .range(offset, offset + limit);

  if (!isTech) {
    query = query.eq("country", EDITORIAL_COUNTRY[kind]);
    const topicParam = readText(url.searchParams.get("topic"), 120);
    const topic =
      topicParam === "all" ? null : topicParam || (kind === "chile" ? DEFAULT_TOPIC.chile : null);
    if (topic) query = query.eq("topic", topic);
  }
  if (category) query = query.eq("category", category);

  const { data, error } = await query;
  if (error) {
    if (missingSchema(error.message)) {
      return json({
        ok: true,
        data: [],
        pagination: { page, limit, total: 0, hasMore: false },
      });
    }
    throw error;
  }

  const rows = (data || []) as unknown as Record<string, unknown>[];
  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  return json(
    {
      ok: true,
      data: rows.map((row) => (isTech ? mapTechList(row) : mapTopicEditorialList(row))),
      pagination: { page, limit, total: null, hasMore },
    },
    200,
    EDITORIAL_LIST_CACHE,
  );
}

async function detailEditorial(
  slug: string,
  supabase: ReturnType<typeof createAdminClient>,
  kind: "tech" | "chile" | "venezuela",
) {
  if (!slug) return json({ ok: false, error: "Slug requerido" }, 400);
  const isTech = kind === "tech";
  const decodedSlug = decodeURIComponent(slug).slice(0, 160);
  const { data, error } = isTech
    ? await supabase
        .from("tech_news_items")
        .select(`${TECH_LIST_COLUMNS},article_body`)
        .eq("slug", decodedSlug)
        .maybeSingle()
    : await supabase
        .from("topic_news_items")
        .select(`${TOPIC_EDITORIAL_LIST_COLUMNS},article_body`)
        .eq("slug", decodedSlug)
        .eq("country", EDITORIAL_COUNTRY[kind])
        .maybeSingle();

  if (error) {
    if (missingSchema(error.message)) {
      return json({ ok: false, error: "Noticia no encontrada" }, 404);
    }
    throw error;
  }
  if (!data) return json({ ok: false, error: "Noticia no encontrada" }, 404);

  const row = data as unknown as Record<string, unknown>;
  const mapped = isTech ? mapTechList(row) : mapTopicEditorialList(row);
  return json(
    {
      ok: true,
      data: {
        ...mapped,
        article_body: row.article_body ?? null,
        body: row.article_body ?? null,
      },
    },
    200,
    DETAIL_CACHE,
  );
}

async function techRss(supabase: ReturnType<typeof createAdminClient>) {
  const { data, error } = await supabase
    .from("tech_news_items")
    .select(
      "slug,title,article_title,summary,article_summary,article_body,published_at,source_published_at,canonical_url,updated_at",
    )
    .order("found_at", { ascending: false })
    .limit(50);
  if (error) throw error;

  const items = (data || [])
    .filter((item) => item.slug)
    .map((item) => {
      const link =
        item.canonical_url ||
        `https://noticias-orby-nexdigital.vercel.app/noticias/${encodeURIComponent(item.slug)}`;
      const published = item.published_at || item.source_published_at || item.updated_at;
      return `<item>
  <title>${escapeXml(item.article_title || item.title)}</title>
  <link>${escapeXml(link)}</link>
  <guid isPermaLink="true">${escapeXml(link)}</guid>
  ${published ? `<pubDate>${escapeXml(new Date(published).toUTCString())}</pubDate>` : ""}
  <description>${escapeXml(item.article_summary || item.summary || "")}</description>
</item>`;
    })
    .join("\n");

  return xml(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>NotiWilson — Tecnología</title>
  <link>https://noticias-orby-nexdigital.vercel.app/</link>
  <description>Análisis y noticias de tecnología en español.</description>
  <language>es-CL</language>
  ${items}
</channel>
</rss>`);
}

async function techSitemap(supabase: ReturnType<typeof createAdminClient>, newsOnly = false) {
  const threshold = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  let query = supabase
    .from("tech_news_items")
    .select("slug,canonical_url,published_at,source_published_at,updated_at")
    .order("found_at", { ascending: false });
  if (newsOnly) query = query.gte("published_at", threshold);
  const { data, error } = await query;
  if (error) throw error;

  const urls = (data || [])
    .filter((item) => item.slug)
    .map((item) => {
      const location =
        item.canonical_url ||
        `https://noticias-orby-nexdigital.vercel.app/noticias/${encodeURIComponent(item.slug)}`;
      const modified = item.updated_at || item.published_at || item.source_published_at;
      const news = newsOnly
        ? `<news:news>
      <news:publication>
        <news:name>NotiWilson</news:name>
        <news:language>es</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(item.published_at || item.source_published_at)}</news:publication_date>
    </news:news>`
        : "";
      return `<url>
    <loc>${escapeXml(location)}</loc>
    ${modified ? `<lastmod>${escapeXml(new Date(modified).toISOString())}</lastmod>` : ""}
    ${news}
  </url>`;
    })
    .join("\n");

  return xml(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${
    newsOnly ? ' xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"' : ""
  }>
  ${urls}
</urlset>`);
}

async function listNews(url: URL, supabase: ReturnType<typeof createAdminClient>) {
  const page = readPositiveInt(url.searchParams.get("page"), 1, 1000);
  const limit = readPositiveInt(url.searchParams.get("limit"), 25, 100);
  const offset = (page - 1) * limit;
  const category = readText(url.searchParams.get("category"), 80);
  const source = readText(url.searchParams.get("source"), 80);
  const signal = readText(url.searchParams.get("signal"), 20);
  const search = readSearch(url.searchParams.get("q"), 80);
  const from = readDate(url.searchParams.get("from"), "from");
  const to = readDate(url.searchParams.get("to"), "to", true);

  if (from.error) return json({ ok: false, error: from.error }, 400);
  if (to.error) return json({ ok: false, error: to.error }, 400);
  if (signal && !SIGNAL_VALUES.has(signal)) {
    return json({ ok: false, error: "Parametro 'signal' invalido. Usa high, medium o low." }, 400);
  }

  let query = supabase
    .from("sent_items")
    .select(NEWS_COLUMNS, { count: "exact" })
    .order("sent_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (category) {
    query =
      category.toLowerCase() === "otros"
        ? query.or("category.is.null,category.eq.Otros")
        : query.eq("category", category);
  }
  if (source) query = query.eq("source", source);
  if (signal) query = query.eq("signal_level", signal);
  if (from.iso) query = query.gte("sent_at", from.iso);
  if (to.iso) query = query.lte("sent_at", to.iso);
  if (search) {
    const pattern = `%${search}%`;
    query = query.or(`title.ilike.${pattern},summary.ilike.${pattern},source.ilike.${pattern}`);
  }

  const { data, error, count } = await query;
  if (error) throw error;
  const rows = data || [];
  const total = count ?? rows.length;
  return json(
    {
      ok: true,
      data: rows,
      pagination: {
        page,
        limit,
        total,
        hasMore: offset + rows.length < total,
      },
    },
    200,
    LIST_CACHE,
  );
}

async function listDailyNews(url: URL, supabase: ReturnType<typeof createAdminClient>) {
  const requestedDate = url.searchParams.get("date");
  const initialDate = readDateKey(requestedDate);
  if (!initialDate) {
    return json({ ok: false, error: "Parametro 'date' invalido. Usa YYYY-MM-DD." }, 400);
  }

  const page = readPositiveInt(url.searchParams.get("page"), 1, 1000);
  const limit = readPositiveInt(url.searchParams.get("limit"), 12, 50);
  const offset = (page - 1) * limit;
  const loadDate = (date: string) => {
    const startIso = chileMidnightUtc(date);
    const endIso = chileMidnightUtc(addCalendarDay(date, 1));
    return Promise.all([
      supabase
        .from("sent_items")
        .select(NEWS_COLUMNS)
        .gte("sent_at", startIso)
        .lt("sent_at", endIso)
        .order("sent_at", { ascending: false })
        .range(offset, offset + limit),
      supabase
        .from("daily_digests")
        .select("digest_date,summary,highlights,model,generated_at")
        .eq("digest_date", date)
        .maybeSingle(),
    ]);
  };

  let date = initialDate;
  const [[initialItems, initialDigest], recentDates] = await Promise.all([
    loadDate(date),
    supabase.rpc("list_recent_sent_item_dates", { p_limit: 90 }),
  ]);
  let items = initialItems;
  let digest = initialDigest;

  if (recentDates.error) throw recentDates.error;
  const availableDates = (recentDates.data || [])
    .map((item: { date_key?: string }) => String(item.date_key || ""))
    .filter((item: string) => /^\d{4}-\d{2}-\d{2}$/.test(item));

  // Durante la madrugada el dia chileno actual puede seguir vacio. Si el usuario no
  // eligio una fecha, abrimos la ultima edicion que realmente tiene noticias.
  if (
    !requestedDate &&
    (items.data || []).length === 0 &&
    availableDates[0] &&
    availableDates[0] !== date
  ) {
    date = availableDates[0];
    [items, digest] = await loadDate(date);
  }

  if (items.error) throw items.error;
  if (digest.error) throw digest.error;
  const pageItems = items.data || [];
  const hasMore = pageItems.length > limit;
  if (hasMore) pageItems.pop();

  return json(
    {
      ok: true,
      data: {
        date,
        items: pageItems,
        digest: digest.data || null,
        availableDates,
        pagination: { page, limit, total: null, hasMore },
      },
    },
    200,
    LIST_CACHE,
  );
}

async function readNewsItem(itemId: string, supabase: ReturnType<typeof createAdminClient>) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(itemId)) {
    return json({ ok: false, error: "Identificador de noticia invalido" }, 400);
  }

  const { data: item, error } = await supabase
    .from("sent_items")
    .select("id,title,url,summary,image_url,source")
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw error;
  if (!item) return json({ ok: false, error: "Noticia no encontrada" }, 404);

  const { data: editorial, error: editorialError } = await supabase
    .from("tech_news_items")
    .select("article_title,article_body,article_summary,image_url,source,source_canonical_url,url")
    .eq("source_sent_item_id", item.id)
    .maybeSingle();
  if (editorialError && !missingSchema(editorialError.message)) throw editorialError;

  const article = editorial
    ? {
        title: editorial.article_title || item.title,
        byline: editorial.source || item.source,
        excerpt: editorial.article_summary || item.summary,
        content_html: null,
        content_text: editorial.article_body,
        image_url: editorial.image_url || item.image_url,
        status: "success",
        error: null,
        url: editorial.source_canonical_url || editorial.url || item.url,
        translated: true,
      }
    : {
        title: item.title,
        byline: item.source,
        excerpt: item.summary,
        content_html: null,
        content_text: item.summary,
        image_url: item.image_url,
        status: item.summary ? "summary" : "fallback",
        error: null,
        url: item.url,
        translated: null,
      };

  return json({ ok: true, data: { article } }, 200, READER_CACHE);
}

async function listTopicNews(url: URL, supabase: ReturnType<typeof createAdminClient>) {
  const page = readPositiveInt(url.searchParams.get("page"), 1, 1000);
  const limit = readPositiveInt(url.searchParams.get("limit"), 20, 100);
  const offset = (page - 1) * limit;
  const topic = readText(url.searchParams.get("topic"), 120);
  const country = readText(url.searchParams.get("country"), 8)?.toUpperCase() || null;
  const category = readText(url.searchParams.get("category"), 80);
  const signal = readText(url.searchParams.get("signal"), 20);
  const search = readSearch(url.searchParams.get("q"));
  const from = readDate(url.searchParams.get("from"), "from");
  const to = readDate(url.searchParams.get("to"), "to", true);

  if (from.error) return json({ ok: false, error: from.error }, 400);
  if (to.error) return json({ ok: false, error: to.error }, 400);
  if (signal && !SIGNAL_VALUES.has(signal)) {
    return json({ ok: false, error: "Parametro 'signal' invalido. Usa high, medium o low." }, 400);
  }

  let query = supabase
    .from("topic_news_items")
    .select(TOPIC_COLUMNS, { count: "exact" })
    .order("found_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (topic) query = query.eq("topic", topic);
  if (country) query = query.eq("country", country);
  if (category) {
    query =
      category.toLowerCase() === "otros"
        ? query.or("category.is.null,category.eq.Otros")
        : query.eq("category", category);
  }
  if (signal) query = query.eq("signal_level", signal);
  if (from.iso) query = query.gte("published_at", from.iso);
  if (to.iso) query = query.lte("published_at", to.iso);
  if (search) {
    const pattern = `%${search}%`;
    query = query.or(`title.ilike.${pattern},summary.ilike.${pattern},source.ilike.${pattern}`);
  }

  const { data, error, count } = await query;
  if (error) throw error;
  const rows = data || [];
  const total = count ?? rows.length;
  return json(
    {
      ok: true,
      data: rows,
      pagination: {
        page,
        limit,
        total,
        hasMore: offset + rows.length < total,
      },
    },
    200,
    LIST_CACHE,
  );
}

export function createPublicApiHandler(
  options: { supabase?: ReturnType<typeof createAdminClient> } = {},
) {
  return async (request: Request) => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET") {
      return json({ ok: false, error: "Method not allowed" }, 405);
    }

    const url = new URL(request.url);
    const path = routePath(url).replace(/\/+$/, "") || "/";
    const supabase = options.supabase || createAdminClient();
    const limited = await checkRateLimit(request, path, supabase);
    if (limited) return limited;

    try {
      if (path === "/news") return await listNews(url, supabase);
      if (path === "/daily-news") return await listDailyNews(url, supabase);
      if (path === "/topic-news") return await listTopicNews(url, supabase);
      if (path === "/tech-news") return await listEditorial(url, supabase, "tech");
      if (path === "/tech-news/rss.xml") return await techRss(supabase);
      if (path === "/tech-news/sitemap.xml") return await techSitemap(supabase);
      if (path === "/tech-news/sitemap-news.xml") return await techSitemap(supabase, true);
      if (path === "/chile-news") return await listEditorial(url, supabase, "chile");
      if (path === "/venezuela-news") {
        return await listEditorial(url, supabase, "venezuela");
      }

      const detail = path.match(/^\/(tech-news|chile-news|venezuela-news)\/([^/]+)$/);
      if (detail) {
        const kind =
          detail[1] === "tech-news" ? "tech" : detail[1] === "chile-news" ? "chile" : "venezuela";
        return await detailEditorial(detail[2], supabase, kind);
      }

      const reader = path.match(/^\/reader\/([^/]+)$/);
      if (reader) return await readNewsItem(decodeURIComponent(reader[1]), supabase);

      return json({ ok: false, error: "Not found" }, 404);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === "object" && error !== null
            ? JSON.stringify(error)
            : String(error);
      console.error(JSON.stringify({ event: "public_api_error", path, message }));
      return json(
        {
          ok: false,
          error: "No se pudo completar la consulta.",
          ...(Deno.env.get("PUBLIC_API_DEBUG") === "true" ? { detail: message } : {}),
        },
        500,
      );
    }
  };
}

if (import.meta.main) Deno.serve(createPublicApiHandler());
