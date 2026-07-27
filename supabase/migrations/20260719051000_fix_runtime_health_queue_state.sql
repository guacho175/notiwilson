-- La cola durable denomina `pending` al estado listo para reclamar.
-- Corrige el indicador operativo creado durante el cutover.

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
      'pending', (select count(*) from public.pipeline_jobs where state = 'pending'),
      'retry_wait', (select count(*) from public.pipeline_jobs where state = 'retry_wait'),
      'processing', (select count(*) from public.pipeline_jobs where state = 'processing'),
      'failed', (select count(*) from public.pipeline_jobs where state = 'failed')
    ),
    'delivery_outbox', jsonb_build_object(
      'pending', (select count(*) from public.delivery_outbox where status = 'pending'),
      'retry_wait', (select count(*) from public.delivery_outbox where status = 'retry_wait'),
      'claimed', (select count(*) from public.delivery_outbox where status = 'claimed'),
      'failed', (select count(*) from public.delivery_outbox where status = 'failed')
    )
  );
$$;

revoke all on function public.notiwilson_runtime_health()
from public, anon, authenticated;
grant execute on function public.notiwilson_runtime_health()
to service_role;
