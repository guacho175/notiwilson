type NewsImageItem = {
  id: string;
  title: string;
  category: string | null;
  image_url: string | null;
};

const paletteForCategory = (category: string | null) => {
  switch (category) {
    case "IA":
      return ["#071A3D", "#4F46E5", "#00D4FF"];
    case "Cloud":
      return ["#071A3D", "#1463FF", "#00D4FF"];
    case "Eventos":
      return ["#071A3D", "#7C3AED", "#D946EF"];
    default:
      return ["#071A3D", "#1E3A8A", "#00D4FF"];
  }
};

const stableNumber = (value: string) => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
};

export function isLegacySupabaseStorageImage(value: string | null | undefined) {
  if (!value) return false;
  const candidates = [value];
  try {
    candidates.push(decodeURIComponent(value));
  } catch {
    // Ignore malformed percent encoding and evaluate the original value.
  }
  return candidates.some((candidate) =>
    /(?:^|\/\/)[^/?#]*\.supabase\.co\/storage\/v1\/object\//i.test(candidate),
  );
}

export function fallbackNewsImage(item: Pick<NewsImageItem, "id" | "title" | "category">) {
  const [base, accent, glow] = paletteForCategory(item.category);
  const seed = stableNumber(`${item.id}:${item.title}`);
  const x = 120 + (seed % 420);
  const y = 80 + ((seed >>> 8) % 210);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720" role="presentation">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${base}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
      <radialGradient id="light"><stop stop-color="${glow}" stop-opacity=".72"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="1200" height="720" fill="url(#bg)"/>
    <circle cx="${x}" cy="${y}" r="330" fill="url(#light)"/>
    <circle cx="1030" cy="610" r="270" fill="url(#light)" opacity=".55"/>
    <g fill="none" stroke="#fff" stroke-opacity=".18">
      <path d="M90 560L360 290l190 150 240-260 320 260" stroke-width="4"/>
      <circle cx="360" cy="290" r="18"/><circle cx="550" cy="440" r="18"/><circle cx="790" cy="180" r="18"/>
    </g>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function optimizedNewsImage(
  item: NewsImageItem,
  width: number,
  height: number,
  quality = 70,
) {
  if (!item.image_url || isLegacySupabaseStorageImage(item.image_url)) {
    return fallbackNewsImage(item);
  }
  if (item.image_url.startsWith("data:") || item.image_url.includes("picsum.photos")) {
    return item.image_url.startsWith("data:") ? item.image_url : fallbackNewsImage(item);
  }
  const clean = item.image_url.replace(/^https?:\/\//, "");
  return `https://images.weserv.nl/?url=${encodeURIComponent(clean)}&w=${width}&h=${height}&fit=cover&output=webp&q=${quality}`;
}

export function newsImageSrcSet(
  item: NewsImageItem,
  widths: number[],
  aspectRatio = 10 / 16,
  quality = 70,
) {
  if (
    !item.image_url ||
    item.image_url.startsWith("data:") ||
    isLegacySupabaseStorageImage(item.image_url)
  ) {
    return undefined;
  }
  return widths
    .map(
      (width) =>
        `${optimizedNewsImage(item, width, Math.round(width * aspectRatio), quality)} ${width}w`,
    )
    .join(", ");
}
