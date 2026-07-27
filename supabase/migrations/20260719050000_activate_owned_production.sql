-- Cutover final a la infraestructura propia de NotiWilson.
-- Mantiene el origen anterior intacto como respaldo, pero deja este proyecto
-- como único scheduler operativo.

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
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
declare
  v_secret_count integer;
  v_job_count integer;
begin
  select count(*)
  into v_secret_count
  from vault.decrypted_secrets
  where name = 'edge_runtime_service_role'
    and coalesce(decrypted_secret, '') <> '';

  if v_secret_count <> 1 then
    raise exception 'Vault secret edge_runtime_service_role is missing or duplicated';
  end if;

  select count(*)
  into v_job_count
  from cron.job
  where jobname like 'notiwilson-%';

  if v_job_count <> 9 then
    raise exception 'Expected 9 NotiWilson cron jobs, found %', v_job_count;
  end if;
end
$$;

select cron.alter_job(jobid, active := true)
from cron.job
where jobname like 'notiwilson-%';

do $$
declare
  v_active_count integer;
begin
  select count(*)
  into v_active_count
  from cron.job
  where jobname like 'notiwilson-%'
    and active;

  if v_active_count <> 9 then
    raise exception 'Cutover validation failed: % of 9 cron jobs are active', v_active_count;
  end if;

  if exists (
    select 1
    from cron.job
    where active
      and command::text ilike '%lovable.app%'
  ) then
    raise exception 'An active cron job still targets lovable.app';
  end if;
end
$$;

create or replace function public.notiwilson_runtime_health()
returns jsonb
language sql
security definer
set search_path = public, cron, pg_temp
as $$
  select jsonb_build_object(
    'checked_at', now(),
    'cron_expected', 9,
    'cron_active', (
      select count(*)
      from cron.job
      where jobname like 'notiwilson-%'
        and active
    ),
    'cron_jobs', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', jobname,
            'schedule', schedule,
            'active', active
          ) order by jobname
        ),
        '[]'::jsonb
      )
      from cron.job
      where jobname like 'notiwilson-%'
    ),
    'pipeline_jobs', jsonb_build_object(
      'queued', (select count(*) from public.pipeline_jobs where state = 'queued'),
      'running', (select count(*) from public.pipeline_jobs where state = 'running'),
      'failed', (select count(*) from public.pipeline_jobs where state = 'failed')
    ),
    'delivery_outbox', jsonb_build_object(
      'queued', (select count(*) from public.delivery_outbox where status = 'queued'),
      'sending', (select count(*) from public.delivery_outbox where status = 'sending'),
      'failed', (select count(*) from public.delivery_outbox where status = 'failed')
    )
  );
$$;

revoke all on function public.notiwilson_runtime_health()
from public, anon, authenticated;
grant execute on function public.notiwilson_runtime_health()
to service_role;
