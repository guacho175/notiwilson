-- Fuente de verdad privada para articulos manuales y generados por el asistente.
-- El pipeline automatico conserva editorial_backlog y promotion-worker sin cambios.

create table public.editorial_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('editor', 'reviewer', 'publisher', 'admin')),
  is_active boolean not null default true,
  display_name text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.editorial_members (user_id, role, display_name)
select
  a.user_id,
  case when a.role = 'admin' then 'admin' else 'editor' end,
  coalesce(u.raw_user_meta_data ->> 'username', split_part(u.email, '@', 1))
from public.admin_users a
join auth.users u on u.id = a.user_id
on conflict (user_id) do update
set role = excluded.role,
    is_active = true,
    display_name = coalesce(public.editorial_members.display_name, excluded.display_name),
    updated_at = now();

create table public.editorial_conversations (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Nueva conversacion',
  status text not null default 'active'
    check (status in ('active', 'completed', 'archived')),
  context jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.editorial_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.editorial_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'tool')),
  content text not null check (char_length(content) between 1 and 30000),
  status text not null default 'completed'
    check (status in ('pending', 'completed', 'failed')),
  metadata jsonb not null default '{}'::jsonb,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.editorial_generation_runs (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.editorial_conversations(id) on delete cascade,
  user_message_id uuid references public.editorial_messages(id) on delete set null,
  idempotency_key text not null,
  status text not null default 'queued'
    check (status in ('queued', 'researching', 'generating', 'saving', 'completed', 'failed')),
  request jsonb not null default '{}'::jsonb,
  research_model text,
  research_key_slot text,
  model text,
  key_slot text,
  attempts jsonb not null default '[]'::jsonb,
  prompt_version text not null default 'editorial-v1',
  error_summary text,
  created_by uuid references auth.users(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (conversation_id, idempotency_key)
);

create table public.editorial_sources (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.editorial_conversations(id) on delete cascade,
  generation_run_id uuid references public.editorial_generation_runs(id) on delete set null,
  url text not null check (url ~ '^https?://'),
  canonical_url text,
  title text,
  publisher text,
  author text,
  published_at timestamptz,
  accessed_at timestamptz not null default now(),
  source_type text not null default 'supporting'
    check (source_type in ('primary', 'supporting', 'official', 'data', 'user_provided')),
  excerpt text,
  metadata jsonb not null default '{}'::jsonb,
  unique (generation_run_id, url)
);

create table public.editorial_media (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'article-images',
  object_path text not null unique,
  public_url text not null,
  provider text not null,
  source_url text,
  attribution text not null,
  license text,
  mime_type text not null,
  byte_size integer not null check (byte_size > 0 and byte_size <= 10485760),
  alt_text text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.editorial_attachments (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.editorial_conversations(id) on delete cascade,
  message_id uuid references public.editorial_messages(id) on delete set null,
  bucket text not null default 'editorial-attachments',
  object_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 5242880),
  analysis text,
  analysis_model text,
  analysis_key_slot text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.editorial_articles (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.editorial_conversations(id) on delete set null,
  generation_run_id uuid references public.editorial_generation_runs(id) on delete set null,
  origin_type text not null default 'assistant'
    check (origin_type in ('manual', 'assistant')),
  channel text not null check (channel in ('tech', 'chile', 'venezuela')),
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'approved', 'scheduled', 'published', 'rejected', 'archived')),
  title text not null check (char_length(title) between 10 and 220),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  summary text not null check (char_length(summary) between 40 and 600),
  body text not null check (char_length(body) between 300 and 50000),
  category text not null default 'Tecnologia',
  country text,
  tone text not null default 'informativo y neutral',
  byline text not null default 'Redaccion Orbynex',
  seo_title text not null,
  seo_description text not null,
  keywords text[] not null default '{}'::text[],
  warnings text[] not null default '{}'::text[],
  image_query text,
  featured_media_id uuid references public.editorial_media(id) on delete set null,
  image_url text,
  image_provider text,
  image_attribution text,
  image_license text,
  image_source_url text,
  current_revision integer not null default 1 check (current_revision >= 1),
  ai_model text,
  ai_key_slot text,
  submitted_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  published_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  scheduled_at timestamptz,
  projection_table text check (projection_table in ('tech_news_items', 'topic_news_items')),
  projection_id uuid,
  publish_idempotency_key text unique,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.editorial_article_sources (
  article_id uuid not null references public.editorial_articles(id) on delete cascade,
  source_id uuid not null references public.editorial_sources(id) on delete restrict,
  position smallint not null default 1 check (position between 1 and 50),
  primary key (article_id, source_id)
);

create table public.editorial_article_revisions (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.editorial_articles(id) on delete cascade,
  revision_number integer not null check (revision_number >= 1),
  snapshot jsonb not null,
  change_summary text not null,
  model text,
  key_slot text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (article_id, revision_number)
);

create table public.editorial_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id uuid,
  request_id text,
  before_state jsonb,
  after_state jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index editorial_conversations_created_idx
  on public.editorial_conversations (created_by, updated_at desc);
create index editorial_messages_conversation_idx
  on public.editorial_messages (conversation_id, created_at, id);
create index editorial_generation_runs_conversation_idx
  on public.editorial_generation_runs (conversation_id, created_at desc);
create index editorial_sources_conversation_idx
  on public.editorial_sources (conversation_id, accessed_at desc);
create index editorial_articles_status_idx
  on public.editorial_articles (status, updated_at desc);
create index editorial_articles_conversation_idx
  on public.editorial_articles (conversation_id, created_at desc);
create index editorial_article_revisions_article_idx
  on public.editorial_article_revisions (article_id, revision_number desc);
create index editorial_audit_resource_idx
  on public.editorial_audit_log (resource_type, resource_id, created_at desc);

create trigger editorial_members_updated_at
  before update on public.editorial_members
  for each row execute function public.update_updated_at_column();
create trigger editorial_conversations_updated_at
  before update on public.editorial_conversations
  for each row execute function public.update_updated_at_column();
create trigger editorial_articles_updated_at
  before update on public.editorial_articles
  for each row execute function public.update_updated_at_column();

create or replace function public.editorial_role_rank(p_role text)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_role
    when 'editor' then 10
    when 'reviewer' then 20
    when 'publisher' then 30
    when 'admin' then 40
    else 0
  end;
$$;

create or replace function public.is_editorial_member(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.editorial_members
    where user_id = p_user_id and is_active
  );
$$;

create or replace function public.editorial_assert_role(p_actor_id uuid, p_minimum_rank integer)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  select role into v_role
  from public.editorial_members
  where user_id = p_actor_id and is_active;

  if v_role is null or public.editorial_role_rank(v_role) < p_minimum_rank then
    raise exception 'Editorial permission denied' using errcode = '42501';
  end if;
  return v_role;
end;
$$;

create or replace function public.editorial_create_article(
  p_actor_id uuid,
  p_conversation_id uuid,
  p_generation_run_id uuid,
  p_payload jsonb,
  p_source_ids uuid[],
  p_model text,
  p_key_slot text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_article public.editorial_articles;
  v_source_id uuid;
  v_position smallint := 1;
begin
  perform public.editorial_assert_role(p_actor_id, 10);

  insert into public.editorial_articles (
    conversation_id, generation_run_id, origin_type, channel, title, slug,
    summary, body, category, country, tone, byline, seo_title,
    seo_description, keywords, warnings, image_query, ai_model, ai_key_slot,
    created_by, updated_by
  ) values (
    p_conversation_id,
    p_generation_run_id,
    coalesce(p_payload ->> 'origin_type', 'assistant'),
    p_payload ->> 'channel',
    p_payload ->> 'title',
    p_payload ->> 'slug',
    p_payload ->> 'summary',
    p_payload ->> 'body',
    coalesce(nullif(p_payload ->> 'category', ''), 'Tecnologia'),
    nullif(p_payload ->> 'country', ''),
    coalesce(nullif(p_payload ->> 'tone', ''), 'informativo y neutral'),
    coalesce(nullif(p_payload ->> 'byline', ''), 'Redaccion Orbynex'),
    p_payload ->> 'seo_title',
    p_payload ->> 'seo_description',
    coalesce(array(select jsonb_array_elements_text(coalesce(p_payload -> 'keywords', '[]'::jsonb))), '{}'::text[]),
    coalesce(array(select jsonb_array_elements_text(coalesce(p_payload -> 'warnings', '[]'::jsonb))), '{}'::text[]),
    nullif(p_payload ->> 'image_query', ''),
    p_model,
    p_key_slot,
    p_actor_id,
    p_actor_id
  ) returning * into v_article;

  foreach v_source_id in array coalesce(p_source_ids, '{}'::uuid[]) loop
    insert into public.editorial_article_sources (article_id, source_id, position)
    values (v_article.id, v_source_id, v_position)
    on conflict do nothing;
    v_position := v_position + 1;
  end loop;

  insert into public.editorial_article_revisions (
    article_id, revision_number, snapshot, change_summary, model, key_slot, created_by
  ) values (
    v_article.id, 1, to_jsonb(v_article), 'Borrador inicial generado', p_model, p_key_slot, p_actor_id
  );

  insert into public.editorial_audit_log (
    actor_user_id, action, resource_type, resource_id, request_id, after_state
  ) values (
    p_actor_id, 'article.created', 'article', v_article.id, p_request_id, to_jsonb(v_article)
  );

  return to_jsonb(v_article);
end;
$$;

create or replace function public.editorial_update_article(
  p_actor_id uuid,
  p_article_id uuid,
  p_expected_revision integer,
  p_patch jsonb,
  p_change_summary text default 'Edicion manual',
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before public.editorial_articles;
  v_after public.editorial_articles;
  v_keywords text[];
begin
  perform public.editorial_assert_role(p_actor_id, 10);
  select * into v_before from public.editorial_articles
  where id = p_article_id for update;
  if not found then raise exception 'Article not found' using errcode = 'P0002'; end if;
  if v_before.current_revision <> p_expected_revision then
    raise exception 'Revision conflict' using errcode = '40001';
  end if;
  if v_before.status in ('published', 'archived') then
    raise exception 'Published or archived articles cannot be edited';
  end if;

  if p_patch ? 'keywords' then
    v_keywords := array(select jsonb_array_elements_text(p_patch -> 'keywords'));
  else
    v_keywords := v_before.keywords;
  end if;

  update public.editorial_articles
  set title = coalesce(nullif(p_patch ->> 'title', ''), title),
      summary = coalesce(nullif(p_patch ->> 'summary', ''), summary),
      body = coalesce(nullif(p_patch ->> 'body', ''), body),
      category = coalesce(nullif(p_patch ->> 'category', ''), category),
      country = case when p_patch ? 'country' then nullif(p_patch ->> 'country', '') else country end,
      tone = coalesce(nullif(p_patch ->> 'tone', ''), tone),
      byline = coalesce(nullif(p_patch ->> 'byline', ''), byline),
      seo_title = coalesce(nullif(p_patch ->> 'seo_title', ''), seo_title),
      seo_description = coalesce(nullif(p_patch ->> 'seo_description', ''), seo_description),
      keywords = v_keywords,
      ai_model = coalesce(nullif(p_patch ->> 'ai_model', ''), ai_model),
      ai_key_slot = coalesce(nullif(p_patch ->> 'ai_key_slot', ''), ai_key_slot),
      status = case when status in ('in_review', 'approved', 'rejected') then 'draft' else status end,
      approved_by = null,
      current_revision = current_revision + 1,
      updated_by = p_actor_id
  where id = p_article_id
  returning * into v_after;

  insert into public.editorial_article_revisions (
    article_id, revision_number, snapshot, change_summary, model, key_slot, created_by
  ) values (
    v_after.id, v_after.current_revision, to_jsonb(v_after),
    left(coalesce(nullif(p_change_summary, ''), 'Edicion manual'), 300),
    v_after.ai_model, v_after.ai_key_slot, p_actor_id
  );

  insert into public.editorial_audit_log (
    actor_user_id, action, resource_type, resource_id, request_id, before_state, after_state
  ) values (
    p_actor_id, 'article.updated', 'article', v_after.id, p_request_id,
    to_jsonb(v_before), to_jsonb(v_after)
  );
  return to_jsonb(v_after);
end;
$$;

create or replace function public.editorial_transition_article(
  p_actor_id uuid,
  p_article_id uuid,
  p_expected_revision integer,
  p_action text,
  p_reason text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before public.editorial_articles;
  v_after public.editorial_articles;
  v_target text;
  v_minimum integer;
begin
  select * into v_before from public.editorial_articles
  where id = p_article_id for update;
  if not found then raise exception 'Article not found' using errcode = 'P0002'; end if;
  if v_before.current_revision <> p_expected_revision then
    raise exception 'Revision conflict' using errcode = '40001';
  end if;

  v_target := case p_action
    when 'submit-review' then 'in_review'
    when 'request-changes' then 'draft'
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    when 'archive' then 'archived'
    when 'restore' then 'draft'
    else null
  end;
  if v_target is null then raise exception 'Unknown editorial transition'; end if;

  if p_action = 'submit-review' and v_before.status <> 'draft' then
    raise exception 'Only drafts can be submitted';
  elsif p_action in ('request-changes', 'approve', 'reject') and v_before.status <> 'in_review' then
    raise exception 'Article is not in review';
  elsif p_action = 'archive' and v_before.status = 'published' then
    raise exception 'Published articles must be unpublished before archiving';
  elsif p_action = 'restore' and v_before.status not in ('rejected', 'archived') then
    raise exception 'Only rejected or archived articles can be restored';
  end if;

  v_minimum := case
    when p_action in ('approve', 'reject', 'request-changes') then 20
    when p_action = 'archive' then 30
    else 10
  end;
  perform public.editorial_assert_role(p_actor_id, v_minimum);

  update public.editorial_articles
  set status = v_target,
      submitted_by = case when p_action = 'submit-review' then p_actor_id else submitted_by end,
      approved_by = case when p_action = 'approve' then p_actor_id
                         when p_action in ('request-changes', 'reject', 'restore') then null
                         else approved_by end,
      last_error = case when p_action = 'reject' then left(coalesce(p_reason, 'Rechazado'), 500) else null end,
      current_revision = current_revision + 1,
      updated_by = p_actor_id
  where id = p_article_id
  returning * into v_after;

  insert into public.editorial_article_revisions (
    article_id, revision_number, snapshot, change_summary, model, key_slot, created_by
  ) values (
    v_after.id, v_after.current_revision, to_jsonb(v_after),
    left(coalesce(nullif(p_reason, ''), 'Transicion: ' || p_action), 300),
    v_after.ai_model, v_after.ai_key_slot, p_actor_id
  );
  insert into public.editorial_audit_log (
    actor_user_id, action, resource_type, resource_id, request_id, before_state, after_state,
    metadata
  ) values (
    p_actor_id, 'article.' || p_action, 'article', v_after.id, p_request_id,
    to_jsonb(v_before), to_jsonb(v_after), jsonb_build_object('reason', p_reason)
  );
  return to_jsonb(v_after);
end;
$$;

create or replace function public.editorial_set_article_media(
  p_actor_id uuid,
  p_article_id uuid,
  p_expected_revision integer,
  p_media_id uuid,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before public.editorial_articles;
  v_after public.editorial_articles;
  v_media public.editorial_media;
begin
  perform public.editorial_assert_role(p_actor_id, 10);
  select * into v_before from public.editorial_articles where id = p_article_id for update;
  if not found then raise exception 'Article not found' using errcode = 'P0002'; end if;
  if v_before.current_revision <> p_expected_revision then
    raise exception 'Revision conflict' using errcode = '40001';
  end if;
  if v_before.status in ('published', 'archived') then
    raise exception 'Published or archived articles cannot replace media';
  end if;
  select * into v_media from public.editorial_media where id = p_media_id;
  if not found then raise exception 'Media not found' using errcode = 'P0002'; end if;

  update public.editorial_articles
  set featured_media_id = v_media.id,
      image_url = v_media.public_url,
      image_provider = v_media.provider,
      image_attribution = v_media.attribution,
      image_license = v_media.license,
      image_source_url = v_media.source_url,
      status = case when status in ('in_review', 'approved', 'rejected') then 'draft' else status end,
      approved_by = null,
      current_revision = current_revision + 1,
      updated_by = p_actor_id
  where id = p_article_id
  returning * into v_after;

  insert into public.editorial_article_revisions (
    article_id, revision_number, snapshot, change_summary, model, key_slot, created_by
  ) values (
    v_after.id, v_after.current_revision, to_jsonb(v_after), 'Imagen destacada reemplazada',
    v_after.ai_model, v_after.ai_key_slot, p_actor_id
  );
  insert into public.editorial_audit_log (
    actor_user_id, action, resource_type, resource_id, request_id, before_state, after_state
  ) values (
    p_actor_id, 'article.media-replaced', 'article', v_after.id, p_request_id,
    to_jsonb(v_before), to_jsonb(v_after)
  );
  return to_jsonb(v_after);
end;
$$;

create or replace function public.editorial_publish_article(
  p_actor_id uuid,
  p_article_id uuid,
  p_expected_revision integer,
  p_idempotency_key text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before public.editorial_articles;
  v_after public.editorial_articles;
  v_projection_id uuid;
  v_projection_table text;
  v_content_hash text;
  v_source_url text;
  v_source_author text;
  v_topic text;
  v_now timestamptz := now();
begin
  perform public.editorial_assert_role(p_actor_id, 30);
  if coalesce(char_length(p_idempotency_key), 0) < 8 then
    raise exception 'A valid idempotency key is required';
  end if;

  select * into v_before from public.editorial_articles
  where id = p_article_id for update;
  if not found then raise exception 'Article not found' using errcode = 'P0002'; end if;

  if v_before.status = 'published' then
    return jsonb_build_object(
      'article', to_jsonb(v_before),
      'public_url', 'https://notiwilson.orbynexdigital.cl/noticias/' || v_before.slug,
      'idempotent', true
    );
  end if;
  if v_before.status <> 'approved' then raise exception 'Article must be approved first'; end if;
  if v_before.current_revision <> p_expected_revision then
    raise exception 'Revision conflict' using errcode = '40001';
  end if;
  if char_length(v_before.title) < 10 or char_length(v_before.summary) < 40
     or char_length(v_before.body) < 300 or v_before.image_url is null then
    raise exception 'Article does not satisfy publication requirements';
  end if;
  if not exists (select 1 from public.editorial_article_sources where article_id = v_before.id) then
    raise exception 'At least one source is required';
  end if;

  select coalesce(s.canonical_url, s.url), s.author
  into v_source_url, v_source_author
  from public.editorial_article_sources eas
  join public.editorial_sources s on s.id = eas.source_id
  where eas.article_id = v_before.id
  order by eas.position
  limit 1;

  v_source_url := coalesce(
    v_source_url,
    'https://notiwilson.orbynexdigital.cl/noticias/' || v_before.slug
  );
  v_content_hash := md5(v_before.id::text || ':' || v_before.current_revision::text);

  if v_before.channel = 'tech' then
    insert into public.tech_news_items (
      content_hash, title, url, source, summary, category, signal_level,
      signal_score, signal_reason, slug, article_title, article_summary,
      article_body, article_word_count, source_canonical_url, source_author,
      source_word_count, source_published_at, seo_title, seo_description,
      enriched_at, ai_model, image_url, image_provider, image_attribution,
      image_keywords, image_generated_at, found_at
    ) values (
      v_content_hash, v_before.title, v_source_url, 'Redaccion Orbynex',
      v_before.summary, v_before.category, 'medium', 80,
      'Articulo manual revisado y aprobado', v_before.slug, v_before.title,
      v_before.summary, v_before.body,
      array_length(regexp_split_to_array(trim(v_before.body), '\\s+'), 1),
      v_source_url, coalesce(v_source_author, v_before.byline), null, v_now,
      v_before.seo_title, v_before.seo_description, v_now, v_before.ai_model,
      v_before.image_url, v_before.image_provider, v_before.image_attribution,
      v_before.image_query, v_now, v_now
    )
    on conflict (content_hash) do update set
      title = excluded.title,
      summary = excluded.summary,
      category = excluded.category,
      article_title = excluded.article_title,
      article_summary = excluded.article_summary,
      article_body = excluded.article_body,
      article_word_count = excluded.article_word_count,
      seo_title = excluded.seo_title,
      seo_description = excluded.seo_description,
      image_url = excluded.image_url,
      image_provider = excluded.image_provider,
      image_attribution = excluded.image_attribution,
      updated_at = now()
    returning id into v_projection_id;
    v_projection_table := 'tech_news_items';
  else
    v_topic := case when v_before.channel = 'chile' then 'chile-actualidad'
                    else 'terremoto-venezuela' end;
    insert into public.topic_news_items (
      topic, query, country, language, provider, title, url, source, summary,
      category, image_url, published_at, found_at, content_hash, signal_level,
      signal_score, signal_reason, raw_metadata, slug, article_title,
      article_summary, article_body, article_word_count, source_canonical_url,
      source_author, seo_title, seo_description, enriched_at, ai_model,
      image_provider, image_attribution, image_keywords, image_generated_at
    ) values (
      v_topic, 'manual-editorial', coalesce(v_before.country,
        case when v_before.channel = 'chile' then 'Chile' else 'Venezuela' end),
      'es', 'editorial_assistant', v_before.title, v_source_url,
      'Redaccion Orbynex', v_before.summary, v_before.category,
      v_before.image_url, v_now, v_now, v_content_hash, 'medium', 80,
      'Articulo manual revisado y aprobado',
      jsonb_build_object('origin_type', v_before.origin_type, 'editorial_article_id', v_before.id),
      v_before.slug, v_before.title, v_before.summary, v_before.body,
      array_length(regexp_split_to_array(trim(v_before.body), '\\s+'), 1),
      v_source_url, coalesce(v_source_author, v_before.byline),
      v_before.seo_title, v_before.seo_description, v_now, v_before.ai_model,
      v_before.image_provider, v_before.image_attribution, v_before.image_query, v_now
    )
    on conflict (content_hash) do update set
      title = excluded.title,
      summary = excluded.summary,
      category = excluded.category,
      article_title = excluded.article_title,
      article_summary = excluded.article_summary,
      article_body = excluded.article_body,
      article_word_count = excluded.article_word_count,
      seo_title = excluded.seo_title,
      seo_description = excluded.seo_description,
      image_url = excluded.image_url,
      image_provider = excluded.image_provider,
      image_attribution = excluded.image_attribution,
      updated_at = now()
    returning id into v_projection_id;
    v_projection_table := 'topic_news_items';
  end if;

  update public.editorial_articles
  set status = 'published',
      published_by = p_actor_id,
      published_at = v_now,
      projection_table = v_projection_table,
      projection_id = v_projection_id,
      publish_idempotency_key = p_idempotency_key,
      current_revision = current_revision + 1,
      updated_by = p_actor_id,
      last_error = null
  where id = p_article_id
  returning * into v_after;

  insert into public.editorial_article_revisions (
    article_id, revision_number, snapshot, change_summary, model, key_slot, created_by
  ) values (
    v_after.id, v_after.current_revision, to_jsonb(v_after), 'Publicacion manual confirmada',
    v_after.ai_model, v_after.ai_key_slot, p_actor_id
  );
  insert into public.editorial_audit_log (
    actor_user_id, action, resource_type, resource_id, request_id, before_state,
    after_state, metadata
  ) values (
    p_actor_id, 'article.published', 'article', v_after.id, p_request_id,
    to_jsonb(v_before), to_jsonb(v_after),
    jsonb_build_object('projection_table', v_projection_table, 'projection_id', v_projection_id)
  );

  return jsonb_build_object(
    'article', to_jsonb(v_after),
    'public_url', 'https://notiwilson.orbynexdigital.cl/noticias/' || v_after.slug,
    'projection_table', v_projection_table,
    'projection_id', v_projection_id,
    'idempotent', false
  );
end;
$$;

alter table public.editorial_members enable row level security;
alter table public.editorial_conversations enable row level security;
alter table public.editorial_messages enable row level security;
alter table public.editorial_generation_runs enable row level security;
alter table public.editorial_sources enable row level security;
alter table public.editorial_media enable row level security;
alter table public.editorial_attachments enable row level security;
alter table public.editorial_articles enable row level security;
alter table public.editorial_article_sources enable row level security;
alter table public.editorial_article_revisions enable row level security;
alter table public.editorial_audit_log enable row level security;

revoke all on table public.editorial_members from anon, authenticated;
revoke all on table public.editorial_conversations from anon, authenticated;
revoke all on table public.editorial_messages from anon, authenticated;
revoke all on table public.editorial_generation_runs from anon, authenticated;
revoke all on table public.editorial_sources from anon, authenticated;
revoke all on table public.editorial_media from anon, authenticated;
revoke all on table public.editorial_attachments from anon, authenticated;
revoke all on table public.editorial_articles from anon, authenticated;
revoke all on table public.editorial_article_sources from anon, authenticated;
revoke all on table public.editorial_article_revisions from anon, authenticated;
revoke all on table public.editorial_audit_log from anon, authenticated;

grant all on table public.editorial_members to service_role;
grant all on table public.editorial_conversations to service_role;
grant all on table public.editorial_messages to service_role;
grant all on table public.editorial_generation_runs to service_role;
grant all on table public.editorial_sources to service_role;
grant all on table public.editorial_media to service_role;
grant all on table public.editorial_attachments to service_role;
grant all on table public.editorial_articles to service_role;
grant all on table public.editorial_article_sources to service_role;
grant all on table public.editorial_article_revisions to service_role;
grant all on table public.editorial_audit_log to service_role;
grant usage, select on sequence public.editorial_audit_log_id_seq to service_role;

revoke all on function public.editorial_role_rank(text) from public, anon, authenticated;
revoke all on function public.editorial_assert_role(uuid, integer) from public, anon, authenticated;
revoke all on function public.editorial_create_article(uuid, uuid, uuid, jsonb, uuid[], text, text, text)
  from public, anon, authenticated;
revoke all on function public.editorial_update_article(uuid, uuid, integer, jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.editorial_transition_article(uuid, uuid, integer, text, text, text)
  from public, anon, authenticated;
revoke all on function public.editorial_set_article_media(uuid, uuid, integer, uuid, text)
  from public, anon, authenticated;
revoke all on function public.editorial_publish_article(uuid, uuid, integer, text, text)
  from public, anon, authenticated;

grant execute on function public.is_editorial_member(uuid) to authenticated, service_role;
grant execute on function public.editorial_role_rank(text) to service_role;
grant execute on function public.editorial_assert_role(uuid, integer) to service_role;
grant execute on function public.editorial_create_article(uuid, uuid, uuid, jsonb, uuid[], text, text, text)
  to service_role;
grant execute on function public.editorial_update_article(uuid, uuid, integer, jsonb, text, text)
  to service_role;
grant execute on function public.editorial_transition_article(uuid, uuid, integer, text, text, text)
  to service_role;
grant execute on function public.editorial_set_article_media(uuid, uuid, integer, uuid, text)
  to service_role;
grant execute on function public.editorial_publish_article(uuid, uuid, integer, text, text)
  to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'editorial-attachments',
  'editorial-attachments',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Editorial members upload own attachments" on storage.objects;
create policy "Editorial members upload own attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'editorial-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_editorial_member(auth.uid())
  );

drop policy if exists "Editorial members read attachments" on storage.objects;
create policy "Editorial members read attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'editorial-attachments'
    and public.is_editorial_member(auth.uid())
  );

drop policy if exists "Editorial members delete own attachments" on storage.objects;
create policy "Editorial members delete own attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'editorial-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_editorial_member(auth.uid())
  );

comment on table public.editorial_articles is
  'Fuente de verdad privada para articulos manuales; las tablas publicas son proyecciones.';
comment on table public.editorial_article_revisions is
  'Historial inmutable de snapshots editoriales.';
comment on table public.editorial_audit_log is
  'Bitacora append-only de acciones del flujo editorial manual.';
