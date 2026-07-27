import type { ExtractedArticle } from "./article.ts";

export const EDITORIAL_ARTICLE_PROPERTIES = {
  title: { type: "string" },
  slug: { type: "string" },
  summary: { type: "string" },
  body: { type: "string" },
  seo_title: { type: "string" },
  seo_description: { type: "string" },
  category: { type: "string" },
  signal_level: { type: "string", enum: ["high", "medium", "low"] },
  signal_score: { type: "integer", minimum: 0, maximum: 100 },
  signal_reason: { type: "string" },
  image_keywords: { type: "string" },
};

export const EDITORIAL_ARTICLE_REQUIRED = Object.keys(EDITORIAL_ARTICLE_PROPERTIES);

export type EditorialArticle = {
  title: string;
  slug: string;
  summary: string;
  body: string;
  word_count: number;
  seo_title: string;
  seo_description: string;
  category: string;
  signal_level: "high" | "medium" | "low";
  signal_score: number;
  signal_reason: string;
  image_keywords: string;
};

const FORBIDDEN = [
  "segun el texto proporcionado",
  "texto proporcionado",
  "como ia",
  "como modelo de lenguaje",
  "el articulo fuente",
  "el texto anterior",
];

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function slugify(value: string): string {
  return normalize(value)
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 90);
}

export function validateEditorialArticle(
  value: unknown,
  source: ExtractedArticle,
): { ok: true; article: EditorialArticle } | { ok: false; reason: string } {
  if (!value || typeof value !== "object") {
    return { ok: false, reason: "Invalid AI result" };
  }
  const article = value as Record<string, unknown>;
  for (const key of EDITORIAL_ARTICLE_REQUIRED) {
    if (article[key] === null || article[key] === undefined || article[key] === "") {
      return { ok: false, reason: `Missing ${key}` };
    }
  }

  const signalLevel = String(article.signal_level);
  if (!["high", "medium", "low"].includes(signalLevel)) {
    return { ok: false, reason: "Invalid signal_level" };
  }
  const signalScore = Number(article.signal_score);
  if (!Number.isInteger(signalScore) || signalScore < 0 || signalScore > 100) {
    return { ok: false, reason: "Invalid signal_score" };
  }

  const body = String(article.body).replace(/\r\n/g, "\n").trim();
  const wordCount = body ? body.split(/\s+/).length : 0;
  if (wordCount < 250 || wordCount > 600) {
    return {
      ok: false,
      reason: `Article word count ${wordCount} is outside 250-600`,
    };
  }
  const haystack = normalize(`${String(article.title)} ${String(article.summary)} ${body}`);
  const forbidden = FORBIDDEN.find((phrase) => haystack.includes(phrase));
  if (forbidden) return { ok: false, reason: `Forbidden phrase: ${forbidden}` };

  const sourceNormalized = normalize(source.text);
  const words = normalize(body).split(" ");
  let verbatimHits = 0;
  for (let index = 0; index + 20 <= words.length; index += 20) {
    const window = words.slice(index, index + 20).join(" ");
    if (window.length > 80 && sourceNormalized.includes(window)) verbatimHits += 1;
  }
  if (verbatimHits >= 2) {
    return { ok: false, reason: "Likely verbatim source copy" };
  }

  return {
    ok: true,
    article: {
      title: String(article.title).trim().slice(0, 200),
      slug: slugify(String(article.slug)) || slugify(String(article.title)),
      summary: String(article.summary).trim().slice(0, 400),
      body,
      word_count: wordCount,
      seo_title: String(article.seo_title).trim().slice(0, 70),
      seo_description: String(article.seo_description).trim().slice(0, 200),
      category: String(article.category).trim().slice(0, 80) || "Otros",
      signal_level: signalLevel as EditorialArticle["signal_level"],
      signal_score: signalScore,
      signal_reason: String(article.signal_reason).trim().slice(0, 180),
      image_keywords: String(article.image_keywords).trim().slice(0, 200),
    },
  };
}
