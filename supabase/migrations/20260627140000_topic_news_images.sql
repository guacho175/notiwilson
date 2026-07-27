-- Flujo de imagenes libres de derechos para noticias (plan-imagenes-noticias.md).
-- Agrega el ciclo de estado image_status y metadatos de la imagen (proveedor,
-- atribucion interna, keywords visuales) para que un flujo desacoplado busque o
-- genere una imagen libre de derechos despues de que el articulo quede 'ready'.
-- image_url ya existe; se reutiliza para apuntar al Storage propio re-hospedado.

alter table public.topic_news_items
  add column if not exists image_status text not null default 'pending',
  add column if not exists image_provider text,        -- 'pexels' | 'pixabay' | 'ai'
  add column if not exists image_attribution text,      -- solo uso interno
  add column if not exists image_keywords text,         -- keywords visuales de la IA
  add column if not exists image_generated_at timestamptz;

-- Estados validos del ciclo de imagen:
--   pending   -> articulo listo, aun sin imagen
--   searching -> flujo de obtencion en curso
--   ready     -> imagen re-hospedada en Storage propio, image_url poblada
--   failed    -> ningun banco trajo match y la IA fallo
--   skipped   -> se omitio intencionalmente la imagen
alter table public.topic_news_items
  drop constraint if exists topic_news_items_image_status_check;
alter table public.topic_news_items
  add constraint topic_news_items_image_status_check
  check (image_status in ('pending', 'searching', 'ready', 'failed', 'skipped'));

-- Cola del flujo de imagenes: items publicables aun sin imagen.
create index if not exists idx_topic_news_items_image_pending
  on public.topic_news_items (image_status, article_status)
  where image_status = 'pending';
