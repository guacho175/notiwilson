-- Migración: 20260704180000_create_editorial_backlog.sql
CREATE TABLE IF NOT EXISTS public.editorial_backlog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Campos comunes / tópicos
    topic VARCHAR(255) NOT NULL,
    query VARCHAR(255),
    title TEXT,
    article_title TEXT,
    summary TEXT,
    article_summary TEXT,
    article_body TEXT,
    article_word_count INTEGER,
    category VARCHAR(100),
    country VARCHAR(10),
    language VARCHAR(10) DEFAULT 'es',
    source VARCHAR(255),
    source_author VARCHAR(255),
    source_canonical_url TEXT,
    url TEXT NOT NULL,
    content_hash VARCHAR(255) UNIQUE NOT NULL,
    image_url TEXT,
    image_keywords TEXT,
    article_status VARCHAR(50) DEFAULT 'pending',
    image_status VARCHAR(50) DEFAULT 'pending',
    enrichment_error TEXT,
    found_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    enriched_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),

    -- Campos adicionales de topic_news_items
    provider VARCHAR(255),
    published_at TIMESTAMP WITH TIME ZONE,
    raw_metadata JSONB DEFAULT '{}'::jsonb,
    signal_level VARCHAR(50) DEFAULT 'medium',
    signal_score INTEGER DEFAULT 50,
    signal_reason TEXT,
    slug VARCHAR(255),
    seo_title TEXT,
    seo_description TEXT,
    ai_model VARCHAR(255),
    retry_count INTEGER DEFAULT 0,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    next_retry_at TIMESTAMP WITH TIME ZONE,
    last_failure_reason TEXT,

    -- Campos adicionales de tech_news_items
    source_sent_item_id UUID,
    source_published_at TIMESTAMP WITH TIME ZONE,
    source_word_count INTEGER,
    image_attribution TEXT,
    image_generated_at TIMESTAMP WITH TIME ZONE,
    image_provider VARCHAR(100),

    -- Para auditoría interna si es necesario
    error_log TEXT
);

-- Habilitar RLS
ALTER TABLE public.editorial_backlog ENABLE ROW LEVEL SECURITY;

-- Políticas de lectura anon para depuración
CREATE POLICY "Permitir lectura publica a anon de backlog"
ON public.editorial_backlog FOR SELECT USING (true);

-- Permisos totales al rol de servicio
CREATE POLICY "Permitir todo al service role"
ON public.editorial_backlog TO service_role USING (true) WITH CHECK (true);
