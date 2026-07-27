
ALTER TABLE public.delivery_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users insert own delivery_logs" ON public.delivery_logs;
DROP POLICY IF EXISTS "Users update own delivery_logs" ON public.delivery_logs;
DROP POLICY IF EXISTS "Users delete own delivery_logs" ON public.delivery_logs;

CREATE POLICY "Users insert own delivery_logs"
  ON public.delivery_logs FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users update own delivery_logs"
  ON public.delivery_logs FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users delete own delivery_logs"
  ON public.delivery_logs FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
