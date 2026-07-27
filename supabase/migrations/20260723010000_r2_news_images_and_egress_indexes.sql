-- Metadata mínima para migrar imágenes de noticias desde Supabase Storage a R2.
-- No elimina buckets, objetos, URLs históricas ni modifica políticas RLS.

alter table public.sent_items
  add column if not exists image_storage_key text,
  add column if not exists image_storage_provider text,
  add column if not exists image_migrated_at timestamptz;

alter table public.tech_news_items
  add column if not exists image_storage_key text,
  add column if not exists image_storage_provider text,
  add column if not exists image_migrated_at timestamptz;

alter table public.topic_news_items
  add column if not exists image_storage_key text,
  add column if not exists image_storage_provider text,
  add column if not exists image_migrated_at timestamptz;

alter table public.editorial_backlog
  add column if not exists image_storage_key text,
  add column if not exists image_storage_provider text,
  add column if not exists image_migrated_at timestamptz;

alter table public.editorial_articles
  add column if not exists image_storage_key text,
  add column if not exists image_storage_provider text,
  add column if not exists image_migrated_at timestamptz;

alter table public.editorial_media
  add column if not exists storage_provider text,
  add column if not exists checksum_sha256 text;

comment on column public.sent_items.image_storage_key is
  'Key interna del objeto de imagen. La URL pública permanece en image_url.';
comment on column public.sent_items.image_storage_provider is
  'Proveedor del objeto publicado (por ejemplo, supabase o r2), distinto de la fuente editorial.';
comment on column public.editorial_media.storage_provider is
  'Proveedor físico del objeto; provider conserva la procedencia/licencia de la imagen.';

-- Orden estable para feeds y filtros usados por public-api. Los índices de slug
-- existentes se conservan; no se recrean índices redundantes.
create index if not exists idx_sent_items_sent_at_id
  on public.sent_items (sent_at desc, id desc);

create index if not exists idx_tech_news_items_found_at_id
  on public.tech_news_items (found_at desc, id desc);

create index if not exists idx_topic_news_items_country_found_at_id
  on public.topic_news_items (country, found_at desc, id desc);

create index if not exists idx_topic_news_items_country_topic_found_at_id
  on public.topic_news_items (country, topic, found_at desc, id desc);

-- Evita transferir hasta 1.000 timestamps para deduplicarlos en la Edge Function.
create or replace function public.list_recent_sent_item_dates(p_limit integer default 90)
returns table(date_key date)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct (sent_at at time zone 'America/Santiago')::date as date_key
  from public.sent_items
  where sent_at is not null
  order by date_key desc
  limit least(greatest(coalesce(p_limit, 90), 1), 90);
$$;

revoke all on function public.list_recent_sent_item_dates(integer) from public, anon, authenticated;
grant execute on function public.list_recent_sent_item_dates(integer) to service_role;

comment on function public.list_recent_sent_item_dates(integer) is
  'Devuelve como máximo 90 fechas con noticias, agregadas dentro de PostgreSQL para reducir egress.';

create or replace function public.sent_item_daily_counts(p_days integer default 90)
returns table(date_key date, item_count bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    (sent_at at time zone 'America/Santiago')::date as date_key,
    count(*)::bigint as item_count
  from public.sent_items
  where sent_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 90), 7), 366))
  group by 1
  order by 1 desc;
$$;

revoke all on function public.sent_item_daily_counts(integer) from public, anon;
grant execute on function public.sent_item_daily_counts(integer) to authenticated, service_role;

comment on function public.sent_item_daily_counts(integer) is
  'Conteos diarios compactos para dashboards; evita transferir miles de timestamps.';
