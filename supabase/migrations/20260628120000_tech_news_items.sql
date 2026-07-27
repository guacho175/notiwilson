-- Tabla nueva para el endpoint editorial de noticias tech (articulo propio).
-- Materia prima: las noticias tech importantes ya filtradas en sent_items.
-- NO es espejo 1:1 de topic_news_items: omite topic/query/country/language/
-- provider/published_at/raw_metadata y agrega content_hash unique,
-- source_sent_item_id y source_published_at.
-- (Ya aplicada en Supabase; este archivo queda para registro/idempotencia.)

create table if not exists public.tech_news_items (
  id uuid primary key default gen_random_uuid(),
  -- Vinculo con el origen en sent_items (dedup y trazabilidad).
  content_hash text not null unique,
  source_sent_item_id uuid references public.sent_items(id) on delete set null,
  -- Datos heredados de sent_items (contexto/legacy).
  title text not null,
  url text not null,
  source text not null,
  summary text,
  category text,
  signal_level text not null default 'medium'
    check (signal_level in ('high','medium','low')),
  signal_score int not null default 50 check (signal_score >= 0 and signal_score <= 100),
  signal_reason text,
  -- Articulo propio redactado por IA.
  slug text,
  article_title text,
  article_summary text,
  article_body text,
  article_word_count int,
  article_status text not null default 'pending'
    check (article_status in ('pending','scrape_failed','ai_failed','rejected','ready')),
  source_canonical_url text,
  source_author text,
  source_word_count int,
  -- Fecha real de publicacion de la fuente (la extrae el scraping en
  -- extracted.sourcePublishedAt). La tabla NO tiene `published_at` como Venezuela;
  -- esta columna la sustituye y el mapper publico la expone como `published_at`.
  source_published_at timestamptz,
  seo_title text,
  seo_description text,
  enriched_at timestamptz,
  ai_model text,
  enrichment_error text,
  -- Flujo de imagenes libres de derechos.
  image_url text,
  image_status text not null default 'pending'
    check (image_status in ('pending','searching','ready','failed','skipped')),
  image_provider text,
  image_attribution text,
  image_keywords text,
  image_generated_at timestamptz,
  -- Metadata.
  found_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_tech_news_items_slug
  on public.tech_news_items (slug) where slug is not null;
create index if not exists idx_tech_news_items_status_found_at
  on public.tech_news_items (article_status, found_at desc);
create index if not exists idx_tech_news_items_image_pending
  on public.tech_news_items (image_status, article_status)
  where image_status = 'pending';
create index if not exists idx_tech_news_items_category
  on public.tech_news_items (category);

alter table public.tech_news_items enable row level security;
drop policy if exists "Public can read tech_news_items" on public.tech_news_items;
create policy "Public can read tech_news_items"
  on public.tech_news_items for select using (true);
