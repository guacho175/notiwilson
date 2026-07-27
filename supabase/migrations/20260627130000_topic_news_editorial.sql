-- Enriquecimiento editorial de noticias de Venezuela (plan-venezuela-ai-endpoint.md).
-- Agrega las columnas article_*, source_*, seo_* y el ciclo de estado article_status
-- para que el endpoint editorial publique solo articulos propios redactados por IA.
-- Las columnas legacy (title, summary, category, signal_*) se conservan por compatibilidad
-- con /api/public/topic-news; el sitio estatico debe consumir las columnas article_*.

alter table public.topic_news_items
  add column if not exists slug text,
  add column if not exists article_title text,
  add column if not exists article_summary text,
  add column if not exists article_body text,
  add column if not exists article_word_count int,
  add column if not exists article_status text not null default 'pending',
  add column if not exists source_canonical_url text,
  add column if not exists source_author text,
  add column if not exists source_word_count int,
  add column if not exists seo_title text,
  add column if not exists seo_description text,
  add column if not exists enriched_at timestamptz,
  add column if not exists ai_model text,
  add column if not exists enrichment_error text;

-- Estados validos del ciclo editorial:
--   pending      -> recien insertado, aun sin enriquecer
--   scrape_failed-> no se pudo extraer el articulo fuente
--   ai_failed    -> la IA no pudo redactar el articulo
--   rejected     -> el articulo no paso las validaciones editoriales
--   ready        -> articulo propio validado, publicable en el endpoint editorial
alter table public.topic_news_items
  drop constraint if exists topic_news_items_article_status_check;
alter table public.topic_news_items
  add constraint topic_news_items_article_status_check
  check (article_status in ('pending', 'scrape_failed', 'ai_failed', 'rejected', 'ready'));

-- Slug unico solo cuando existe (un slug por articulo publicable).
create unique index if not exists idx_topic_news_items_slug
  on public.topic_news_items (slug)
  where slug is not null;

-- Listado editorial: filtra por estado y ordena por frescura.
create index if not exists idx_topic_news_items_status_found_at
  on public.topic_news_items (article_status, found_at desc);
