-- Migración: 20260704200000_drop_legacy_columns.sql

-- Eliminar las columnas obsoletas en las tablas de visualización pública
ALTER TABLE public.topic_news_items DROP COLUMN IF EXISTS article_status;
ALTER TABLE public.topic_news_items DROP COLUMN IF EXISTS image_status;

ALTER TABLE public.tech_news_items DROP COLUMN IF EXISTS article_status;
ALTER TABLE public.tech_news_items DROP COLUMN IF EXISTS image_status;
