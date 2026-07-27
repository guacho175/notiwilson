export type PublicTechNewsItem = {
  id: string;
  slug: string;
  title: string;
  article_title: string | null;
  summary: string | null;
  article_summary: string | null;
  article_word_count: number | null;
  category: string | null;
  source: string;
  source_author: string | null;
  source_url: string;
  image_url: string | null;
  published_at: string | null;
  generated_at: string | null;
  updated_at: string | null;
  seo_title: string | null;
  seo_description: string | null;
  byline: string | null;
  tags: string[];
  excerpt: string | null;
  primary_keyword: string | null;
  secondary_keywords: string[];
  image_alt: string | null;
  og_title: string | null;
  og_description: string | null;
  canonical_url: string | null;
  sources: Array<{
    label: string;
    url: string;
    publisher?: string;
  }>;
  related_articles: Array<{
    slug: string;
    title: string;
  }>;
};

export type PublicTechNewsArticle = PublicTechNewsItem & {
  article_body: string | null;
  body: string | null;
};

type PublicListResponse = {
  ok: boolean;
  data: PublicTechNewsItem[];
  error?: string;
  pagination: {
    page: number;
    limit: number;
    total: number | null;
    hasMore: boolean;
  };
};

type PublicDetailResponse = {
  ok: boolean;
  data: PublicTechNewsArticle;
  error?: string;
};

const PUBLIC_DETAIL_CACHE_VERSION = "editorial-metadata-20260724";

export function publicApiUrl(path: string) {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, "");
  if (!supabaseUrl) throw new Error("La portada pública no tiene configurado su origen de datos.");
  return new URL(`/functions/v1/public-api${path}`, supabaseUrl);
}

export async function readPublicJson<T extends { ok: boolean; error?: string }>(
  url: URL,
): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  const payload = (await response.json().catch(() => null)) as T | null;

  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.error || "No se pudieron cargar las noticias públicas.");
  }

  return payload;
}

export async function getPublicTechNews(limit = 24) {
  const url = publicApiUrl("/tech-news");
  url.searchParams.set("limit", String(limit));
  return readPublicJson<PublicListResponse>(url);
}

export async function getPublicTechArticle(slug: string) {
  const url = publicApiUrl(`/tech-news/${encodeURIComponent(slug)}`);
  url.searchParams.set("v", PUBLIC_DETAIL_CACHE_VERSION);
  const payload = await readPublicJson<PublicDetailResponse>(url);
  return payload.data;
}

export async function getPublicArticle(slug: string) {
  const paths = ["tech-news", "chile-news", "venezuela-news"] as const;
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      const url = publicApiUrl(`/${path}/${encodeURIComponent(slug)}`);
      url.searchParams.set("v", PUBLIC_DETAIL_CACHE_VERSION);
      const payload = await readPublicJson<PublicDetailResponse>(url);
      return payload.data;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Noticia no encontrada");
}
