import { contentHash, normalizeUrl, parseFeed, type RawFeedItem } from "./rss.ts";

export type TopicConfig = {
  topic: string;
  query: string;
  country: string;
  language: string;
  feeds: TopicFeed[];
};

type TopicFeed = {
  name: string;
  url: string;
  focused: boolean;
  filterKeywords?: string[];
};

export const TOPIC_CONFIGS: Record<string, TopicConfig> = {
  "terremoto-venezuela": {
    topic: "terremoto-venezuela",
    query: "terremoto Venezuela OR sismo Venezuela",
    country: "VE",
    language: "es",
    feeds: [
      { name: "El Nacional", url: "https://www.elnacional.com/feed/", focused: true },
      { name: "Efecto Cocuyo", url: "https://efectococuyo.com/feed/", focused: true },
      { name: "Cronica Uno", url: "https://cronica.uno/feed/", focused: true },
      { name: "Runrunes", url: "https://runrun.es/feed/", focused: true },
      { name: "Tal Cual", url: "https://talcualdigital.com/feed/", focused: true },
      { name: "La Patilla", url: "https://www.lapatilla.com/feed/", focused: true },
      { name: "El Pitazo", url: "https://elpitazo.net/feed/", focused: true },
      {
        name: "Ultimas Noticias",
        url: "https://ultimasnoticias.com.ve/feed/",
        focused: true,
      },
      {
        name: "BBC Mundo",
        url: "https://feeds.bbci.co.uk/mundo/rss.xml",
        focused: false,
        filterKeywords: ["venezuela", "venezolan", "caracas", "maracaibo", "merida", "funvisis"],
      },
      {
        name: "DW Espanol",
        url: "https://rss.dw.com/rdf/rss-sp-all",
        focused: false,
        filterKeywords: ["venezuela", "venezolan", "caracas", "maracaibo", "merida", "funvisis"],
      },
    ],
  },
  "chile-actualidad": {
    topic: "chile-actualidad",
    query: "Chile noticias hoy gobierno politica economia",
    country: "CL",
    language: "es",
    feeds: [
      {
        name: "Cooperativa",
        url: "https://www.cooperativa.cl/noticias/site/tax/port/all/rss_1___1.xml",
        focused: true,
      },
      { name: "La Tercera", url: "https://www.latercera.com/rss/", focused: true },
      { name: "The Clinic", url: "https://www.theclinic.cl/feed/", focused: true },
      { name: "El Ciudadano", url: "https://www.elciudadano.com/feed/", focused: true },
    ],
  },
};

const SEISMIC_KEYWORDS = [
  "terremoto",
  "sismo",
  "temblor",
  "seismo",
  "earthquake",
  "magnitud",
  "replica",
  "funvisis",
];

function normalized(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function matches(item: RawFeedItem, feed: TopicFeed, topic: string): boolean {
  const haystack = normalized(`${item.title} ${item.description} ${item.source}`);
  if (
    !feed.focused &&
    feed.filterKeywords?.length &&
    !feed.filterKeywords.some((keyword) => haystack.includes(normalized(keyword)))
  ) {
    return false;
  }
  if (topic === "terremoto-venezuela") {
    return SEISMIC_KEYWORDS.some((keyword) => haystack.includes(keyword));
  }
  return true;
}

export async function fetchTopicFeeds(
  topic: string,
  limit = 8,
): Promise<{
  items: (RawFeedItem & { hash: string; feedFocused: boolean })[];
  errors: string[];
}> {
  const config = TOPIC_CONFIGS[topic];
  if (!config) throw new Error(`Unknown topic: ${topic}`);
  const perFeedLimit = 12;
  const settled = await Promise.allSettled(
    config.feeds.map(async (feed) => {
      const response = await fetch(feed.url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; SmartFeedReporter/1.0; +https://github.com/guacho175)",
          Accept: "application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "es-419,es;q=0.9",
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = parseFeed(await response.text(), feed.name).slice(0, perFeedLimit);
      return { feed, items: parsed };
    }),
  );

  const output: (RawFeedItem & { hash: string; feedFocused: boolean })[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < settled.length; index += 1) {
    const result = settled[index];
    if (result.status === "rejected") {
      const message =
        result.reason instanceof Error ? result.reason.message : String(result.reason);
      errors.push(`${config.feeds[index].name}: ${message}`);
      continue;
    }
    for (const item of result.value.items) {
      if (!matches(item, result.value.feed, topic)) continue;
      const url = normalizeUrl(item.url);
      if (seen.has(url)) continue;
      seen.add(url);
      output.push({
        ...item,
        url,
        hash: await contentHash(`${topic}\n${item.title}`, url),
        feedFocused: result.value.feed.focused,
      });
      if (output.length >= Math.min(Math.max(limit, 1), 30)) {
        return { items: output, errors };
      }
    }
  }
  return { items: output, errors };
}
