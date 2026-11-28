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

-- 7. Optional per-template INR price override (safe to run on existing DB)
alter table public.templates
  add column if not exists price_inr integer check (price_inr is null or price_inr >= 0);

-- 8. Seed default INR pricing & site settings (idempotent)
insert into public.site_settings (key, value) values
  ('brand_name', 'Nikwebs'),
  ('price_basic', '3000'),
  ('price_standard', '6000'),
  ('price_premium', '10000'),
  ('price_addon_preview', '199'),
  ('addon_preview_enabled', 'true'),
  ('popular_tier', 'standard'),
  ('features_basic', E'1-page mobile-first invitation\nCouple names, date, time & map link\n1 language included\n1 round of revisions\n6 months hosting'),
  ('features_standard', E'Full story, schedule & photo gallery\nRSVP & guest wishes section\nUp to 2 languages\n2 rounds of revisions\n6 months hosting + 48h delivery'),
  ('features_premium', E'Custom color & font pairing\nMulti-event weekend itinerary & FAQ\nRSVP, guest wishes & gift registry\n3 rounds of revisions\n12 months hosting + priority support'),
  ('faq_items', '[{"q":"How fast will our wedding invitation website be ready?","a":"Most invitations are ready within 48 hours of receiving your details and photos. Premium designs with extra customization may take 3 to 5 days."},{"q":"Can we test our names before ordering?","a":"Yes. Open any template, enter your names, date and venue, and the preview updates instantly. It is preview only; your final invitation is customized and hosted by us."},{"q":"What languages do you support?","a":"English and Malayalam, or both together. Tell us your preference when you order."},{"q":"How long does the website stay online?","a":"Hosting is included for 12 months by default. We can extend it on request."},{"q":"How do I pay and what is the process?","a":"Choose a template, message us on WhatsApp with your details, pay a small advance, approve the preview, and pay the balance before going live."},{"q":"Can I make changes after it goes live?","a":"Yes. Small edits such as time, venue or photos are included for a limited period; larger changes are quoted separately."}]')
on conflict (key) do nothing;

-- 9. Ensure SQL-created tables have role grants for anon & authenticated
grant usage on schema public to anon, authenticated;
grant select on public.templates to anon, authenticated;
grant insert, update, delete on public.templates to authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;
grant insert on public.template_events to anon, authenticated;
grant select on public.template_events to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- 10. Real Customer Reviews (approved by admin before public display)
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  rating int not null check (rating between 1 and 5),
  comment text not null check (char_length(comment) between 5 and 400),
  template_slug text,
  visible boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.reviews enable row level security;

create policy "read approved reviews"
  on public.reviews for select
  to anon, authenticated
  using (visible or public.is_admin());

create policy "anyone submits review"
  on public.reviews for insert
  to anon, authenticated
  with check (visible = false);

create policy "admin manage reviews"
  on public.reviews for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.reviews from anon;
grant select, insert on public.reviews to anon;
grant select, insert, update, delete on public.reviews to authenticated;

-- 11. Studio: Client Projects & Template Packs
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null,
  client_name text not null,
  phone text,
  template_slug text references public.templates(slug),
  status text not null default 'new' check (status in ('new','details','building','review','approved','live','archived')),
  price_inr integer,
  advance_inr integer default 0,
  config jsonb not null default '{}',
  notes text,
  site_url text,
  hosting text,
  event_date date,
  delete_after date,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.projects enable row level security;

create policy "admin manages projects"
  on public.projects for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

create or replace function public.set_project_delete_after()
returns trigger
language plpgsql
as $$
begin
  if new.event_date is not null and (tg_op = 'INSERT' or new.event_date is distinct from old.event_date or new.delete_after is null) then
    new.delete_after := new.event_date + interval '30 days';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_projects_delete_after on public.projects;
create trigger trg_projects_delete_after
  before insert or update on public.projects
  for each row execute function public.set_project_delete_after();

alter table public.templates
  add column if not exists pack_path text,
  add column if not exists schema_version int default 1,
  add column if not exists template_id text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'template-packs',
  'template-packs',
  false,
  52428800,
  array['application/zip', 'application/x-zip-compressed']
)
on conflict (id) do nothing;

create policy "admin read template-packs"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'template-packs' and public.is_admin());

create policy "admin upload template-packs"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'template-packs' and public.is_admin());

create policy "admin update template-packs"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'template-packs' and public.is_admin())
  with check (bucket_id = 'template-packs' and public.is_admin());

create policy "admin delete template-packs"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'template-packs' and public.is_admin());

-- 12. Shared Wishes Table (multi-client via site_id)
create table if not exists public.wishes (
  id bigint generated by default as identity primary key,
  site_id text not null check (char_length(site_id) between 3 and 40),
  name text not null check (char_length(trim(name)) between 1 and 60),
  message text not null check (char_length(trim(message)) between 1 and 500),
  visible boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.wishes
  add column if not exists site_id text;

update public.wishes set site_id = 'legacy-site' where site_id is null;

alter table public.wishes
  alter column site_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'wishes_site_id_len_chk'
  ) then
    alter table public.wishes
      add constraint wishes_site_id_len_chk check (char_length(site_id) between 3 and 40);
  end if;
end $$;

create index if not exists idx_wishes_site_id on public.wishes (site_id);

alter table public.wishes enable row level security;

drop policy if exists "public read visible wishes" on public.wishes;
create policy "public read visible wishes"
  on public.wishes for select
  to anon, authenticated
  using (visible = true);

drop policy if exists "public insert wishes" on public.wishes;
create policy "public insert wishes"
  on public.wishes for insert
  to anon, authenticated
  with check (visible = true and char_length(trim(site_id)) between 3 and 40);

drop policy if exists "admin deletes wishes" on public.wishes;
create policy "admin deletes wishes"
  on public.wishes for delete
  to authenticated
  using (public.is_admin());

revoke all on public.wishes from anon;
grant select, insert on public.wishes to anon;
grant select, insert, delete on public.wishes to authenticated;

-- 13. After creating the admin user in Supabase Auth (disable public sign-ups first):
-- insert into public.admins select id from auth.users where email = 'YOUR_EMAIL';
