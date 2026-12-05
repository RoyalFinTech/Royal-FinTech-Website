create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null default 'royal-media',
  object_path text not null unique,
  file_name text not null check (length(btrim(file_name)) between 1 and 255),
  mime_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 20971520),
  alt_text text not null default '',
  category text not null default 'general' check (category in ('general','brand','website','product','marketing','document')),
  visibility text not null default 'private' check (visibility in ('private','public')),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists media_assets_category_created_idx on public.media_assets(category,created_at desc);
create index if not exists media_assets_uploaded_by_idx on public.media_assets(uploaded_by) where uploaded_by is not null;
alter table public.media_assets enable row level security;
revoke all on public.media_assets from anon, authenticated;
grant all on public.media_assets to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('royal-media','royal-media',false,20971520,array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
