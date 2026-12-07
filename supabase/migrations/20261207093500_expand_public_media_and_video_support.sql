-- Royal FinTech media library: public website assets and short video support.
-- Private uploads remain private unless an administrator explicitly publishes them.
alter table public.media_assets
  drop constraint if exists media_assets_file_size_check;

alter table public.media_assets
  add constraint media_assets_file_size_check
  check (file_size > 0 and file_size <= 104857600);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'royal-media',
  'royal-media',
  false,
  104857600,
  array[
    'image/jpeg','image/png','image/webp','image/gif','image/svg+xml',
    'application/pdf','video/mp4','video/webm','video/ogg'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'royal-public-media',
  'royal-public-media',
  true,
  104857600,
  array[
    'image/jpeg','image/png','image/webp','image/gif','image/svg+xml',
    'video/mp4','video/webm','video/ogg'
  ]
)
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
