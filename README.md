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
   - `BUILD_VERSION` in [`config/site.config.js`](config/site.config.js) is the single source of truth for the footer version label; bump it alongside the `?v=` query string on CSS/JS links when releasing updates.
### Deploy & Hosting Notes
- **Vercel Hobby vs Commercial Hosting**: Vercel Hobby is for non-commercial use only. Move to **Netlify**, **Cloudflare Pages**, or a **Vercel Pro** plan before taking paid orders at scale; your custom domain can be connected later.
- A [`vercel.json`](vercel.json) is included for clean URLs, asset caching, and security headers (without `X-Frame-Options` on demo pages).
- **Hiding the floating "Powered by Netlify" badge**: In Netlify Dashboard, go to **Site configuration -> Build & deploy -> Post processing** (or **Site settings**) and disable the Netlify badge if shown on your plan.
- See [`docs/OPERATIONS.md`](docs/OPERATIONS.md) for adding templates, client workflows, backups, and keep-alive instructions.

## Template-side support

When building or updating individual wedding invitation templates, read these query parameters from `window.location.search` and render them safely with `textContent` (never `innerHTML`):

| Parameter | Description |
| --- | --- |
| `preview=1` | Enables preview mode (show watermark ribbon, disable guest wishes/share, add `noindex`) |
| `first` | `"groom"` or `"bride"` — controls which partner's name appears first |
| `groom` | Groom's display name (max 40 chars) |
| `bride` | Bride's display name (max 40 chars) |
| `gf` | Groom's father name (max 40 chars) |
| `gm` | Groom's mother name (max 40 chars) |
| `bf` | Bride's father name (max 40 chars) |
| `bm` | Bride's mother name (max 40 chars) |
| `date` | Event date string |
| `time` | Event time string |
| `venue` | Venue / area string |
