import { assert, assertEquals } from "jsr:@std/assert@1";
import { createPublicApiHandler, escapeXml, isLegacySupabaseStorageUrl } from "./index.ts";

const CHILE_SLUG = "alejandro-tabilo-debut-atp-estoril-080158";
const VENEZUELA_SLUG = "impacto-psicologico-ninez-terremotos-venezuela-0628ae";

type Row = Record<string, unknown>;
type Filter = { column: string; value: unknown };

const baseRows: Row[] = [
  {
    id: "cl-1",
    slug: CHILE_SLUG,
    title: "Chile real",
    article_title: "Chile real",
    article_summary: null,
    article_word_count: null,
    article_body: "Cuerpo chileno",
    category: "Deportes",
    country: "CL",
    language: "es",
    topic: "chile-actualidad",
    image_url: null,
    found_at: "2026-07-22T12:00:00Z",
  },
  {
    id: "cl-2",
    slug: "chile-economia-prueba",
    title: "Chile economía",
    article_title: "Chile economía",
    article_summary: "Resumen",
    article_word_count: 320,
    article_body: "Cuerpo económico",
    category: "Economía",
    country: "CL",
    language: "es",
    topic: "otro-topic",
    image_url: null,
    found_at: "2026-07-22T11:00:00Z",
  },
  {
    id: "ve-1",
    slug: VENEZUELA_SLUG,
    title: "Venezuela real",
    article_title: "Venezuela real",
    article_summary: null,
    article_word_count: null,
    article_body: "Cuerpo venezolano",
    category: "Sociedad",
    country: "VE",
    language: "es",
    topic: "terremoto-venezuela",
    image_url: null,
    found_at: "2026-07-22T10:00:00Z",
  },
  {
    id: "ve-2",
    slug: "venezuela-actualidad-fixture",
    title: "Venezuela actualidad",
    article_title: "Venezuela actualidad",
    article_summary: "Resumen",
    article_word_count: 280,
    article_body: "Cuerpo de actualidad",
    category: "Política",
    country: "VE",
    language: "es",
    topic: "venezuela-actualidad",
    image_url: null,
    found_at: "2026-07-22T09:00:00Z",
  },
];

class Query implements PromiseLike<{ data: Row[]; error: null }> {
  filters: Filter[] = [];
  rangeStart = 0;
  rangeEnd = Number.MAX_SAFE_INTEGER;

  constructor(private readonly rows: Row[]) {}

  select() {
    return this;
  }

  order() {
    return this;
  }

  range(start: number, end: number) {
    this.rangeStart = start;
    this.rangeEnd = end;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, value });
    return this;
  }

  private filteredRows() {
    return this.rows.filter((row) =>
      this.filters.every((filter) => row[filter.column] === filter.value),
    );
  }

  maybeSingle() {
    const rows = this.filteredRows();
    return Promise.resolve({ data: rows[0] || null, error: null });
  }

  then<TResult1 = { data: Row[]; error: null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[]; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    const result = {
      data: this.filteredRows().slice(this.rangeStart, this.rangeEnd + 1),
      error: null,
    };
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }
}

function createMockClient(
  options: { rateLimit?: "allowed" | "denied" | "error"; rows?: Row[] } = {},
) {
  const queries: Query[] = [];
  const client = {
    rpc() {
      if (options.rateLimit === "error") {
        return Promise.resolve({ data: null, error: { message: "rate limit unavailable" } });
      }
      if (options.rateLimit === "denied") {
        return Promise.resolve({
          data: [{ allowed: false, reset_at: new Date(Date.now() + 60_000).toISOString() }],
          error: null,
        });
      }
      return Promise.resolve({ data: [{ allowed: true }], error: null });
    },
    from() {
      const query = new Query(options.rows || baseRows);
      queries.push(query);
      return query;
    },
  };
  return { client, queries };
}

async function request(path: string, options: Parameters<typeof createMockClient>[0] = {}) {
  const mock = createMockClient(options);
  const handler = createPublicApiHandler({ supabase: mock.client as never });
  const response = await handler(
    new Request(`https://example.test/functions/v1/public-api${path}`),
  );
  const body = await response.json();
  return { response, body, queries: mock.queries };
}

Deno.test("GET /chile-news conserva country=CL y el topic predeterminado", async () => {
  const { response, body, queries } = await request("/chile-news");
  assertEquals(response.status, 200);
  assertEquals(Object.keys(body).sort(), ["data", "ok", "pagination"]);
  assertEquals(
    body.data.map((item: Row) => item.country),
    ["CL"],
  );
  assertEquals(queries[0].filters, [
    { column: "country", value: "CL" },
    { column: "topic", value: "chile-actualidad" },
  ]);
});

Deno.test("GET /chile-news?topic=all elimina solo topic", async () => {
  const { body, queries } = await request("/chile-news?topic=all");
  assertEquals(body.data.length, 2);
  assert(body.data.every((item: Row) => item.country === "CL"));
  assertEquals(queries[0].filters, [{ column: "country", value: "CL" }]);
});

