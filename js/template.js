/**
 * Template preview page (/template/?slug=...)
 * Security:
 * - Sanitizes and length-limits all form inputs, uses textContent only.
 * - Never stores typed names in localStorage/sessionStorage/DB.
 * - Client-side rate limit on iframe reloads.
 * - Embeds demos with ?preview=1.
 * - Logs anonymous click events (preview_opened, whatsapp_click, instagram_click).
 */
(function () {
  const TIER_FEATURES = {
    basic: [
      '1-page mobile-first invitation',
      'Couple names, date, time & map link',
      '1 language included',
      '1 round of revisions',
      '6 months hosting'
    ],
    standard: [
      'Full story, schedule & photo gallery',
      'RSVP & guest wishes section',
      'Up to 2 languages',
      '2 rounds of revisions',
      '6 months hosting + 48h delivery'
    ],
    premium: [
      'Custom color & font pairing',
      'Multi-event weekend itinerary & FAQ',
      'RSVP, guest wishes & gift registry',
      '3 rounds of revisions',
      '12 months hosting + priority support'
    ]
  };

  const MAX_RELOADS_PER_MINUTE = 15;
  const reloadTimestamps = [];
  let debounceTimer = null;
  let currentTemplate = null;
  let currentSettings = null;

  function escapeHtmlForSrcdoc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildSampleSrcdoc(tpl, params) {
    const groom = escapeHtmlForSrcdoc(params.groom || 'Julian');
    const bride = escapeHtmlForSrcdoc(params.bride || 'Clara');
    const date = escapeHtmlForSrcdoc(params.date || 'June 14, 2027');
    const time = escapeHtmlForSrcdoc(params.time || '4:30 PM');
    const venue = escapeHtmlForSrcdoc(params.venue || 'Villa Balbiano, Lake Como');
    const title = escapeHtmlForSrcdoc(tpl.name);

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<style>
  body{margin:0;font-family:Georgia,serif;background:#FAF8F5;color:#1F2421;text-align:center;padding:44px 20px 64px;}
  .ribbon{position:fixed;top:12px;right:-36px;background:#4A6151;color:#fff;font-family:sans-serif;font-size:11px;font-weight:700;letter-spacing:1px;padding:6px 44px;transform:rotate(32deg);box-shadow:0 2px 6px rgba(0,0,0,.15);}
  .card{max-width:340px;margin:16px auto 0;background:#fff;border:1px solid #E2DDD5;border-radius:18px;padding:34px 22px;box-shadow:0 6px 20px rgba(0,0,0,.05);}
  .eyebrow{font-family:sans-serif;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#4A6151;margin-bottom:14px;}
  h1{font-size:30px;margin:0 0 8px;line-height:1.2;}
  .amp{font-style:italic;color:#7D9384;font-weight:400;}
  .meta{font-family:sans-serif;font-size:14px;color:#525B55;margin:18px 0;line-height:1.6;}
  .divider{width:56px;height:1px;background:#D8D2C7;margin:18px auto;}
  .disabled-btn{display:inline-block;padding:10px 20px;border-radius:999px;background:#EAF0EC;color:#525B55;font-family:sans-serif;font-size:12px;font-weight:600;}
</style>
</head>
<body>
  <div class="ribbon">PREVIEW ONLY</div>
  <div class="card">
    <div class="eyebrow">${title} • Invite</div>
    <h1>${bride} <span class="amp">&amp;</span> ${groom}</h1>
    <div class="divider"></div>
    <div class="meta">
      <strong>${date}</strong><br>
      ${time}<br>
      ${venue}
    </div>
    <div class="disabled-btn">Wishes &amp; Share disabled in preview</div>
  </div>
</body>
</html>`;
  }

  function getSanitizedInputs() {
    const H = window.SITE_HELPERS;
    return {
      groom: H.sanitizeText(document.getElementById('inputGroom').value, 40),
      bride: H.sanitizeText(document.getElementById('inputBride').value, 40),
      date: H.sanitizeText(document.getElementById('inputDate').value, 40),
      time: H.sanitizeText(document.getElementById('inputTime').value, 30),
      venue: H.sanitizeText(document.getElementById('inputVenue').value, 80)
    };
  }

  function buildDemoUrl(baseUrl, params) {
    const url = new URL(baseUrl);
    url.searchParams.set('preview', '1');
    if (params.groom) url.searchParams.set('groom', params.groom);
    if (params.bride) url.searchParams.set('bride', params.bride);
    if (params.date) url.searchParams.set('date', params.date);
    if (params.time) url.searchParams.set('time', params.time);
    if (params.venue) url.searchParams.set('venue', params.venue);
    return url.toString();
  }

  function canReloadPreview() {
    const now = Date.now();
    while (reloadTimestamps.length > 0 && now - reloadTimestamps[0] > 60000) {
      reloadTimestamps.shift();
    }
    if (reloadTimestamps.length >= MAX_RELOADS_PER_MINUTE) {
      return false;
    }
    reloadTimestamps.push(now);
    return true;
  }

  function refreshPreview(skipRateLimit = false) {
    if (!currentTemplate) return;
    const statusEl = document.getElementById('previewStatus');
    if (!skipRateLimit && !canReloadPreview()) {
      statusEl.className = 'status-msg error';
      statusEl.textContent = 'Too many preview updates. Please wait a few seconds.';
      return;
    }
    statusEl.className = 'status-msg';
    statusEl.textContent = '';

    const params = getSanitizedInputs();
    const iframe = document.getElementById('demoIframe');
    const directLink = document.getElementById('openDemoDirect');

    if (currentTemplate.demo_url.includes('ateliersage.example')) {
      iframe.removeAttribute('src');
      iframe.srcdoc = buildSampleSrcdoc(currentTemplate, params);
      if (directLink) directLink.style.display = 'none';
    } else {
      const targetUrl = buildDemoUrl(currentTemplate.demo_url, params);
      iframe.removeAttribute('srcdoc');
      iframe.src = targetUrl;
      if (directLink) {
        directLink.style.display = 'inline';
        directLink.href = targetUrl;
      }
    }
    updateOrderLinks(params);
  }

  function buildOrderMessage(params) {
    const names =
      params.bride || params.groom
        ? `${params.bride || 'Bride'} & ${params.groom || 'Groom'}`
        : 'our upcoming wedding';
    const datePart = params.date ? ` on ${params.date}` : '';
    return `Hi! I'd like to order the "${currentTemplate.name}" wedding invitation template (${currentTemplate.price_tier} tier) for ${names}${datePart}.`;
  }

  function updateOrderLinks(params) {
    const H = window.SITE_HELPERS;
    const message = buildOrderMessage(params);
    document.getElementById('btnOrderWhatsapp').href = H.formatWhatsAppUrl(
      currentSettings.whatsapp_number,
      message
    );
  }

  async function logEvent(eventName) {
    const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
    if (!sb || !currentTemplate) return;
    try {
      await sb.from('template_events').insert({
        template_slug: currentTemplate.slug,
        event: eventName
      });
    } catch (_) {
      // Non-blocking analytics
    }
  }

  async function loadTemplateBySlug(slug) {
    const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
    if (!sb) {
      return window.SITE_HELPERS.SAMPLE_TEMPLATES.find((t) => t.slug === slug) || null;
    }
    try {
      const { data, error } = await sb
        .from('templates')
        .select('id, slug, name, tagline, tags, languages, price_tier, demo_url, thumbnail_url')
        .eq('slug', slug)
        .eq('active', true)
        .maybeSingle();

      if (error || !data) {
        return window.SITE_HELPERS.SAMPLE_TEMPLATES.find((t) => t.slug === slug) || null;
      }
      return data;
    } catch (_) {
      return window.SITE_HELPERS.SAMPLE_TEMPLATES.find((t) => t.slug === slug) || null;
    }
  }

  function getPriceForTier(tier) {
    if (tier === 'basic') return currentSettings.price_basic || '$49';
    if (tier === 'premium') return currentSettings.price_premium || '$149';
    return currentSettings.price_standard || '$89';
  }

  function renderTemplateDetails() {
    document.title = `${currentTemplate.name} — Live Preview | Atelier Sage`;
    document.getElementById('tplName').textContent = currentTemplate.name;
    document.getElementById('tplTagline').textContent = currentTemplate.tagline || '';
    document.getElementById('tplTier').textContent = currentTemplate.price_tier;
    document.getElementById('tplPrice').textContent = getPriceForTier(currentTemplate.price_tier);

    const chips = document.getElementById('tplChips');
    chips.textContent = '';
    (currentTemplate.tags || []).forEach((tag) => {
      const span = document.createElement('span');
      span.className = 'chip';
      span.textContent = tag;
      chips.appendChild(span);
    });
    (currentTemplate.languages || []).forEach((lang) => {
      const span = document.createElement('span');
      span.className = 'chip chip-lang';
      span.textContent = lang;
      chips.appendChild(span);
    });

    const featuresEl = document.getElementById('tplFeatures');
    featuresEl.textContent = '';
    const list = TIER_FEATURES[currentTemplate.price_tier] || TIER_FEATURES.standard;
    list.forEach((feat) => {
      const li = document.createElement('li');
      li.textContent = feat;
      featuresEl.appendChild(li);
    });
  }

  function setupInteractions() {
    const mobileBtn = document.getElementById('btnMobileFrame');
    const desktopBtn = document.getElementById('btnDesktopFrame');
    const frame = document.getElementById('deviceFrame');

    mobileBtn.addEventListener('click', () => {
      frame.classList.remove('desktop-mode');
      mobileBtn.classList.add('active');
      desktopBtn.classList.remove('active');
      mobileBtn.setAttribute('aria-pressed', 'true');
      desktopBtn.setAttribute('aria-pressed', 'false');
    });

    desktopBtn.addEventListener('click', () => {
      frame.classList.add('desktop-mode');
      desktopBtn.classList.add('active');
      mobileBtn.classList.remove('active');
      desktopBtn.setAttribute('aria-pressed', 'true');
      mobileBtn.setAttribute('aria-pressed', 'false');
    });

    const inputs = ['inputGroom', 'inputBride', 'inputDate', 'inputTime', 'inputVenue'];
    inputs.forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => refreshPreview(false), 350);
      });
    });

    document.getElementById('btnOrderWhatsapp').addEventListener('click', () => {
      logEvent('whatsapp_click');
    });

    document.getElementById('btnOrderInstagram').addEventListener('click', async () => {
      logEvent('instagram_click');
      const params = getSanitizedInputs();
      const message = buildOrderMessage(params);
      const orderStatus = document.getElementById('orderStatus');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(message);
          orderStatus.className = 'status-msg success';
          orderStatus.textContent = 'Message copied! Opening Instagram...';
        }
      } catch (_) {
        orderStatus.className = 'status-msg';
        orderStatus.textContent = 'Opening Instagram...';
      }
      const igUrl = window.SITE_HELPERS.formatInstagramUrl(currentSettings.instagram_handle);
      window.open(igUrl, '_blank', 'noopener,noreferrer');
    });
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    const slug = (params.get('slug') || '').trim().toLowerCase();

    const errorEl = document.getElementById('templateError');
    const layoutEl = document.getElementById('previewLayout');

    if (!slug || !/^[a-z0-9-]{3,40}$/.test(slug)) {
      errorEl.style.display = 'block';
      errorEl.textContent = 'Template not specified. Please choose a template from the gallery.';
      return;
    }

    const [settings, template] = await Promise.all([
      window.SITE_HELPERS.loadSettings(),
      loadTemplateBySlug(slug)
    ]);

    if (!template) {
      errorEl.style.display = 'block';
      errorEl.textContent = 'This template could not be found or is currently unavailable.';
      return;
    }

    currentSettings = settings;
    currentTemplate = template;

    layoutEl.style.display = 'grid';
    renderTemplateDetails();
    setupInteractions();
    refreshPreview(true);
    logEvent('preview_opened');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
