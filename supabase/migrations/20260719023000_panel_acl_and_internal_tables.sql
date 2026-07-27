-- La restauracion del origen no preservo los ACL de las tablas. El panel solo
-- necesita lectura autenticada sobre tres tablas; el resto se consume mediante
-- Edge Functions con service_role.
revoke all on all tables in schema public from anon, authenticated;

grant usage on schema public to authenticated;
grant select on table public.sent_items to authenticated;
grant select on table public.daily_digests to authenticated;
grant select on table public.user_alert_keywords to authenticated;

-- Estas politicas antiguas decian "public" aunque los ACL restaurados impedían
-- el acceso anonimo. Se reemplazan para que RLS y privilegios expresen la misma
-- arquitectura y el visualizador no sugiera exposicion publica accidental.
drop policy if exists "Public can read sent_items" on public.sent_items;
drop policy if exists "Public can read daily_digests" on public.daily_digests;
drop policy if exists "Public can read report_runs" on public.report_runs;
drop policy if exists "Public can read topic_news_items" on public.topic_news_items;
drop policy if exists "Public can read tech_news_items" on public.tech_news_items;
drop policy if exists "Permitir lectura publica a anon de backlog" on public.editorial_backlog;
drop policy if exists "Lectura pública circuit_breaker_status"
  on public.circuit_breaker_status;

create policy "Authenticated panel can read sent_items"
  on public.sent_items
  for select
  to authenticated
  using (true);

create policy "Authenticated panel can read daily_digests"
  on public.daily_digests
  for select
  to authenticated
  using (true);

comment on table public.sent_items is
  'Feed tecnologico breve y registro final de items procesados.';
comment on table public.tech_news_items is
  'Articulos tecnologicos largos enriquecidos a partir de sent_items.';
comment on table public.topic_news_items is
  'Articulos largos organizados por tema o pais, independientes del feed tech.';
comment on table public.editorial_backlog is
  'Cola editorial temporal: candidatos pendientes, fallidos o listos para promocion.';
comment on table public.pipeline_runs is
  'Ejecuciones durables de los pipelines migrados.';
comment on table public.pipeline_jobs is
  'Trabajos reintentables pertenecientes a una ejecucion de pipeline.';
comment on table public.pipeline_items is
  'Items procesados por una ejecucion, con estado e idempotencia.';
comment on table public.migration_shadow_outputs is
  'Evidencia aislada producida por pruebas shadow; nunca es contenido publicado.';
comment on table public.delivery_outbox is
  'Cola durable de entregas; delivery_logs conserva el resultado historico.';
