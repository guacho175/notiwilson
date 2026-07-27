-- =====================================================================
-- Fix V3 (security-mitigation-plan): report_runs expuesta con using(true)
-- =====================================================================
-- Problema: la policy publica `using (true)` permite que cualquier usuario
-- (incluso anonimo) lea report_runs via la REST API de Supabase, exponiendo
-- el campo `error` (que puede contener tokens de Telegram) y metricas internas
-- de infraestructura.
--
-- Caso 2B: el frontend SI consultaba report_runs desde el browser client
-- (index.tsx, metricas.tsx, historial.tsx). Esas queries se migraron a la
-- server function `getRecentReportRuns` (supabaseAdmin, devuelve solo campos
-- seguros sin `error`). Por tanto aqui se elimina TODO acceso directo desde
-- el browser: supabaseAdmin (service role) bypasa RLS y sigue funcionando.
-- =====================================================================

ALTER TABLE public.report_runs ENABLE ROW LEVEL SECURITY;

-- Eliminar TODAS las policies existentes en report_runs sin importar su nombre
-- (incluye la permisiva `using(true)` reportada por el dashboard de seguridad).
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'report_runs'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.report_runs;', pol.policyname);
  END LOOP;
END $$;

-- No se crea ninguna policy: ningun rol (anon / authenticated) puede leer
-- report_runs directamente. Solo el service role (supabaseAdmin) accede a la
-- tabla, y bypasa RLS, por lo que el pipeline de reportes y el cron siguen igual.
