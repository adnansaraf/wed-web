# Operations Guide

This guide covers day-to-day operations for running the Wedding Invitation Showcase and fulfilling client orders.

---

## 1. Adding a New Template

Each invitation template is its own independent static site (for fast loading, clean isolation, and easy customization).

1. **Build & deploy the template demo site**
   - Deploy the template to Netlify or Cloudflare Pages (e.g., `https://botanical-sage-demo.pages.dev` or `https://botanical-sage-demo.netlify.app`).
   - Ensure the template supports `?preview=1` mode:
     - Shows a subtle `"Preview Only"` watermark ribbon.
     - Disables guest wishes submission and share buttons when `preview=1` is present.
     - Sets `<meta name="robots" content="noindex, nofollow">` when `preview=1` is active.
     - Reads optional query parameters (`groom`, `bride`, `date`, `time`, `venue`) and renders them safely using `textContent` (never `innerHTML`).
2. **Add the template in `/admin/`**
   - Log in to `/admin/` with your admin email and password.
   - Click **Add Template** and fill in:
     - **Slug**: lowercase letters, numbers, hyphens (3–40 chars, e.g., `botanical-sage`).
     - **Name & Tagline**: e.g., *Botanical Sage* — *Airy watercolor florals & serif typography*.
     - **Tags**: comma-separated style tags (e.g., `floral, minimalist, garden`).
     - **Languages**: comma-separated language codes (e.g., `en, es, id`).
     - **Price Tier**: `basic`, `standard`, or `premium`.
     - **Demo URL**: `https://...` URL of the template's own deployment.
     - **Thumbnail**: upload a portrait/4:3 screenshot (JPG/PNG/WebP/SVG, max 5 MB) to the `thumbnails` bucket.
   - Click **Test Demo** to verify the preview opens with sample names.
   - Save — the new template appears on the public `/` gallery immediately with no redeploy.

---

## 2. Creating a Client Project

When a couple orders via WhatsApp or Instagram:

1. **Confirm details & deposit**: Collect couple names, event date/time, venue details, chosen language(s), photos, and the advance payment per `/terms`.
2. **Clone/copy the template repo**: Create a dedicated client folder or branch from the chosen template.
3. **Customize**: Replace placeholder text, dates, venue map link, photos, RSVP/guestbook settings, and remove `?preview=1` restrictions.
4. **Deploy to a client URL**:
   - Host on **Netlify** or **Cloudflare Pages** (both permit commercial sites on their plans; **do not** use Vercel Hobby for commercial client sites).
   - Optionally deploy into the client's own Netlify/Cloudflare account if they want full ownership, or under your agency account for the agreed hosting duration.
5. **Deliver & revise**: Share the live link within 48 hours and complete included edit rounds.
6. **Post-event cleanup**: 30 days after the wedding date, export/delete guest wishes data as stated in `/terms`.

---

## 3. Supabase Free-Tier Keep-Alive Plan

Free Supabase projects pause after 7 days of inactivity. To prevent downtime:

- **Option A (Recommended): Scheduled GitHub Action / Cron ping**
  - Create a lightweight scheduled job (every 3–4 days) that performs a `GET` request to:
    `https://YOUR_PROJECT_REF.supabase.co/rest/v1/site_settings?select=key&limit=1`
    with header `apikey: YOUR_SUPABASE_ANON_KEY`.
- **Option B: Uptime monitor**
  - Point an external uptime monitor (e.g., UptimeRobot or Cloudflare Workers Cron) at your `/rest/v1/site_settings` endpoint or your public site.
- **Upgrade trigger**: Once you have consistent monthly orders or active client guestbooks, upgrade to Supabase Pro to eliminate pausing and enable automated daily backups.

---

## 4. Monthly Backup Procedure

Export your schema and table data monthly (and before any major edit):

1. **Via Supabase CLI** (recommended):
   ```bash
   supabase db dump -f backup-schema-$(date +%Y-%m-%d).sql
   supabase db dump --data-only -f backup-data-$(date +%Y-%m-%d).sql
   ```
2. **Via Dashboard**:
   - Export `templates`, `site_settings`, and `template_events` as CSV from the Supabase Table Editor.
   - Keep a copy of `supabase/schema.sql` and your `thumbnails` bucket assets in an encrypted cloud folder.

---

## 5. Hosting & Deployment Checklist

- **Showcase site** (this repo): Deploy directly to **Netlify** or **Cloudflare Pages** (no build command needed; publish directory is `.`).
- **Admin security**:
  - Public sign-ups must remain **disabled** in Supabase Auth -> Providers -> Email.
  - Only users listed in `public.admins` can read/write admin data.
  - `_headers` sets `X-Robots-Tag: noindex, nofollow` on `/admin/*`.
