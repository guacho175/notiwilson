create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  email_normalized text not null,
  frequency text not null default 'twice_daily'
    check (frequency in ('once_daily', 'twice_daily')),
  status text not null default 'active'
    check (status in ('active', 'unsubscribed')),
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint newsletter_subscribers_email_length
    check (char_length(email_normalized) between 3 and 254),
  constraint newsletter_subscribers_email_normalized
    check (email_normalized = lower(trim(email)))
);

create unique index if not exists idx_newsletter_subscribers_email_normalized
  on public.newsletter_subscribers (email_normalized);

create index if not exists idx_newsletter_subscribers_active_frequency
  on public.newsletter_subscribers (frequency)
  where status = 'active';

alter table public.newsletter_subscribers enable row level security;

revoke all on table public.newsletter_subscribers from public, anon, authenticated;
grant all on table public.newsletter_subscribers to service_role;

drop trigger if exists update_newsletter_subscribers_updated_at
  on public.newsletter_subscribers;
create trigger update_newsletter_subscribers_updated_at
before update on public.newsletter_subscribers
for each row execute function public.update_updated_at_column();

comment on table public.newsletter_subscribers is
  'Suscripciones publicas al resumen Tech de NotiWilson; acceso exclusivo del backend service_role.';
comment on column public.newsletter_subscribers.frequency is
  'once_daily recibe la edicion matinal; twice_daily recibe manana y tarde.';
