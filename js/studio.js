/* ==========================================================================
   Nikwebs Admin — Studio Module
   Manages client projects, live invitation editor, pre-delivery checks,
   JSZip export, client communications, and studio settings.
   ========================================================================== */
(function () {
  'use strict';

  const SCHEMA_VERSION = 1;
  const MAX_UNDO = 20;
  const STATUS_LIST = ['new', 'details', 'building', 'review', 'approved', 'live', 'archived'];

  const DEFAULT_STUDIO_SETTINGS = {
    deleteAfterDays: 30,
    msgApproval:
      'Assalamu Alaikum {client}! Your Nikah invitation preview for {couple} is ready to review: {preview_url} — Please let us know if you would like any changes before we take it live.',
    msgReminder:
      'Assalamu Alaikum {client}! Just a gentle reminder that guest wishes for {couple} are scheduled for deletion on {delete_after}. Let us know if you would like an export before then.',
    msgDelivery:
      'Assalamu Alaikum {client}! Your Nikah invitation for {couple} is now live: {site_url} — May Allah bless your union!'
  };

  let deps = {
    sb: () => null,
    showAlert: () => {},
    getTemplates: () => []
  };

  let projectsCache = [];
  let studioSettings = { ...DEFAULT_STUDIO_SETTINGS };
  let activeView = 'projects';
  let listMode = 'list'; // 'list' | 'kanban'
  let currentProject = null;
  let currentConfig = null;
  let undoStack = [];
  let redoStack = [];
  let autosaveTimer = null;
  let shareImageBlob = null;
  let initialized = false;

  const $ = (id) => document.getElementById(id);

  function sanitize(str, maxLen = 120) {
    if (window.SITE_HELPERS && typeof window.SITE_HELPERS.sanitizeText === 'function') {
      return window.SITE_HELPERS.sanitizeText(str, maxLen);
    }
    return String(str == null ? '' : str)
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, maxLen);
  }

  function formatINR(n) {
    if (window.SITE_HELPERS && typeof window.SITE_HELPERS.formatINR === 'function') {
      return window.SITE_HELPERS.formatINR(n);
    }
    const num = Number(n) || 0;
    return '₹' + num.toLocaleString('en-IN');
  }

  function waUrl(phone, text) {
    if (window.SITE_HELPERS && typeof window.SITE_HELPERS.formatWhatsAppUrl === 'function') {
      return window.SITE_HELPERS.formatWhatsAppUrl(phone, text);
    }
    const digits = String(phone || '').replace(/\D/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text || '')}`;
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj || {}));
  }

  function getByPath(obj, path) {
    return String(path)
      .split('.')
      .reduce((acc, k) => (acc && acc[k] !== undefined ? acc[k] : undefined), obj);
  }

  function setByPath(obj, path, val) {
    const keys = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {};
      cur = cur[k];
    }
    cur[keys[keys.length - 1]] = val;
  }

  // ---------------------------------------------------------------------------
  // Schema v1 Config Builder & Migration
  // ---------------------------------------------------------------------------
  function buildDefaultConfig(parsed = {}) {
    return {
      schemaVersion: SCHEMA_VERSION,
      couple: {
        order: parsed.order === 'bride' ? 'bride' : 'groom',
        bride: {
          shortName: sanitize(parsed.brideShort || '', 40),
          fullName: sanitize(parsed.brideFull || parsed.brideShort || '', 60),
          father: sanitize(parsed.brideFather || '', 40),
          mother: sanitize(parsed.brideMother || '', 40)
        },
        groom: {
          shortName: sanitize(parsed.groomShort || '', 40),
          fullName: sanitize(parsed.groomFull || parsed.groomShort || '', 60),
          father: sanitize(parsed.groomFather || '', 40),
          mother: sanitize(parsed.groomMother || '', 40)
        }
      },
      ceremony: undefined,
      event: {
        date: sanitize(parsed.date || '', 20),
        timeLabel: sanitize(parsed.time || '19:00', 40)
      },
      venue: {
        name: sanitize(parsed.venueName || '', 60),
        area: sanitize(parsed.venueArea || '', 60),
        address: sanitize(parsed.venueAddress || '', 120),
        mapsUrl: sanitize(parsed.mapsUrl || '', 240)
      },
      text: {
        bismillah: sanitize(parsed.bismillah || 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', 100),
        heroTagline: sanitize(parsed.heroTagline || 'Together with their families', 80),
        footerLine: sanitize(parsed.footerLine || 'Crafted with love · Nikwebs', 80)
      },
      theme: {
        preset: sanitize(parsed.themePreset || 'maroon-gold', 30)
      },
      sections: {
        couple: true,
        ceremony: true,
        venue: true,
        countdown: true,
        wishes: true
      },
      guestbook: {
        supabaseUrl: sanitize(parsed.supabaseUrl || '', 180),
        publishableKey: sanitize(parsed.supabaseAnonKey || '', 300)
      },
      share: {
        siteUrl: sanitize(parsed.siteUrl || '', 200)
      }
    };
  }

  function migrateConfig(raw) {
    const base = buildDefaultConfig({});
    if (!raw || typeof raw !== 'object') return base;
    const merged = deepClone(base);
    if (raw.couple) {
      merged.couple.order = raw.couple.order === 'bride' ? 'bride' : 'groom';
      if (raw.couple.bride) Object.assign(merged.couple.bride, raw.couple.bride);
      if (raw.couple.groom) Object.assign(merged.couple.groom, raw.couple.groom);
    }
    if (raw.event) Object.assign(merged.event, raw.event);
    if (raw.ceremony) {
      if (raw.ceremony.date && !merged.event.date) merged.event.date = raw.ceremony.date;
      if (raw.ceremony.time && !merged.event.timeLabel) merged.event.timeLabel = raw.ceremony.time;
    }
    if (raw.venue) Object.assign(merged.venue, raw.venue);
    if (raw.text) Object.assign(merged.text, raw.text);
    if (raw.theme) Object.assign(merged.theme, raw.theme);
    if (raw.design) {
      if (raw.design.themePreset) merged.theme.preset = raw.design.themePreset;
      if (raw.design.heroTagline) merged.text.heroTagline = raw.design.heroTagline;
      if (raw.design.footerLine) merged.text.footerLine = raw.design.footerLine;
    }
    if (raw.sections) Object.assign(merged.sections, raw.sections);
    if (raw.guestbook) Object.assign(merged.guestbook, raw.guestbook);
    if (raw.share) Object.assign(merged.share, raw.share);
    if (raw.integrations) {
      if (raw.integrations.supabaseUrl) merged.guestbook.supabaseUrl = raw.integrations.supabaseUrl;
      if (raw.integrations.supabaseAnonKey) merged.guestbook.publishableKey = raw.integrations.supabaseAnonKey;
      if (raw.integrations.siteUrl) merged.share.siteUrl = raw.integrations.siteUrl;
    }
    merged.schemaVersion = SCHEMA_VERSION;
    return merged;
  }

  // ---------------------------------------------------------------------------
  // WhatsApp Order Parser
  // ---------------------------------------------------------------------------
  function parseParentsLine(line) {
    // Handles: "Aisha (D/o Khalid & Fatima)" or "Imran (S/o Tariq)"
    const parenMatch = line.match(/^([^(]+?)\s*\(\s*(?:[SD]\/o\s*)?([^)]+)\)/i);
    if (!parenMatch) {
      return { name: sanitize(line, 40), father: '', mother: '' };
    }
    const name = sanitize(parenMatch[1], 40);
    const parentsRaw = parenMatch[2];
    const parts = parentsRaw.split(/\s*(?:&|and|,)\s*/i).filter(Boolean);
    return {
      name,
      father: sanitize(parts[0] || '', 40),
      mother: sanitize(parts[1] || '', 40)
    };
  }

  function normalizeDateInput(rawDate) {
    const s = sanitize(rawDate, 40);
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    return '';
  }

  function parseWhatsAppOrder(text) {
    const lines = String(text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const out = {
      ref: '',
      clientName: '',
      phone: '',
      templateSlug: '',
      priceInr: '',
      order: 'groom',
      groomShort: '',
      groomFather: '',
      groomMother: '',
      brideShort: '',
      brideFather: '',
      brideMother: '',
      date: '',
      time: '19:00',
      venueName: '',
      venueArea: ''
    };

    let sawBrideBeforeGroom = false;
    let sawFirstNameLine = '';

    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();

      if (key.includes('order ref') || key === 'ref' || key === 'reference') {
        out.ref = sanitize(val, 40);
      } else if (key === 'client' || key === 'client name' || key === 'customer') {
        out.clientName = sanitize(val, 60);
      } else if (key === 'phone' || key === 'whatsapp' || key === 'mobile') {
        out.phone = sanitize(val, 30);
      } else if (key === 'template' || key === 'design') {
        out.templateSlug = sanitize(val, 60).toLowerCase().replace(/\s+/g, '-');
      } else if (key === 'names' || key === 'couple') {
        const pair = val.split(/\s*(?:&|and)\s*/i);
        if (pair.length >= 2) {
          out.groomShort = out.groomShort || sanitize(pair[0], 40);
          out.brideShort = out.brideShort || sanitize(pair[1], 40);
        }
      } else if (key.startsWith('groom')) {
        if (!sawFirstNameLine) sawFirstNameLine = 'groom';
        const p = parseParentsLine(val);
        out.groomShort = p.name;
        out.groomFather = p.father;
        out.groomMother = p.mother;
      } else if (key.startsWith('bride')) {
        if (!sawFirstNameLine) sawFirstNameLine = 'bride';
        sawBrideBeforeGroom = sawFirstNameLine === 'bride';
        const p = parseParentsLine(val);
        out.brideShort = p.name;
        out.brideFather = p.father;
        out.brideMother = p.mother;
      } else if (key === 'date' || key === 'nikah date' || key === 'event date') {
        out.date = normalizeDateInput(val);
      } else if (key === 'time' || key === 'nikah time') {
        out.time = sanitize(val, 40);
      } else if (key === 'venue' || key === 'hall') {
        const parts = val.split(',').map((s) => s.trim());
        out.venueName = sanitize(parts[0] || '', 60);
        if (parts.length > 1) out.venueArea = sanitize(parts.slice(1).join(', '), 60);
      } else if (key === 'area' || key === 'city') {
        out.venueArea = sanitize(val, 60);
      } else if (key === 'total' || key === 'price' || key === 'amount') {
        const digits = val.replace(/[^\d]/g, '');
        if (digits) out.priceInr = Number(digits);
      }
    }

    if (sawBrideBeforeGroom) out.order = 'bride';
    if (!out.clientName) {
      out.clientName = sanitize([out.groomShort, out.brideShort].filter(Boolean).join(' & ') || 'Client', 60);
    }
    if (!out.ref) {
      const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
      out.ref = `NW-${stamp}-${Math.floor(100 + Math.random() * 900)}`;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Navigation & Subviews
  // ---------------------------------------------------------------------------
  function switchStudioView(viewName) {
    activeView = viewName;
    document.querySelectorAll('.studio-view').forEach((el) => {
      const isTarget = el.id === `studio-view-${viewName}`;
      el.classList.toggle('active', isTarget);
    });
    document.querySelectorAll('.studio-nav-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.sview === viewName);
    });
  }

  // ---------------------------------------------------------------------------
  // Supabase Data Loaders
  // ---------------------------------------------------------------------------
  async function loadProjects() {
    const client = deps.sb();
    if (!client) return;
    const { data, error } = await client
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      deps.showAlert('Failed to load projects: ' + error.message, 'error');
      return;
    }
    projectsCache = data || [];
    renderProjects();
  }

  async function loadStudioSettings() {
    const client = deps.sb();
    if (!client) return;
    const { data } = await client
      .from('site_settings')
      .select('value')
      .eq('key', 'studio_settings')
      .maybeSingle();
    if (data && data.value && typeof data.value === 'object') {
      studioSettings = { ...DEFAULT_STUDIO_SETTINGS, ...data.value };
    }
    if ($('stDeleteDays')) $('stDeleteDays').value = studioSettings.deleteAfterDays;
    if ($('stMsgApproval')) $('stMsgApproval').value = studioSettings.msgApproval;
    if ($('stMsgReminder')) $('stMsgReminder').value = studioSettings.msgReminder;
    if ($('stMsgDelivery')) $('stMsgDelivery').value = studioSettings.msgDelivery;
  }

  function populateTemplateSelect() {
    const sel = $('npTemplate');
    if (!sel) return;
    const list = deps.getTemplates() || [];
    sel.textContent = '';
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = 'Select template...';
    sel.appendChild(blank);
    list.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.slug;
      opt.textContent = `${t.name} (${formatINR(t.price_inr || 0)})`;
      sel.appendChild(opt);
    });
  }

  // ---------------------------------------------------------------------------
  // Projects List & Kanban
  // ---------------------------------------------------------------------------
  function getProjectBadges(p) {
    const badges = [];
    if (p.delete_after) {
      const diffDays = Math.ceil((new Date(p.delete_after) - Date.now()) / 86400000);
      if (diffDays <= 7 && p.status !== 'archived') {
        badges.push({ cls: 'badge-warn', text: diffDays < 0 ? 'Wishes deletion overdue' : 'Wishes deletion due' });
      }
    }
    if (p.status === 'live') {
      badges.push({ cls: 'badge-info', text: 'Keep-alive check' });
    }
    return badges;
  }

  function getFilteredProjects() {
    const q = ($('studioSearch')?.value || '').trim().toLowerCase();
    const st = $('studioStatusFilter')?.value || 'all';
    return projectsCache.filter((p) => {
      if (st !== 'all' && p.status !== st) return false;
      if (!q) return true;
      return (
        String(p.ref || '').toLowerCase().includes(q) ||
        String(p.client_name || '').toLowerCase().includes(q) ||
        String(p.phone || '').toLowerCase().includes(q)
      );
    });
  }

  function renderProjects() {
    const items = getFilteredProjects();
    if ($('studioViewListBtn')) $('studioViewListBtn').classList.toggle('active', listMode === 'list');
    if ($('studioViewKanbanBtn')) $('studioViewKanbanBtn').classList.toggle('active', listMode === 'kanban');
    if (listMode === 'kanban') {
      if ($('studioListWrap')) $('studioListWrap').style.display = 'none';
      if ($('studioKanbanWrap')) $('studioKanbanWrap').style.display = '';
      renderKanban(items);
    } else {
      if ($('studioListWrap')) $('studioListWrap').style.display = '';
      if ($('studioKanbanWrap')) $('studioKanbanWrap').style.display = 'none';
      renderProjectsTable(items);
    }
  }

  function renderProjectsTable(items) {
    const tbody = $('studioProjectsTbody');
    if (!tbody) return;
    tbody.textContent = '';

    if (!items.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'muted-cell';
      td.textContent = 'No projects match the current filter.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    items.forEach((p) => {
      const tr = document.createElement('tr');
      const price = Number(p.price_inr) || 0;
      const adv = Number(p.advance_inr) || 0;
      const bal = Math.max(0, price - adv);

      const tdClient = document.createElement('td');
      const refLine = document.createElement('div');
      refLine.className = 'cell-sub';
      refLine.textContent = p.ref;
      const strong = document.createElement('strong');
      strong.textContent = p.client_name;
      tdClient.append(refLine, strong);
      if (p.phone) {
        const sub = document.createElement('div');
        sub.className = 'cell-sub';
        sub.textContent = p.phone;
        tdClient.appendChild(sub);
      }

      const tdTpl = document.createElement('td');
      tdTpl.textContent = p.template_slug || '—';

      const tdStatus = document.createElement('td');
      const sel = document.createElement('select');
      sel.className = 'admin-input admin-input-sm';
      STATUS_LIST.forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st;
        if (st === p.status) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => updateProjectStatus(p.id, sel.value));
      tdStatus.appendChild(sel);

      const tdMoney = document.createElement('td');
      tdMoney.textContent = `${formatINR(price)} / ${formatINR(adv)} / ${formatINR(bal)}`;

      const tdEventFlags = document.createElement('td');
      const dateSpan = document.createElement('div');
      dateSpan.textContent = p.event_date || '—';
      tdEventFlags.appendChild(dateSpan);
      const badges = getProjectBadges(p);
      if (badges.length) {
        const wrap = document.createElement('div');
        wrap.className = 'badge-row';
        badges.forEach((b) => {
          const span = document.createElement('span');
          span.className = b.cls;
          span.textContent = b.text;
          wrap.appendChild(span);
        });
        tdEventFlags.appendChild(wrap);
      }

      const tdActions = document.createElement('td');
      const actWrap = document.createElement('div');
      actWrap.className = 'action-row';
      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn btn-sm btn-primary';
      btnEdit.textContent = 'Edit';
      btnEdit.addEventListener('click', () => openProjectEditor(p.id));

      const btnClient = document.createElement('button');
      btnClient.type = 'button';
      btnClient.className = 'btn btn-sm btn-outline';
      btnClient.textContent = 'Client';
      btnClient.addEventListener('click', () => openClientPage(p.id));

      actWrap.appendChild(btnEdit);
      actWrap.appendChild(btnClient);
      tdActions.appendChild(actWrap);

      tr.append(tdClient, tdTpl, tdStatus, tdMoney, tdEventFlags, tdActions);
      tbody.appendChild(tr);
    });
  }

  function renderKanban(items) {
    const board = $('studioKanbanWrap');
    if (!board) return;
    board.textContent = '';

    STATUS_LIST.forEach((st) => {
      const col = document.createElement('div');
      col.className = 'kanban-col glass';
      col.dataset.status = st;

      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        col.classList.add('is-dragover');
      });
      col.addEventListener('dragleave', () => col.classList.remove('is-dragover'));
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        col.classList.remove('is-dragover');
        const id = e.dataTransfer?.getData('text/plain');
        if (id) updateProjectStatus(id, st);
      });

      const colItems = items.filter((p) => p.status === st);
      const head = document.createElement('div');
      head.className = 'kanban-col-head';
      head.textContent = `${st.toUpperCase()} (${colItems.length})`;
      col.appendChild(head);

      colItems.forEach((p) => {
        const card = document.createElement('div');
        card.className = 'kanban-card';
        card.draggable = true;
        card.addEventListener('dragstart', (e) => {
          e.dataTransfer?.setData('text/plain', p.id);
        });

        const title = document.createElement('strong');
        title.textContent = p.client_name;
        const ref = document.createElement('div');
        ref.className = 'cell-sub';
        ref.textContent = `${p.ref} · ${formatINR(p.price_inr || 0)}`;
        card.append(title, ref);

        const badges = getProjectBadges(p);
        if (badges.length) {
          const wrap = document.createElement('div');
          wrap.className = 'badge-row';
          badges.forEach((b) => {
            const span = document.createElement('span');
            span.className = b.cls;
            span.textContent = b.text;
            wrap.appendChild(span);
          });
          card.appendChild(wrap);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-outline';
        btn.textContent = 'Open';
        btn.addEventListener('click', () => openProjectEditor(p.id));
        card.appendChild(btn);

        col.appendChild(card);
      });

      board.appendChild(col);
    });
  }

  async function updateProjectStatus(id, newStatus) {
    const client = deps.sb();
    if (!client) return;
    const { error } = await client
      .from('projects')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      deps.showAlert('Status update failed: ' + error.message, 'error');
      return;
    }
    const local = projectsCache.find((p) => p.id === id);
    if (local) local.status = newStatus;
    renderProjects();
  }

  function exportProjectsCsv() {
    const headers = [
      'ref',
      'client_name',
      'phone',
      'template_slug',
      'status',
      'price_inr',
      'advance_inr',
      'balance_inr',
      'event_date',
      'delete_after',
      'site_url',
      'hosting'
    ];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = [headers.join(',')];
    projectsCache.forEach((p) => {
      const price = Number(p.price_inr) || 0;
      const adv = Number(p.advance_inr) || 0;
      const bal = Math.max(0, price - adv);
      rows.push(
        [
          p.ref,
          p.client_name,
          p.phone,
          p.template_slug,
          p.status,
          price,
          adv,
          bal,
          p.event_date,
          p.delete_after,
          p.site_url,
          p.hosting
        ]
          .map(esc)
          .join(',')
      );
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nikwebs-projects-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------------------
  // New Project Creation
  // ---------------------------------------------------------------------------
  let pendingParsedConfig = null;

  function handleParseWaClick() {
    const raw = $('waOrderPaste')?.value || '';
    if (!raw.trim()) {
      deps.showAlert('Paste a WhatsApp order message first.', 'error');
      return;
    }
    const parsed = parseWhatsAppOrder(raw);
    if ($('npRef')) $('npRef').value = parsed.ref;
    if ($('npClient')) $('npClient').value = parsed.clientName;
    if ($('npPhone')) $('npPhone').value = parsed.phone;
    if ($('npDate') && parsed.date) $('npDate').value = parsed.date;
    if ($('npPrice') && parsed.priceInr) $('npPrice').value = parsed.priceInr;
    if ($('npTemplate') && parsed.templateSlug) {
      const opt = Array.from($('npTemplate').options).find(
        (o) => o.value === parsed.templateSlug || o.textContent.toLowerCase().includes(parsed.templateSlug)
      );
      if (opt) $('npTemplate').value = opt.value;
    }
    pendingParsedConfig = buildDefaultConfig(parsed);
    deps.showAlert('Parsed order details into the form below.', 'success');
  }

  async function handleCreateProject(e) {
    e.preventDefault();
    const client = deps.sb();
    if (!client) return;

    const ref = sanitize($('npRef')?.value, 40);
    const clientName = sanitize($('npClient')?.value, 60);
    const phone = sanitize($('npPhone')?.value, 30);
    const templateSlug = sanitize($('npTemplate')?.value, 60) || null;
    const priceInr = Number($('npPrice')?.value) || 0;
    const advanceInr = Number($('npAdvance')?.value) || 0;
    const eventDate = sanitize($('npDate')?.value, 20) || null;
    const status = sanitize($('npStatus')?.value, 20) || 'new';

    if (!ref || !clientName) {
      deps.showAlert('Order ref and client name are required.', 'error');
      return;
    }

    const cfg = pendingParsedConfig ? migrateConfig(pendingParsedConfig) : buildDefaultConfig({});
    if (eventDate) cfg.event.date = eventDate;

    const payload = {
      ref,
      client_name: clientName,
      phone,
      template_slug: templateSlug,
      status,
      price_inr: priceInr,
      advance_inr: advanceInr,
      event_date: eventDate,
      config: cfg
    };

    const { data, error } = await client.from('projects').insert(payload).select('*').single();
    if (error) {
      deps.showAlert('Failed to create project: ' + error.message, 'error');
      return;
    }
    pendingParsedConfig = null;
    $('newProjectForm')?.reset();
    if ($('waOrderPaste')) $('waOrderPaste').value = '';
    projectsCache.unshift(data);
    renderProjects();
    deps.showAlert('Project created!', 'success');
    openProjectEditor(data.id);
  }

  // ---------------------------------------------------------------------------
  // Editor: Form Binding, Undo/Redo, Autosave & Live Preview
  // ---------------------------------------------------------------------------
  function buildPreviewData(cfg) {
    const c = cfg || buildDefaultConfig({});
    return {
      first: c.couple.order === 'bride' ? 'bride' : 'groom',
      groom: c.couple.groom.shortName || c.couple.groom.fullName || '',
      bride: c.couple.bride.shortName || c.couple.bride.fullName || '',
      gf: c.couple.groom.father || '',
      gm: c.couple.groom.mother || '',
      bf: c.couple.bride.father || '',
      bm: c.couple.bride.mother || '',
      date: c.event.date || '',
      time: c.event.timeLabel || '',
      venue: c.venue.name || '',
      area: c.venue.area || ''
    };
  }

  function postPreviewToIframe() {
    const iframe = $('studioPreviewIframe');
    if (!iframe || !iframe.contentWindow || !currentConfig) return;
    const data = buildPreviewData(currentConfig);
    try {
      iframe.contentWindow.postMessage({ type: 'nikwebs-preview', data }, '*');
    } catch (_) {
      // ignore cross-origin postMessage restrictions if any
    }
  }

  function scalePreviewFrame() {
    const wrap = $('studioPreviewWrap');
    const iframe = $('studioPreviewIframe');
    if (!wrap || !iframe) return;
    const w = wrap.clientWidth || 320;
    const scale = Math.min(1, w / 402);
    iframe.style.width = '402px';
    iframe.style.height = '874px';
    iframe.style.transform = `scale(${scale})`;
    iframe.style.transformOrigin = 'top left';
    wrap.style.height = `${Math.round(874 * scale)}px`;
  }

  function syncFormFromConfig() {
    if (!currentConfig) return;
    document.querySelectorAll('[data-cfg]').forEach((el) => {
      const val = getByPath(currentConfig, el.dataset.cfg);
      if (el.type === 'checkbox') {
        el.checked = Boolean(val);
      } else {
        el.value = val == null ? '' : String(val);
      }
    });
    document.querySelectorAll('[data-cfg-sec]').forEach((el) => {
      const key = el.dataset.cfgSec;
      el.checked = currentConfig.sections?.[key] !== false;
    });
  }

  function updateUndoRedoButtons() {
    if ($('edUndoBtn')) $('edUndoBtn').disabled = undoStack.length === 0;
    if ($('edRedoBtn')) $('edRedoBtn').disabled = redoStack.length === 0;
  }

  function pushUndoSnapshot(prevCfg) {
    undoStack.push(deepClone(prevCfg));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack = [];
    updateUndoRedoButtons();
  }

  function scheduleAutosave() {
    if ($('edSaveState')) $('edSaveState').textContent = 'Saving...';
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveCurrentConfig, 650);
  }

  async function saveCurrentConfig() {
    if (!currentProject || !currentConfig) return;
    const client = deps.sb();
    if (!client) return;
    const eventDate = currentConfig.event?.date || currentProject.event_date || null;
    const { data, error } = await client
      .from('projects')
      .update({
        config: currentConfig,
        event_date: eventDate,
        updated_at: new Date().toISOString()
      })
      .eq('id', currentProject.id)
      .select('*')
      .single();

    if (error) {
      if ($('edSaveState')) $('edSaveState').textContent = 'Save failed';
      deps.showAlert('Autosave failed: ' + error.message, 'error');
      return;
    }
    currentProject = data;
    const idx = projectsCache.findIndex((p) => p.id === data.id);
    if (idx >= 0) projectsCache[idx] = data;
    if ($('edSaveState')) $('edSaveState').textContent = 'Saved';
  }

  function handleConfigFieldChange(el) {
    if (!currentConfig) return;
    pushUndoSnapshot(currentConfig);
    if (el.dataset.cfg) {
      const val = el.type === 'checkbox' ? el.checked : sanitize(el.value, 300);
      setByPath(currentConfig, el.dataset.cfg, val);
    } else if (el.dataset.cfgSec) {
      if (!currentConfig.sections) currentConfig.sections = {};
      currentConfig.sections[el.dataset.cfgSec] = el.checked;
    }
    postPreviewToIframe();
    runPreDeliveryChecks(currentConfig, currentProject);
    scheduleAutosave();
  }

  function undoEdit() {
    if (!undoStack.length || !currentConfig) return;
    redoStack.push(deepClone(currentConfig));
    currentConfig = undoStack.pop();
    syncFormFromConfig();
    postPreviewToIframe();
    runPreDeliveryChecks(currentConfig, currentProject);
    updateUndoRedoButtons();
    scheduleAutosave();
  }

  function redoEdit() {
    if (!redoStack.length || !currentConfig) return;
    undoStack.push(deepClone(currentConfig));
    currentConfig = redoStack.pop();
    syncFormFromConfig();
    postPreviewToIframe();
    runPreDeliveryChecks(currentConfig, currentProject);
    updateUndoRedoButtons();
    scheduleAutosave();
  }

  function openProjectEditor(projectId) {
    const p = projectsCache.find((item) => item.id === projectId);
    if (!p) return;
    currentProject = p;
    currentConfig = migrateConfig(p.config);
    undoStack = [];
    redoStack = [];
    shareImageBlob = null;
    updateUndoRedoButtons();

    if ($('edTitle')) $('edTitle').textContent = `${p.ref} — ${p.client_name}`;
    if ($('edSaveState')) $('edSaveState').textContent = 'Saved';
    if ($('edLiveUrl')) $('edLiveUrl').value = p.site_url || '';
    if ($('edHosting')) $('edHosting').value = p.hosting || '';
    if ($('edShareImgInfo')) $('edShareImgInfo').textContent = 'No custom share image loaded yet.';

    syncFormFromConfig();
    runPreDeliveryChecks(currentConfig, currentProject);

    const tpl = (deps.getTemplates() || []).find((t) => t.slug === p.template_slug);
    const demoBase = tpl?.demo_url || '/maroon-gold-template/index.html';
    const sep = demoBase.includes('?') ? '&' : '?';
    const iframe = $('studioPreviewIframe');
    if (iframe) {
      iframe.src = `${demoBase}${sep}preview=1`;
      scalePreviewFrame();
    }

    switchStudioView('editor');
  }

  // ---------------------------------------------------------------------------
  // Share Image 1200x630 Canvas Auto-Fit
  // ---------------------------------------------------------------------------
  function handleShareImageSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 630;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(1200 / img.width, 630 / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (1200 - dw) / 2;
      const dy = (630 - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          shareImageBlob = blob;
          const kb = Math.round(blob.size / 1024);
          if ($('edShareImgInfo')) {
            $('edShareImgInfo').textContent = `Ready: og-share.jpg (1200×630, ${kb} KB)${kb > 300 ? ' — warning: >300 KB' : ''}`;
          }
          runPreDeliveryChecks(currentConfig, currentProject);
        },
        'image/jpeg',
        0.84
      );
    };
    img.src = objectUrl;
  }

  // ---------------------------------------------------------------------------
  // Pre-Delivery Checks
  // ---------------------------------------------------------------------------
  function runPreDeliveryChecks(cfg, project) {
    const c = cfg || buildDefaultConfig({});
    const blockers = [];
    const warnings = [];

    if (!c.couple?.bride?.shortName) blockers.push('Bride short name is missing.');
    if (!c.couple?.groom?.shortName) blockers.push('Groom short name is missing.');
    if (!c.event?.date) blockers.push('Nikah date is missing.');
    if (!c.venue?.name) blockers.push('Venue name is missing.');

    if (!c.share?.siteUrl && !project?.site_url) {
      warnings.push('Final site URL is not set (needed for og:url).');
    }
    if (!c.guestbook?.supabaseUrl || !c.guestbook?.publishableKey) {
      warnings.push('Client Supabase URL / Anon Key not configured (guest wishes disabled).');
    }
    if (!shareImageBlob) {
      warnings.push('No custom 1200×630 share image attached.');
    } else if (shareImageBlob.size > 300 * 1024) {
      warnings.push(`Share image is ${Math.round(shareImageBlob.size / 1024)} KB (recommended under 300 KB).`);
    }

    const listEl = $('edChecksList');
    if (listEl) {
      listEl.textContent = '';
      blockers.forEach((msg) => {
        const div = document.createElement('div');
        div.className = 'check-item check-blocker';
        div.textContent = `Blocker: ${msg}`;
        listEl.appendChild(div);
      });
      warnings.forEach((msg) => {
        const div = document.createElement('div');
        div.className = 'check-item check-warning';
        div.textContent = `Warning: ${msg}`;
        listEl.appendChild(div);
      });
      if (!blockers.length && !warnings.length) {
        const div = document.createElement('div');
        div.className = 'check-item check-ok';
        div.textContent = 'All pre-delivery checks passed.';
        listEl.appendChild(div);
      }
    }

    const override = Boolean($('edExportAnyway')?.checked);
    if ($('edDownloadZipBtn')) {
      $('edDownloadZipBtn').disabled = blockers.length > 0 && !override;
    }
    return { blockers, warnings };
  }

  // ---------------------------------------------------------------------------
  // JSZip Site Export
  // ---------------------------------------------------------------------------
  function buildSiteConfigJs(cfg) {
    return (
      `// Generated by Nikwebs Studio (schema v${SCHEMA_VERSION})\n` +
      `window.SITE_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`
    );
  }

  function rewriteIndexHtmlMeta(html, cfg) {
    const firstIsBride = cfg.couple?.order === 'bride';
    const n1 = firstIsBride ? cfg.couple?.bride?.shortName : cfg.couple?.groom?.shortName;
    const n2 = firstIsBride ? cfg.couple?.groom?.shortName : cfg.couple?.bride?.shortName;
    const title = `${n1 || 'Groom'} & ${n2 || 'Bride'} — Nikah Invitation`;
    const desc = [cfg.event?.date, cfg.venue?.name, cfg.venue?.area].filter(Boolean).join(' · ') || 'Nikah Invitation';
    const siteUrl = cfg.share?.siteUrl || '';

    let out = String(html || '');
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title.replace(/[<>&]/g, '')}</title>`);
    out = out.replace(
      /(<meta\s+property=["']og:title["']\s+content=["'])[^"']*(["'])/i,
      `$1${title.replace(/["<>]/g, '')}$2`
    );
    out = out.replace(
      /(<meta\s+property=["']og:description["']\s+content=["'])[^"']*(["'])/i,
      `$1${desc.replace(/["<>]/g, '')}$2`
    );
    if (siteUrl) {
      out = out.replace(
        /(<meta\s+property=["']og:url["']\s+content=["'])[^"']*(["'])/i,
        `$1${siteUrl.replace(/["<>]/g, '')}$2`
      );
    }
    if (shareImageBlob) {
      out = out.replace(
        /(<meta\s+property=["']og:image["']\s+content=["'])[^"']*(["'])/i,
        `$1og-share.jpg$2`
      );
    }
    return out;
  }

  function shouldStripEntry(path) {
    const clean = String(path || '').replace(/^\/+/, '').toLowerCase();
    if (!clean) return true;
    if (clean.startsWith('tools/') || clean.includes('/tools/')) return true;
    if (clean.startsWith('docs/') || clean.includes('/docs/')) return true;
    if (clean.includes('.sample.') || clean.endsWith('sample-data.json') || clean.endsWith('readme.md')) return true;
    return false;
  }

  async function buildFallbackZipFromLocalTemplate() {
    const zip = new window.JSZip();
    const files = ['index.html', 'style.css', 'script.js'];
    for (const f of files) {
      const res = await fetch(`/maroon-gold-template/${f}`);
      if (res.ok) {
        zip.file(f, await res.text());
      }
    }
    return zip;
  }

  async function exportProjectZip() {
    if (!window.JSZip) {
      deps.showAlert('JSZip is not loaded.', 'error');
      return;
    }
    if (!currentProject || !currentConfig) return;

    const { blockers } = runPreDeliveryChecks(currentConfig, currentProject);
    if (blockers.length && !$('edExportAnyway')?.checked) {
      deps.showAlert('Fix blockers or check "Export anyway" first.', 'error');
      return;
    }

    const tpl = (deps.getTemplates() || []).find((t) => t.slug === currentProject.template_slug);
    let sourceZip = null;

    if (tpl && tpl.pack_path) {
      const client = deps.sb();
      const { data, error } = await client.storage.from('template-packs').download(tpl.pack_path);
      if (!error && data) {
        sourceZip = await window.JSZip.loadAsync(data);
      }
    }
    if (!sourceZip) {
      sourceZip = await buildFallbackZipFromLocalTemplate();
    }

    const outZip = new window.JSZip();
    const entries = Object.keys(sourceZip.files);
    for (const entryPath of entries) {
      const fileObj = sourceZip.files[entryPath];
      if (fileObj.dir || shouldStripEntry(entryPath)) continue;
      if (entryPath.toLowerCase().endsWith('index.html')) {
        const html = await fileObj.async('string');
        outZip.file(entryPath, rewriteIndexHtmlMeta(html, currentConfig));
      } else {
        outZip.file(entryPath, await fileObj.async('uint8array'));
      }
    }

    outZip.file('config/site.config.js', buildSiteConfigJs(currentConfig));
    if (shareImageBlob) {
      outZip.file('og-share.jpg', shareImageBlob);
    }

    const blob = await outZip.generateAsync({ type: 'blob' });
    const safeRef = sanitize(currentProject.ref || 'project', 30).replace(/[^a-zA-Z0-9_-]/g, '-');
    const safeClient = sanitize(currentProject.client_name || 'site', 30).replace(/[^a-zA-Z0-9_-]/g, '-');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeRef}-${safeClient}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    deps.showAlert(`Exported ${safeRef}-${safeClient}.zip`, 'success');
  }

  async function saveDeployInfo() {
    if (!currentProject) return;
    const client = deps.sb();
    const siteUrl = sanitize($('edLiveUrl')?.value, 200);
    const hosting = sanitize($('edHosting')?.value, 60);
    currentConfig.share.siteUrl = siteUrl;
    const { data, error } = await client
      .from('projects')
      .update({
        site_url: siteUrl || null,
        hosting: hosting || null,
        config: currentConfig,
        updated_at: new Date().toISOString()
      })
      .eq('id', currentProject.id)
      .select('*')
      .single();
    if (error) {
      deps.showAlert('Failed to save deploy info: ' + error.message, 'error');
      return;
    }
    currentProject = data;
    const idx = projectsCache.findIndex((p) => p.id === data.id);
    if (idx >= 0) projectsCache[idx] = data;
    deps.showAlert('Deployment info saved.', 'success');
  }

  function copyClientWishesSql() {
    const sql = [
      'create table if not exists public.wishes (',
      '  id uuid primary key default gen_random_uuid(),',
      '  guest_name text not null,',
      '  message text not null,',
      '  created_at timestamptz default now()',
      ');',
      'alter table public.wishes enable row level security;',
      'create policy "public read wishes" on public.wishes for select to anon using (true);',
      'create policy "public insert wishes" on public.wishes for insert to anon with check (char_length(guest_name) <= 60 and char_length(message) <= 400);'
    ].join('\n');
    navigator.clipboard?.writeText(sql).then(() => {
      deps.showAlert('Client wishes SQL copied to clipboard.', 'success');
    });
  }

  // ---------------------------------------------------------------------------
  // Client Page
  // ---------------------------------------------------------------------------
  function formatTemplateMessage(tplStr, p, cfg) {
    const c = cfg || migrateConfig(p.config);
    const couple = [c.couple?.groom?.shortName, c.couple?.bride?.shortName].filter(Boolean).join(' & ') || p.client_name;
    const previewUrl = `${window.location.origin}/maroon-gold-template/index.html?preview=1`;
    return String(tplStr || '')
      .replace(/\{client\}/g, p.client_name || '')
      .replace(/\{couple\}/g, couple)
      .replace(/\{preview_url\}/g, previewUrl)
      .replace(/\{site_url\}/g, p.site_url || '(site URL pending)')
      .replace(/\{delete_after\}/g, p.delete_after || '(date not set)');
  }

  function openClientPage(projectId) {
    const p = projectsCache.find((item) => item.id === projectId);
    if (!p) return;
    currentProject = p;
    const cfg = migrateConfig(p.config);

    if ($('clTitle')) $('clTitle').textContent = `${p.ref} — ${p.client_name}`;
    if ($('clMeta')) {
      $('clMeta').textContent = `Status: ${p.status} · Phone: ${p.phone || '—'} · Event: ${p.event_date || '—'} · Delete After: ${p.delete_after || '—'}`;
    }
    if ($('clNotes')) $('clNotes').value = p.notes || '';

    if ($('clWaApproval')) {
      $('clWaApproval').href = waUrl(p.phone, formatTemplateMessage(studioSettings.msgApproval, p, cfg));
    }
    if ($('clWaReminder')) {
      $('clWaReminder').href = waUrl(p.phone, formatTemplateMessage(studioSettings.msgReminder, p, cfg));
    }
    if ($('clWaDelivery')) {
      $('clWaDelivery').href = waUrl(p.phone, formatTemplateMessage(studioSettings.msgDelivery, p, cfg));
    }

    switchStudioView('client');
  }

  async function saveClientNotes() {
    if (!currentProject) return;
    const client = deps.sb();
    const notes = sanitize($('clNotes')?.value, 2000);
    const { data, error } = await client
      .from('projects')
      .update({ notes, updated_at: new Date().toISOString() })
      .eq('id', currentProject.id)
      .select('*')
      .single();
    if (error) {
      deps.showAlert('Failed to save notes: ' + error.message, 'error');
      return;
    }
    currentProject = data;
    const idx = projectsCache.findIndex((p) => p.id === data.id);
    if (idx >= 0) projectsCache[idx] = data;
    deps.showAlert('Notes saved.', 'success');
  }

  async function deletePersonalData() {
    if (!currentProject) return;
    if (!window.confirm(`Anonymize personal data for ${currentProject.ref}?`)) return;
    const client = deps.sb();
    const cfg = migrateConfig(currentProject.config);
    cfg.couple.bride.father = '';
    cfg.couple.bride.mother = '';
    cfg.couple.groom.father = '';
    cfg.couple.groom.mother = '';

    const { data, error } = await client
      .from('projects')
      .update({
        phone: null,
        notes: '[PII deleted]',
        config: cfg,
        status: 'archived',
        updated_at: new Date().toISOString()
      })
      .eq('id', currentProject.id)
      .select('*')
      .single();
    if (error) {
      deps.showAlert('Failed to delete personal data: ' + error.message, 'error');
      return;
    }
    currentProject = data;
    const idx = projectsCache.findIndex((p) => p.id === data.id);
    if (idx >= 0) projectsCache[idx] = data;
    openClientPage(data.id);
    renderProjects();
    deps.showAlert('Personal data cleared and project archived.', 'success');
  }

  async function saveStudioSettings(e) {
    e.preventDefault();
    const client = deps.sb();
    const next = {
      deleteAfterDays: Number($('stDeleteDays')?.value) || 30,
      msgApproval: sanitize($('stMsgApproval')?.value, 600),
      msgReminder: sanitize($('stMsgReminder')?.value, 600),
      msgDelivery: sanitize($('stMsgDelivery')?.value, 600)
    };
    const { error } = await client
      .from('site_settings')
      .upsert({ key: 'studio_settings', value: next }, { onConflict: 'key' });
    if (error) {
      deps.showAlert('Failed to save studio settings: ' + error.message, 'error');
      return;
    }
    studioSettings = next;
    deps.showAlert('Studio settings saved.', 'success');
  }

  // ---------------------------------------------------------------------------
  // Event Wiring & Init
  // ---------------------------------------------------------------------------
  function bindEvents() {
    if (initialized) return;
    initialized = true;

    document.querySelectorAll('.studio-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchStudioView(btn.dataset.sview));
    });

    $('studioSearch')?.addEventListener('input', renderProjects);
    $('studioStatusFilter')?.addEventListener('change', renderProjects);
    $('studioViewListBtn')?.addEventListener('click', () => {
      listMode = 'list';
      renderProjects();
    });
    $('studioViewKanbanBtn')?.addEventListener('click', () => {
      listMode = 'kanban';
      renderProjects();
    });
    $('studioExportCsvBtn')?.addEventListener('click', exportProjectsCsv);

    $('parseWaBtn')?.addEventListener('click', handleParseWaClick);
    $('newProjectForm')?.addEventListener('submit', handleCreateProject);

    $('edBackBtn')?.addEventListener('click', () => switchStudioView('projects'));
    $('edUndoBtn')?.addEventListener('click', undoEdit);
    $('edRedoBtn')?.addEventListener('click', redoEdit);
    $('edClientPageBtn')?.addEventListener('click', () => currentProject && openClientPage(currentProject.id));

    document.querySelectorAll('[data-cfg], [data-cfg-sec]').forEach((el) => {
      el.addEventListener('input', () => handleConfigFieldChange(el));
      el.addEventListener('change', () => handleConfigFieldChange(el));
    });

    $('edGenMapBtn')?.addEventListener('click', () => {
      const q = [currentConfig?.venue?.name, currentConfig?.venue?.area].filter(Boolean).join(', ');
      if (!q) return;
      const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
      if ($('edMapsUrl')) {
        $('edMapsUrl').value = url;
        handleConfigFieldChange($('edMapsUrl'));
      }
    });

    $('edShareImgFile')?.addEventListener('change', handleShareImageSelect);
    $('edExportAnyway')?.addEventListener('change', () => runPreDeliveryChecks(currentConfig, currentProject));
    $('edDownloadZipBtn')?.addEventListener('click', exportProjectZip);
    $('edSaveDeployBtn')?.addEventListener('click', saveDeployInfo);
    $('edCopySqlBtn')?.addEventListener('click', copyClientWishesSql);

    $('clBackBtn')?.addEventListener('click', () => switchStudioView('projects'));
    $('clOpenEditorBtn')?.addEventListener('click', () => currentProject && openProjectEditor(currentProject.id));
    $('clSaveNotesBtn')?.addEventListener('click', saveClientNotes);
    $('clCopyPreviewBtn')?.addEventListener('click', () => {
      const previewUrl = `${window.location.origin}/maroon-gold-template/index.html?preview=1`;
      navigator.clipboard?.writeText(previewUrl).then(() => deps.showAlert('Preview link copied.', 'success'));
    });
    $('clClearPiiBtn')?.addEventListener('click', deletePersonalData);

    $('studioSettingsForm')?.addEventListener('submit', saveStudioSettings);

    window.addEventListener('resize', scalePreviewFrame);
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'nikwebs-preview-ready') {
        postPreviewToIframe();
      }
    });
  }

  window.ADMIN_STUDIO = {
    init(injectedDeps) {
      if (injectedDeps) deps = { ...deps, ...injectedDeps };
      bindEvents();
      populateTemplateSelect();
      loadStudioSettings();
      loadProjects();
    },
    parseWhatsAppOrder,
    buildDefaultConfig,
    migrateConfig,
    runPreDeliveryChecks,
    buildSiteConfigJs,
    rewriteIndexHtmlMeta,
    shouldStripEntry
  };
})();
