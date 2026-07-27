ALTER TABLE public.sent_items
  ADD COLUMN IF NOT EXISTS signal_level text NOT NULL DEFAULT 'medium'
    CHECK (signal_level IN ('high', 'medium', 'low')),
  ADD COLUMN IF NOT EXISTS signal_score int NOT NULL DEFAULT 50
    CHECK (signal_score >= 0 AND signal_score <= 100),
  ADD COLUMN IF NOT EXISTS signal_reason text;

CREATE INDEX IF NOT EXISTS idx_sent_items_signal_level
  ON public.sent_items (signal_level);

CREATE TABLE IF NOT EXISTS public.daily_digests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  digest_date date NOT NULL UNIQUE,
  summary text NOT NULL,
  highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  model text,
  generated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_newsletter_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  email_enabled boolean NOT NULL DEFAULT false,
  telegram_enabled boolean NOT NULL DEFAULT true,
  frequency text NOT NULL DEFAULT 'daily'
    CHECK (frequency IN ('daily', 'weekly', 'both', 'none')),
  categories text[] NOT NULL DEFAULT ARRAY['IA', 'Cloud', 'Eventos', 'Otros']::text[],
  min_signal_level text NOT NULL DEFAULT 'low'
    CHECK (min_signal_level IN ('high', 'medium', 'low')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_alert_keywords (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  keyword text NOT NULL CHECK (char_length(trim(keyword)) BETWEEN 2 AND 80),
  is_active boolean NOT NULL DEFAULT true,
  channels text[] NOT NULL DEFAULT ARRAY['telegram', 'email']::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_alert_keywords_user_keyword
  ON public.user_alert_keywords (user_id, lower(keyword));

CREATE TABLE IF NOT EXISTS public.delivery_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('telegram', 'email')),
  delivery_type text NOT NULL CHECK (delivery_type IN ('alert', 'newsletter', 'report')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  sent_item_id uuid REFERENCES public.sent_items(id) ON DELETE SET NULL,
  keyword_id uuid REFERENCES public.user_alert_keywords(id) ON DELETE SET NULL,
  digest_id uuid REFERENCES public.daily_digests(id) ON DELETE SET NULL,
  recipient text,
  error text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_logs_alert_dedupe
  ON public.delivery_logs (user_id, sent_item_id, keyword_id, channel, delivery_type)
  WHERE delivery_type = 'alert'
    AND sent_item_id IS NOT NULL
    AND keyword_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_logs_user_created
  ON public.delivery_logs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.article_reading_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sent_item_id uuid UNIQUE REFERENCES public.sent_items(id) ON DELETE CASCADE,
  url text NOT NULL,
  title text NOT NULL,
  byline text,
  excerpt text,
  content_text text,
  content_html text,
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'fallback', 'failed')),
  error text,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.daily_digests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_newsletter_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_alert_keywords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_reading_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read daily_digests"
  ON public.daily_digests FOR SELECT
  USING (true);

CREATE POLICY "Users view own newsletter preferences"
  ON public.user_newsletter_preferences FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users insert own newsletter preferences"
  ON public.user_newsletter_preferences FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own newsletter preferences"
  ON public.user_newsletter_preferences FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users delete own newsletter preferences"
  ON public.user_newsletter_preferences FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users view own alert keywords"
  ON public.user_alert_keywords FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users insert own alert keywords"
  ON public.user_alert_keywords FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own alert keywords"
  ON public.user_alert_keywords FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users delete own alert keywords"
  ON public.user_alert_keywords FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users view own delivery logs"
  ON public.delivery_logs FOR SELECT
  USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS update_daily_digests_updated_at ON public.daily_digests;
CREATE TRIGGER update_daily_digests_updated_at
BEFORE UPDATE ON public.daily_digests
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_newsletter_preferences_updated_at ON public.user_newsletter_preferences;
CREATE TRIGGER update_user_newsletter_preferences_updated_at
BEFORE UPDATE ON public.user_newsletter_preferences
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_alert_keywords_updated_at ON public.user_alert_keywords;
CREATE TRIGGER update_user_alert_keywords_updated_at
BEFORE UPDATE ON public.user_alert_keywords
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_article_reading_cache_updated_at ON public.article_reading_cache;
CREATE TRIGGER update_article_reading_cache_updated_at
BEFORE UPDATE ON public.article_reading_cache
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
