-- Elimina el par de cron jobs LEGACY que dispara el reporte por GET.
--
-- Contexto (ver docs/cron-jobs.md): el reporte se ejecutaba 4x/dia porque conviven
-- dos pares de jobs apuntando al MISMO endpoint /api/public/report con el MISMO
-- handler:
--   * tech-report-morning   (GET  10:00 UTC)  <- legacy, se elimina aqui
--   * tech-report-evening   (GET  18:00 UTC)  <- legacy, se elimina aqui
--   * tech-digest-morning-chile (POST 11:00 UTC) <- se conserva
--   * tech-digest-evening-chile (POST 21:00 UTC) <- se conserva
--
-- El par GET no aporta ninguna funcion que el POST no haga (handle() responde igual
-- a GET y POST). Correr el reporte 4x/dia solo desperdicia cuota de Gemini (hasta 30
-- clasificaciones IA por corrida, RPD del free tier compartido por 3 flujos) y
-- multiplica la ventana de envios duplicados a Telegram cuando una corrida se corta
-- entre el envio y el upsert a sent_items. runReport deduplica por content_hash, asi
-- que NO se pierde cobertura: el POST de las 11:00/21:00 recoge lo mismo.
--
-- Decision confirmada por el usuario (2026-06-28).
-- Aplicar en el SQL editor de Supabase (los jobs viven en la BD, no en el build de
-- Lovable): https://supabase.com/dashboard/project/jejrfkcbljnanoinbfxt/sql/new

do $$
begin
  perform cron.unschedule('tech-report-morning');
exception when others then null;  -- no falla si ya no existe (idempotente)
end $$;

do $$
begin
  perform cron.unschedule('tech-report-evening');
exception when others then null;
end $$;
