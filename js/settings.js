/**
 * Site settings loader with short TTL cache + shared utilities (sanitization, links, fallback data).
 */
(function () {
  const CACHE_KEY = 'atelier_sage_settings_v1';
  const TTL_MS = (window.SITE_CONFIG && window.SITE_CONFIG.SETTINGS_CACHE_TTL_MS) || 60000;

  const DEFAULT_FAQ = [
    {
      q: 'How fast will our wedding invitation website be ready?',
      a: 'Your customized website is delivered within 48 hours of receiving your photos, event schedule, and advance payment.'
    },
    {
      q: 'Can we test our names before ordering?',
      a: 'Yes! Open any design and use the "Try with your names" panel to preview your names, date, time, and venue live.'
    },
    {
      q: 'What languages do you support?',
      a: 'We support English, Spanish, Indonesian, French, and bilingual invitations. Filter the gallery by language to see ready options.'
    },
    {
      q: 'How long does the website stay online?',
      a: 'Every package includes hosting for at least 6 to 12 months (depending on tier), and guest wishes data is deleted 30 days after your event.'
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
    hero_title: 'Beautiful wedding invitation websites, ready in 48 hours',
    hero_subtitle:
      'Elegant, mobile-first digital invitations crafted for modern couples. Preview any design with your own names before ordering.',
    whatsapp_number: '15550192834',
    instagram_handle: 'ateliersage.invites',
    price_basic: '$49',
    price_standard: '$89',
    price_premium: '$149',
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
      languages: ['en', 'es'],
      price_tier: 'standard',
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
      languages: ['en', 'id', 'es'],
      price_tier: 'basic',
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
        // ignore storage errors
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
        // ignore quota errors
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

  window.SITE_HELPERS = {
    DEFAULT_SETTINGS,
    DEFAULT_FAQ,
    DEFAULT_TERMS,
    SAMPLE_TEMPLATES,
    sanitizeText,
    formatWhatsAppUrl,
    formatInstagramUrl,
    parseFaq,
    loadSettings,
    clearSettingsCache
  };
})();
