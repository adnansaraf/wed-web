/**
 * Template preview & order page (/template/?slug=...)
 */
(function () {
  const MAX_RELOADS_PER_MINUTE = 15;
  const ORDER_REF_KEY = 'atelier_order_ref_v1';
  const reloadTimestamps = [];
  let debounceTimer = null;
  let currentTemplate = null;
  let currentSettings = null;
  let firstPartner = 'groom';
  let orderRef = '';

  function getOrCreateOrderRef() {
    try {
      const existing = sessionStorage.getItem(ORDER_REF_KEY);
      if (existing && /^NW-\d{6}-[A-Z2-9]{4}$/.test(existing)) {
        return existing;
      }
    } catch (_) {
      // ignore
    }
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const ref = `NW-${yy}${mm}${dd}-${code}`;
    try {
      sessionStorage.setItem(ORDER_REF_KEY, ref);
    } catch (_) {
      // ignore
    }
    return ref;
  }

  function escapeHtmlForSrcdoc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDisplayDate(rawDate) {
    if (!rawDate) return '';
    const d = new Date(`${rawDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return rawDate;
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d);
  }

  function buildSampleSrcdoc(tpl, params) {
    const groom = escapeHtmlForSrcdoc(params.groom || 'Imran');
    const bride = escapeHtmlForSrcdoc(params.bride || 'Aysha');
    const first = params.first === 'bride' ? bride : groom;
    const second = params.first === 'bride' ? groom : bride;
    const date = escapeHtmlForSrcdoc(formatDisplayDate(params.date) || 'December 18, 2026');
    const time = escapeHtmlForSrcdoc(params.time || '6:30 PM');
    const venue = escapeHtmlForSrcdoc(params.venue || 'Taj West End, Bengaluru');
    const title = escapeHtmlForSrcdoc(tpl.name);

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<style>
  body{margin:0;font-family:Georgia,serif;background:#FAF4EC;color:#2A1A1D;text-align:center;padding:44px 20px 64px;}
  .ribbon{position:fixed;top:12px;right:-36px;background:#6B1F2E;color:#FAF4EC;font-family:sans-serif;font-size:11px;font-weight:700;letter-spacing:1px;padding:6px 44px;transform:rotate(32deg);box-shadow:0 2px 6px rgba(0,0,0,.15);}
  .card{max-width:340px;margin:16px auto 0;background:#FFFDF9;border:1px solid rgba(107,31,46,.16);border-radius:18px;padding:34px 22px;box-shadow:0 10px 30px rgba(74,20,32,.08);}
  .eyebrow{font-family:sans-serif;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#B98F4E;margin-bottom:14px;}
  h1{font-size:30px;margin:0 0 8px;line-height:1.2;color:#6B1F2E;}
  .amp{font-style:italic;color:#B98F4E;font-weight:400;}
  .meta{font-family:sans-serif;font-size:14px;color:#7A6A66;margin:18px 0;line-height:1.6;}
  .divider{width:56px;height:1px;background:#B98F4E;margin:18px auto;}
  .disabled-btn{display:inline-block;padding:10px 20px;border-radius:999px;background:#F1E6D6;color:#7A6A66;font-family:sans-serif;font-size:12px;font-weight:600;}
</style>
</head>
<body>
  <div class="ribbon">PREVIEW ONLY</div>
  <div class="card">
    <div class="eyebrow">${title} • Invite</div>
    <h1>${first} <span class="amp">&amp;</span> ${second}</h1>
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
      first: firstPartner,
      groom: H.sanitizeText(document.getElementById('inputGroom').value, 40),
      bride: H.sanitizeText(document.getElementById('inputBride').value, 40),
      gf: H.sanitizeText(document.getElementById('inputGf').value, 40),
      gm: H.sanitizeText(document.getElementById('inputGm').value, 40),
      bf: H.sanitizeText(document.getElementById('inputBf').value, 40),
      bm: H.sanitizeText(document.getElementById('inputBm').value, 40),
      date: H.sanitizeText(document.getElementById('inputDate').value, 30),
      time: H.sanitizeText(document.getElementById('inputTime').value, 30),
      venue: H.sanitizeText(document.getElementById('inputVenue').value, 80),
      language: document.getElementById('inputLanguage').value,
      tier: document.getElementById('inputTier').value
    };
  }

  function buildDemoUrl(baseUrl, params) {
    const url = new URL(baseUrl);
    url.searchParams.set('preview', '1');
    url.searchParams.set('first', params.first);
    if (params.groom) url.searchParams.set('groom', params.groom);
    if (params.bride) url.searchParams.set('bride', params.bride);
    if (params.gf) url.searchParams.set('gf', params.gf);
    if (params.gm) url.searchParams.set('gm', params.gm);
    if (params.bf) url.searchParams.set('bf', params.bf);
    if (params.bm) url.searchParams.set('bm', params.bm);
    if (params.date) url.searchParams.set('date', formatDisplayDate(params.date));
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

  function getSelectedPriceAmount(tier) {
    const H = window.SITE_HELPERS;
    if (
      currentTemplate &&
      tier === currentTemplate.price_tier &&
      currentTemplate.price_inr !== null &&
      currentTemplate.price_inr !== undefined &&
      currentTemplate.price_inr !== ''
    ) {
      const n = parseInt(currentTemplate.price_inr, 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return H.getTierAmount(tier, currentSettings);
  }

  function getAddonState() {
    const H = window.SITE_HELPERS;
    const enabled = String((currentSettings && currentSettings.addon_preview_enabled) ?? 'true') !== 'false';
    const cb = document.getElementById('inputAddonPreview');
    const selected = Boolean(enabled && cb && cb.checked);
    const price = H.parseRupees(currentSettings && currentSettings.price_addon_preview, 199);
    return { enabled, selected, price };
  }

  function updateTierDisplay(tier) {
    const H = window.SITE_HELPERS;
    const baseAmount = getSelectedPriceAmount(tier);
    const addon = getAddonState();
    const totalAmount = baseAmount > 0 ? baseAmount + (addon.selected ? addon.price : 0) : 0;
    document.getElementById('tplPrice').textContent = totalAmount > 0 ? H.formatINR(totalAmount) : 'Custom quote';

    const featuresEl = document.getElementById('tplFeatures');
    featuresEl.textContent = '';
    H.getTierFeatures(tier, currentSettings).forEach((feat) => {
      const li = document.createElement('li');
      li.textContent = feat;
      featuresEl.appendChild(li);
    });
  }

  function observeScale(wrap, iframe) {
    if (!wrap || !iframe) return;
    const apply = () => {
      const w = wrap.clientWidth;
      if (w > 0) {
        iframe.style.setProperty('--s', String(w / 402));
      }
    };
    apply();
    if ('ResizeObserver' in window) {
      new ResizeObserver(apply).observe(wrap);
    } else {
      window.addEventListener('resize', apply, { passive: true });
    }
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
    const desktopIframe = document.getElementById('demoDesktopIframe');
    const skeleton = document.getElementById('tplSkeleton');
    const fallbackWrap = document.getElementById('tplFallback');
    const fallbackImg = document.getElementById('tplFallbackImg');
    const fallbackBtn = document.getElementById('tplFallbackBtn');
    const directLink = document.getElementById('openDemoDirect');

    fallbackImg.src = currentTemplate.thumbnail_url || '/assets/thumb-botanical.svg';

    if (currentTemplate.demo_url.includes('ateliersage.example')) {
      skeleton.style.display = 'none';
      fallbackWrap.classList.remove('visible');
      iframe.removeAttribute('src');
      const doc = buildSampleSrcdoc(currentTemplate, params);
      iframe.srcdoc = doc;
      iframe.style.opacity = '1';
      if (desktopIframe) desktopIframe.srcdoc = doc;
      if (directLink) directLink.style.display = 'none';
    } else {
      const targetUrl = buildDemoUrl(currentTemplate.demo_url, params);
      iframe.removeAttribute('srcdoc');
      skeleton.style.display = 'block';
      fallbackWrap.classList.remove('visible');
      iframe.style.opacity = '0';
      if (fallbackBtn) fallbackBtn.href = targetUrl;
      if (directLink) {
        directLink.style.display = 'inline';
        directLink.href = targetUrl;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          console.warn('[Nikwebs template preview] Timeout loading:', targetUrl);
          skeleton.style.display = 'none';
          fallbackWrap.classList.add('visible');
        }
      }, 8000);

      iframe.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        skeleton.style.display = 'none';
        fallbackWrap.classList.remove('visible');
        iframe.style.opacity = '1';
      };

      iframe.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        console.warn('[Nikwebs template preview] Error loading:', targetUrl);
        skeleton.style.display = 'none';
        fallbackWrap.classList.add('visible');
      };

      iframe.src = targetUrl;
      if (desktopIframe && document.getElementById('desktopFrameWrap').style.display !== 'none') {
        desktopIframe.src = targetUrl;
      }
    }
    updateOrderLinks(params);
  }

  function formatParents(relation, father, mother) {
    if (father && mother) return ` (${relation} ${father} & ${mother})`;
    if (father) return ` (${relation} ${father})`;
    if (mother) return ` (${relation} ${mother})`;
    return '';
  }

  function buildOrderMessage(params) {
    const H = window.SITE_HELPERS;
    const tierLabel = params.tier.charAt(0).toUpperCase() + params.tier.slice(1);
    const baseAmount = getSelectedPriceAmount(params.tier);
    const addon = getAddonState();
    const totalAmount = baseAmount > 0 ? baseAmount + (addon.selected ? addon.price : 0) : 0;
    const tierPart = baseAmount > 0 ? ` (${tierLabel} tier, ${H.formatINR(baseAmount)})` : '';

    const lines = [
      `Hi! I'd like to order the "${currentTemplate.name}" wedding invitation template${tierPart} for our upcoming wedding.`,
      '',
      `Order ref: ${orderRef}`
    ];

    if (params.groom && params.bride) {
      const first = params.first === 'bride' ? params.bride : params.groom;
      const second = params.first === 'bride' ? params.groom : params.bride;
      lines.push(`Names: ${first} & ${second}`);
    } else if (params.groom || params.bride) {
      lines.push(`Names: ${params.groom || params.bride}`);
    }

    if (params.groom) {
      lines.push(`Groom: ${params.groom}${formatParents('S/o', params.gf, params.gm)}`);
    }
    if (params.bride) {
      lines.push(`Bride: ${params.bride}${formatParents('D/o', params.bf, params.bm)}`);
    }

    const dateStr = formatDisplayDate(params.date);
    if (dateStr && params.time) {
      lines.push(`Date: ${dateStr}, ${params.time}`);
    } else if (dateStr || params.time) {
      lines.push(`Date: ${dateStr || params.time}`);
    }

    if (params.venue) lines.push(`Venue: ${params.venue}`);
    if (params.language) lines.push(`Language: ${params.language}`);
    if (addon.selected) {
      lines.push(`Add-on: Custom link preview image (+${H.formatINR(addon.price, 199)})`);
    }
    if (totalAmount > 0) {
      lines.push(`Total: ${H.formatINR(totalAmount)}`);
    }
    lines.push(`Template link: ${window.location.href}`);
    lines.push('Phone: ');

    return lines.join('\n');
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
      // Non-blocking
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
        .select('*')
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

  function renderTemplateDetails() {
    window.SITE_HELPERS.applyBrandName(currentSettings);
    const brand = (currentSettings && currentSettings.brand_name) || 'Nikwebs';
    document.title = `${currentTemplate.name} — Live Preview | ${brand}`;
    document.getElementById('tplName').textContent = currentTemplate.name;
    document.getElementById('tplTagline').textContent = currentTemplate.tagline || '';
    document.getElementById('inputTier').value = currentTemplate.price_tier || 'standard';
    document.getElementById('orderRefDisplay').textContent = orderRef;

    const addonCard = document.getElementById('addonPreviewCard');
    const addonPriceLabel = document.getElementById('addonPriceLabel');
    const addonEnabled = String(currentSettings.addon_preview_enabled ?? 'true') !== 'false';
    const addonPrice = window.SITE_HELPERS.parseRupees(currentSettings.price_addon_preview, 199);
    if (addonCard) {
      addonCard.style.display = addonEnabled ? 'block' : 'none';
    }
    if (addonPriceLabel) {
      addonPriceLabel.textContent = `+${window.SITE_HELPERS.formatINR(addonPrice, 199)}`;
    }

    updateTierDisplay(document.getElementById('inputTier').value);
  }

  function setupInteractions() {
    const mobileBtn = document.getElementById('btnMobileFrame');
    const desktopBtn = document.getElementById('btnDesktopFrame');
    const mobileWrap = document.getElementById('mobilePhoneWrap');
    const desktopWrap = document.getElementById('desktopFrameWrap');

    observeScale(document.getElementById('tplScaledWrap'), document.getElementById('demoIframe'));

    mobileBtn.addEventListener('click', () => {
      mobileWrap.style.display = 'block';
      desktopWrap.style.display = 'none';
      mobileBtn.classList.add('active');
      desktopBtn.classList.remove('active');
      mobileBtn.setAttribute('aria-pressed', 'true');
      desktopBtn.setAttribute('aria-pressed', 'false');
    });

    desktopBtn.addEventListener('click', () => {
      mobileWrap.style.display = 'none';
      desktopWrap.style.display = 'block';
      const desktopIframe = document.getElementById('demoDesktopIframe');
      const params = getSanitizedInputs();
      if (!currentTemplate.demo_url.includes('ateliersage.example')) {
        desktopIframe.src = buildDemoUrl(currentTemplate.demo_url, params);
      }
      desktopBtn.classList.add('active');
      mobileBtn.classList.remove('active');
      desktopBtn.setAttribute('aria-pressed', 'true');
      mobileBtn.setAttribute('aria-pressed', 'false');
    });

    const groomFirstBtn = document.getElementById('btnGroomFirst');
    const brideFirstBtn = document.getElementById('btnBrideFirst');
    groomFirstBtn.addEventListener('click', () => {
      firstPartner = 'groom';
      groomFirstBtn.classList.add('active');
      brideFirstBtn.classList.remove('active');
      groomFirstBtn.setAttribute('aria-pressed', 'true');
      brideFirstBtn.setAttribute('aria-pressed', 'false');
      refreshPreview(false);
    });
    brideFirstBtn.addEventListener('click', () => {
      firstPartner = 'bride';
      brideFirstBtn.classList.add('active');
      groomFirstBtn.classList.remove('active');
      brideFirstBtn.setAttribute('aria-pressed', 'true');
      groomFirstBtn.setAttribute('aria-pressed', 'false');
      refreshPreview(false);
    });

    const previewInputs = ['inputGroom', 'inputBride', 'inputGf', 'inputGm', 'inputBf', 'inputBm', 'inputDate', 'inputTime', 'inputVenue'];
    previewInputs.forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => refreshPreview(false), 400);
      });
    });

    document.getElementById('inputLanguage').addEventListener('change', () => {
      updateOrderLinks(getSanitizedInputs());
    });

    document.getElementById('inputTier').addEventListener('change', (e) => {
      updateTierDisplay(e.target.value);
      updateOrderLinks(getSanitizedInputs());
    });

    const addonCb = document.getElementById('inputAddonPreview');
    const addonNote = document.getElementById('addonNote');
    if (addonCb) {
      addonCb.addEventListener('change', () => {
        if (addonNote) addonNote.style.display = addonCb.checked ? 'block' : 'none';
        updateTierDisplay(document.getElementById('inputTier').value);
        updateOrderLinks(getSanitizedInputs());
      });
    }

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
          orderStatus.textContent = 'Message copied, paste it in the chat';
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
    window.SITE_HELPERS.initLiquidGlass();
    const params = new URLSearchParams(window.location.search);
    const slug = (params.get('slug') || '').trim().toLowerCase();

    const errorEl = document.getElementById('templateError');
    const layoutEl = document.getElementById('previewLayout');

    if (!slug || !/^[a-z0-9-]{3,40}$/.test(slug)) {
      errorEl.style.display = 'block';
      errorEl.textContent = 'Template not specified. Please choose a template from the gallery.';
      return;
    }

    orderRef = getOrCreateOrderRef();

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
