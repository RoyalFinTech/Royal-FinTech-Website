create table if not exists public.cms_content (
  id uuid primary key default gen_random_uuid(),
  content_key text not null,
  content_type text not null check (content_type in ('page','section','service','product','seo','announcement')),
  locale text not null default 'en',
  title text not null default '',
  slug text,
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content)='object'),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  version integer not null default 1 check (version > 0),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(content_key,locale),
  constraint cms_slug_format check (slug is null or slug ~ '^[a-z0-9]+([-/][a-z0-9]+)*$')
);
create index if not exists cms_content_status_type_idx on public.cms_content(status,content_type,updated_at desc);
create index if not exists cms_content_slug_idx on public.cms_content(slug) where slug is not null;

create table if not exists public.cms_settings (
  setting_key text primary key check (setting_key ~ '^[a-z][a-z0-9_.-]{1,100}$'),
  setting_value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  description text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists cms_settings_public_idx on public.cms_settings(is_public) where is_public=true;

create table if not exists public.cms_publish_history (
  id uuid primary key default gen_random_uuid(),
  content_id uuid references public.cms_content(id) on delete set null,
  content_key text not null,
  locale text not null default 'en',
  version integer not null,
  action text not null check (action in ('published','unpublished','archived','restored')),
  snapshot jsonb not null check (jsonb_typeof(snapshot)='object'),
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists cms_publish_history_content_idx on public.cms_publish_history(content_key,locale,created_at desc);

alter table public.cms_content enable row level security;
alter table public.cms_settings enable row level security;
alter table public.cms_publish_history enable row level security;
revoke all on public.cms_content from anon,authenticated;
revoke all on public.cms_settings from anon,authenticated;
revoke all on public.cms_publish_history from anon,authenticated;
grant all on public.cms_content to service_role;
grant all on public.cms_settings to service_role;
grant all on public.cms_publish_history to service_role;
