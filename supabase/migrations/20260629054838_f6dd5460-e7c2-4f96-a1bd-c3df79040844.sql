
-- 1. Remove broad listing policy on public storage bucket
DROP POLICY IF EXISTS "Public read article-images" ON storage.objects;

-- 2. Prevent chat_id reuse / spoofing across users
ALTER TABLE public.user_bots
  ADD CONSTRAINT user_bots_chat_id_unique UNIQUE (chat_id);
