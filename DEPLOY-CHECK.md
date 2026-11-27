# Deploy Check Guide (Netlify / Cloudflare Pages / Vercel)

## 1. Netlify Settings (Recommended for Commercial Use)
- **Build Command**: *(leave empty)*
- **Publish Directory**: `.` *(the folder containing `index.html`)*
- **Clear Cache & Redeploy**: In Netlify Dashboard -> **Deploys** -> **Trigger deploy** -> **Clear cache and deploy site**.

## 2. Vercel Settings (Non-Commercial Hobby / Pro)
- **Framework Preset**: `Other`
- **Build Command**: *(leave empty)*
- **Output Directory**: *(leave empty)*
- **Root Directory**: `.` *(the folder containing `index.html`)*

## 3. Required Files (Case-Sensitive)
Ensure all of these files exist on the deployed branch (`main`):
- `index.html`, `template/index.html`, `terms/index.html`, `admin/index.html`, `debug-previews.html`
- `css/styles.css`, `css/admin.css`
- `js/supabase-client.js`, `js/settings.js`, `js/public.js`, `js/template.js`, `js/terms.js`, `js/admin.js`
- `config/site.config.js`
- `assets/thumb-botanical.svg`, `assets/thumb-ivory.svg`, `assets/thumb-olive.svg`
- `_headers`, `vercel.json`

## 4. How to Confirm the Live Version & Hard Refresh
1. Wait until the latest deploy shows **Published** (Netlify) or **Ready** (Vercel).
2. Open your live site and scroll to the bottom footer — confirm the muted version label (e.g. `v2026-11-28-1`) matches `BUILD_VERSION` in `config/site.config.js`.
3. If your browser shows an older stylesheet, hard-refresh: **`Ctrl + Shift + R`** (Windows/Linux) or **`Cmd + Shift + R`** (Mac).
