-- =====================================================================
-- Fix V2 (security-mitigation-plan): storage.objects sin RLS adecuada
-- =====================================================================
-- Problema: storage.objects permitia INSERT/UPDATE/DELETE a cualquier usuario
-- (incluso anonimo) por tener una policy permisiva `using(true)` / sin policies
-- restrictivas.
--
-- Caso 3B: TODOS los uploads al bucket `article-images` los hace el servidor
-- con supabaseAdmin (topic-news-image.server.ts), que bypasa RLS. El bucket es
-- publico (lectura via CDN). Por tanto: SELECT publico para `article-images`
-- y NINGUNA policy de escritura para usuarios.
-- =====================================================================

-- NOTA: NO se hace `ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY`.
-- En Supabase esa tabla pertenece al rol `supabase_storage_admin`, no a `postgres`;
-- el SQL editor corre como `postgres` y ALTER TABLE es exclusivo del propietario
-- (falla con `42501: debe ser el propietario`). Ademas RLS ya viene ACTIVADO por
-- defecto en storage.objects, asi que la linea era innecesaria. Las operaciones
-- CREATE/DROP POLICY si estan permitidas via SQL editor (metodo documentado).

-- Eliminar SOLO las policies permisivas "allow all" (qual/with_check = true)
-- sobre storage.objects, sin tocar policies legitimas scoping por bucket de
-- otros buckets que pudieran existir. Esto cierra el agujero de V2.
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (qual = 'true' OR with_check = 'true')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects;', pol.policyname);
  END LOOP;
END $$;

-- SELECT publico: las imagenes de articulos son de lectura publica (CDN).
DROP POLICY IF EXISTS "Public read article-images" ON storage.objects;
CREATE POLICY "Public read article-images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'article-images');

-- No se crean policies de INSERT/UPDATE/DELETE para usuarios:
-- supabaseAdmin (service role) bypasa RLS y es el unico que sube/borra imagenes.
