-- Cron dedicado para drenar imagenes editoriales de topic_news_items.
--
-- Objetivo: que los articulos `article_status = ready` no queden bloqueados por
-- `image_status = pending` hasta la siguiente corrida completa de /report.
--
-- IMPORTANTE: pg_cron vive en Supabase. Esta migracion versiona el cambio, pero
-- debe aplicarse en la base remota para activar el job.
--
-- Requisito operativo:
--   select set_config('app.cron_secret', '<CRON_SECRET>', false);
-- o configurar app.cron_secret de forma persistente antes de habilitar el job.

do $$
begin
  perform cron.unschedule('topic-news-images-drain-10m');
exception when others then null;
end $$;

select cron.schedule(
  'topic-news-images-drain-10m',
  '5,15,25,35,45,55 * * * *',
  $job$
  select net.http_post(
    url := 'https://project--db93fbaa-5987-459d-9d82-324f6de81894.lovable.app/api/public/topic-news-images-run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(current_setting('app.cron_secret', true), '')
    ),
    body := '{"batchSize":20}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);

-- Seguridad de staging/migracion: se habilita solamente durante el cutover aprobado.
select cron.alter_job(jobid, active := false)
from cron.job
where jobname = 'topic-news-images-drain-10m';

select jobname, schedule, active, command
from cron.job
where jobname = 'topic-news-images-drain-10m';
