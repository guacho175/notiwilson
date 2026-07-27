const DEFAULT_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const encoder = new TextEncoder();

function required(value, name) {
  const normalized = String(value || "").trim();
  if (!normalized) throw new Error(`Missing server environment variable: ${name}`);
  return normalized;
}

export function r2ConfigFrom(getEnv) {
  const accountId = required(getEnv("CLOUDFLARE_ACCOUNT_ID"), "CLOUDFLARE_ACCOUNT_ID");
  return {
    accountId,
    accessKeyId: required(getEnv("R2_ACCESS_KEY_ID"), "R2_ACCESS_KEY_ID"),
    secretAccessKey: required(getEnv("R2_SECRET_ACCESS_KEY"), "R2_SECRET_ACCESS_KEY"),
    bucket: required(getEnv("R2_BUCKET_NAME"), "R2_BUCKET_NAME"),
    endpoint: String(getEnv("R2_ENDPOINT") || `https://${accountId}.r2.cloudflarestorage.com`)
      .trim()
      .replace(/\/$/, ""),
    publicBaseUrl: required(getEnv("R2_PUBLIC_BASE_URL"), "R2_PUBLIC_BASE_URL").replace(/\/$/, ""),
  };
}

function bytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError("Image body must be an ArrayBuffer or Uint8Array");
}

function startsWith(value, signature) {
  return signature.every((byte, index) => value[index] === byte);
}

function ascii(value, start, length) {
  return String.fromCharCode(...value.slice(start, start + length));
}

export function detectImageType(value) {
  const data = bytes(value);
  if (data.length >= 3 && startsWith(data, [0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (data.length >= 8 && startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", extension: "png" };
  }
  if (data.length >= 12 && ascii(data, 0, 4) === "RIFF" && ascii(data, 8, 4) === "WEBP") {
    return { contentType: "image/webp", extension: "webp" };
  }
  if (data.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(data, 0, 6))) {
    return { contentType: "image/gif", extension: "gif" };
  }
  const prefix = new TextDecoder()
    .decode(data.slice(0, 1024))
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(prefix)) {
    return { contentType: "image/svg+xml", extension: "svg" };
  }
  throw new Error("The downloaded file is not a supported image");
}

export function validateImage(value, options = {}) {
  const data = bytes(value);
  const maximum = Number(options.maxBytes || DEFAULT_MAX_IMAGE_BYTES);
  if (data.byteLength === 0) throw new Error("The image is empty");
  if (data.byteLength > maximum) {
    throw new Error(`The image exceeds the ${maximum}-byte limit`);
  }
  const detected = detectImageType(data);
  const declared = String(options.contentType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (declared.startsWith("image/") && declared !== detected.contentType) {
    throw new Error(`Image MIME mismatch: declared ${declared}, detected ${detected.contentType}`);
  }
  return { data, ...detected, sizeBytes: data.byteLength };
}

function hex(value) {
  return Array.from(new Uint8Array(value), (item) => item.toString(16).padStart(2, "0")).join("");
}

async function sha256(value) {
  return hex(await crypto.subtle.digest("SHA-256", value));
}

async function hmac(key, value) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    typeof key === "string" ? encoder.encode(key) : key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(value)));
}

