create table if not exists public.topic_news_items (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  query text not null,
  country text,
  language text not null default 'es',
  provider text not null,
  title text not null,
  url text not null,
  source text not null,
  summary text,
  category text,
  image_url text,
  published_at timestamptz,
  found_at timestamptz not null default now(),
  content_hash text not null unique,
  signal_level text not null default 'medium'
    check (signal_level in ('high', 'medium', 'low')),
  signal_score int not null default 50
    check (signal_score >= 0 and signal_score <= 100),
  signal_reason text,
  raw_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_topic_news_items_topic_found_at
  on public.topic_news_items (topic, found_at desc);

create index if not exists idx_topic_news_items_published_at
  on public.topic_news_items (published_at desc);

create index if not exists idx_topic_news_items_category
  on public.topic_news_items (category);

create index if not exists idx_topic_news_items_signal_level
  on public.topic_news_items (signal_level);

alter table public.topic_news_items enable row level security;

drop policy if exists "Public can read topic_news_items" on public.topic_news_items;
create policy "Public can read topic_news_items"
  on public.topic_news_items for select
  using (true);
