alter table public.delivery_outbox
  drop constraint if exists delivery_outbox_status_check;

alter table public.delivery_outbox
  add constraint delivery_outbox_status_check
  check (
    status in (
      'pending',
      'claimed',
      'sent',
      'simulated',
      'retry_wait',
      'failed',
      'cancelled'
    )
  );

alter table public.delivery_outbox
  add column if not exists result jsonb,
  add column if not exists completed_at timestamptz;

create or replace function public.claim_delivery_outbox(
  p_worker text,
  p_channels text[],
  p_limit integer default 1
)
returns setof public.delivery_outbox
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
    select item.id
    from public.delivery_outbox as item
    where item.status in ('pending', 'retry_wait')
      and item.available_at <= now()
      and (p_channels is null or item.channel = any(p_channels))
      and item.attempts < item.max_attempts
    order by item.available_at asc, item.created_at asc
    for update skip locked
    limit p_limit
  )
  update public.delivery_outbox as item
  set
    status = 'claimed',
    claimed_at = now(),
    claimed_by = p_worker,
    attempts = item.attempts + 1,
    updated_at = now()
  from claimable
  where item.id = claimable.id
  returning item.*;
end;
$$;

create or replace function public.complete_delivery_outbox(
  p_id uuid,
  p_worker text,
  p_status text,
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
  if p_status not in ('sent', 'simulated', 'cancelled') then
    raise exception 'invalid completion status';
  end if;

  update public.delivery_outbox
  set
    status = p_status,
    result = coalesce(p_result, '{}'::jsonb),
    sent_at = case when p_status = 'sent' then now() else sent_at end,
    completed_at = now(),
    last_error = null,
    updated_at = now()
  where id = p_id
    and status = 'claimed'
    and claimed_by = p_worker;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create or replace function public.retry_delivery_outbox(
  p_id uuid,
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
  v_item public.delivery_outbox%rowtype;
  v_status text;
  v_delay_seconds integer;
begin
  select *
  into v_item
  from public.delivery_outbox
  where id = p_id
    and status = 'claimed'
    and claimed_by = p_worker
  for update;

  if not found then
    return 'not_owned';
  end if;

  if p_retryable and v_item.attempts < v_item.max_attempts then
    v_status := 'retry_wait';
    v_delay_seconds :=
      least(1800, (power(2, greatest(v_item.attempts - 1, 0)) * 30)::integer);
  else
    v_status := 'failed';
    v_delay_seconds := 0;
  end if;

  update public.delivery_outbox
  set
    status = v_status,
    available_at = now() + make_interval(secs => v_delay_seconds),
    last_error = left(coalesce(p_error, 'unknown error'), 1000),
    updated_at = now()
  where id = p_id;

  return v_status;
end;
$$;

create or replace function public.recover_stale_delivery_outbox(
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

  update public.delivery_outbox
  set
    status = case when attempts < max_attempts then 'retry_wait' else 'failed' end,
    available_at = now() + interval '30 seconds',
    last_error = coalesce(last_error, 'Recovered after stale delivery claim'),
    updated_at = now()
  where status = 'claimed'
    and coalesce(claimed_at, updated_at)
      < now() - make_interval(secs => p_stale_after_seconds);
  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.claim_delivery_outbox(text, text[], integer)
from public, anon, authenticated;
revoke all on function public.complete_delivery_outbox(uuid, text, text, jsonb)
from public, anon, authenticated;
revoke all on function public.retry_delivery_outbox(uuid, text, text, boolean)
from public, anon, authenticated;
revoke all on function public.recover_stale_delivery_outbox(integer)
from public, anon, authenticated;

grant execute on function public.claim_delivery_outbox(text, text[], integer)
to service_role;
grant execute on function public.complete_delivery_outbox(uuid, text, text, jsonb)
to service_role;
grant execute on function public.retry_delivery_outbox(uuid, text, text, boolean)
to service_role;
grant execute on function public.recover_stale_delivery_outbox(integer)
to service_role;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'article-images',
  'article-images',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
