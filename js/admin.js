/**
 * Admin Dashboard Controller (/admin/)
 */
(function () {
  const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;
  let inactivityTimer = null;
  let templatesCache = [];
  let reviewsCache = [];
  let currentSettings = {};
  let draggedRowId = null;
  let slugManuallyEdited = false;

  function sb() {
    return window.APP_SUPABASE && window.APP_SUPABASE.client;
  }

  function showAlert(msg, type = 'info') {
    const el = document.getElementById('adminAlert');
    el.className = `alert alert-${type}`;
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 6000);
  }

  function resetInactivityTimer() {
    clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(async () => {
      if (sb()) {
        await sb().auth.signOut();
      }
      window.location.reload();
    }, INACTIVITY_LIMIT_MS);
  }

  function setupInactivityMonitor() {
    ['click', 'keydown', 'mousemove', 'scroll'].forEach((evt) => {
      document.addEventListener(evt, resetInactivityTimer, { passive: true });
    });
    resetInactivityTimer();
  }

  async function verifyAdmin() {
    const client = sb();
    if (!client) {
      return { ok: false, reason: 'Supabase is not configured in config/site.config.js.' };
    }
    const { data: sessionData } = await client.auth.getSession();
    const session = sessionData && sessionData.session;
    if (!session) {
      return { ok: false, reason: null };
    }
    const { data: isAdmin, error } = await client.rpc('is_admin');
    if (error || !isAdmin) {
      await client.auth.signOut();
      return { ok: false, reason: 'Access denied. Your account is not in the public.admins table.' };
    }
    return { ok: true, user: session.user };
  }

  function toSlug(val) {
    return String(val || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-+/, '');
  }

  function validateSlug(slug) {
    if (!slug || slug.length < 3 || slug.length > 40) {
      return 'Slug must be between 3 and 40 characters.';
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
      return 'Slug may only contain lowercase letters, numbers, and hyphens.';
    }
    if (slug.startsWith('-') || slug.endsWith('-')) {
      return 'Slug cannot start or end with a hyphen.';
    }
    return '';
  }

  async function loadTemplates() {
    const tbody = document.getElementById('templatesTbody');
    tbody.textContent = '';
    const trLoad = document.createElement('tr');
    const tdLoad = document.createElement('td');
    tdLoad.colSpan = 7;
    tdLoad.textContent = 'Loading templates...';
    trLoad.appendChild(tdLoad);
    tbody.appendChild(trLoad);

    const { data, error } = await sb()
      .from('templates')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      showAlert(`Failed to load templates: ${error.message}`, 'error');
      return;
    }

    templatesCache = data || [];
    renderTemplatesTable();
  }

  function renderTemplatesTable() {
    const H = window.SITE_HELPERS;
    const tbody = document.getElementById('templatesTbody');
    tbody.textContent = '';

    if (templatesCache.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.textContent = 'No templates yet. Click "+ Add Template" to create one.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    templatesCache.forEach((tpl, idx) => {
      const tr = document.createElement('tr');
      tr.draggable = true;
      tr.dataset.id = tpl.id;

      tr.addEventListener('dragstart', () => {
        draggedRowId = tpl.id;
        tr.classList.add('dragging');
      });
      tr.addEventListener('dragend', () => {
        tr.classList.remove('dragging');
        draggedRowId = null;
      });
      tr.addEventListener('dragover', (e) => e.preventDefault());
      tr.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!draggedRowId || draggedRowId === tpl.id) return;
        const fromIdx = templatesCache.findIndex((x) => x.id === draggedRowId);
        const toIdx = templatesCache.findIndex((x) => x.id === tpl.id);
        if (fromIdx < 0 || toIdx < 0) return;
        const [moved] = templatesCache.splice(fromIdx, 1);
        templatesCache.splice(toIdx, 0, moved);
        templatesCache.forEach((item, i) => {
          item.sort_order = i + 1;
        });
        document.getElementById('saveOrderBtn').style.display = 'inline-flex';
        renderTemplatesTable();
      });

      const tdOrder = document.createElement('td');
      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.textContent = '⋮⋮';
      tdOrder.appendChild(handle);
      tdOrder.appendChild(document.createTextNode(` ${tpl.sort_order ?? idx + 1}`));

      const tdThumb = document.createElement('td');
      const img = document.createElement('img');
      img.className = 'thumb-mini';
      img.src = tpl.thumbnail_url || '/assets/thumb-botanical.svg';
      img.alt = tpl.name;
      tdThumb.appendChild(img);

      const tdName = document.createElement('td');
      const strong = document.createElement('strong');
      strong.textContent = tpl.name;
      const br = document.createElement('br');
      const slugSpan = document.createElement('span');
      slugSpan.style.fontSize = '0.8rem';
      slugSpan.style.color = 'var(--muted)';
      slugSpan.textContent = tpl.slug;
      tdName.append(strong, br, slugSpan);

      const tdTier = document.createElement('td');
      const tierBadge = document.createElement('span');
      tierBadge.className = 'tier-badge';
      const amount = H.getTemplateAmount(tpl, currentSettings);
      tierBadge.textContent = `${tpl.price_tier} • ${H.formatINR(amount)}`;
      tdTier.appendChild(tierBadge);

      const tdLang = document.createElement('td');
      tdLang.textContent = (tpl.languages || []).join(', ').toUpperCase();

      const tdStatus = document.createElement('td');
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `toggle-pill ${tpl.active ? 'on' : 'off'}`;
      toggleBtn.textContent = tpl.active ? 'Active' : 'Inactive';
      toggleBtn.addEventListener('click', () => toggleTemplateActive(tpl));
      tdStatus.appendChild(toggleBtn);

      const tdActions = document.createElement('td');
      const actWrap = document.createElement('div');
      actWrap.className = 'row-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => openTemplateModal(tpl));

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'btn btn-secondary btn-sm';
      dupBtn.textContent = 'Duplicate';
      dupBtn.addEventListener('click', () => duplicateTemplate(tpl));

      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'btn btn-secondary btn-sm';
      testBtn.textContent = 'Test Demo';
      testBtn.addEventListener('click', () => openSampleDemo(tpl.demo_url));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => deleteTemplate(tpl));

      actWrap.append(editBtn, dupBtn, testBtn, delBtn);
      tdActions.appendChild(actWrap);

      tr.append(tdOrder, tdThumb, tdName, tdTier, tdLang, tdStatus, tdActions);
      tbody.appendChild(tr);
    });
  }

  async function openSampleDemo(demoUrl, statusEl = null) {
    if (!demoUrl || !demoUrl.startsWith('https://')) {
      const msg = 'Please enter a valid https:// demo URL first.';
      if (statusEl) statusEl.textContent = msg;
      else showAlert(msg, 'error');
      return;
    }

    if (statusEl) {
      statusEl.textContent = 'Checking demo URL...';
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      await fetch(demoUrl, { mode: 'no-cors', signal: controller.signal });
      clearTimeout(timer);
      if (statusEl) statusEl.textContent = '';
    } catch (_) {
      const warn = 'Warning: Demo URL did not respond (it may be offline or mistyped).';
      if (statusEl) statusEl.textContent = warn;
      else showAlert(warn, 'error');
    }

    const url = new URL(demoUrl);
    url.searchParams.set('preview', '1');
    url.searchParams.set('groom', 'Imran');
    url.searchParams.set('bride', 'Aysha');
    url.searchParams.set('date', 'December 18, 2026');
    url.searchParams.set('time', '6:30 PM');
    url.searchParams.set('venue', 'Taj West End, Bengaluru');
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
  }

  async function toggleTemplateActive(tpl) {
    const { error } = await sb()
      .from('templates')
      .update({ active: !tpl.active, updated_at: new Date().toISOString() })
      .eq('id', tpl.id);

    if (error) {
      showAlert(`Could not update status: ${error.message}`, 'error');
      return;
    }
    showAlert(`Template "${tpl.name}" is now ${!tpl.active ? 'active' : 'inactive'}.`, 'success');
    await loadTemplates();
  }

  function generateCopySlug(baseSlug) {
    const existing = new Set(templatesCache.map((t) => t.slug));
    const cleanBase = baseSlug.replace(/-+$/, '').slice(0, 33);
    let candidate = `${cleanBase}-copy`;
    let n = 2;
    while (existing.has(candidate)) {
      const suffix = `-${n}`;
      candidate = `${cleanBase.slice(0, 35 - suffix.length)}-copy${suffix}`;
      n += 1;
    }
    return candidate;
  }

  async function duplicateTemplate(tpl) {
    const copySlug = generateCopySlug(tpl.slug);
    const { error } = await sb().from('templates').insert({
      slug: copySlug,
      name: `${tpl.name} (copy)`,
      tagline: tpl.tagline,
      tags: tpl.tags,
      languages: tpl.languages,
      price_tier: tpl.price_tier,
      price_inr: tpl.price_inr ?? null,
      demo_url: tpl.demo_url,
      thumbnail_url: tpl.thumbnail_url,
      sort_order: (tpl.sort_order || 0) + 1,
      active: false
    });
    if (error) {
      showAlert(`Duplicate failed: ${error.message}`, 'error');
      return;
    }
    showAlert(`Duplicated "${tpl.name}" as "${tpl.name} (copy)" (inactive).`, 'success');
    await loadTemplates();
  }

  async function deleteTemplate(tpl) {
    if (!window.confirm(`Delete template "${tpl.name}" (${tpl.slug})? This cannot be undone.`)) {
      return;
    }
    const { error } = await sb().from('templates').delete().eq('id', tpl.id);
    if (error) {
      showAlert(`Delete failed: ${error.message}`, 'error');
      return;
    }
    showAlert(`Deleted "${tpl.name}".`, 'success');
    await loadTemplates();
  }

  function openTemplateModal(tpl = null) {
    slugManuallyEdited = Boolean(tpl);
    document.getElementById('modalTitle').textContent = tpl ? 'Edit Template' : 'Add Template';
    document.getElementById('tplId').value = tpl ? tpl.id : '';
    document.getElementById('tplFormName').value = tpl ? tpl.name : '';
    document.getElementById('tplFormSlug').value = tpl ? tpl.slug : '';
    document.getElementById('slugError').textContent = '';
    document.getElementById('demoUrlStatus').textContent = '';
    document.getElementById('tplFormTagline').value = tpl ? tpl.tagline || '' : '';
    document.getElementById('tplFormTags').value = tpl ? (tpl.tags || []).join(', ') : '';
    document.getElementById('tplFormLangs').value = tpl ? (tpl.languages || ['en']).join(', ') : 'en';
    document.getElementById('tplFormTier').value = tpl ? tpl.price_tier : 'standard';
    document.getElementById('tplFormPriceOverride').value =
      tpl && tpl.price_inr !== null && tpl.price_inr !== undefined ? tpl.price_inr : '';
    document.getElementById('tplFormSort').value = tpl ? tpl.sort_order : templatesCache.length + 1;
    document.getElementById('tplFormDemoUrl').value = tpl ? tpl.demo_url : '';
    document.getElementById('tplFormThumbUrl').value = tpl ? tpl.thumbnail_url || '' : '';
    document.getElementById('tplFormThumbFile').value = '';
    document.getElementById('tplFormTemplateId').value = tpl ? tpl.template_id || '' : '';
    document.getElementById('tplFormSchemaVer').value = tpl && tpl.schema_version ? tpl.schema_version : 1;
    document.getElementById('tplFormPackFile').value = '';
    document.getElementById('tplPackCurrent').textContent = tpl && tpl.pack_path ? `Current pack: ${tpl.pack_path}` : '';
    document.getElementById('tplFormActive').checked = tpl ? Boolean(tpl.active) : true;
    document.getElementById('templateModal').classList.add('open');
  }

  function closeTemplateModal() {
    document.getElementById('templateModal').classList.remove('open');
  }

  async function uploadThumbnailIfSelected(slug) {
    const fileInput = document.getElementById('tplFormThumbFile');
    const file = fileInput.files && fileInput.files[0];
    if (!file) return null;

    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const filePath = `${slug}-${Date.now()}.${ext}`;
    const { error } = await sb().storage.from('thumbnails').upload(filePath, file, {
      cacheControl: '3600',
      upsert: true
    });
    if (error) {
      throw new Error(`Thumbnail upload failed: ${error.message}`);
    }
    const { data } = sb().storage.from('thumbnails').getPublicUrl(filePath);
    return data.publicUrl;
  }

  async function uploadPackIfSelected(slug) {
    const fileInput = document.getElementById('tplFormPackFile');
    const file = fileInput.files && fileInput.files[0];
    if (!file) return null;
    const filePath = `${slug}-pack.zip`;
    const { error } = await sb().storage.from('template-packs').upload(filePath, file, {
      cacheControl: '3600',
      upsert: true
    });
    if (error) {
      throw new Error(`Template pack upload failed: ${error.message}`);
    }
    return filePath;
  }

  function parseCsv(val) {
    return val
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }

  async function handleTemplateSubmit(e) {
    e.preventDefault();
    const slugEl = document.getElementById('tplFormSlug');
    const slugErrorEl = document.getElementById('slugError');
    const rawSlug = slugEl.value.trim().toLowerCase();
    const slugErr = validateSlug(rawSlug);
    if (slugErr) {
      slugErrorEl.textContent = slugErr;
      slugEl.focus();
      return;
    }
    slugErrorEl.textContent = '';

    const demoUrl = document.getElementById('tplFormDemoUrl').value.trim();
    if (!demoUrl.startsWith('https://')) {
      document.getElementById('demoUrlStatus').textContent = 'Demo URL must start with https://';
      return;
    }

    const saveBtn = document.getElementById('saveTemplateBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const id = document.getElementById('tplId').value.trim();
      let thumbUrl = document.getElementById('tplFormThumbUrl').value.trim() || null;

      const uploadedUrl = await uploadThumbnailIfSelected(rawSlug);
      if (uploadedUrl) {
        thumbUrl = uploadedUrl;
      }
      const uploadedPack = await uploadPackIfSelected(rawSlug);
      const existingTpl = id ? templatesCache.find((t) => t.id === id) : null;

      const overrideRaw = document.getElementById('tplFormPriceOverride').value.trim();
      const priceInr = overrideRaw === '' ? null : parseInt(overrideRaw, 10);

      const payload = {
        slug: rawSlug,
        name: document.getElementById('tplFormName').value.trim(),
        tagline: document.getElementById('tplFormTagline').value.trim(),
        tags: parseCsv(document.getElementById('tplFormTags').value),
        languages: parseCsv(document.getElementById('tplFormLangs').value),
        price_tier: document.getElementById('tplFormTier').value,
        price_inr: Number.isFinite(priceInr) && priceInr >= 0 ? priceInr : null,
        sort_order: parseInt(document.getElementById('tplFormSort').value, 10) || 0,
        demo_url: demoUrl,
        thumbnail_url: thumbUrl,
        template_id: document.getElementById('tplFormTemplateId').value.trim() || null,
        schema_version: parseInt(document.getElementById('tplFormSchemaVer').value, 10) || 1,
        pack_path: uploadedPack || (existingTpl ? existingTpl.pack_path : null),
        active: document.getElementById('tplFormActive').checked,
        updated_at: new Date().toISOString()
      };

      const { error } = id
        ? await sb().from('templates').update(payload).eq('id', id)
        : await sb().from('templates').insert(payload);

      if (error) {
        if (error.code === '23505' || /duplicate key/i.test(error.message)) {
          slugErrorEl.textContent = 'That slug is already in use. Please choose another slug.';
          throw new Error('That slug is already in use. Please choose another slug.');
        }
        throw new Error(error.message);
      }

      closeTemplateModal();
      showAlert('Template saved successfully.', 'success');
      await loadTemplates();
    } catch (err) {
      showAlert(err.message || 'Could not save template.', 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Template';
    }
  }

  async function saveSortOrder() {
    const btn = document.getElementById('saveOrderBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      for (const item of templatesCache) {
        const { error } = await sb()
          .from('templates')
          .update({ sort_order: item.sort_order })
          .eq('id', item.id);
        if (error) throw new Error(error.message);
      }
      btn.style.display = 'none';
      showAlert('Template order saved.', 'success');
    } catch (err) {
      showAlert(`Order save failed: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Order';
    }
  }

  function renderFaqEditor(faqs) {
    const container = document.getElementById('faqEditorList');
    container.textContent = '';
    faqs.slice(0, 10).forEach((item) => addFaqRow(item.q, item.a));
  }

  function addFaqRow(q = '', a = '') {
    const container = document.getElementById('faqEditorList');
    if (container.querySelectorAll('.faq-editor-item').length >= 10) {
      showAlert('Maximum 10 FAQ items allowed.', 'error');
      return;
    }
    const wrap = document.createElement('div');
    wrap.className = 'faq-editor-item';

    const qField = document.createElement('div');
    qField.className = 'field';
    const qLabel = document.createElement('label');
    qLabel.textContent = 'Question (max 120 chars)';
    const qInput = document.createElement('input');
    qInput.type = 'text';
    qInput.className = 'faq-q';
    qInput.maxLength = 120;
    qInput.placeholder = 'Question';
    qInput.value = q;
    qField.append(qLabel, qInput);

    const aField = document.createElement('div');
    aField.className = 'field';
    aField.style.marginTop = '8px';
    const aLabel = document.createElement('label');
    aLabel.textContent = 'Answer (max 600 chars)';
    const aInput = document.createElement('textarea');
    aInput.rows = 3;
    aInput.className = 'faq-a';
    aInput.maxLength = 600;
    aInput.placeholder = 'Answer';
    aInput.value = a;
    aField.append(aLabel, aInput);

    const btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '8px';
    btnRow.style.marginTop = '10px';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn btn-secondary btn-sm';
    upBtn.textContent = 'Move up';
    upBtn.addEventListener('click', () => {
      if (wrap.previousElementSibling) container.insertBefore(wrap, wrap.previousElementSibling);
    });

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn btn-secondary btn-sm';
    downBtn.textContent = 'Move down';
    downBtn.addEventListener('click', () => {
      if (wrap.nextElementSibling) container.insertBefore(wrap.nextElementSibling, wrap);
    });

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn btn-danger btn-sm';
    rmBtn.textContent = 'Delete';
    rmBtn.addEventListener('click', () => {
      if (window.confirm('Delete this FAQ item?')) wrap.remove();
    });

    btnRow.append(upBtn, downBtn, rmBtn);
    wrap.append(qField, aField, btnRow);
    container.appendChild(wrap);
  }

  async function loadSettingsForm() {
    const H = window.SITE_HELPERS;
    const settings = await H.loadSettings(true);
    currentSettings = settings;
    H.applyBrandName(settings);

    document.getElementById('setBrandName').value = settings.brand_name || 'Nikwebs';

    document.getElementById('setPriceBasic').value = H.parseRupees(settings.price_basic, 3000);
    document.getElementById('setPriceStandard').value = H.parseRupees(settings.price_standard, 6000);
    document.getElementById('setPricePremium').value = H.parseRupees(settings.price_premium, 10000);
    document.getElementById('setPriceAddonPreview').value = H.parseRupees(settings.price_addon_preview, 199);
    document.getElementById('setAddonPreviewEnabled').checked = String(settings.addon_preview_enabled ?? 'true') !== 'false';
    document.getElementById('setPopularTier').value = settings.popular_tier || 'standard';
    document.getElementById('setFeaturesBasic').value = settings.features_basic || H.DEFAULT_SETTINGS.features_basic;
    document.getElementById('setFeaturesStandard').value = settings.features_standard || H.DEFAULT_SETTINGS.features_standard;
    document.getElementById('setFeaturesPremium').value = settings.features_premium || H.DEFAULT_SETTINGS.features_premium;

    document.getElementById('setWhatsapp').value = settings.whatsapp_number || '';
    document.getElementById('setInstagram').value = settings.instagram_handle || '';
    document.getElementById('setHeroTitle').value = settings.hero_title || '';
    document.getElementById('setHeroSubtitle').value = settings.hero_subtitle || '';
    document.getElementById('setTerms').value = settings.terms_text || '';
    renderFaqEditor(H.parseFaq(settings.faq_items || settings.faq_json));
  }

  async function handleFaqSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('saveFaqBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const faqs = [];
    document.querySelectorAll('.faq-editor-item').forEach((row) => {
      const q = row.querySelector('.faq-q').value.trim().slice(0, 120);
      const a = row.querySelector('.faq-a').value.trim().slice(0, 600);
      if (q && a) faqs.push({ q, a });
    });

    const jsonStr = JSON.stringify(faqs.slice(0, 10));
    const rows = [
      { key: 'faq_items', value: jsonStr },
      { key: 'faq_json', value: jsonStr }
    ];

    try {
      const { error } = await sb().from('site_settings').upsert(rows, { onConflict: 'key' });
      if (error) throw new Error(error.message);
      window.SITE_HELPERS.clearSettingsCache();
      showAlert('FAQ updated! Public site cache cleared.', 'success');
    } catch (err) {
      showAlert(`Failed to save FAQ: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save FAQ';
    }
  }

  async function handlePricingSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('savePricingBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const rows = [
      { key: 'price_basic', value: String(Math.max(0, parseInt(document.getElementById('setPriceBasic').value, 10) || 0)) },
      { key: 'price_standard', value: String(Math.max(0, parseInt(document.getElementById('setPriceStandard').value, 10) || 0)) },
      { key: 'price_premium', value: String(Math.max(0, parseInt(document.getElementById('setPricePremium').value, 10) || 0)) },
      { key: 'price_addon_preview', value: String(Math.max(0, parseInt(document.getElementById('setPriceAddonPreview').value, 10) || 0)) },
      { key: 'addon_preview_enabled', value: document.getElementById('setAddonPreviewEnabled').checked ? 'true' : 'false' },
      { key: 'popular_tier', value: document.getElementById('setPopularTier').value },
      { key: 'features_basic', value: document.getElementById('setFeaturesBasic').value.trim() },
      { key: 'features_standard', value: document.getElementById('setFeaturesStandard').value.trim() },
      { key: 'features_premium', value: document.getElementById('setFeaturesPremium').value.trim() }
    ];

    try {
      const { error } = await sb().from('site_settings').upsert(rows, { onConflict: 'key' });
      if (error) throw new Error(error.message);
      window.SITE_HELPERS.clearSettingsCache();
      currentSettings = await window.SITE_HELPERS.loadSettings(true);
      renderTemplatesTable();
      showAlert('Prices updated', 'success');
    } catch (err) {
      showAlert(`Failed to update prices: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Prices';
    }
  }

  async function handleSettingsSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('saveSettingsBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const rows = [
      { key: 'brand_name', value: document.getElementById('setBrandName').value.trim() || 'Nikwebs' },
      { key: 'whatsapp_number', value: document.getElementById('setWhatsapp').value.trim() },
      { key: 'instagram_handle', value: document.getElementById('setInstagram').value.trim() },
      { key: 'hero_title', value: document.getElementById('setHeroTitle').value.trim() },
      { key: 'hero_subtitle', value: document.getElementById('setHeroSubtitle').value.trim() },
      { key: 'terms_text', value: document.getElementById('setTerms').value.trim() }
    ];

    try {
      const { error } = await sb().from('site_settings').upsert(rows, { onConflict: 'key' });
      if (error) throw new Error(error.message);
      window.SITE_HELPERS.clearSettingsCache();
      currentSettings = await window.SITE_HELPERS.loadSettings(true);
      window.SITE_HELPERS.applyBrandName(currentSettings);
      showAlert('Settings updated! Public site cache cleared.', 'success');
    } catch (err) {
      showAlert(`Failed to save settings: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Site Settings';
    }
  }

  async function loadStats() {
    const days = parseInt(document.getElementById('statsRange').value, 10) || 7;
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const tbody = document.getElementById('statsTbody');
    tbody.textContent = '';

    const { data, error } = await sb()
      .from('template_events')
      .select('template_slug, event, created_at')
      .gte('created_at', since);

    if (error) {
      showAlert(`Failed to load stats: ${error.message}`, 'error');
      return;
    }

    const counts = {};
    for (const row of data || []) {
      if (!counts[row.template_slug]) {
        counts[row.template_slug] = { preview_opened: 0, whatsapp_click: 0, instagram_click: 0 };
      }
      if (counts[row.template_slug][row.event] !== undefined) {
        counts[row.template_slug][row.event] += 1;
      }
    }

    const slugs = Object.keys(counts).sort();
    if (slugs.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.textContent = `No events recorded in the last ${days} days.`;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    slugs.forEach((slug) => {
      const c = counts[slug];
      const total = c.preview_opened + c.whatsapp_click + c.instagram_click;
      const tr = document.createElement('tr');
      [slug, c.preview_opened, c.whatsapp_click, c.instagram_click, total].forEach((val) => {
        const td = document.createElement('td');
        td.textContent = String(val);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  async function loadReviews() {
    const { data, error } = await sb()
      .from('reviews')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      showAlert(`Failed to load reviews: ${error.message}`, 'error');
      return;
    }

    reviewsCache = data || [];
    const pendingCount = reviewsCache.filter((r) => !r.visible).length;
    const badge = document.getElementById('pendingReviewsBadge');
    if (badge) {
      badge.textContent = String(pendingCount);
      badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
    }
    renderReviewsTable();
  }

  function renderReviewsTable() {
    const tbody = document.getElementById('reviewsTbody');
    const filter = document.getElementById('reviewsFilter').value;
    tbody.textContent = '';

    const list = reviewsCache.filter((r) => {
      if (filter === 'pending') return !r.visible;
      if (filter === 'approved') return Boolean(r.visible);
      return true;
    });

    if (list.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.textContent = filter === 'pending' ? 'No pending reviews.' : 'No reviews found.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    list.forEach((rev) => {
      const tr = document.createElement('tr');

      const tdName = document.createElement('td');
      tdName.textContent = rev.name;

      const tdRating = document.createElement('td');
      tdRating.textContent = `${'★'.repeat(rev.rating)}${'☆'.repeat(5 - rev.rating)}`;
      tdRating.style.color = 'var(--gold)';

      const tdComment = document.createElement('td');
      tdComment.textContent = rev.comment;
      tdComment.style.maxWidth = '300px';

      const tdTpl = document.createElement('td');
      tdTpl.textContent = rev.template_slug || '—';

      const tdStatus = document.createElement('td');
      const pill = document.createElement('span');
      pill.className = `toggle-pill ${rev.visible ? 'on' : 'off'}`;
      pill.textContent = rev.visible ? 'Approved' : 'Pending';
      tdStatus.appendChild(pill);

      const tdActions = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'row-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-secondary btn-sm';
      toggleBtn.textContent = rev.visible ? 'Hide' : 'Approve';
      toggleBtn.addEventListener('click', () => toggleReviewVisibility(rev));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => openReviewEditModal(rev));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => deleteReview(rev));

      wrap.append(toggleBtn, editBtn, delBtn);
      tdActions.appendChild(wrap);
      tr.append(tdName, tdRating, tdComment, tdTpl, tdStatus, tdActions);
      tbody.appendChild(tr);
    });
  }

  async function toggleReviewVisibility(rev) {
    const { error } = await sb()
      .from('reviews')
      .update({ visible: !rev.visible })
      .eq('id', rev.id);
    if (error) {
      showAlert(`Failed to update review: ${error.message}`, 'error');
      return;
    }
    showAlert(rev.visible ? 'Review hidden.' : 'Review approved!', 'success');
    await loadReviews();
  }

  async function deleteReview(rev) {
    if (!window.confirm(`Delete review by "${rev.name}"? This cannot be undone.`)) return;
    const { error } = await sb().from('reviews').delete().eq('id', rev.id);
    if (error) {
      showAlert(`Delete failed: ${error.message}`, 'error');
      return;
    }
    showAlert('Review deleted.', 'success');
    await loadReviews();
  }

  function openReviewEditModal(rev) {
    document.getElementById('editRevId').value = rev.id;
    document.getElementById('editRevName').value = rev.name;
    document.getElementById('editRevRating').value = rev.rating;
    document.getElementById('editRevComment').value = rev.comment;
    document.getElementById('reviewEditModal').classList.add('open');
  }

  function closeReviewEditModal() {
    document.getElementById('reviewEditModal').classList.remove('open');
  }

  async function handleReviewEditSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('editRevId').value;
    const btn = document.getElementById('saveReviewEditBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      const { error } = await sb()
        .from('reviews')
        .update({
          name: document.getElementById('editRevName').value.trim(),
          rating: Math.max(1, Math.min(5, parseInt(document.getElementById('editRevRating').value, 10) || 5)),
          comment: document.getElementById('editRevComment').value.trim()
        })
        .eq('id', id);
      if (error) throw new Error(error.message);
      closeReviewEditModal();
      showAlert('Review updated.', 'success');
      await loadReviews();
    } catch (err) {
      showAlert(`Failed to update review: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Review';
    }
  }

  function setupTabs() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.admin-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const target = document.getElementById(`tab-${btn.dataset.tab}`);
        if (target) target.classList.add('active');
      });
    });
  }

  async function bootAuthenticated(user) {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('adminView').style.display = 'block';
    document.getElementById('adminUserEmail').textContent = user.email || 'Admin';

    setupInactivityMonitor();
    setupTabs();

    document.getElementById('logoutBtn').addEventListener('click', async () => {
      await sb().auth.signOut();
      window.location.reload();
    });

    document.getElementById('addTemplateBtn').addEventListener('click', () => openTemplateModal(null));
    document.getElementById('closeModalBtn').addEventListener('click', closeTemplateModal);
    document.getElementById('cancelModalBtn').addEventListener('click', closeTemplateModal);

    // Only slugify the Slug field; never overwrite Name, Tagline, or Tags
    const nameInput = document.getElementById('tplFormName');
    const slugInput = document.getElementById('tplFormSlug');
    const slugErrorEl = document.getElementById('slugError');

    nameInput.addEventListener('input', () => {
      if (!slugManuallyEdited && !document.getElementById('tplId').value) {
        slugInput.value = toSlug(nameInput.value).replace(/-+$/, '').slice(0, 40);
        slugErrorEl.textContent = '';
      }
    });

    slugInput.addEventListener('input', () => {
      slugManuallyEdited = slugInput.value.trim().length > 0;
      const sanitized = toSlug(slugInput.value);
      if (slugInput.value !== sanitized) {
        slugInput.value = sanitized;
      }
      slugErrorEl.textContent = validateSlug(sanitized);
    });

    document.getElementById('templateForm').addEventListener('submit', handleTemplateSubmit);
    document.getElementById('saveOrderBtn').addEventListener('click', saveSortOrder);
    document.getElementById('testDemoBtn').addEventListener('click', () => {
      openSampleDemo(
        document.getElementById('tplFormDemoUrl').value.trim(),
        document.getElementById('demoUrlStatus')
      );
    });

    document.getElementById('addFaqBtn').addEventListener('click', () => addFaqRow('', ''));
    document.getElementById('faqForm').addEventListener('submit', handleFaqSubmit);
    document.getElementById('pricingForm').addEventListener('submit', handlePricingSubmit);
    document.getElementById('settingsForm').addEventListener('submit', handleSettingsSubmit);
    document.getElementById('statsRange').addEventListener('change', loadStats);
    document.getElementById('refreshStatsBtn').addEventListener('click', loadStats);

    document.getElementById('reviewsFilter').addEventListener('change', renderReviewsTable);
    document.getElementById('refreshReviewsBtn').addEventListener('click', loadReviews);
    document.getElementById('closeReviewEditBtn').addEventListener('click', closeReviewEditModal);
    document.getElementById('cancelReviewEditBtn').addEventListener('click', closeReviewEditModal);
    document.getElementById('reviewEditForm').addEventListener('submit', handleReviewEditSubmit);

    await loadSettingsForm();
    await Promise.all([loadTemplates(), loadReviews(), loadStats()]);
    if (window.ADMIN_CLIENTS && typeof window.ADMIN_CLIENTS.init === 'function') {
      window.ADMIN_CLIENTS.init({ sb, showAlert, getTemplates: () => templatesCache });
    }
  }

  async function init() {
    window.SITE_HELPERS.initLiquidGlass();
    const loginAlert = document.getElementById('loginAlert');
    const loginInfo = document.getElementById('loginInfo');
    const pwInput = document.getElementById('loginPassword');
    const togglePwBtn = document.getElementById('togglePwBtn');
    const forgotBtn = document.getElementById('forgotPwBtn');
    let failedAttempts = 0;

    if (togglePwBtn && pwInput) {
      togglePwBtn.addEventListener('click', () => {
        const show = pwInput.type === 'password';
        pwInput.type = show ? 'text' : 'password';
        togglePwBtn.setAttribute('aria-pressed', String(show));
        togglePwBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    }

    if (forgotBtn) {
      forgotBtn.addEventListener('click', async () => {
        loginAlert.style.display = 'none';
        loginInfo.style.display = 'none';
        const email = document.getElementById('loginEmail').value.trim();
        if (!email) {
          loginAlert.textContent = 'Enter your email address first, then click Forgot password.';
          loginAlert.style.display = 'block';
          return;
        }
        if (!sb()) {
          loginAlert.textContent = 'Supabase is not configured.';
          loginAlert.style.display = 'block';
          return;
        }
        const { error } = await sb().auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + '/admin/'
        });
        if (error) {
          loginAlert.textContent = error.message;
          loginAlert.style.display = 'block';
        } else {
          loginInfo.textContent = 'Password reset instructions sent if the account exists.';
          loginInfo.style.display = 'block';
        }
      });
    }

    const auth = await verifyAdmin();
    if (auth.ok) {
      await bootAuthenticated(auth.user);
      return;
    }
    if (auth.reason) {
      loginAlert.textContent = auth.reason;
      loginAlert.style.display = 'block';
    }

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      loginAlert.style.display = 'none';
      loginInfo.style.display = 'none';

      if (failedAttempts >= 5) {
        loginAlert.textContent = 'Too many failed attempts. Please wait a minute and try again.';
        loginAlert.style.display = 'block';
        return;
      }

      const btn = document.getElementById('loginBtn');
      const btnText = document.getElementById('loginBtnText');
      const spinner = document.getElementById('loginSpinner');
      btn.disabled = true;
      btnText.textContent = 'Signing in...';
      spinner.style.display = 'inline-block';

      try {
        if (!sb()) {
          throw new Error('Supabase is not configured in config/site.config.js.');
        }
        const email = document.getElementById('loginEmail').value.trim();
        const password = pwInput.value;
        const { error } = await sb().auth.signInWithPassword({ email, password });
        if (error) {
          failedAttempts += 1;
          throw new Error(
            /invalid login/i.test(error.message) ? 'Incorrect email or password' : error.message
          );
        }

        const check = await verifyAdmin();
        if (!check.ok) {
          throw new Error(check.reason || 'Not authorized as admin.');
        }
        await bootAuthenticated(check.user);
      } catch (err) {
        loginAlert.textContent = err.message || 'Sign in failed.';
        loginAlert.style.display = 'block';
      } finally {
        btn.disabled = false;
        btnText.textContent = 'Sign in';
        spinner.style.display = 'none';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
