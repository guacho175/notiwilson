-- Metadata editorial necesaria para SEO, accesibilidad, fuentes y relaciones.
-- Esta migración no publica contenido por sí sola.

alter table public.tech_news_items
  add column if not exists published_at timestamptz,
  add column if not exists byline text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists excerpt text,
  add column if not exists primary_keyword text,
  add column if not exists secondary_keywords text[] not null default '{}',
  add column if not exists image_alt text,
  add column if not exists og_title text,
  add column if not exists og_description text,
  add column if not exists canonical_url text,
  add column if not exists sources jsonb not null default '[]'::jsonb,
  add column if not exists related_articles jsonb not null default '[]'::jsonb;

create unique index if not exists idx_tech_news_items_canonical_url
  on public.tech_news_items (canonical_url)
  where canonical_url is not null;

comment on column public.tech_news_items.published_at is
  'Fecha de publicación de la pieza propia; no confundir con source_published_at.';
comment on column public.tech_news_items.sources is
  'Lista JSON de fuentes editoriales con label, url y publisher.';
comment on column public.tech_news_items.related_articles is
  'Lista JSON de enlaces internos con slug y title.';
