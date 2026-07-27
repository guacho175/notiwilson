create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.sent_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  url text not null,
  source text not null,
  content_hash text not null unique,
  summary text,
  category text,
  sent_at timestamptz not null default now()
);

create index idx_sent_items_sent_at on public.sent_items (sent_at desc);
create index idx_sent_items_category on public.sent_items (category);

create table public.report_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  items_sent int not null default 0,
  status text not null default 'running',
  error text
);

create index idx_report_runs_started_at on public.report_runs (started_at desc);

alter table public.sent_items enable row level security;
alter table public.report_runs enable row level security;

create policy "Public can read sent_items"
  on public.sent_items for select
  using (true);

create policy "Public can read report_runs"
  on public.report_runs for select
  using (true);
