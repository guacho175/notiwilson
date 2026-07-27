-- Evidencia aislada del spike de Supabase Edge Functions.
-- Esta tabla no forma parte del dominio editorial y no se expone a clientes.
create table if not exists public.edge_spike_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed')),
  feed_url text not null,
  rss_title text,
  rss_item_url text,
  canonical_url text,
  extracted_title text,
  extracted_word_count integer,
  ai_provider text,
  ai_model text,
  ai_summary text,
  storage_bucket text,
  storage_path text,
  storage_content_type text,
  storage_bytes bigint,
  wall_time_ms integer,
  stage_durations_ms jsonb not null default '{}'::jsonb,
  memory_start jsonb,
  memory_end jsonb,
  error_stage text,
  error_message text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.edge_spike_runs enable row level security;

revoke all on table public.edge_spike_runs from anon, authenticated;
grant all on table public.edge_spike_runs to service_role;

comment on table public.edge_spike_runs is
  'Evidencia técnica de pruebas aisladas del runtime Edge; acceso exclusivo de service_role.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'migration-artifacts',
  'migration-artifacts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
