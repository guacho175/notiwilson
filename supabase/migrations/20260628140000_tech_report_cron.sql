-- Cron DEDICADO para el flujo editorial TECH (POST /api/public/tech-report).
--
-- Contexto: el flujo tech estaba encadenado dentro del cron del reporte principal
-- (jobs `tech-digest-morning-chile` / `tech-digest-evening-chile` -> /api/public/report).
-- La redaccion tech (scraping de fuentes extranjeras + IA, lenta) alargaba el
-- request hasta que pg_net lo cancelaba (log efl-17: POST .../report -> 0 canceled),
-- y como el upsert ocurria al final, NO se guardaba ni Venezuela ni tech.
-- Al moverlo a su propio cron, el reporte + Venezuela vuelven a su tiempo normal.
-- Ver docs/diagnostico-fallos-reportes-2026-06-28.md (Fase C).
--
-- IMPORTANTE: los jobs de pg_cron viven en la base de datos, NO se aplican con el
-- build de Lovable. Aplicar este archivo en el SQL editor de Supabase:
--   https://supabase.com/dashboard/project/jejrfkcbljnanoinbfxt/sql/new
--
-- NOTA sobre el endpoint: /api/public/tech-report NO valida CRON_SECRET (igual que
-- /api/public/report), por eso el http_post no envia cabecera de autorizacion.
-- Si en el futuro se protege el endpoint, agregar el header Authorization aqui.

-- Idempotente: elimina jobs previos con estos nombres antes de recrearlos.
do $$
begin
  perform cron.unschedule('tech-editorial-morning-chile');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('tech-editorial-evening-chile');
exception when others then null;
end $$;

-- Corre 20 min DESPUES del reporte principal (11:00 / 21:00 UTC) para que runReport
-- ya haya commiteado a sent_items los candidatos frescos que tech consume.
-- timeout_milliseconds alto (60s) porque la redaccion tech tarda; con el upsert por
-- item (Fase B) un corte igual conserva lo ya procesado.
select cron.schedule(
  'tech-editorial-morning-chile',
  '20 11 * * *',
  $job$
  select net.http_post(
    url := 'https://project--db93fbaa-5987-459d-9d82-324f6de81894.lovable.app/api/public/tech-report',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);

select cron.schedule(
  'tech-editorial-evening-chile',
  '20 21 * * *',
  $job$
  select net.http_post(
    url := 'https://project--db93fbaa-5987-459d-9d82-324f6de81894.lovable.app/api/public/tech-report',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);

-- Seguridad de staging/migracion: los jobs se versionan, pero nunca quedan activos
-- al restaurar un proyecto nuevo. El cutover los habilita de forma explicita.
select cron.alter_job(jobid, active := false)
from cron.job
where jobname in (
  'tech-editorial-morning-chile',
  'tech-editorial-evening-chile'
);
