create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin', 'editor')),
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

revoke all on table public.admin_users from anon, authenticated;
grant all on table public.admin_users to service_role;

insert into public.admin_users (user_id, role)
select id, 'admin'
from auth.users
order by created_at asc
limit 1
on conflict (user_id) do nothing;
