# Changelog

## Editorial 12-Column Layout, Customer Reviews, Detailed WhatsApp Order & Vercel Config

- **Editorial 12-Column Grid**: Rebuilt the showcase layout on a 12-column grid (`1120px` max width, `24px` gutters, `96px` desktop / `64px` mobile section spacing) with left-aligned section headers (`eyebrow` + serif heading + one-line subtext), auto-cycling hero phone preview, 4-step horizontal row, 3-column template & pricing grids, and single primary action per section.
- **Template Page Redesign**: Sticky left device-frame preview paired with a single unified glass order panel on desktop (preview-first fixed height on mobile).
- **Real Customer Reviews**: Added `public.reviews` table + RLS policies in `supabase/schema.sql`, public Reviews section with average rating, approved review cards, keyboard-accessible star-rating modal (honeypot, 60s cooldown, 400-char counter, XSS-safe), dynamic `AggregateRating` JSON-LD (only when approved reviews exist), and an Admin **Reviews** tab with pending badge, Approve/Hide/Edit/Delete actions.
- **Full WhatsApp & Instagram Order Flow**: Added Groom/Bride order toggle (`Who comes first?`), optional parent names (`S/o`, `D/o`), date/time, venue, language (`English` / `Malayalam` / `Both`), tier selector, session-stable `NW-YYMMDD-XXXX` order reference, exact structured WhatsApp message (omitting empty lines and missing/zero prices), and Instagram clipboard copy toast (`"Message copied, paste it in the chat"`).
- **Live Preview Parameters & Hosting**: Added `first`, `gf`, `gm`, `bf`, `bm` query params (400ms debounce) documented under `Template-side support` in `README.md`, plus `vercel.json` and commercial hosting notes.
