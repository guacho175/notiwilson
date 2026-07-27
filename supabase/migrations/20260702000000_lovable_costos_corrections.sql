-- Migración para correcciones de costos Lovable, seguridad de jobs, circuit breaker e idempotencia.

-- 1. Tabla de estado del Circuit Breaker para Lovable
create table if not exists public.circuit_breaker_status (
  provider text primary key, -- 'lovable'
  state text not null default 'closed', -- 'closed', 'open', 'half-open'
  opened_at timestamp with time zone,
  open_until timestamp with time zone,
  last_error_code int,
  last_error_summary text,
  last_success_at timestamp with time zone,
  probe_after timestamp with time zone
);

alter table public.circuit_breaker_status enable row level security;

-- Política de lectura pública
create policy "Lectura pública circuit_breaker_status"
  on public.circuit_breaker_status
  for select
  using (true);

-- Política de modificación para service role (admin)
create policy "Modificación admin circuit_breaker_status"
  on public.circuit_breaker_status
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- 2. Tabla de Locks operativos para Idempotencia
create table if not exists public.operation_locks (
  job_name text primary key,
  locked_by text not null,
  locked_at timestamp with time zone not null default now(),
  expires_at timestamp with time zone not null
);

alter table public.operation_locks enable row level security;

-- Políticas de uso interno para operation_locks (solo service role)
create policy "Acceso completo admin operation_locks"
  on public.operation_locks
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- 3. Agregar columnas de retry y backoff a topic_news_items
alter table public.topic_news_items
  add column if not exists retry_count int not null default 0,
  add column if not exists last_attempt_at timestamp with time zone,
  add column if not exists next_retry_at timestamp with time zone,
  add column if not exists last_failure_reason text;

-- 4. Agregar columnas de retry y backoff a tech_news_items
alter table public.tech_news_items
  add column if not exists retry_count int not null default 0,
  add column if not exists last_attempt_at timestamp with time zone,
  add column if not exists next_retry_at timestamp with time zone,
  add column if not exists last_failure_reason text;
