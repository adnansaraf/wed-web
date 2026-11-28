/**
 * Public showcase page controller (/).
 */
(function () {
  const REVIEW_COOLDOWN_KEY = 'atelier_review_last_ts';
  const REVIEW_COOLDOWN_MS = 60 * 1000;
  let allTemplates = [];
  let settings = {};
  let heroCycleTimer = null;
  let heroIndex = 0;
  let heroPaused = false;
  let selectedRating = 5;

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function observeScale(wrap, iframe) {
    if (!wrap || !iframe) return 0;
    const apply = () => {
      const phone = wrap.closest('.iphone-17-pro');
      const w = wrap.clientWidth || (phone ? Math.max(0, phone.clientWidth - 22) : 0);
      if (w > 0) {
        iframe.style.setProperty('--s', String(w / 402));
      }
      return w;
    };
    const initialW = apply();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(apply).catch(() => {});
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(apply).observe(wrap);
    } else {
      window.addEventListener('resize', apply, { passive: true });
    }
    return initialW;
  }

  function buildPreviewUrl(tpl) {
    if (!tpl || !tpl.demo_url || tpl.demo_url.includes('ateliersage.example')) return null;
    try {
      const u = new URL(tpl.demo_url);
      u.searchParams.set('preview', '1');
      return u.toString();
    } catch (_) {
      return null;
    }
  }

  function loadIframeWithFallback(iframe, url, skeletonEl, fallbackWrap, fallbackImg, thumbUrl, tplName = '') {
    fallbackImg.src = thumbUrl || '/assets/thumb-botanical.svg';
    const currentScale = parseFloat(iframe.style.getPropertyValue('--s') || '0');
    if (!url || currentScale <= 0) {
      if (!url) console.warn(`[Nikwebs preview] Missing/placeholder demo_url for "${tplName}":`, url);
      else console.warn(`[Nikwebs preview] Scale is 0 for "${tplName}"`);
      if (skeletonEl) skeletonEl.style.display = 'none';
      fallbackWrap.classList.add('visible');
      iframe.style.opacity = '0';
      return;
    }

    if (skeletonEl) skeletonEl.style.display = 'block';
    fallbackWrap.classList.remove('visible');
    iframe.style.opacity = '0';

    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        console.warn(`[Nikwebs preview] 6s timeout loading "${tplName}":`, url);
        if (skeletonEl) skeletonEl.style.display = 'none';
        fallbackWrap.classList.add('visible');
      }
    }, 6000);

    iframe.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (skeletonEl) skeletonEl.style.display = 'none';
      fallbackWrap.classList.remove('visible');
      iframe.style.opacity = '1';
    };

    iframe.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      console.warn(`[Nikwebs preview] Error loading "${tplName}":`, url);
      if (skeletonEl) skeletonEl.style.display = 'none';
      fallbackWrap.classList.add('visible');
    };

    iframe.src = url;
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

  function setupNavPillAndScroll() {
    const header = document.getElementById('siteHeader');
    const navLinks = Array.from(document.querySelectorAll('#desktopNav a[href^="#"]'));
    const indicator = document.getElementById('navPillIndicator');
    const sections = ['templates', 'pricing', 'reviews', 'faq']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    function moveIndicatorTo(link) {
      if (!indicator || !link) return;
      indicator.style.width = `${link.offsetWidth}px`;
      indicator.style.transform = `translate3d(${link.offsetLeft}px, -50%, 0)`;
      indicator.style.opacity = '1';
    }

    window.addEventListener(
      'scroll',
      () => {
        if (header) header.classList.toggle('scrolled', window.scrollY > 30);
      },
      { passive: true }
    );

    if ('IntersectionObserver' in window && sections.length) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const id = entry.target.id;
              navLinks.forEach((a) => {
                const match = a.getAttribute('href') === `#${id}`;
                a.classList.toggle('active', match);
                if (match) moveIndicatorTo(a);
              });
            }
          });
        },
        { rootMargin: '-35% 0px -55% 0px' }
      );
      sections.forEach((sec) => io.observe(sec));
    }

    window.addEventListener('resize', () => {
      const active = navLinks.find((a) => a.classList.contains('active'));
      if (active) moveIndicatorTo(active);
    }, { passive: true });
  }

  function setupHeroPreview(templates) {
    if (!templates.length) return;
    const stage = document.getElementById('heroPhonesStage');
    const wrap = document.getElementById('heroPrimaryWrap');
    const iframe = document.getElementById('heroPrimaryIframe');
    const skeleton = document.getElementById('heroSkeleton');
    const fallbackWrap = document.getElementById('heroFallback');
    const fallbackImg = document.getElementById('heroFallbackImg');
    const cycleNameEl = document.getElementById('heroCycleName');
    const dotsEl = document.getElementById('heroCycleDots');

    observeScale(wrap, iframe);

    function renderSlide(i) {
      heroIndex = i;
      const tpl = templates[i];
      dotsEl.querySelectorAll('.hero-phone-dot').forEach((d, di) => {
        d.classList.toggle('active', di === i);
        d.setAttribute('aria-selected', String(di === i));
      });
      const url = buildPreviewUrl(tpl);
      if (cycleNameEl) cycleNameEl.textContent = tpl.name;
      fallbackImg.alt = `${tpl.name} preview`;
      loadIframeWithFallback(iframe, url, skeleton, fallbackWrap, fallbackImg, tpl.thumbnail_url, tpl.name);
    }

    dotsEl.textContent = '';
    templates.forEach((t, i) => {
      const dot = createEl('button', `hero-phone-dot${i === 0 ? ' active' : ''}`);
      dot.type = 'button';
      dot.setAttribute('role', 'tab');
      dot.setAttribute('aria-label', `Preview ${t.name}`);
      dot.setAttribute('aria-selected', String(i === 0));
      dot.addEventListener('click', () => renderSlide(i));
      dotsEl.appendChild(dot);
    });

    renderSlide(0);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (templates.length > 1 && !reducedMotion) {
      stage.addEventListener('mouseenter', () => { heroPaused = true; });
      stage.addEventListener('mouseleave', () => { heroPaused = false; });
      document.addEventListener('visibilitychange', () => {
        heroPaused = document.hidden;
      });
      clearInterval(heroCycleTimer);
      heroCycleTimer = setInterval(() => {
        if (!heroPaused && !document.hidden) {
          renderSlide((heroIndex + 1) % templates.length);
        }
      }, 6000);
    }
  }

  function renderPricing() {
    const H = window.SITE_HELPERS;
    const grid = document.getElementById('pricingGrid');
    grid.textContent = '';

    const popularTier = (settings.popular_tier || 'standard').toLowerCase();
    const tiers = [
      { id: 'basic', title: 'Basic', cta: 'Choose Basic' },
      { id: 'standard', title: 'Standard', cta: 'Choose Standard' },
      { id: 'premium', title: 'Premium', cta: 'Choose Premium' }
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
      H.getTierFeatures(tier.id, settings).slice(0, 4).forEach((feat) => {
        ul.appendChild(createEl('li', '', feat));
      });
      card.appendChild(ul);

      const btn = createEl('a', `btn ${isPopular ? 'btn-primary' : 'btn-secondary'}`, tier.cta);
      btn.href = '#templates';
      card.appendChild(btn);

      grid.appendChild(card);
    });

    const addonNote = document.getElementById('pricingAddonNote');
    if (addonNote) {
      const enabled = String(settings.addon_preview_enabled ?? 'true') !== 'false';
      if (enabled) {
        const addonPrice = H.parseRupees(settings.price_addon_preview, 199);
        addonNote.textContent = `Optional extras: custom link preview image from ${H.formatINR(addonPrice, 199)}`;
        addonNote.style.display = 'block';
      } else {
        addonNote.style.display = 'none';
      }
    }
  }

  function applySettings() {
    const H = window.SITE_HELPERS;
    H.applyBrandName(settings);
    const brand = settings.brand_name || 'Nikwebs';
    document.title = `${brand} — Wedding Invitations, Beautifully Online`;
    document.getElementById('heroTitle').textContent = settings.hero_title;
    document.getElementById('heroSubtitle').textContent = settings.hero_subtitle;
    document.getElementById('footerYear').textContent = String(new Date().getFullYear());
    const verEl = document.getElementById('buildVersion');
    if (verEl && window.SITE_CONFIG && window.SITE_CONFIG.BUILD_VERSION) {
      verEl.textContent = window.SITE_CONFIG.BUILD_VERSION;
    }

    renderPricing();

    const waUrl = H.formatWhatsAppUrl(
      settings.whatsapp_number,
      'Hi! I would like to inquire about a custom wedding invitation website.'
    );
    document.getElementById('navWhatsapp').href = waUrl;
    document.getElementById('footerWhatsapp').href = waUrl;
    document.getElementById('footerInstagram').href = H.formatInstagramUrl(settings.instagram_handle);

    const faqList = document.getElementById('faqList');
    faqList.textContent = '';
    const faqs = H.parseFaq(settings.faq_items || settings.faq_json).slice(0, 10);

    faqs.forEach((item, idx) => {
      const isOpen = idx === 0;
      const wrap = createEl('div', `faq-item glass${isOpen ? ' open' : ''}`);
      const panelId = `faq-panel-${idx}`;

      const btn = createEl('button', 'faq-trigger');
      btn.type = 'button';
      btn.setAttribute('aria-expanded', String(isOpen));
      btn.setAttribute('aria-controls', panelId);

      const qSpan = createEl('span', '', item.q);
      const icon = createEl('span', 'faq-icon', isOpen ? '−' : '+');
      icon.setAttribute('aria-hidden', 'true');
      btn.append(qSpan, icon);

      const panel = createEl('div', 'faq-panel');
      panel.id = panelId;
      panel.setAttribute('role', 'region');
      const inner = createEl('div', 'faq-panel-inner');
      const ans = createEl('div', 'faq-answer', item.a);
      inner.appendChild(ans);
      panel.appendChild(inner);

      btn.addEventListener('click', () => {
        const currentlyOpen = wrap.classList.contains('open');
        faqList.querySelectorAll('.faq-item').forEach((other) => {
          other.classList.remove('open');
          const ob = other.querySelector('.faq-trigger');
          const oi = other.querySelector('.faq-icon');
          if (ob) ob.setAttribute('aria-expanded', 'false');
          if (oi) oi.textContent = '+';
        });
        if (!currentlyOpen) {
          wrap.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
          icon.textContent = '−';
        }
      });

      wrap.append(btn, panel);
      faqList.appendChild(wrap);
    });
  }

  function populateReviewTemplates(templates) {
    const revSel = document.getElementById('revTemplate');
    if (!revSel) return;
    templates.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.slug;
      opt.textContent = t.name;
      revSel.appendChild(opt);
    });
  }

  function renderGallery() {
    const H = window.SITE_HELPERS;
    const grid = document.getElementById('galleryGrid');
    const query = (document.getElementById('filterSearch').value || '').trim().toLowerCase();

    const filtered = allTemplates.filter((t) => {
      if (query) {
        const hay = `${t.name} ${t.tagline || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    grid.textContent = '';

    if (filtered.length === 0) {
      const empty = createEl('div', 'empty-state glass col-span-12', 'No templates match your search.');
      grid.appendChild(empty);
      return;
    }

    const lazyTargets = [];

    for (const tpl of filtered) {
      const card = createEl('article', 'template-card glass col-span-4');
      const thumbWrap = createEl('div', 'template-thumb-wrap');

      if (tpl.thumbnail_url) {
        const img = document.createElement('img');
        img.className = 'template-thumb';
        img.src = tpl.thumbnail_url;
        img.alt = `${tpl.name} wedding invitation template preview`;
        img.width = 800;
        img.height = 1000;
        img.loading = 'lazy';
        thumbWrap.appendChild(img);
      } else {
        const previewUrl = buildPreviewUrl(tpl);
        const scaledWrap = createEl('div', 'scaled-iframe-wrap');
        const skeleton = createEl('div', 'skeleton-shimmer');
        const fallbackWrap = createEl('div', 'preview-fallback');
        const fallbackImg = document.createElement('img');
        fallbackImg.alt = `${tpl.name} preview`;
        fallbackWrap.appendChild(fallbackImg);

        const iframe = document.createElement('iframe');
        iframe.className = 'scaled-iframe';
        iframe.title = `${tpl.name} live preview`;
        iframe.tabIndex = -1;

        scaledWrap.append(skeleton, fallbackWrap, iframe);
        thumbWrap.appendChild(scaledWrap);
        observeScale(scaledWrap, iframe);

        lazyTargets.push({ el: scaledWrap, iframe, url: previewUrl, skeleton, fallbackWrap, fallbackImg, thumbUrl: tpl.thumbnail_url, name: tpl.name });
      }

      const body = createEl('div', 'template-body');
      const title = createEl('h3', '', tpl.name);
      title.style.marginBottom = '0';

      const footerRow = createEl('div', 'template-footer-row');
      const amount = H.getTemplateAmount(tpl, settings);
      const priceEl = createEl('span', 'template-price', `From ${H.formatINR(amount)}`);
      const link = createEl('a', 'btn btn-primary btn-sm', 'Preview');
      link.href = `/template/?slug=${encodeURIComponent(tpl.slug)}`;
      footerRow.append(priceEl, link);

      body.append(title, footerRow);
      card.append(thumbWrap, body);
      grid.appendChild(card);
    }

    if (lazyTargets.length) {
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                const target = lazyTargets.find((t) => t.el === entry.target);
                if (target) {
                  loadIframeWithFallback(
                    target.iframe,
                    target.url,
                    target.skeleton,
                    target.fallbackWrap,
                    target.fallbackImg,
                    target.thumbUrl,
                    target.name
                  );
                }
                io.unobserve(entry.target);
              }
            });
          },
          { rootMargin: '300px' }
        );
        lazyTargets.forEach((t) => io.observe(t.el));
      } else {
        lazyTargets.forEach((t) =>
          loadIframeWithFallback(t.iframe, t.url, t.skeleton, t.fallbackWrap, t.fallbackImg, t.thumbUrl, t.name)
        );
      }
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
      name: settings.brand_name || 'Nikwebs',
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

      card.append(stars, comment, meta);
      grid.appendChild(card);
    });

    const addonNote = document.getElementById('pricingAddonNote');
    if (addonNote) {
      const enabled = String(settings.addon_preview_enabled ?? 'true') !== 'false';
      if (enabled) {
        const addonPrice = H.parseRupees(settings.price_addon_preview, 199);
        addonNote.textContent = `Optional extras: custom link preview image from ${H.formatINR(addonPrice, 199)}`;
        addonNote.style.display = 'block';
      } else {
        addonNote.style.display = 'none';
      }
    }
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
        .select('*')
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
    window.SITE_HELPERS.initLiquidGlass();
    setupMobileNav();
    setupNavPillAndScroll();
    window.SITE_HELPERS.initScrollReveal();

    const [loadedSettings, loadedTemplates] = await Promise.all([
      window.SITE_HELPERS.loadSettings(),
      loadTemplates()
    ]);

    settings = loadedSettings;
    allTemplates = loadedTemplates;

    applySettings();
    setupHeroPreview(allTemplates);
    populateReviewTemplates(allTemplates);
    renderGallery();
    setupReviewModal();
    await loadAndRenderReviews();

    document.getElementById('filterSearch').addEventListener('input', renderGallery);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
