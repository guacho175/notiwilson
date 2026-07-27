-- Migración: 20260705144000_fix_backlog_url_unique.sql
-- Elimina la restricción de unicidad en url para evitar colisiones entre diferentes tópicos/queries concurrentes

ALTER TABLE public.editorial_backlog DROP CONSTRAINT IF EXISTS editorial_backlog_url_key;
