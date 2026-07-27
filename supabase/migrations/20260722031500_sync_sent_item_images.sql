-- Mantiene una sola imagen editorial para las vistas pública y privada.
-- Primero recupera imágenes ya promovidas y luego imágenes aún presentes en backlog.
update public.sent_items as sent
set image_url = editorial.image_url
from public.tech_news_items as editorial
where editorial.source_sent_item_id = sent.id
  and editorial.image_url is not null
  and (sent.image_url is null or sent.image_url like '%picsum.photos%');

update public.sent_items as sent
set image_url = backlog.image_url
from public.editorial_backlog as backlog
where backlog.source_sent_item_id = sent.id
  and backlog.topic = 'tech'
  and backlog.image_url is not null
  and (sent.image_url is null or sent.image_url like '%picsum.photos%');

-- Las URLs históricas de Picsum no son activos editoriales persistentes.
update public.sent_items
set image_url = null
where image_url like '%picsum.photos%';

comment on column public.sent_items.image_url is
  'Imagen editorial estable compartida por el panel privado y la portada pública.';