function encodeKey(value) {
  return value
    .split("/")
    .filter(Boolean)
    .map((part) =>
      encodeURIComponent(part).replace(
        /[!'()*]/g,
        (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}

function safeSegment(value, fallback = "image") {
  const normalized = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return normalized || fallback;
}

export function publicObjectUrl(config, key) {
  return `${config.publicBaseUrl}/${encodeKey(key)}`;
}

async function signedRequest(config, method, key, body, extraHeaders = {}) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payload = body ? bytes(body) : new Uint8Array();
  const payloadHash = await sha256(payload);
  const url = new URL(`${config.endpoint}/${encodeURIComponent(config.bucket)}/${encodeKey(key)}`);
  const canonicalUri = url.pathname;
  const headers = new Headers(extraHeaders);
  headers.set("x-amz-content-sha256", payloadHash);
  headers.set("x-amz-date", amzDate);

  const canonicalPairs = [["host", url.host]];
  for (const [name, value] of headers.entries()) {
    canonicalPairs.push([name.toLowerCase(), value.trim().replace(/\s+/g, " ")]);
  }
  canonicalPairs.sort(([left], [right]) => left.localeCompare(right));
  const canonicalHeaders = canonicalPairs.map(([name, value]) => `${name}:${value}\n`).join("");
  const signedHeaders = canonicalPairs.map(([name]) => name).join(";");
  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${date}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    await sha256(encoder.encode(canonicalRequest)),
  ].join("\n");
  const dateKey = await hmac(`AWS4${config.secretAccessKey}`, date);
  const regionKey = await hmac(dateKey, "auto");
  const serviceKey = await hmac(regionKey, "s3");
  const signingKey = await hmac(serviceKey, "aws4_request");
  const signature = hex(await hmac(signingKey, stringToSign));
  headers.set(
    "authorization",
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  );
  return fetch(url, { method, headers, body: body ? payload : undefined });
}

async function withRetry(operation, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await operation();
      if (response.ok) return response;
      const message = await response.text().catch(() => "");
      const error = new Error(
        `R2 HTTP ${response.status}${message ? `: ${message.slice(0, 240)}` : ""}`,
      );
      if (response.status < 500 && response.status !== 429) throw error;
      lastError = error;
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 150 * 2 ** (attempt - 1)));
  }
  throw lastError instanceof Error ? lastError : new Error("R2 request failed");
}

export async function headR2Object(config, key) {
  const response = await signedRequest(config, "HEAD", key);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 HEAD failed with HTTP ${response.status}`);
  return {
    etag: response.headers.get("etag"),
    sizeBytes: Number(response.headers.get("content-length") || 0),
    contentType: response.headers.get("content-type"),
  };
}

export async function deleteR2Object(config, key) {
  const response = await signedRequest(config, "DELETE", key);
  if (!response.ok && response.status !== 404) {
    throw new Error(`R2 DELETE failed with HTTP ${response.status}`);
  }
}

export async function uploadNewsImage(options) {
  const validated = validateImage(options.body, {
    contentType: options.contentType,
    maxBytes: options.maxBytes,
  });
  const checksumSha256 = await sha256(validated.data);
  const dateValue = options.date ? new Date(options.date) : new Date();
  const date = Number.isNaN(dateValue.getTime()) ? new Date() : dateValue;
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const prefix = String(options.prefix || "noticias")
    .split("/")
    .map((part) => safeSegment(part, "noticias"))
    .join("/");
  const key = `${prefix}/${year}/${month}/${safeSegment(options.identifier)}-${checksumSha256.slice(0, 16)}.${validated.extension}`;
  const existing = await headR2Object(options.config, key);
  if (!existing) {
    await withRetry(() =>
      signedRequest(options.config, "PUT", key, validated.data, {
        "cache-control": IMMUTABLE_CACHE_CONTROL,
        "content-type": validated.contentType,
        "x-amz-meta-sha256": checksumSha256,
      }),
    );
  }
  const stored = await headR2Object(options.config, key);
  if (!stored || stored.sizeBytes !== validated.sizeBytes) {
    throw new Error("R2 verification failed: stored object size does not match the source image");
  }
  const publicUrl = publicObjectUrl(options.config, key);
  if (options.verifyPublic !== false) {
    const publicResponse = await withRetry(
      () => fetch(publicUrl, { method: "HEAD", cache: "no-store" }),
      2,
    );
    if (!publicResponse.ok)
      throw new Error(`R2 public URL verification failed with HTTP ${publicResponse.status}`);
  }
  return {
    key,
    publicUrl,
    contentType: validated.contentType,
    extension: validated.extension,
    sizeBytes: validated.sizeBytes,
    checksumSha256,
    cacheControl: IMMUTABLE_CACHE_CONTROL,
    alreadyExisted: Boolean(existing),
  };
}

export { DEFAULT_MAX_IMAGE_BYTES, IMMUTABLE_CACHE_CONTROL };
