
CREATE TABLE public.user_bots (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  encrypted_bot_token text NOT NULL,
  chat_id text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_validated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_bots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own bot" ON public.user_bots FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own bot" ON public.user_bots FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own bot" ON public.user_bots FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users delete own bot" ON public.user_bots FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_user_bots_updated_at
BEFORE UPDATE ON public.user_bots
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
