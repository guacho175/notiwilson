-- =====================================================================
-- Fix V1 (security-mitigation-plan): delivery_logs.recipient expuesto
-- =====================================================================
-- Problema: delivery_logs contiene `recipient` (email / telefono) y `error`,
-- y estaba accesible sin una policy de acceso por usuario.
--
-- Caso 1A: la tabla tiene columna `user_id` (uuid, nullable) y solo se
-- escribe/lee desde el servidor con supabaseAdmin (newsletter.server.ts,
-- report.server.ts). Ninguna query del browser la toca. Se habilita RLS y se
-- permite leer unicamente al dueno de cada registro.
-- =====================================================================

ALTER TABLE public.delivery_logs ENABLE ROW LEVEL SECURITY;

-- Eliminar cualquier policy previa (incl. permisivas) sin importar el nombre.
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'delivery_logs'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.delivery_logs;', pol.policyname);
  END LOOP;
END $$;

-- Solo el dueno del registro puede leer sus propios logs de entrega.
-- (Los registros con user_id NULL quedan accesibles solo al service role.)
CREATE POLICY "Users read own delivery_logs"
  ON public.delivery_logs FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- No se crea policy de INSERT/UPDATE/DELETE para usuarios: las escrituras las
-- hace el servidor con supabaseAdmin (service role), que bypasa RLS.
