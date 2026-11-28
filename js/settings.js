/**
 * Site settings loader with short TTL cache + INR formatting + shared utilities.
 */
(function () {
  const CACHE_KEY = 'atelier_sage_settings_v2';
  const TTL_MS = (window.SITE_CONFIG && window.SITE_CONFIG.SETTINGS_CACHE_TTL_MS) || 60000;

  const inrFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  });

  function parseRupees(val, fallback = 6000) {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return Math.round(val);
    const digits = String(val ?? '').replace(/[^\d]/g, '');
    if (!digits) return fallback;
    const n = parseInt(digits, 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function formatINR(val, fallback = 6000) {
    return inrFormatter.format(parseRupees(val, fallback));
  }

  const DEFAULT_FAQ = [
    {
      q: 'How fast will our wedding invitation website be ready?',
      a: 'Most invitations are ready within 48 hours of receiving your details and photos. Premium designs with extra customization may take 3 to 5 days.'
    },
    {
      q: 'Can we test our names before ordering?',
      a: 'Yes. Open any template, enter your names, date and venue, and the preview updates instantly. It is preview only; your final invitation is customized and hosted by us.'
    },
    {
      q: 'What languages do you support?',
      a: 'English and Malayalam, or both together. Tell us your preference when you order.'
    },
    {
      q: 'How long does the website stay online?',
      a: 'Hosting is included for 12 months by default. We can extend it on request.'
    },
    {
      q: 'How do I pay and what is the process?',
      a: 'Choose a template, message us on WhatsApp with your details, pay a small advance, approve the preview, and pay the balance before going live.'
    },
    {
      q: 'Can I make changes after it goes live?',
      a: 'Yes. Small edits such as time, venue or photos are included for a limited period; larger changes are quoted separately.'
    }
  ];

  const DEFAULT_TERMS = [
    'Advance Payment: A 50% advance payment is required to reserve your slot and begin customization. The remaining 50% is due upon preview approval before final publishing.',
    'Edit Rounds: Basic includes 1 round of text/photo revisions; Standard includes 2 rounds; Premium includes 3 rounds. Additional structural edits are quoted separately.',
    'Delivery Time: Completed invitations are delivered within 48 hours after we receive all required details (names, schedule, venue links, and photos).',
    'Hosting Duration: Basic and Standard invitations remain hosted for 6 months after the wedding date; Premium remains hosted for 12 months.',
    'Guest Wishes & Data Deletion: Guestbook wishes and RSVP submissions are permanently deleted 30 days after your wedding event date to protect guest privacy. You may request an export prior to deletion.',
    'Refund Policy: Deposits are non-refundable once customization work has begun. If we fail to deliver your initial draft within 48 hours due to our delay, you are eligible for a full refund of your deposit.'
  ].join('\n\n');

  const DEFAULT_SETTINGS = {
    brand_name: 'Nikwebs',
    hero_title: 'Wedding invitations, beautifully online.',
    hero_subtitle: 'Preview any design with your names and launch in 48 hours.',
    whatsapp_number: '919876543210',
    instagram_handle: 'ateliersage.invites',
    price_basic: '3000',
    price_standard: '6000',
    price_premium: '10000',
    price_addon_preview: '199',
    addon_preview_enabled: 'true',
    popular_tier: 'standard',
    features_basic: [
      '1-page mobile-first invitation',
      'Couple names, date, time & map link',
      '1 language included',
      '1 round of revisions',
      '6 months hosting'
    ].join('\n'),
    features_standard: [
      'Full story, schedule & photo gallery',
      'RSVP & guest wishes section',
      'Up to 2 languages',
      '2 rounds of revisions',
      '6 months hosting + 48h delivery'
    ].join('\n'),
    features_premium: [
      'Custom color & font pairing',
      'Multi-event weekend itinerary & FAQ',
      'RSVP, guest wishes & gift registry',
      '3 rounds of revisions',
      '12 months hosting + priority support'
    ].join('\n'),
    faq_items: JSON.stringify(DEFAULT_FAQ),
    faq_json: JSON.stringify(DEFAULT_FAQ),
    terms_text: DEFAULT_TERMS
  };

  const SAMPLE_TEMPLATES = [
    {
      id: 'sample-1',
      slug: 'botanical-sage',
      name: 'Botanical Sage',
      tagline: 'Soft watercolor leaves, serif headlines & calm linen tones.',
      tags: ['floral', 'minimalist', 'garden'],
      languages: ['en', 'hi'],
      price_tier: 'standard',
      price_inr: null,
      demo_url: 'https://demo.ateliersage.example/botanical-sage',
      thumbnail_url: '/assets/thumb-botanical.svg',
      sort_order: 1,
      active: true
    },
    {
      id: 'sample-2',
      slug: 'ivory-atelier',
      name: 'Ivory Atelier',
      tagline: 'Editorial typography with timeline, dress code & RSVP card.',
      tags: ['classic', 'editorial', 'minimalist'],
      languages: ['en', 'fr'],
      price_tier: 'premium',
      price_inr: null,
      demo_url: 'https://demo.ateliersage.example/ivory-atelier',
      thumbnail_url: '/assets/thumb-ivory.svg',
      sort_order: 2,
      active: true
    },
    {
      id: 'sample-3',
      slug: 'olive-grove',
      name: 'Olive Grove',
      tagline: 'Warm Mediterranean charm built for destination weekends.',
      tags: ['destination', 'rustic', 'floral'],
      languages: ['en', 'es'],
      price_tier: 'basic',
      price_inr: null,
      demo_url: 'https://demo.ateliersage.example/olive-grove',
      thumbnail_url: '/assets/thumb-olive.svg',
      sort_order: 3,
      active: true
    }
  ];

  function sanitizeText(value, maxLen = 80) {
    if (typeof value !== 'string') return '';
    return value
      .replace(/[\u0000-\u001F\u007F<>`]/g, '')
      .trim()
      .slice(0, maxLen);
  }

  function formatWhatsAppUrl(number, message) {
    const digits = String(number || '').replace(/\D/g, '');
    const text = message ? `?text=${encodeURIComponent(message)}` : '';
    return `https://wa.me/${digits}${text}`;
  }

  function formatInstagramUrl(handle) {
    const clean = String(handle || '').replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
    return `https://ig.me/m/${clean}`;
  }

  function parseFaq(raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((item) => item && item.q && item.a);
      }
    } catch (_) {
      // fall back
    }
    return DEFAULT_FAQ;
  }

  function getTierAmount(tier, settings) {
    const s = settings || DEFAULT_SETTINGS;
    if (tier === 'basic') return parseRupees(s.price_basic, 3000);
    if (tier === 'premium') return parseRupees(s.price_premium, 10000);
    return parseRupees(s.price_standard, 6000);
  }

  function getTemplateAmount(tpl, settings) {
    if (tpl && tpl.price_inr !== null && tpl.price_inr !== undefined && tpl.price_inr !== '') {
      const n = parseInt(tpl.price_inr, 10);
      if (Number.isFinite(n) && n >= 0) return n;
    }
    return getTierAmount(tpl ? tpl.price_tier : 'standard', settings);
  }

  function getTierFeatures(tier, settings) {
    const s = settings || DEFAULT_SETTINGS;
    const key = tier === 'basic' ? 'features_basic' : tier === 'premium' ? 'features_premium' : 'features_standard';
    const raw = (s[key] || DEFAULT_SETTINGS[key] || '').trim();
    return raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  }

  async function loadSettings(forceRefresh = false) {
    if (!forceRefresh) {
      try {
        const cached = sessionStorage.getItem(CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && Date.now() - parsed.ts < TTL_MS && parsed.data) {
            return { ...DEFAULT_SETTINGS, ...parsed.data };
          }
        }
      } catch (_) {
        // ignore
      }
    }

    const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
    if (!sb) {
      return { ...DEFAULT_SETTINGS };
    }

    try {
      const { data, error } = await sb.from('site_settings').select('key, value');
      if (error || !Array.isArray(data)) {
        return { ...DEFAULT_SETTINGS };
      }
      const mapped = { ...DEFAULT_SETTINGS };
      for (const row of data) {
        if (row && row.key && typeof row.value === 'string') {
          mapped[row.key] = row.value;
        }
      }
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: mapped }));
      } catch (_) {
        // ignore
      }
      return mapped;
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function clearSettingsCache() {
    try {
      sessionStorage.removeItem(CACHE_KEY);
    } catch (_) {
      // ignore
    }
  }

  function initScrollReveal() {
    const els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((el) => el.classList.add('in-view'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    els.forEach((el) => io.observe(el));
  }

  function applyBrandName(settings) {
    const brand = (settings && settings.brand_name) || DEFAULT_SETTINGS.brand_name;
    const initial = brand.trim().charAt(0).toUpperCase() || 'N';
    document.querySelectorAll('.js-brand-name').forEach((el) => {
      el.textContent = brand;
    });
    document.querySelectorAll('.js-brand-mark').forEach((el) => {
      el.textContent = initial;
    });
  }

  function initLiquidGlass() {
    const isChromium = /Chrome|Chromium|Edg/.test(navigator.userAgent);
    if (
      isChromium &&
      typeof CSS !== 'undefined' &&
      CSS.supports &&
      CSS.supports('backdrop-filter', 'url(#liquid) blur(1px)') &&
      document.getElementById('liquid')
    ) {
      document.documentElement.classList.add('has-liquid-svg');
    }

    if (
      window.matchMedia('(hover: hover)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      document.addEventListener(
        'pointermove',
        (e) => {
          const card = e.target && e.target.closest ? e.target.closest('.glass') : null;
          if (!card) return;
          const r = card.getBoundingClientRect();
          card.style.setProperty('--x', `${e.clientX - r.left}px`);
          card.style.setProperty('--y', `${e.clientY - r.top}px`);
        },
        { passive: true }
      );
    }
  }

  window.SITE_HELPERS = {
    DEFAULT_SETTINGS,
    DEFAULT_FAQ,
    DEFAULT_TERMS,
    SAMPLE_TEMPLATES,
    parseRupees,
    formatINR,
    getTierAmount,
    getTemplateAmount,
    getTierFeatures,
    sanitizeText,
    formatWhatsAppUrl,
    formatInstagramUrl,
    parseFaq,
    loadSettings,
    clearSettingsCache,
    initScrollReveal,
    applyBrandName,
    initLiquidGlass
  };
})();
