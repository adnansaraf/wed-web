# Atelier Sage — Wedding Invitation Website Showcase

A fast, mobile-first showcase website for selling custom wedding invitation websites, built with plain HTML/CSS/JS and Supabase (Auth + Postgres + Storage). Designed for **Netlify** or **Cloudflare Pages** (commercial-friendly static hosting).

## Features

- **Public Showcase (`/`)**: Hero section, 4-step workflow, filterable template gallery (tags, languages, price tiers), pricing tiers (Basic / Standard / Premium), FAQ accordion, and WhatsApp/Instagram contact footer.
- **Live Template Preview (`/template/?slug=...`)**: Device-frame (mobile/desktop toggle) iframe preview with `?preview=1`, interactive *"Try with your names"* form (debounced, sanitized, rate-limited, no personal data stored), WhatsApp & Instagram order buttons with prefilled messages, and anonymous click analytics.
- **Terms & Refund Policy (`/terms/`)**: Editable via `/admin/` settings, covering advance payment, edit rounds, 48-hour delivery, hosting duration, and 30-day post-event guest wishes deletion.
- **Admin Dashboard (`/admin/`)**: Protected by Supabase Auth + `public.admins` allowlist (`noindex`, unlinked from public site). Manage templates (add, edit, duplicate, delete, drag-to-reorder, active toggle, thumbnail upload, sample demo test), edit site settings & FAQ/terms, and view 7/30-day click stats.

## Quick Start

1. **Set up Supabase**:
   - Create a new Supabase project.
   - Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor.
   - In **Authentication -> Providers -> Email**, disable public sign-ups (**Confirm email** / **Allow new users to sign up** = OFF).
   - Create your admin user in **Authentication -> Users**, then run:
     ```sql
     insert into public.admins select id from auth.users where email = 'YOUR_EMAIL';
     ```
2. **Configure**:
   - Edit [`config/site.config.js`](config/site.config.js) with your `SUPABASE_URL` and publishable `SUPABASE_ANON_KEY`.
3. **Deploy**:
   - Upload/connect to **Netlify** or **Cloudflare Pages** (Publish directory: `.`, Build command: none).
   - See [`docs/OPERATIONS.md`](docs/OPERATIONS.md) for adding templates, client workflows, backups, and keep-alive instructions.
