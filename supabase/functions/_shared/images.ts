export type ImageProvider = "pexels" | "pixabay" | "wikimedia" | "notiwilson";

export type AcquiredImage = {
  bytes: ArrayBuffer;
  contentType: string;
  provider: ImageProvider;
  assetKey: string;
  attribution: string;
  license: string | null;
  sourceUrl: string;
};

type ImageCandidate = {
  url: string;
  provider: ImageProvider;
  assetKey: string;
  attribution: string;
  license: string | null;
  sourceUrl: string;
  relevanceText: string;
};

const USER_AGENT = "SmartFeedReporter/1.0 (editorial image pipeline; contact: notiwilson)";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function pickIndex(seed: string, length: number): number {
  if (length <= 0) return 0;
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % length;
}

function plainText(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function xmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function generateBrandedEditorialImage(query: string, seed: string): AcquiredImage {
  const palette = [
    ["#07142b", "#0e7490", "#60a5fa"],
    ["#111827", "#4338ca", "#a78bfa"],
    ["#082f49", "#0369a1", "#67e8f9"],
    ["#172554", "#1d4ed8", "#93c5fd"],
  ];
  const colors = palette[pickIndex(seed, palette.length)];
  const label = xmlText(plainText(query || "Actualidad tecnológica").slice(0, 74));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${colors[0]}"/><stop offset="0.62" stop-color="${colors[1]}"/>` +
    `<stop offset="1" stop-color="${colors[2]}"/></linearGradient></defs>` +
    `<rect width="1200" height="630" fill="url(#g)"/>` +
    `<circle cx="1040" cy="95" r="190" fill="#fff" opacity=".08"/>` +
    `<circle cx="1090" cy="560" r="260" fill="#fff" opacity=".06"/>` +
    `<text x="72" y="116" fill="#bfdbfe" font-family="Arial,sans-serif" font-size="30" font-weight="700" letter-spacing="5">NOTIWILSON</text>` +
    `<text x="72" y="282" fill="#ffffff" font-family="Arial,sans-serif" font-size="58" font-weight="700">Actualidad tecnológica</text>` +
    `<text x="72" y="370" fill="#e0f2fe" font-family="Arial,sans-serif" font-size="34">${label}</text>` +
    `<rect x="72" y="492" width="210" height="7" rx="4" fill="#7dd3fc"/>` +
    `<text x="72" y="548" fill="#dbeafe" font-family="Arial,sans-serif" font-size="25">notiwilson.orbynexdigital.cl</text>` +
    `</svg>`;
  return {
    bytes: new TextEncoder().encode(svg).buffer,
    contentType: "image/svg+xml",
    provider: "notiwilson",
    assetKey: `notiwilson:${seed}`,
    attribution: "NotiWilson / gráfica generada internamente",
    license: "Contenido propio",
    sourceUrl: "https://notiwilson.orbynexdigital.cl",
  };
}

async function download(candidate: ImageCandidate): Promise<AcquiredImage | null> {
  const clean = candidate.url.replace(/^https?:\/\//, "");
  const optimized = `https://images.weserv.nl/?url=${encodeURIComponent(clean)}&w=1440&fit=inside&output=webp&q=82`;
  for (const url of [optimized, candidate.url]) {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "image/webp,image/*" },
      signal: AbortSignal.timeout(25_000),
      redirect: "follow",
    }).catch(() => null);
    if (!response?.ok) continue;
    const contentType = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(contentType)) continue;
    const length = Number(response.headers.get("content-length") || 0);
    if (length > MAX_IMAGE_BYTES) continue;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) continue;
    return { ...candidate, bytes, contentType };
  }
  return null;
}

