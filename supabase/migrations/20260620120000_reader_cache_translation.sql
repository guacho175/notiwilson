-- Vista de lectura limpia: traducción on-demand con caché confiable y reintentos con backoff.
--
-- Problema que resuelve: hasta ahora una extracción exitosa cuya traducción fallaba
-- (429 de Gemini, sin API key, o heurística de idioma rechazada) NO se cacheaba, así que
-- cada apertura de /reader re-extraía el artículo y volvía a llamar a Google. Esto causaba
-- llamadas repetidas a la API de traducción y un bucle de 429 sin backoff.
--
-- Modelo nuevo de estados (status mantiene el CHECK existente: 'success' | 'fallback' | 'failed'):
--   status='success', translated=true   -> extraído y traducido al español (servir desde caché)
--   status='success', translated=false  -> extraído pero sin traducir (servir original; reintentar SOLO traducción)
--   status='fallback'                    -> no se pudo extraer; se muestra el resumen (reintentar extracción)
-- next_retry_at + translation_attempts implementan el backoff para no martillar la API.

ALTER TABLE public.article_reading_cache
  ADD COLUMN IF NOT EXISTS lang text,
  ADD COLUMN IF NOT EXISTS translated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS translation_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz;
