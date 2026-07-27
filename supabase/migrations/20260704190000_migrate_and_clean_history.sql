-- Migración: 20260704190000_migrate_and_clean_history.sql

-- 1. Mover todos los registros que NO estén listos de la tabla final de temas al backlog de tránsito
INSERT INTO public.editorial_backlog (
    topic, query, title, article_title, summary, article_summary,
    article_body, article_word_count, category, country, language,
    source, source_author, source_canonical_url, url, image_url,
    article_status, image_status, found_at, enriched_at, content_hash,
    provider, published_at, raw_metadata, signal_level, signal_score,
    signal_reason, slug, seo_title, seo_description, ai_model,
    retry_count, last_attempt_at, next_retry_at, last_failure_reason,
    image_attribution, image_generated_at, image_provider
)
SELECT
    topic, query, title, article_title, summary, article_summary,
    article_body, article_word_count, category, country, language,
    source, source_author, source_canonical_url, url, image_url,
    article_status, image_status, found_at, enriched_at, content_hash,
    provider, published_at, raw_metadata, signal_level, signal_score,
    signal_reason, slug, seo_title, seo_description, ai_model,
    retry_count, last_attempt_at, next_retry_at, last_failure_reason,
    image_attribution, image_generated_at, image_provider
FROM public.topic_news_items
WHERE article_status != 'ready' OR image_status != 'ready'
ON CONFLICT (content_hash) DO UPDATE SET
    article_status = EXCLUDED.article_status,
    image_status = EXCLUDED.image_status,
    enrichment_error = EXCLUDED.enrichment_error,
    last_failure_reason = EXCLUDED.last_failure_reason,
    retry_count = EXCLUDED.retry_count,
    next_retry_at = EXCLUDED.next_retry_at;

-- 2. Eliminar de la tabla definitiva de temas los registros que no estén listos
DELETE FROM public.topic_news_items
WHERE article_status != 'ready' OR image_status != 'ready';

-- 3. Mover todos los registros que NO estén listos de la tabla final de tecnología al backlog de tránsito
INSERT INTO public.editorial_backlog (
    topic, query, title, article_title, summary, article_summary,
    article_body, article_word_count, category, country, language,
    source, source_author, source_canonical_url, url, image_url,
    article_status, image_status, found_at, enriched_at, content_hash,
    signal_level, signal_score, signal_reason, slug, seo_title,
    seo_description, ai_model, retry_count, last_attempt_at,
    next_retry_at, last_failure_reason, source_sent_item_id,
    source_published_at, source_word_count, image_attribution,
    image_generated_at, image_provider
)
SELECT
    'tech', 'tech', title, article_title, summary, article_summary,
    article_body, article_word_count, category, 'US', 'es', -- Country default US
    source, source_author, source_canonical_url, url, image_url,
    article_status, image_status, found_at, enriched_at, content_hash,
    signal_level, signal_score, signal_reason, slug, seo_title,
    seo_description, ai_model, retry_count, last_attempt_at,
    next_retry_at, last_failure_reason, source_sent_item_id,
    source_published_at, source_word_count, image_attribution,
    image_generated_at, image_provider
FROM public.tech_news_items
WHERE article_status != 'ready' OR image_status != 'ready'
ON CONFLICT (content_hash) DO UPDATE SET
    article_status = EXCLUDED.article_status,
    image_status = EXCLUDED.image_status,
    enrichment_error = EXCLUDED.enrichment_error,
    last_failure_reason = EXCLUDED.last_failure_reason,
    retry_count = EXCLUDED.retry_count,
    next_retry_at = EXCLUDED.next_retry_at;

-- 4. Eliminar de la tabla definitiva de tecnología los registros que no estén listos
DELETE FROM public.tech_news_items
WHERE article_status != 'ready' OR image_status != 'ready';
