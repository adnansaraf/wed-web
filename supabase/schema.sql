-- Wedding Invitation Showcase - Supabase Schema
-- Run this in the Supabase SQL Editor.

-- 1. Admins allowlist
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- 2. Templates catalog
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null,
  tagline text,
  tags text[] not null default '{}',
  languages text[] not null default '{en}',
  price_tier text not null default 'standard' check (price_tier in ('basic','standard','premium')),
  demo_url text not null check (demo_url ~ '^https://'),
  thumbnail_url text,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Site settings (key-value store editable from /admin)
create table public.site_settings (
  key text primary key,
  value text not null
);

-- 4. Anonymous template click events
create table public.template_events (
  id bigint generated always as identity primary key,
  template_slug text not null,
  event text not null check (event in ('preview_opened','whatsapp_click','instagram_click')),
  created_at timestamptz not null default now()
);

-- 5. Row Level Security
alter table public.admins enable row level security;
-- (no policies: no client access)

alter table public.templates enable row level security;
create policy "read active templates"
  on public.templates for select
  to anon, authenticated
  using (active or public.is_admin());

create policy "admin manage templates"
  on public.templates for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.site_settings enable row level security;
create policy "read settings"
  on public.site_settings for select
  to anon, authenticated
  using (true);

create policy "admin manage settings"
  on public.site_settings for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.template_events enable row level security;
create policy "anyone logs events"
  on public.template_events for insert
  to anon, authenticated
  with check (true);

create policy "admin reads events"
  on public.template_events for select
  to authenticated
  using (public.is_admin());

-- 6. Table & Schema Grants (required for PostgREST anon/authenticated roles)
grant usage on schema public to anon, authenticated;

grant select on public.templates to anon;
grant select, insert, update, delete on public.templates to authenticated;

grant select on public.site_settings to anon;
grant select, insert, update, delete on public.site_settings to authenticated;

grant insert on public.template_events to anon;
grant select, insert on public.template_events to authenticated;

-- 7. Storage bucket: "thumbnails" (public read, admin-only write)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'thumbnails',
  'thumbnails',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml']
)
on conflict (id) do nothing;

create policy "public read thumbnails"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'thumbnails');

create policy "admin upload thumbnails"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'thumbnails' and public.is_admin());

create policy "admin update thumbnails"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'thumbnails' and public.is_admin())
  with check (bucket_id = 'thumbnails' and public.is_admin());

create policy "admin delete thumbnails"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'thumbnails' and public.is_admin());

-- 7. After creating the admin user in Supabase Auth (disable public sign-ups first):
-- insert into public.admins select id from auth.users where email = 'YOUR_EMAIL';
