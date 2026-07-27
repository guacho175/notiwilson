create table if not exists public.public_api_rate_limits (
  key_hash text not null,
  window_start timestamptz not null,
  request_count integer not null default 1 check (request_count > 0),
  updated_at timestamptz not null default now(),
  primary key (key_hash, window_start)
);

alter table public.public_api_rate_limits enable row level security;
revoke all on table public.public_api_rate_limits from anon, authenticated;
grant all on table public.public_api_rate_limits to service_role;

create or replace function public.consume_public_api_rate_limit(
  p_key_hash text,
  p_window_seconds integer default 60,
  p_max_requests integer default 60
)
returns table (
  allowed boolean,
  remaining integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if p_key_hash is null or char_length(p_key_hash) < 16 then
    raise exception 'invalid rate-limit key';
  end if;
  if p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'invalid rate-limit window';
  end if;
  if p_max_requests < 1 or p_max_requests > 1000 then
    raise exception 'invalid rate-limit maximum';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  insert into public.public_api_rate_limits (
    key_hash,
    window_start,
    request_count,
    updated_at
  )
  values (
    p_key_hash,
    v_window_start,
    1,
    now()
  )
  on conflict (key_hash, window_start)
  do update
  set
    request_count = public.public_api_rate_limits.request_count + 1,
    updated_at = now()
  returning request_count into v_count;

  return query
  select
    v_count <= p_max_requests,
    greatest(p_max_requests - v_count, 0),
    v_window_start + make_interval(secs => p_window_seconds);
end;
$$;

revoke all on function public.consume_public_api_rate_limit(text, integer, integer)
from public, anon, authenticated;
grant execute on function public.consume_public_api_rate_limit(text, integer, integer)
to service_role;

comment on function public.consume_public_api_rate_limit(text, integer, integer) is
  'Contador durable por ventana fija para la Edge Function public-api.';
