import { publicApiUrl, readPublicJson } from "@/lib/public-news";

export type PublicDigestItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  summary: string | null;
  category: string | null;
  sent_at: string;
  image_url: string | null;
  signal_level: "high" | "medium" | "low";
  signal_score: number;
  signal_reason: string | null;
};

type PublicDigestResponse = {
  ok: boolean;
  data: PublicDigestItem[];
  error?: string;
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
};

export type PublicDailyDigest = {
  digest_date: string;
  summary: string;
  highlights: string[] | null;
  model: string | null;
  generated_at: string | null;
};

type PublicDailyNewsResponse = {
  ok: boolean;
  data: {
    date: string;
    items: PublicDigestItem[];
    digest: PublicDailyDigest | null;
    availableDates: string[];
    pagination: {
      page: number;
      limit: number;
      total: null;
      hasMore: boolean;
    };
  };
  error?: string;
};

export async function getPublicDigest(page = 1, limit = 18) {
  const url = publicApiUrl("/news");
  url.searchParams.set("page", String(page));
  url.searchParams.set("limit", String(limit));
  return readPublicJson<PublicDigestResponse>(url);
}

export async function getPublicDailyNews(date?: string, page = 1, limit = 12) {
  const url = publicApiUrl("/daily-news");
  if (date) url.searchParams.set("date", date);
  url.searchParams.set("page", String(page));
  url.searchParams.set("limit", String(limit));
  return readPublicJson<PublicDailyNewsResponse>(url);
}