Deno.test("GET /venezuela-news devuelve todos los topics de VE por defecto", async () => {
  const { body, queries } = await request("/venezuela-news");
  assertEquals(body.data.length, 2);
  assert(body.data.every((item: Row) => item.country === "VE"));
  assertEquals(queries[0].filters, [{ column: "country", value: "VE" }]);
});

Deno.test("GET /venezuela-news mantiene terremoto-venezuela como filtro explícito", async () => {
  const { body, queries } = await request("/venezuela-news?topic=terremoto-venezuela");
  assertEquals(
    body.data.map((item: Row) => item.slug),
    [VENEZUELA_SLUG],
  );
  assert(body.data.every((item: Row) => item.country === "VE"));
  assertEquals(queries[0].filters, [
    { column: "country", value: "VE" },
    { column: "topic", value: "terremoto-venezuela" },
  ]);
});

Deno.test("filtros explícitos de topic y categoría se combinan con país", async () => {
  const { body, queries } = await request("/chile-news?topic=otro-topic&category=Econom%C3%ADa");
  assertEquals(
    body.data.map((item: Row) => item.slug),
    ["chile-economia-prueba"],
  );
  assertEquals(queries[0].filters, [
    { column: "country", value: "CL" },
    { column: "topic", value: "otro-topic" },
    { column: "category", value: "Economía" },
  ]);
});

Deno.test("paginación conserva el envelope y calcula hasMore", async () => {
  const { body } = await request("/venezuela-news?limit=1&page=1");
  assertEquals(body.data.length, 1);
  assertEquals(body.pagination, { page: 1, limit: 1, total: null, hasMore: true });
});

Deno.test("lista vacía conserva el contrato", async () => {
  const { body } = await request("/chile-news?category=NoExiste");
  assertEquals(body, {
    ok: true,
    data: [],
    pagination: { page: 1, limit: 20, total: null, hasMore: false },
  });
});

Deno.test("campos opcionales nulos se conservan", async () => {
  const { body } = await request("/chile-news");
  assertEquals(body.data[0].article_summary, null);
  assertEquals(body.data[0].article_word_count, null);
  assertEquals(body.data[0].image_url, null);
});

Deno.test("detalles filtran slug y país en la misma consulta", async () => {
  const chile = await request(`/chile-news/${CHILE_SLUG}`);
  assertEquals(chile.response.status, 200);
  assertEquals(chile.body.ok, true);
  assertEquals(chile.body.data.country, "CL");
  assertEquals(chile.queries[0].filters, [
    { column: "slug", value: CHILE_SLUG },
    { column: "country", value: "CL" },
  ]);

  const venezuela = await request(`/venezuela-news/${VENEZUELA_SLUG}`);
  assertEquals(venezuela.response.status, 200);
  assertEquals(venezuela.body.data.country, "VE");
  assertEquals(venezuela.queries[0].filters, [
    { column: "slug", value: VENEZUELA_SLUG },
    { column: "country", value: "VE" },
  ]);
});

Deno.test("slugs cruzados e inexistentes responden 404", async () => {
  const cases = [
    `/chile-news/${VENEZUELA_SLUG}`,
    `/venezuela-news/${CHILE_SLUG}`,
    "/chile-news/slug-inexistente",
  ];
  for (const path of cases) {
    const { response, body } = await request(path);
    assertEquals(response.status, 404);
    assertEquals(body, { ok: false, error: "Noticia no encontrada" });
  }
});

Deno.test("rate limit denegado responde 429 con Retry-After", async () => {
  const { response, body } = await request("/chile-news", { rateLimit: "denied" });
  assertEquals(response.status, 429);
  assert(Number(response.headers.get("Retry-After")) >= 1);
  assertEquals(body.ok, false);
});

Deno.test("fallo del rate limiter responde 503", async () => {
  const { response, body } = await request("/venezuela-news", { rateLimit: "error" });
  assertEquals(response.status, 503);
  assertEquals(body, { ok: false, error: "No se pudo validar el limite de solicitudes." });
});

Deno.test("bloquea URLs historicas de Supabase Storage sin bloquear R2", async () => {
  const legacy = "https://project.supabase.co/storage/v1/object/public/news-images/historica.webp";
  const encodedProxy = `https://images.weserv.nl/?url=${encodeURIComponent(legacy)}&w=800&output=webp`;
  assertEquals(isLegacySupabaseStorageUrl(legacy), true);
  assertEquals(isLegacySupabaseStorageUrl(encodedProxy), true);
  assertEquals(
    isLegacySupabaseStorageUrl("https://medianotiwilson.galindezdev.lat/noticias/nueva.webp"),
    false,
  );

  const { body } = await request("/chile-news", {
    rows: [{ ...baseRows[0], image_url: legacy }],
  });
  assertEquals(body.data[0].image_url, null);
});

Deno.test("escapeXml protege texto editorial en RSS y sitemap", () => {
  assertEquals(
    escapeXml('GitHub & "Pull Requests" <monitoring>'),
    "GitHub &amp; &quot;Pull Requests&quot; &lt;monitoring&gt;",
  );
});
