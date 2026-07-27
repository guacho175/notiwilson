-- Regeneración escalonada de imágenes históricas sin leer blobs de Supabase Storage.
-- La cola se mantiene pequeña y el image-worker existente consume un trabajo cada 2 minutos.

create table if not exists public.news_image_assets (
  id uuid primary key default gen_random_uuid(),
  content_hash text not null unique,
  provider text not null,
  provider_asset_key text not null unique,
  source_url text,
  attribution text,
  license text,
  r2_key text not null unique,
  r2_url text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_news_image_assets_provider
on public.news_image_assets (provider, provider_asset_key);

alter table public.news_image_assets enable row level security;
revoke all on table public.news_image_assets from public, anon, authenticated;
grant all on table public.news_image_assets to service_role;

create or replace function public.enqueue_historical_image_regeneration(
  p_target_pending integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run_id uuid;
  v_active integer;
  v_capacity integer;
  v_inserted integer := 0;
begin
  if p_target_pending < 1 or p_target_pending > 60 then
    raise exception 'p_target_pending must be between 1 and 60';
  end if;

  insert into public.pipeline_runs (
    pipeline,
    mode,
    idempotency_key,
    status,
    started_at,
    updated_at
  )
  values (
    'historical-image-regeneration',
    'active',
    'historical-image-regeneration:r2:v1',
    'processing',
    now(),
    now()
  )
  on conflict (idempotency_key) do update
  set
    status = case
      when pipeline_runs.status = 'cancelled' then pipeline_runs.status
      else 'processing'
    end,
    completed_at = case
      when pipeline_runs.status = 'cancelled' then pipeline_runs.completed_at
      else null
    end,
    updated_at = now()
  returning id into v_run_id;

  if exists (
    select 1
    from public.pipeline_runs
    where id = v_run_id
      and status = 'cancelled'
  ) then
    return jsonb_build_object(
      'run_id', v_run_id,
      'cancelled', true,
      'active_jobs', 0,
      'inserted', 0
    );
  end if;

  select count(*)
  into v_active
  from public.pipeline_jobs
  where job_type = 'historical-image-regenerate'
    and state in ('pending', 'claimed', 'processing', 'retry_wait');

  v_capacity := greatest(p_target_pending - v_active, 0);
  if v_capacity = 0 then
    return jsonb_build_object(
      'run_id', v_run_id,
      'cancelled', false,
      'active_jobs', v_active,
      'inserted', 0
    );
  end if;

  with raw_candidates as (
    select
      1 as source_priority,
      'tech_news_items'::text as source_table,
      item.id,
      item.content_hash,
      coalesce(item.source_published_at, item.found_at, item.created_at) as sort_at
    from public.tech_news_items as item
    where item.image_url ~* '^https?://[^/]+[.]supabase[.]co/storage/v1/'
      and coalesce(item.image_storage_provider, '') <> 'r2'

    union all

    select
      2,
      'topic_news_items',
      item.id,
      item.content_hash,
      coalesce(item.published_at, item.found_at, item.created_at)
    from public.topic_news_items as item
    where item.image_url ~* '^https?://[^/]+[.]supabase[.]co/storage/v1/'
      and coalesce(item.image_storage_provider, '') <> 'r2'

    union all

    select
      3,
      'sent_items',
      item.id,
      item.content_hash,
      item.sent_at
    from public.sent_items as item
    where item.image_url ~* '^https?://[^/]+[.]supabase[.]co/storage/v1/'
      and coalesce(item.image_storage_provider, '') <> 'r2'
  ),
  canonical_candidates as (
    select distinct on (candidate.content_hash)
      candidate.source_table,
      candidate.id,
      candidate.content_hash,
      candidate.sort_at
    from raw_candidates as candidate
    where not exists (
      select 1
      from public.news_image_assets as asset
      where asset.content_hash = candidate.content_hash
    )
      and not exists (
        select 1
        from public.pipeline_jobs as job
        where job.idempotency_key =
          'historical-image-r2:' || candidate.content_hash
      )
    order by
      candidate.content_hash,
      candidate.source_priority,
      candidate.sort_at desc
  ),
  selected as (
    select *
    from canonical_candidates
    order by sort_at desc nulls last, content_hash
    limit v_capacity
  )
  insert into public.pipeline_jobs (
    run_id,
    job_type,
    idempotency_key,
    payload,
    priority,
    max_attempts
  )
  select
    v_run_id,
    'historical-image-regenerate',
    'historical-image-r2:' || selected.content_hash,
    jsonb_build_object(
      'table', selected.source_table,
      'id', selected.id,
      'contentHash', selected.content_hash
    ),
    200,
    8
  from selected
  on conflict (idempotency_key) do nothing;

  get diagnostics v_inserted = row_count;
  return jsonb_build_object(
    'run_id', v_run_id,
    'cancelled', false,
    'active_jobs', v_active + v_inserted,
    'inserted', v_inserted
  );
end;
$$;

create or replace function public.historical_image_regeneration_status()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'assets_ready', (select count(*) from public.news_image_assets),
    'pending', (
      select count(*) from public.pipeline_jobs
      where job_type = 'historical-image-regenerate' and state = 'pending'
    ),
    'processing', (
      select count(*) from public.pipeline_jobs
      where job_type = 'historical-image-regenerate' and state in ('claimed', 'processing')
    ),
    'retry_wait', (
      select count(*) from public.pipeline_jobs
      where job_type = 'historical-image-regenerate' and state = 'retry_wait'
    ),
    'completed', (
      select count(*) from public.pipeline_jobs
      where job_type = 'historical-image-regenerate' and state = 'completed'
    ),
    'failed', (
      select count(*) from public.pipeline_jobs
      where job_type = 'historical-image-regenerate' and state = 'failed'
    ),
    'remaining_candidates', (
      select count(distinct candidate.content_hash)
      from (
        select content_hash, image_url, image_storage_provider from public.tech_news_items
        union all
        select content_hash, image_url, image_storage_provider from public.topic_news_items
        union all
        select content_hash, image_url, image_storage_provider from public.sent_items
      ) as candidate
      where candidate.image_url ~* '^https?://[^/]+[.]supabase[.]co/storage/v1/'
        and coalesce(candidate.image_storage_provider, '') <> 'r2'
    ),
    'checked_at', now()
  );
$$;

revoke all on function public.enqueue_historical_image_regeneration(integer)
from public, anon, authenticated;
revoke all on function public.historical_image_regeneration_status()
from public, anon, authenticated;
grant execute on function public.enqueue_historical_image_regeneration(integer)
to service_role;
grant execute on function public.historical_image_regeneration_status()
to service_role;
