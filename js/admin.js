/**
 * Admin Dashboard Controller (/admin/)
 */
(function () {
  const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;
  let inactivityTimer = null;
  let templatesCache = [];
  let draggedRowId = null;

  function sb() {
    return window.APP_SUPABASE && window.APP_SUPABASE.client;
  }

  function showAlert(msg, type = 'info') {
    const el = document.getElementById('adminAlert');
    el.className = `alert alert-${type}`;
    el.textContent = msg;
    el.style.display = 'block';
    setTimeout(() => {
      el.style.display = 'none';
    }, 5000);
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
      return { ok: false, reason: 'Access denied. Your account is not in the admins table.' };
    }
    return { ok: true, user: session.user };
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

      // Drag events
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
      slugSpan.style.color = 'var(--text-muted)';
      slugSpan.textContent = tpl.slug;
      tdName.appendChild(strong);
      tdName.appendChild(br);
      tdName.appendChild(slugSpan);

      const tdTier = document.createElement('td');
      const tierBadge = document.createElement('span');
      tierBadge.className = 'tier-badge';
      tierBadge.textContent = tpl.price_tier;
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
      testBtn.className = 'btn btn-outline-sage btn-sm';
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

  function openSampleDemo(demoUrl) {
    if (!demoUrl || !demoUrl.startsWith('https://')) {
      showAlert('Please enter a valid https:// demo URL first.', 'error');
      return;
    }
    const url = new URL(demoUrl);
    url.searchParams.set('preview', '1');
    url.searchParams.set('groom', 'Julian');
    url.searchParams.set('bride', 'Clara');
    url.searchParams.set('date', 'June 14, 2027');
    url.searchParams.set('time', '4:30 PM');
    url.searchParams.set('venue', 'Villa Balbiano, Lake Como');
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

  async function duplicateTemplate(tpl) {
    const copySlug = `${tpl.slug}-copy-${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40);
    const { error } = await sb().from('templates').insert({
      slug: copySlug,
      name: `${tpl.name} (Copy)`,
      tagline: tpl.tagline,
      tags: tpl.tags,
      languages: tpl.languages,
      price_tier: tpl.price_tier,
      demo_url: tpl.demo_url,
      thumbnail_url: tpl.thumbnail_url,
      sort_order: (tpl.sort_order || 0) + 1,
      active: false
    });
    if (error) {
      showAlert(`Duplicate failed: ${error.message}`, 'error');
      return;
    }
    showAlert(`Duplicated "${tpl.name}" as inactive.`, 'success');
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
    document.getElementById('modalTitle').textContent = tpl ? 'Edit Template' : 'Add Template';
    document.getElementById('tplId').value = tpl ? tpl.id : '';
    document.getElementById('tplFormName').value = tpl ? tpl.name : '';
    document.getElementById('tplFormSlug').value = tpl ? tpl.slug : '';
    document.getElementById('tplFormTagline').value = tpl ? tpl.tagline || '' : '';
    document.getElementById('tplFormTags').value = tpl ? (tpl.tags || []).join(', ') : '';
    document.getElementById('tplFormLangs').value = tpl ? (tpl.languages || ['en']).join(', ') : 'en';
    document.getElementById('tplFormTier').value = tpl ? tpl.price_tier : 'standard';
    document.getElementById('tplFormSort').value = tpl ? tpl.sort_order : templatesCache.length + 1;
    document.getElementById('tplFormDemoUrl').value = tpl ? tpl.demo_url : '';
    document.getElementById('tplFormThumbUrl').value = tpl ? tpl.thumbnail_url || '' : '';
    document.getElementById('tplFormThumbFile').value = '';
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

  function parseCsv(val) {
    return val
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }

  async function handleTemplateSubmit(e) {
    e.preventDefault();
    const saveBtn = document.getElementById('saveTemplateBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const id = document.getElementById('tplId').value.trim();
      const slug = document.getElementById('tplFormSlug').value.trim().toLowerCase();
      let thumbUrl = document.getElementById('tplFormThumbUrl').value.trim() || null;

      const uploadedUrl = await uploadThumbnailIfSelected(slug);
      if (uploadedUrl) {
        thumbUrl = uploadedUrl;
      }

      const payload = {
        slug,
        name: document.getElementById('tplFormName').value.trim(),
        tagline: document.getElementById('tplFormTagline').value.trim(),
        tags: parseCsv(document.getElementById('tplFormTags').value),
        languages: parseCsv(document.getElementById('tplFormLangs').value),
        price_tier: document.getElementById('tplFormTier').value,
        sort_order: parseInt(document.getElementById('tplFormSort').value, 10) || 0,
        demo_url: document.getElementById('tplFormDemoUrl').value.trim(),
        thumbnail_url: thumbUrl,
        active: document.getElementById('tplFormActive').checked,
        updated_at: new Date().toISOString()
      };

      const { error } = id
        ? await sb().from('templates').update(payload).eq('id', id)
        : await sb().from('templates').insert(payload);

      if (error) {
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
    faqs.forEach((item) => addFaqRow(item.q, item.a));
  }

  function addFaqRow(q = '', a = '') {
    const container = document.getElementById('faqEditorList');
    const wrap = document.createElement('div');
    wrap.className = 'faq-editor-item';

    const qField = document.createElement('div');
    qField.className = 'field';
    const qInput = document.createElement('input');
    qInput.type = 'text';
    qInput.className = 'faq-q';
    qInput.placeholder = 'Question';
    qInput.value = q;
    qField.appendChild(qInput);

    const aField = document.createElement('div');
    aField.className = 'field';
    aField.style.marginTop = '8px';
    const aInput = document.createElement('textarea');
    aInput.rows = 2;
    aInput.className = 'faq-a';
    aInput.placeholder = 'Answer';
    aInput.value = a;
    aField.appendChild(aInput);

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn btn-danger btn-sm';
    rmBtn.style.marginTop = '8px';
    rmBtn.textContent = 'Remove';
    rmBtn.addEventListener('click', () => wrap.remove());

    wrap.append(qField, aField, rmBtn);
    container.appendChild(wrap);
  }

  async function loadSettingsForm() {
    const settings = await window.SITE_HELPERS.loadSettings(true);
    document.getElementById('setWhatsapp').value = settings.whatsapp_number || '';
    document.getElementById('setInstagram').value = settings.instagram_handle || '';
    document.getElementById('setHeroTitle').value = settings.hero_title || '';
    document.getElementById('setHeroSubtitle').value = settings.hero_subtitle || '';
    document.getElementById('setPriceBasic').value = settings.price_basic || '';
    document.getElementById('setPriceStandard').value = settings.price_standard || '';
    document.getElementById('setPricePremium').value = settings.price_premium || '';
    document.getElementById('setTerms').value = settings.terms_text || '';
    renderFaqEditor(window.SITE_HELPERS.parseFaq(settings.faq_json));
  }

  async function handleSettingsSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('saveSettingsBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const faqs = [];
    document.querySelectorAll('.faq-editor-item').forEach((row) => {
      const q = row.querySelector('.faq-q').value.trim();
      const a = row.querySelector('.faq-a').value.trim();
      if (q && a) faqs.push({ q, a });
    });

    const rows = [
      { key: 'whatsapp_number', value: document.getElementById('setWhatsapp').value.trim() },
      { key: 'instagram_handle', value: document.getElementById('setInstagram').value.trim() },
      { key: 'hero_title', value: document.getElementById('setHeroTitle').value.trim() },
      { key: 'hero_subtitle', value: document.getElementById('setHeroSubtitle').value.trim() },
      { key: 'price_basic', value: document.getElementById('setPriceBasic').value.trim() },
      { key: 'price_standard', value: document.getElementById('setPriceStandard').value.trim() },
      { key: 'price_premium', value: document.getElementById('setPricePremium').value.trim() },
      { key: 'faq_json', value: JSON.stringify(faqs) },
      { key: 'terms_text', value: document.getElementById('setTerms').value.trim() }
    ];

    try {
      const { error } = await sb().from('site_settings').upsert(rows, { onConflict: 'key' });
      if (error) throw new Error(error.message);
      window.SITE_HELPERS.clearSettingsCache();
      showAlert('Settings updated! Public site cache cleared.', 'success');
    } catch (err) {
      showAlert(`Failed to save settings: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Settings';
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
    document.getElementById('templateForm').addEventListener('submit', handleTemplateSubmit);
    document.getElementById('saveOrderBtn').addEventListener('click', saveSortOrder);
    document.getElementById('testDemoBtn').addEventListener('click', () => {
      openSampleDemo(document.getElementById('tplFormDemoUrl').value.trim());
    });

    document.getElementById('addFaqBtn').addEventListener('click', () => addFaqRow('', ''));
    document.getElementById('settingsForm').addEventListener('submit', handleSettingsSubmit);
    document.getElementById('statsRange').addEventListener('change', loadStats);
    document.getElementById('refreshStatsBtn').addEventListener('click', loadStats);

    await Promise.all([loadTemplates(), loadSettingsForm(), loadStats()]);
  }

  async function init() {
    const loginAlert = document.getElementById('loginAlert');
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
      const btn = document.getElementById('loginBtn');
      btn.disabled = true;
      btn.textContent = 'Signing in...';

      try {
        if (!sb()) {
          throw new Error('Supabase is not configured in config/site.config.js.');
        }
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        const { error } = await sb().auth.signInWithPassword({ email, password });
        if (error) throw new Error(error.message);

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
        btn.textContent = 'Sign in';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
