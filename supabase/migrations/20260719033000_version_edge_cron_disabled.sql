-- Scheduler de la infraestructura propia.
--
-- Todos los jobs se crean INACTIVOS. El valor `edge_runtime_service_role`
-- se guarda aparte en Supabase Vault y nunca se versiona en SQL.
-- Lovable continúa como productor hasta el cutover aprobado.

create or replace function public.invoke_internal_edge(
  p_function text,
  p_body jsonb default '{}'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, vault, net, pg_temp
as $$
declare
  v_service_role text;
  v_allowed constant text[] := array[
    'schedule-dispatcher',
    'report-worker',
    'topic-worker',
    'tech-editorial-worker',
    'image-worker',
    'promotion-worker',
    'telegram-worker',
    'newsletter-worker'
  ];
  v_request_id bigint;
begin
  if not (p_function = any(v_allowed)) then
    raise exception 'Edge function is not allowlisted';
  end if;

  select decrypted_secret
  into v_service_role
  from vault.decrypted_secrets
  where name = 'edge_runtime_service_role'
  limit 1;

  if coalesce(v_service_role, '') = '' then
    raise exception 'Vault secret edge_runtime_service_role is not configured';
  end if;

  select net.http_post(
    url := 'https://phldfvaixmwgmzvvrgmd.supabase.co/functions/v1/' || p_function,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_service_role,
      'apikey', v_service_role
    ),
    body := coalesce(p_body, '{}'::jsonb),
    timeout_milliseconds := 60000
  )
  into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.invoke_internal_edge(text, jsonb)
from public, anon, authenticated;
grant execute on function public.invoke_internal_edge(text, jsonb)
to service_role;

do $$
declare
  v_job text;
begin
  foreach v_job in array array[
    'tech-report-morning',
    'tech-report-evening',
    'tech-digest-morning-chile',
    'tech-digest-evening-chile',
    'tech-editorial-morning-chile',
    'tech-editorial-evening-chile',
    'topic-news-images-drain-10m'
  ]
  loop
    begin
      perform cron.unschedule(v_job);
    exception when others then
      null;
    end;
  end loop;
end
$$;

select cron.schedule(
  'notiwilson-schedule-dispatcher',
  '*/5 * * * *',
  $job$
  select public.invoke_internal_edge(
    'schedule-dispatcher',
    '{"mode":"active"}'::jsonb
  );
  $job$
);

select cron.schedule(
  'notiwilson-report-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('report-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-topic-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('topic-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-tech-editorial-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('tech-editorial-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-image-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('image-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-promotion-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('promotion-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-telegram-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('telegram-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-newsletter-worker',
  '*/2 * * * *',
  $$select public.invoke_internal_edge('newsletter-worker', '{}'::jsonb);$$
);

select cron.schedule(
  'notiwilson-recover-stale-jobs',
  '*/10 * * * *',
  $job$
  select public.recover_stale_pipeline_jobs(300);
  select public.recover_stale_delivery_outbox(300);
  $job$
);

select cron.alter_job(jobid, active := false)
from cron.job
where jobname like 'notiwilson-%';

do $$
begin
  if exists (select 1 from cron.job where active) then
    raise exception 'All staging cron jobs must remain disabled before approved cutover';
  end if;
end
$$;
