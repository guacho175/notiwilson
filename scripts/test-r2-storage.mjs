import assert from "node:assert/strict";
import test from "node:test";
import {
  detectImageType,
  publicObjectUrl,
  uploadNewsImage,
  validateImage,
} from "../supabase/functions/_shared/r2-storage.mjs";

const config = {
  accountId: "account",
  accessKeyId: "access",
  secretAccessKey: "secret",
  bucket: "news-images",
  endpoint: "https://account.r2.cloudflarestorage.com",
  publicBaseUrl: "https://media.example.test",
};

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("detecta formatos válidos y rechaza contenido arbitrario", () => {
  assert.deepEqual(detectImageType(png), { contentType: "image/png", extension: "png" });
  assert.throws(
    () => validateImage(new TextEncoder().encode("not an image")),
    /not a supported image/,
  );
  assert.throws(() => validateImage(png, { contentType: "image/jpeg" }), /MIME mismatch/);
});

test("genera URLs públicas estables codificando cada segmento", () => {
  assert.equal(
    publicObjectUrl(config, "noticias/2026/07/imagen uno.png"),
    "https://media.example.test/noticias/2026/07/imagen%20uno.png",
  );
});

test("sube, verifica y devuelve metadata sin exponer credenciales", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let stored = false;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = init.method || "GET";
    calls.push({ url, method, authorization: new Headers(init.headers).get("authorization") });
    if (url.startsWith(config.publicBaseUrl)) return new Response(null, { status: 200 });
    if (method === "PUT") {
      stored = true;
      return new Response(null, { status: 200 });
    }
    if (method === "HEAD" && !stored) return new Response(null, { status: 404 });
    return new Response(null, {
      status: 200,
      headers: { "content-length": String(png.byteLength), "content-type": "image/png" },
    });
  };
  try {
    const result = await uploadNewsImage({
      config,
      body: png,
      contentType: "image/png",
      identifier: "Noticia de prueba",
      date: "2026-07-22T00:00:00Z",
    });
    assert.match(result.key, /^noticias\/2026\/07\/noticia-de-prueba-[a-f0-9]{16}\.png$/);
    assert.equal(result.sizeBytes, png.byteLength);
    assert.equal(result.publicUrl, `${config.publicBaseUrl}/${result.key}`);
    assert.equal(calls.filter((call) => call.method === "PUT").length, 1);
    assert(calls.some((call) => call.authorization?.startsWith("AWS4-HMAC-SHA256")));
    assert(!JSON.stringify(result).includes(config.secretAccessKey));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