async function pexelsCandidates(query: string): Promise<ImageCandidate[]> {
  const key = Deno.env.get("PEXELS_API_KEY");
  if (!key) return [];
  const response = await fetch(
    `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}` +
      "&per_page=30&orientation=landscape",
    {
      headers: { Authorization: key, "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!response.ok) throw new Error(`Pexels HTTP ${response.status}`);
  const data = (await response.json()) as {
    photos?: Array<{
      id?: number;
      url?: string;
      photographer?: string;
      alt?: string;
      src?: { large?: string; original?: string; medium?: string };
    }>;
  };
  return (data.photos || [])
    .map((photo) => ({
      url: photo.src?.large || photo.src?.original || photo.src?.medium || "",
      provider: "pexels" as const,
      assetKey: `pexels:${photo.id || photo.url || ""}`,
      attribution: photo.photographer ? `Pexels / ${plainText(photo.photographer)}` : "Pexels",
      license: "Pexels License",
      sourceUrl: photo.url || "https://www.pexels.com",
      relevanceText: plainText(photo.alt || ""),
    }))
    .filter((item) => Boolean(item.url));
}

async function pixabayCandidates(query: string): Promise<ImageCandidate[]> {
  const key = Deno.env.get("PIXABAY_API_KEY");
  if (!key) return [];
  const response = await fetch(
    `https://pixabay.com/api/?key=${encodeURIComponent(key)}` +
      `&q=${encodeURIComponent(query)}&per_page=30&image_type=photo` +
      "&safesearch=true&orientation=horizontal",
    { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) },
  );
  if (!response.ok) throw new Error(`Pixabay HTTP ${response.status}`);
  const data = (await response.json()) as {
    hits?: Array<{
      id?: number;
      pageURL?: string;
      user?: string;
      largeImageURL?: string;
      webformatURL?: string;
      tags?: string;
    }>;
  };
  return (data.hits || [])
    .map((hit) => ({
      url: hit.largeImageURL || hit.webformatURL || "",
      provider: "pixabay" as const,
      assetKey: `pixabay:${hit.id || hit.pageURL || ""}`,
      attribution: hit.user ? `Pixabay / ${plainText(hit.user)}` : "Pixabay",
      license: "Pixabay Content License",
      sourceUrl: hit.pageURL || "https://pixabay.com",
      relevanceText: plainText(hit.tags || ""),
    }))
    .filter((item) => Boolean(item.url));
}

function allowedCommonsLicense(license: string): boolean {
  const normalized = license.toLowerCase();
  if (normalized.includes("public domain") || normalized.includes("cc0")) return true;
  return normalized.includes("cc by") && !normalized.includes("-nc") && !normalized.includes("-nd");
}

async function wikimediaCandidates(query: string): Promise<ImageCandidate[]> {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: "20",
    prop: "imageinfo",
    iiprop: "url|mime|extmetadata",
    iiurlwidth: "1600",
    format: "json",
    origin: "*",
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Wikimedia HTTP ${response.status}`);
  const data = (await response.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            extmetadata?: Record<string, { value?: string }>;
          }>;
        }
      >;
    };
  };
  const candidates: ImageCandidate[] = [];
  for (const [pageId, page] of Object.entries(data.query?.pages || {})) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const license = plainText(info.extmetadata?.LicenseShortName?.value || "");
    if (!allowedCommonsLicense(license)) continue;
    const mime = info.mime || "";
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime)) {
      continue;
    }
    const url = info.thumburl || info.url || "";
    if (!url) continue;
    const artist = plainText(
      info.extmetadata?.Artist?.value || info.extmetadata?.Credit?.value || "Wikimedia Commons",
    );
    candidates.push({
      url,
      provider: "wikimedia",
      assetKey: `wikimedia:${pageId}`,
      attribution: `${artist} / ${license}`,
      license,
      sourceUrl: info.descriptionurl || info.url || url,
      relevanceText: plainText(
        `${info.extmetadata?.ImageDescription?.value || ""} ${info.extmetadata?.ObjectName?.value || ""}`,
      ),
    });
  }
  return candidates;
}

export async function acquireEditorialImage(
  query: string,
  seed: string,
  options: {
    includeBrandedFallback?: boolean;
    providers?: ImageProvider[];
    findUnavailableAssetKeys?: (assetKeys: string[]) => Promise<Set<string>>;
  } = {},
): Promise<{ image: AcquiredImage | null; errors: string[] }> {
  const normalizedQuery = query.replace(/,/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  const safeQuery = normalizedQuery || "technology";
  const errors: string[] = [];
  const allowedProviders = new Set<ImageProvider>(
    options.providers || ["pexels", "pixabay", "wikimedia"],
  );
  const providers = [
    { name: "pexels", load: pexelsCandidates },
    { name: "pixabay", load: pixabayCandidates },
    { name: "wikimedia", load: wikimediaCandidates },
  ].filter((provider) => allowedProviders.has(provider.name as ImageProvider));

  for (const provider of providers) {
    try {
      const candidates = await provider.load(safeQuery);
      if (candidates.length === 0) continue;
      const queryTerms = safeQuery
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((term) => term.length >= 3);
      const ranked = candidates
        .map((candidate, index) => ({
          candidate,
          index,
          score: queryTerms.reduce(
            (score, term) => score + (candidate.relevanceText.toLowerCase().includes(term) ? 1 : 0),
            0,
          ),
        }))
        .sort((left, right) => right.score - left.score || left.index - right.index);
      const unavailable = options.findUnavailableAssetKeys
        ? await options.findUnavailableAssetKeys(
            ranked.map(({ candidate }) => candidate.assetKey).filter(Boolean),
          )
        : new Set<string>();
      const available = ranked.filter(({ candidate }) => !unavailable.has(candidate.assetKey));
      const preferred = available.slice(0, 15);
      const start = pickIndex(`${seed}:${provider.name}`, preferred.length);
      const ordered = [...preferred.slice(start), ...preferred.slice(0, start)];
      for (const { candidate } of ordered.slice(0, 3)) {
        const downloaded = await download(candidate);
        if (downloaded) return { image: downloaded, errors };
      }
      errors.push(`${provider.name}: image downloads were not usable`);
    } catch (error) {
      errors.push(`${provider.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return {
    image:
      options.includeBrandedFallback === false
        ? null
        : generateBrandedEditorialImage(safeQuery, seed),
    errors,
  };
}

export function extensionForContentType(contentType: string): string {
  if (contentType === "image/svg+xml") return "svg";
  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";
  if (contentType === "image/gif") return "gif";
  return "jpg";
}
