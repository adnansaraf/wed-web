/**
 * Public showcase page controller (/).
 */
(function () {
  const REVIEW_COOLDOWN_KEY = 'atelier_review_last_ts';
  const REVIEW_COOLDOWN_MS = 60 * 1000;
  let allTemplates = [];
  let settings = {};
  let heroCycleTimer = null;
  let selectedRating = 5;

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

  function setupHeroCycle(templates) {
    if (!templates.length) return;
    let idx = 0;
    const thumb = document.getElementById('heroCycleThumb');
    const nameEl = document.getElementById('heroCycleName');
    const tagEl = document.getElementById('heroCycleTagline');
    const tierEl = document.getElementById('heroCycleTier');
    const linkEl = document.getElementById('heroCycleLink');
    const dotsEl = document.getElementById('heroCycleDots');

    function renderSlide(i) {
      const tpl = templates[i];
      thumb.src = tpl.thumbnail_url || '/assets/thumb-botanical.svg';
      thumb.alt = `${tpl.name} invitation preview`;
      nameEl.textContent = tpl.name;
      tagEl.textContent = tpl.tagline || '';
      tierEl.textContent = `${tpl.price_tier} • From ${window.SITE_HELPERS.formatINR(
        window.SITE_HELPERS.getTemplateAmount(tpl, settings)
      )}`;
      linkEl.href = `/template/?slug=${encodeURIComponent(tpl.slug)}`;
      dotsEl.querySelectorAll('.hero-phone-dot').forEach((d, di) => {
        d.classList.toggle('active', di === i);
      });
    }

    dotsEl.textContent = '';
    templates.forEach((_, i) => {
      const dot = createEl('span', `hero-phone-dot${i === 0 ? ' active' : ''}`);
      dotsEl.appendChild(dot);
    });

    renderSlide(0);
    clearInterval(heroCycleTimer);
    if (templates.length > 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      heroCycleTimer = setInterval(() => {
        idx = (idx + 1) % templates.length;
        renderSlide(idx);
      }, 4000);
    }
  }

  function renderPricing() {
    const H = window.SITE_HELPERS;
    const grid = document.getElementById('pricingGrid');
    grid.textContent = '';

    const popularTier = (settings.popular_tier || 'standard').toLowerCase();
    const tiers = [
      { id: 'basic', title: 'Basic', cta: 'Choose Basic Design' },
      { id: 'standard', title: 'Standard', cta: 'Choose Standard Design' },
      { id: 'premium', title: 'Premium', cta: 'Choose Premium Design' }
    ];

    tiers.forEach((tier) => {
      const isPopular = tier.id === popularTier;
      const card = createEl('article', `pricing-card glass col-span-4${isPopular ? ' popular' : ''}`);
      if (isPopular) {
        card.appendChild(createEl('span', 'popular-ribbon', 'Most popular'));
      }

      card.appendChild(createEl('h3', '', tier.title));
      const amount = H.getTierAmount(tier.id, settings);
      card.appendChild(createEl('div', 'price-amount', H.formatINR(amount)));

      const ul = createEl('ul', 'pricing-list');
      H.getTierFeatures(tier.id, settings).forEach((feat) => {
        ul.appendChild(createEl('li', '', feat));
      });
      card.appendChild(ul);

      const btn = createEl('a', `btn ${isPopular ? 'btn-primary' : 'btn-secondary'}`, tier.cta);
      btn.href = '#templates';
      card.appendChild(btn);

      grid.appendChild(card);
    });
  }

  function applySettings() {
    const H = window.SITE_HELPERS;
    document.getElementById('heroTitle').textContent = settings.hero_title;
    document.getElementById('heroSubtitle').textContent = settings.hero_subtitle;

    renderPricing();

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
      const details = createEl('details', 'faq-item glass');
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
    const revSel = document.getElementById('revTemplate');

    const tags = new Set();
    const langs = new Set();
    for (const t of templates) {
      (t.tags || []).forEach((tg) => tags.add(tg));
      (t.languages || []).forEach((ln) => langs.add(ln));
      if (revSel) {
        const opt = document.createElement('option');
        opt.value = t.slug;
        opt.textContent = t.name;
        revSel.appendChild(opt);
      }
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

  function renderGallery() {
    const H = window.SITE_HELPERS;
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
      const empty = createEl(
        'div',
        'empty-state glass col-span-12',
        'No templates match your selected filters. Try resetting the filters.'
      );
      grid.appendChild(empty);
      return;
    }

    for (const tpl of filtered) {
      const card = createEl('article', 'template-card glass col-span-4');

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
      const amount = H.getTemplateAmount(tpl, settings);
      const priceEl = createEl('span', 'template-price', `From ${H.formatINR(amount)}`);
      top.appendChild(title);
      top.appendChild(priceEl);

      const tagline = createEl('p', 'template-tagline', tpl.tagline || '');

      const chips = createEl('div', 'chip-row');
      (tpl.tags || []).forEach((tag) => {
        chips.appendChild(createEl('span', 'chip', tag));
      });
      (tpl.languages || []).forEach((lang) => {
        chips.appendChild(createEl('span', 'chip chip-lang', lang));
      });

      const actions = createEl('div', 'template-actions');
      const link = createEl('a', 'btn btn-primary btn-sm', 'Preview');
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

  function formatRelativeDate(iso) {
    const diffDays = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 30) return `${diffDays} days ago`;
    const months = Math.floor(diffDays / 30);
    return months === 1 ? '1 month ago' : `${months} months ago`;
  }

  function renderStarsText(n) {
    const clamped = Math.max(1, Math.min(5, Math.round(n)));
    return '★'.repeat(clamped) + '☆'.repeat(5 - clamped);
  }

  function injectAggregateRatingJsonLd(avg, count) {
    const existing = document.getElementById('aggregateRatingJsonLd');
    if (existing) existing.remove();
    if (!count || count < 1) return;

    const script = document.createElement('script');
    script.id = 'aggregateRatingJsonLd';
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: 'Atelier Sage',
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: avg.toFixed(1),
        reviewCount: count,
        bestRating: '5',
        worstRating: '1'
      }
    });
    document.head.appendChild(script);
  }

  async function loadAndRenderReviews() {
    const avgNumEl = document.getElementById('reviewsAvgNum');
    const avgStarsEl = document.getElementById('reviewsAvgStars');
    const countEl = document.getElementById('reviewsCountText');
    const grid = document.getElementById('reviewsGrid');

    const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
    let reviews = [];
    if (sb) {
      try {
        const { data } = await sb
          .from('reviews')
          .select('id, name, rating, comment, template_slug, created_at')
          .eq('visible', true)
          .order('created_at', { ascending: false });
        if (Array.isArray(data)) reviews = data;
      } catch (_) {
        reviews = [];
      }
    }

    grid.textContent = '';

    if (reviews.length === 0) {
      avgNumEl.textContent = '—';
      avgStarsEl.textContent = '☆☆☆☆☆';
      countEl.textContent = 'Be the first to review';
      const empty = createEl('div', 'empty-state glass col-span-12', 'Be the first to review your experience.');
      grid.appendChild(empty);
      injectAggregateRatingJsonLd(0, 0);
      return;
    }

    const total = reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0);
    const avg = total / reviews.length;
    avgNumEl.textContent = avg.toFixed(1);
    avgStarsEl.textContent = renderStarsText(avg);
    countEl.textContent = `from ${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'}`;
    injectAggregateRatingJsonLd(avg, reviews.length);

    const tplMap = new Map(allTemplates.map((t) => [t.slug, t.name]));

    reviews.forEach((rev) => {
      const card = createEl('article', 'review-card glass col-span-4');
      const stars = createEl('div', 'stars-row', renderStarsText(rev.rating));
      stars.setAttribute('aria-label', `${rev.rating} out of 5 stars`);

      const comment = createEl('p', '', rev.comment);
      comment.style.margin = '0';

      const meta = createEl('div', 'review-meta');
      const author = createEl('strong', '', rev.name);
      author.style.color = 'var(--ink)';
      const dateSpan = createEl('span', '', formatRelativeDate(rev.created_at));
      meta.append(author, dateSpan);

      card.append(stars, comment);
      if (rev.template_slug && tplMap.has(rev.template_slug)) {
        const chipRow = createEl('div', 'chip-row');
        chipRow.appendChild(createEl('span', 'chip', tplMap.get(rev.template_slug)));
        card.appendChild(chipRow);
      }
      card.appendChild(meta);
      grid.appendChild(card);
    });
  }

  function setupReviewModal() {
    const modal = document.getElementById('reviewModal');
    const openBtn = document.getElementById('openReviewModalBtn');
    const closeBtn = document.getElementById('closeReviewModalBtn');
    const picker = document.getElementById('starPicker');
    const stars = Array.from(picker.querySelectorAll('.star-btn'));
    const commentEl = document.getElementById('revComment');
    const counterEl = document.getElementById('revCounter');
    const statusEl = document.getElementById('revStatus');
    const form = document.getElementById('reviewForm');

    function paintStars(val, previewVal = 0) {
      const effective = previewVal || val;
      stars.forEach((btn) => {
        const v = Number(btn.dataset.val);
        btn.classList.toggle('active', v <= val);
        btn.classList.toggle('preview', previewVal > 0 && v <= previewVal);
        btn.setAttribute('aria-checked', String(v === val));
      });
    }

    stars.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedRating = Number(btn.dataset.val);
        paintStars(selectedRating);
      });
      btn.addEventListener('mouseenter', () => paintStars(selectedRating, Number(btn.dataset.val)));
      btn.addEventListener('mouseleave', () => paintStars(selectedRating, 0));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          selectedRating = Math.min(5, selectedRating + 1);
          paintStars(selectedRating);
          stars[selectedRating - 1].focus();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          selectedRating = Math.max(1, selectedRating - 1);
          paintStars(selectedRating);
          stars[selectedRating - 1].focus();
        }
      });
    });

    commentEl.addEventListener('input', () => {
      counterEl.textContent = `${commentEl.value.length} / 400`;
    });

    openBtn.addEventListener('click', () => {
      statusEl.textContent = '';
      statusEl.className = 'status-msg';
      modal.classList.add('open');
    });

    closeBtn.addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('open');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (document.getElementById('revWebsite').value.trim() !== '') {
        modal.classList.remove('open');
        return;
      }

      const lastTs = Number(localStorage.getItem(REVIEW_COOLDOWN_KEY) || '0');
      if (Date.now() - lastTs < REVIEW_COOLDOWN_MS) {
        statusEl.className = 'status-msg error';
        statusEl.textContent = 'Please wait 60 seconds before submitting another review.';
        return;
      }

      const H = window.SITE_HELPERS;
      const name = H.sanitizeText(document.getElementById('revName').value, 60);
      const comment = H.sanitizeText(commentEl.value, 400);
      const tplSlug = document.getElementById('revTemplate').value || null;

      if (name.length < 1 || comment.length < 5) {
        statusEl.className = 'status-msg error';
        statusEl.textContent = 'Please enter your name and a review of at least 5 characters.';
        return;
      }

      const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
      if (!sb) {
        statusEl.className = 'status-msg error';
        statusEl.textContent = 'Reviews require a live Supabase connection.';
        return;
      }

      const submitBtn = document.getElementById('revSubmitBtn');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';

      try {
        const { error } = await sb.from('reviews').insert({
          name,
          rating: selectedRating,
          comment,
          template_slug: tplSlug,
          visible: false
        });
        if (error) throw new Error(error.message);

        localStorage.setItem(REVIEW_COOLDOWN_KEY, String(Date.now()));
        form.reset();
        counterEl.textContent = '0 / 400';
        selectedRating = 5;
        paintStars(5);
        statusEl.className = 'status-msg success';
        statusEl.textContent = 'Thank you! Your review will appear after approval.';
      } catch (err) {
        statusEl.className = 'status-msg error';
        statusEl.textContent = err.message || 'Could not submit review.';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Review';
      }
    });
  }

  async function loadTemplates() {
    const sb = window.APP_SUPABASE && window.APP_SUPABASE.client;
    if (!sb) {
      return window.SITE_HELPERS.SAMPLE_TEMPLATES;
    }
    try {
      const { data, error } = await sb
        .from('templates')
        .select('id, slug, name, tagline, tags, languages, price_tier, price_inr, demo_url, thumbnail_url, sort_order, active')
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
    window.SITE_HELPERS.initScrollReveal();

    const [loadedSettings, loadedTemplates] = await Promise.all([
      window.SITE_HELPERS.loadSettings(),
      loadTemplates()
    ]);

    settings = loadedSettings;
    allTemplates = loadedTemplates;

    applySettings();
    setupHeroCycle(allTemplates);
    populateFilterOptions(allTemplates);
    renderGallery();
    setupReviewModal();
    await loadAndRenderReviews();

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
