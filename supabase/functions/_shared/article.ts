import { Readability } from "npm:@mozilla/readability@0.6.0";
import { parseHTML } from "npm:linkedom@0.18.12";

export type ExtractedArticle = {
  canonicalUrl: string;
  title: string | null;
  author: string | null;
  publishedAt: string | null;
  text: string;
  wordCount: number;
};

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/gi, "/");
}

function publishedAt(html: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+name=["']date["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+itemprop=["']datePublished["'][^>]+content=["']([^"']+)["']/i,
    /<time[^>]+datetime=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match?.[1]) continue;
    const date = new Date(decodeEntities(match[1]).trim());
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return null;
}

function canonicalUrl(html: string, finalUrl: string): string {
  const patterns = [
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match?.[1]) continue;
    try {
      return new URL(decodeEntities(match[1]).trim(), finalUrl).toString();
    } catch {
      // Try the next candidate.
    }
  }
  return finalUrl;
}

export async function extractArticle(url: string): Promise<ExtractedArticle> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "es-419,es;q=0.9,en;q=0.7",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Article HTTP ${response.status}`);
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    throw new Error(`Unsupported article content type: ${contentType}`);
  }
  const html = await response.text();
  if (html.length > 5_000_000) throw new Error("Article HTML exceeds 5 MB");

  const finalUrl = response.url || url;
  const { document } = parseHTML(html);
  const parsed = new Readability(document as unknown as Document, {
    charThreshold: 400,
  }).parse();
  const text = (parsed?.textContent || "").replace(/\s+/g, " ").trim();
  const wordCount = text ? text.split(/\s+/).length : 0;
  // Readability tambien devuelve notas breves legitimas. El umbral anterior descartaba
  // contenido util y dejaba el lector vacio aun cuando la extraccion habia funcionado.
  if (wordCount < 40) {
    throw new Error(`Readability extracted only ${wordCount} words`);
  }

  return {
    canonicalUrl: canonicalUrl(html, finalUrl),
    title: parsed?.title?.trim().slice(0, 300) || null,
    author: parsed?.byline?.trim().slice(0, 160) || null,
    publishedAt: publishedAt(html),
    text: text.slice(0, 12_000),
    wordCount,
  };
}
