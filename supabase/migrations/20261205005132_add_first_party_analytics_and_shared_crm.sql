create table if not exists public.site_pageviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  page_path text not null check (char_length(page_path) between 1 and 500),
  referrer_host text,
  traffic_source text not null default 'direct',
  traffic_medium text,
  traffic_campaign text,
  device_type text not null default 'unknown' check (device_type in ('mobile','tablet','desktop','unknown')),
  created_at timestamptz not null default now()
);
create index if not exists site_pageviews_created_at_idx on public.site_pageviews(created_at desc);
create index if not exists site_pageviews_session_created_idx on public.site_pageviews(session_id,created_at desc);
create index if not exists site_pageviews_path_created_idx on public.site_pageviews(page_path,created_at desc);
alter table public.site_pageviews enable row level security;
revoke all on public.site_pageviews from anon, authenticated;
grant all on public.site_pageviews to service_role;
comment on table public.site_pageviews is 'Privacy-minimized first-party pageview events. No IP address, email, or raw user-agent is stored. Access is server-side only through admin-authorized Edge Functions.';

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  normalized_email text generated always as (lower(btrim(email))) stored,
  full_name text not null,
  phone_country_code text,
  phone_number text,
  country text,
  company_name text,
  notes text not null default '',
  tags text[] not null default '{}',
  is_starred boolean not null default false,
  lifecycle_stage text not null default 'lead'
    check (lifecycle_stage in ('lead','prospect','customer','inactive')),
  total_requests integer not null default 0 check (total_requests >= 0),
  first_request_at timestamptz,
  last_request_at timestamptz,
  latest_request_id uuid references public.app_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(normalized_email)
);
create index if not exists crm_contacts_name_idx on public.crm_contacts using gin (to_tsvector('simple', full_name));
create index if not exists crm_contacts_last_request_idx on public.crm_contacts(last_request_at desc);
drop trigger if exists crm_contacts_set_updated_at on public.crm_contacts;
create trigger crm_contacts_set_updated_at before update on public.crm_contacts
for each row execute function public.set_updated_at();
alter table public.crm_contacts enable row level security;
revoke all on public.crm_contacts from anon, authenticated;
grant all on public.crm_contacts to service_role;
comment on table public.crm_contacts is 'Shared CRM profiles derived from verified website contact and project request submissions. Managed only by the admin-authorized Edge Function.';

create or replace function public.sync_crm_contact_from_request()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.crm_contacts (
    email, full_name, phone_country_code, phone_number, country, company_name,
    total_requests, first_request_at, last_request_at, latest_request_id
  ) values (
    new.email, new.full_name, new.phone_country_code, new.phone_number, new.country, new.company_name,
    1, new.created_at, new.created_at, new.id
  )
  on conflict (normalized_email) do update set
    full_name = coalesce(nullif(excluded.full_name,''), crm_contacts.full_name),
    phone_country_code = coalesce(nullif(excluded.phone_country_code,''), crm_contacts.phone_country_code),
    phone_number = coalesce(nullif(excluded.phone_number,''), crm_contacts.phone_number),
    country = coalesce(nullif(excluded.country,''), crm_contacts.country),
    company_name = coalesce(nullif(excluded.company_name,''), crm_contacts.company_name),
    total_requests = crm_contacts.total_requests + 1,
    first_request_at = least(coalesce(crm_contacts.first_request_at, excluded.first_request_at), excluded.first_request_at),
    last_request_at = greatest(coalesce(crm_contacts.last_request_at, excluded.last_request_at), excluded.last_request_at),
    latest_request_id = excluded.latest_request_id;
  return new;
end;
$$;
revoke all on function public.sync_crm_contact_from_request() from public, anon, authenticated;
drop trigger if exists app_requests_sync_crm_contact on public.app_requests;
create trigger app_requests_sync_crm_contact
after insert on public.app_requests
for each row execute function public.sync_crm_contact_from_request();
