CREATE SCHEMA IF NOT EXISTS extensions;
DROP EXTENSION IF EXISTS pg_net;
CREATE EXTENSION pg_net WITH SCHEMA extensions;

CREATE POLICY "Deny all client access to article_reading_cache"
  ON public.article_reading_cache
  FOR ALL
  TO authenticated, anon
  USING (false)
  WITH CHECK (false);
