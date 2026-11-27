/**
 * Public showcase page controller (/).
 */
(function () {
  let allTemplates = [];
  let settings = {};

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function setupMobileNav() {
    const toggle = document.getElementById('navToggle');
    const menu = document.getElementById('mobileNav');
    if (!toggle || !menu) return;
    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        menu.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  function applySettings() {
    const H = window.SITE_HELPERS;
    document.getElementById('heroTitle').textContent = settings.hero_title;
    document.getElementById('heroSubtitle').textContent = settings.hero_subtitle;
    document.getElementById('priceBasic').textContent = settings.price_basic;
    document.getElementById('priceStandard').textContent = settings.price_standard;
    document.getElementById('pricePremium').textContent = settings.price_premium;

    const waBtn = document.getElementById('footerWhatsapp');
    waBtn.href = H.formatWhatsAppUrl(
      settings.whatsapp_number,
      'Hi! I would like to inquire about a custom wedding invitation website.'
    );

    const igBtn = document.getElementById('footerInstagram');
    igBtn.href = H.formatInstagramUrl(settings.instagram_handle);

    const faqList = document.getElementById('faqList');
    faqList.textContent = '';
    const faqs = H.parseFaq(settings.faq_json);
    for (const item of faqs) {
      const details = createEl('details', 'faq-item');
      const summary = createEl('summary', '', item.q);
      const ans = createEl('div', 'faq-answer', item.a);
      details.appendChild(summary);
      details.appendChild(ans);
      faqList.appendChild(details);
    }
  }

  function populateFilterOptions(templates) {
    const tagSel = document.getElementById('filterTag');
    const langSel = document.getElementById('filterLanguage');

    const tags = new Set();
    const langs = new Set();
    for (const t of templates) {
      (t.tags || []).forEach((tg) => tags.add(tg));
      (t.languages || []).forEach((ln) => langs.add(ln));
    }

    Array.from(tags)
      .sort()
      .forEach((tag) => {
        const opt = document.createElement('option');
        opt.value = tag;
        opt.textContent = tag.charAt(0).toUpperCase() + tag.slice(1);
        tagSel.appendChild(opt);
      });

    Array.from(langs)
      .sort()
      .forEach((lang) => {
        const opt = document.createElement('option');
        opt.value = lang;
        opt.textContent = lang.toUpperCase();
        langSel.appendChild(opt);
      });
  }

  function getPriceLabel(tier) {
    if (tier === 'basic') return settings.price_basic || '$49';
    if (tier === 'premium') return settings.price_premium || '$149';
    return settings.price_standard || '$89';
  }

  function renderGallery() {
    const grid = document.getElementById('galleryGrid');
    const tagVal = document.getElementById('filterTag').value;
    const langVal = document.getElementById('filterLanguage').value;
    const priceVal = document.getElementById('filterPrice').value;

    const filtered = allTemplates.filter((t) => {
      if (tagVal !== 'all' && !(t.tags || []).includes(tagVal)) return false;
      if (langVal !== 'all' && !(t.languages || []).includes(langVal)) return false;
      if (priceVal !== 'all' && t.price_tier !== priceVal) return false;
      return true;
    });

    grid.textContent = '';

    if (filtered.length === 0) {
      const empty = createEl('div', 'empty-state', 'No templates match your selected filters. Try resetting the filters.');
      empty.style.gridColumn = '1 / -1';
      grid.appendChild(empty);
      return;
    }

    for (const tpl of filtered) {
      const card = createEl('article', 'template-card');

      const thumbWrap = createEl('div', 'template-thumb-wrap');
      const img = document.createElement('img');
      img.className = 'template-thumb';
      img.src = tpl.thumbnail_url || '/assets/thumb-botanical.svg';
      img.alt = `${tpl.name} wedding invitation template preview`;
      img.width = 800;
      img.height = 600;
      img.loading = 'lazy';
      thumbWrap.appendChild(img);

      const body = createEl('div', 'template-body');
      const top = createEl('div', 'template-top');
      const title = createEl('h3', '', tpl.name);
      const badge = createEl('span', 'tier-badge', `${tpl.price_tier} • ${getPriceLabel(tpl.price_tier)}`);
      top.appendChild(title);
      top.appendChild(badge);

      const tagline = createEl('p', 'template-tagline', tpl.tagline || '');

      const chips = createEl('div', 'chip-row');
      (tpl.tags || []).forEach((tag) => {
        chips.appendChild(createEl('span', 'chip', tag));
      });
      (tpl.languages || []).forEach((lang) => {
        chips.appendChild(createEl('span', 'chip chip-lang', lang));
      });

      const actions = createEl('div', 'template-actions');
      const link = createEl('a', 'btn btn-primary btn-sm', 'Live Preview & Try Names');
      link.href = `/template/?slug=${encodeURIComponent(tpl.slug)}`;
      actions.appendChild(link);

      body.appendChild(top);
      body.appendChild(tagline);
      body.appendChild(chips);
      body.appendChild(actions);

      card.appendChild(thumbWrap);
      card.appendChild(body);
      grid.appendChild(card);
    }
  }

  async function loadTemplates() {
    const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
    if (!sb) {
      return window.SITE_HELPERS.SAMPLE_TEMPLATES;
    }
    try {
      const { data, error } = await sb
        .from('templates')
        .select('id, slug, name, tagline, tags, languages, price_tier, demo_url, thumbnail_url, sort_order, active')
        .eq('active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });

      if (error || !Array.isArray(data) || data.length === 0) {
        return window.SITE_HELPERS.SAMPLE_TEMPLATES;
      }
      return data;
    } catch (_) {
      return window.SITE_HELPERS.SAMPLE_TEMPLATES;
    }
  }

  async function init() {
    setupMobileNav();
    const [loadedSettings, loadedTemplates] = await Promise.all([
      window.SITE_HELPERS.loadSettings(),
      loadTemplates()
    ]);

    settings = loadedSettings;
    allTemplates = loadedTemplates;

    applySettings();
    populateFilterOptions(allTemplates);
    renderGallery();

    ['filterTag', 'filterLanguage', 'filterPrice'].forEach((id) => {
      document.getElementById(id).addEventListener('change', renderGallery);
    });

    document.getElementById('resetFilters').addEventListener('click', () => {
      document.getElementById('filterTag').value = 'all';
      document.getElementById('filterLanguage').value = 'all';
      document.getElementById('filterPrice').value = 'all';
      renderGallery();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
