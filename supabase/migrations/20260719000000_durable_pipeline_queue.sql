create table if not exists public.pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  pipeline text not null,
  mode text not null default 'shadow'
    check (mode in ('shadow', 'active')),
  idempotency_key text not null unique,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'partial', 'failed', 'cancelled')),
  metrics jsonb not null default '{}'::jsonb,
  errors jsonb not null default '[]'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pipeline_jobs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.pipeline_runs(id) on delete cascade,
  job_type text not null,
  idempotency_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  state text not null default 'pending'
    check (state in (
      'pending',
      'claimed',
      'processing',
      'completed',
      'retry_wait',
      'failed',
      'cancelled'
    )),
  priority integer not null default 100,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by text,
  heartbeat_at timestamptz,
  completed_at timestamptz,
  last_error text,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pipeline_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.pipeline_runs(id) on delete cascade,
  item_type text not null,
  source_key text not null,
  source text,
  title text not null,
  url text not null,
  published_at timestamptz,
  state text not null default 'pending',
  raw_payload jsonb not null default '{}'::jsonb,
  output jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (run_id, item_type, source_key)
);

create table if not exists public.migration_shadow_outputs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.pipeline_runs(id) on delete cascade,
  pipeline_item_id uuid references public.pipeline_items(id) on delete set null,
  output_type text not null,
  source_key text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (run_id, output_type, source_key)
);

create table if not exists public.delivery_outbox (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.pipeline_runs(id) on delete set null,
  channel text not null check (channel in ('telegram', 'email')),
  idempotency_key text not null unique,
  payload jsonb not null,
  status text not null default 'pending'
    check (status in ('pending', 'claimed', 'sent', 'retry_wait', 'failed', 'cancelled')),
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by text,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pipeline_jobs_claim
on public.pipeline_jobs (state, available_at, priority, created_at);
create index if not exists idx_pipeline_jobs_run
on public.pipeline_jobs (run_id, state);
create index if not exists idx_pipeline_items_run_state
on public.pipeline_items (run_id, item_type, state);
create index if not exists idx_delivery_outbox_claim
on public.delivery_outbox (status, available_at, created_at);

alter table public.pipeline_runs enable row level security;
alter table public.pipeline_jobs enable row level security;
alter table public.pipeline_items enable row level security;
alter table public.migration_shadow_outputs enable row level security;
alter table public.delivery_outbox enable row level security;

revoke all on table public.pipeline_runs from anon, authenticated;
revoke all on table public.pipeline_jobs from anon, authenticated;
revoke all on table public.pipeline_items from anon, authenticated;
revoke all on table public.migration_shadow_outputs from anon, authenticated;
revoke all on table public.delivery_outbox from anon, authenticated;

grant all on table public.pipeline_runs to service_role;
grant all on table public.pipeline_jobs to service_role;
grant all on table public.pipeline_items to service_role;
grant all on table public.migration_shadow_outputs to service_role;
grant all on table public.delivery_outbox to service_role;

create or replace function public.claim_pipeline_jobs(
  p_worker text,
  p_job_types text[],
  p_limit integer default 1
)
returns setof public.pipeline_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_worker is null or char_length(trim(p_worker)) < 3 then
    raise exception 'invalid worker';
  end if;
  if p_limit < 1 or p_limit > 20 then
    raise exception 'invalid claim limit';
  end if;

  return query
  with claimable as (
    select job.id
    from public.pipeline_jobs as job
    where job.state in ('pending', 'retry_wait')
      and job.available_at <= now()
      and (p_job_types is null or job.job_type = any(p_job_types))
      and job.attempts < job.max_attempts
    order by job.priority asc, job.available_at asc, job.created_at asc
    for update skip locked
    limit p_limit
  )
  update public.pipeline_jobs as job
  set
    state = 'processing',
    claimed_at = now(),
    claimed_by = p_worker,
    heartbeat_at = now(),
    attempts = job.attempts + 1,
    updated_at = now()
  from claimable
  where job.id = claimable.id
  returning job.*;
end;
$$;

create or replace function public.complete_pipeline_job(
  p_job_id uuid,
  p_worker text,
  p_result jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  update public.pipeline_jobs
  set
    state = 'completed',
    result = coalesce(p_result, '{}'::jsonb),
    completed_at = now(),
    heartbeat_at = now(),
    updated_at = now(),
    last_error = null
  where id = p_job_id
    and state = 'processing'
    and claimed_by = p_worker;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create or replace function public.retry_pipeline_job(
  p_job_id uuid,
  p_worker text,
  p_error text,
  p_retryable boolean default true
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.pipeline_jobs%rowtype;
  v_state text;
  v_delay_seconds integer;
begin
  select *
  into v_job
  from public.pipeline_jobs
  where id = p_job_id
    and state = 'processing'
    and claimed_by = p_worker
  for update;

  if not found then
    return 'not_owned';
  end if;

  if p_retryable and v_job.attempts < v_job.max_attempts then
    v_state := 'retry_wait';
    v_delay_seconds := least(1800, (power(2, greatest(v_job.attempts - 1, 0)) * 30)::integer);
  else
    v_state := 'failed';
    v_delay_seconds := 0;
  end if;

  update public.pipeline_jobs
  set
    state = v_state,
    available_at = now() + make_interval(secs => v_delay_seconds),
    last_error = left(coalesce(p_error, 'unknown error'), 1000),
    heartbeat_at = now(),
    updated_at = now()
  where id = p_job_id;

  return v_state;
end;
$$;

create or replace function public.recover_stale_pipeline_jobs(
  p_stale_after_seconds integer default 300
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  if p_stale_after_seconds < 60 or p_stale_after_seconds > 7200 then
    raise exception 'invalid stale threshold';
  end if;

  update public.pipeline_jobs
  set
    state = case when attempts < max_attempts then 'retry_wait' else 'failed' end,
    available_at = now() + interval '30 seconds',
    last_error = coalesce(last_error, 'Recovered after stale worker claim'),
    updated_at = now()
  where state in ('claimed', 'processing')
    and coalesce(heartbeat_at, claimed_at, updated_at)
      < now() - make_interval(secs => p_stale_after_seconds);
  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.claim_pipeline_jobs(text, text[], integer)
from public, anon, authenticated;
revoke all on function public.complete_pipeline_job(uuid, text, jsonb)
from public, anon, authenticated;
revoke all on function public.retry_pipeline_job(uuid, text, text, boolean)
from public, anon, authenticated;
revoke all on function public.recover_stale_pipeline_jobs(integer)
from public, anon, authenticated;

grant execute on function public.claim_pipeline_jobs(text, text[], integer)
to service_role;
grant execute on function public.complete_pipeline_job(uuid, text, jsonb)
to service_role;
grant execute on function public.retry_pipeline_job(uuid, text, text, boolean)
to service_role;
grant execute on function public.recover_stale_pipeline_jobs(integer)
to service_role;
