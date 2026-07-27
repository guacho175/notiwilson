import { XMLParser } from "npm:fast-xml-parser@5.7.2";

export type RawFeedItem = {
  title: string;
  url: string;
  source: string;
  description: string;
  publishedAt: string | null;
};

export const TECH_FEEDS = [
  { name: "OpenAI", url: "https://openai.com/news/rss.xml" },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/" },
  { name: "Google DeepMind", url: "https://deepmind.google/blog/rss.xml" },
  { name: "Hugging Face", url: "https://huggingface.co/blog/feed.xml" },
  {
    name: "TechCrunch AI",
    url: "https://techcrunch.com/category/artificial-intelligence/feed/",
  },
  {
    name: "The Verge AI",
    url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
  },
  { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index" },
  { name: "Simon Willison", url: "https://simonwillison.net/atom/everything/" },
  { name: "NVIDIA", url: "https://blogs.nvidia.com/feed/" },
  {
    name: "AWS ML",
    url: "https://aws.amazon.com/blogs/machine-learning/feed/",
  },
  {
    name: "MIT Tech Review AI",
    url: "https://www.technologyreview.com/topic/artificial-intelligence/feed/",
  },
] as const;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
});
const TRACKING_PARAM =
  /^(utm_|fbclid$|gclid$|mc_|mkt_|ref$|ref_|spm$|igshid$|cmpid$|ncid$|source$)/i;

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue | null {
  return typeof value === "object" && value !== null ? (value as RecordValue) : null;
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  const valueRecord = record(value);
  if (!valueRecord) return "";
  if (typeof valueRecord["#text"] === "string") return valueRecord["#text"];
  if (typeof valueRecord["@_href"] === "string") return valueRecord["@_href"];
  return "";
}

function link(item: RecordValue): string {
  if (Array.isArray(item.link)) {
    for (const candidate of item.link) {
      const candidateRecord = record(candidate);
      if (
        candidateRecord?.["@_rel"] === "alternate" &&
        typeof candidateRecord["@_href"] === "string"
      ) {
        return candidateRecord["@_href"];
      }
    }
    return item.link.map(text).find(Boolean) || "";
  }
  return text(item.link);
}

function isoDate(value: unknown): string | null {
  const raw = text(value).trim();
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function normalizeUrl(raw: string): string {
  try {
    const url = new URL(raw);
    url.hash = "";
    const kept = [...url.searchParams.entries()].filter(([key]) => !TRACKING_PARAM.test(key));
    url.search = "";
    for (const [key, value] of kept) url.searchParams.append(key, value);
    return url.toString();
  } catch {
    return raw;
  }
}

export function parseFeed(xml: string, source: string): RawFeedItem[] {
  let parsed: unknown;
  try {
    parsed = parser.parse(xml);
  } catch {
    return [];
  }
  const root = record(parsed);
  const channel = record(record(root?.rss)?.channel);
  const feed = record(root?.feed);
  const rssItems = channel?.item;
  const atomItems = feed?.entry;
  const nodes = rssItems
    ? Array.isArray(rssItems)
      ? rssItems
      : [rssItems]
    : atomItems
      ? Array.isArray(atomItems)
        ? atomItems
        : [atomItems]
      : [];

  return nodes
    .map((node): RawFeedItem | null => {
      const item = record(node) || {};
      const title = text(item.title).trim();
      const url = normalizeUrl(link(item).trim());
      if (!title || !url) return null;
      return {
        title,
        url,
        source,
        description: text(item.description || item.summary || item.content).trim(),
        publishedAt:
          isoDate(item.pubDate) ||
          isoDate(item["dc:date"]) ||
          isoDate(item.published) ||
          isoDate(item.updated),
      };
    })
    .filter((item): item is RawFeedItem => Boolean(item));
}

export async function fetchTechFeeds(perFeedLimit = 4): Promise<{
  items: RawFeedItem[];
  errors: string[];
}> {
  const settled = await Promise.allSettled(
    TECH_FEEDS.map(async (feed) => {
      const response = await fetch(feed.url, {
        headers: {
          "User-Agent": "SmartFeedReporter/1.0 (+https://github.com/guacho175)",
          Accept: "application/rss+xml,application/atom+xml,application/xml,text/xml",
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return parseFeed(await response.text(), feed.name).slice(0, perFeedLimit);
    }),
  );

  const items: RawFeedItem[] = [];
  const errors: string[] = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") items.push(...result.value);
    else {
      const message =
        result.reason instanceof Error ? result.reason.message : String(result.reason);
      errors.push(`${TECH_FEEDS[index].name}: ${message}`);
    }
  });
  return { items, errors };
}

export async function contentHash(title: string, url: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${title}\n${url}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
