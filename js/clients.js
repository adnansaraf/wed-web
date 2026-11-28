/* ==========================================================================
   Nikwebs Admin — Unified Clients Workspace
   - Client list (name, template, event date, Done checkbox, site URL, search, Export CSV)
   - New client: Paste details (WhatsApp or plain format), Google Form TSV/CSV, Manual
   - Full Config Builder Editor + live iPhone preview (postMessage + URL fallback)
   - Pre-delivery checks, Shared Wishes DB (site_id), JSZip Export, Shared Settings
   ========================================================================== */
(function () {
  'use strict';

  const SCHEMA_VERSION = 1;
  const DEFAULT_SHARED_SETTINGS = {
    supabaseUrl: '',
    publishableKey: '',
    hostingNotes: 'Upload unzipped folder to Cloudflare Pages or Netlify, then paste the live URL back into Live Site URL.',
    msgPreview: 'Assalamu Alaikum! Here is the preview of your Nikah invitation ({couple}): {preview_url}',
    msgDelivery: 'Assalamu Alaikum! Your Nikah invitation ({couple}) is now live: {site_url}'
  };

  let deps = {
    sb: () => null,
    showAlert: () => {},
    getTemplates: () => []
  };

  let projects = [];
  let sharedSettings = { ...DEFAULT_SHARED_SETTINGS };
  let activeProject = null;
  let activeConfig = null;
  let autosaveTimer = null;
  let shareImageBlob = null;
  let shareImageDataUrl = '';
  let lastIframeBaseUrl = '';
  let sheetRows = [];
  let sheetHeaders = [];
  let initialized = false;

  const $ = (id) => document.getElementById(id);

  function sanitize(str, maxLen = 160) {
    if (window.SITE_HELPERS && typeof window.SITE_HELPERS.sanitizeText === 'function') {
      return window.SITE_HELPERS.sanitizeText(str, maxLen);
    }
    return String(str == null ? '' : str)
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, maxLen);
  }

  function waUrl(phone, text) {
    if (window.SITE_HELPERS && typeof window.SITE_HELPERS.formatWhatsAppUrl === 'function') {
      return window.SITE_HELPERS.formatWhatsAppUrl(phone, text);
    }
    const digits = String(phone || '').replace(/\D/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text || '')}`;
  }

  function isMissingTableError(err) {
    if (!err) return false;
    const msg = String(err.message || '').toLowerCase();
    return (
      err.code === '42P01' ||
      err.code === 'PGRST205' ||
      msg.includes('could not find the table') ||
      msg.includes('does not exist')
    );
  }

  // ---------------------------------------------------------------------------
  // Date Helpers (auto-derive weekday, long date, mini date, isoDateTime)
  // ---------------------------------------------------------------------------
  function normalizeDateString(raw) {
    const s = sanitize(raw, 40);
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    // DD-MM-YYYY or DD/MM/YYYY
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return '';
  }

  function parseTimeTo24h(timeStr) {
    const s = String(timeStr || '').trim();
    const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (m12) {
      let h = Number(m12[1]);
      const min = m12[2];
      const ap = m12[3].toUpperCase();
      if (ap === 'PM' && h < 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${min}:00`;
    }
    const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
    if (m24) return `${m24[1].padStart(2, '0')}:${m24[2]}:00`;
    return '11:00:00';
  }

  function deriveEventDates(ymd, timeLabel) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) {
      return { weekday: '', dateLabel: '', miniDate: '', isoDateTime: '' };
    }
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const weekday = weekdays[dt.getUTCDay()];
    const dateLabel = `${d} ${months[m - 1]} ${y}`;
    const miniDate = `${String(d).padStart(2, '0')} · ${String(m).padStart(2, '0')} · ${y}`;
    const isoDateTime = `${ymd}T${parseTimeTo24h(timeLabel)}+05:30`;
    return { weekday, dateLabel, miniDate, isoDateTime };
  }

  // ---------------------------------------------------------------------------
  // Parsers: (a) Plain Format & WhatsApp Order, (b) Google Form TSV/CSV
  // ---------------------------------------------------------------------------
  function parsePipePerson(val) {
    // Supports either "Full | Short: X | Father: Y | Mother: Z" OR "Short (S/o Father & Mother)"
    if (val.includes('|')) {
      const segs = val.split('|').map((s) => s.trim()).filter(Boolean);
      let fullName = '';
      let shortName = '';
      let father = '';
      let mother = '';
      for (const seg of segs) {
        const idx = seg.indexOf(':');
        if (idx === -1) {
          if (!fullName) fullName = sanitize(seg, 60);
          continue;
        }
        const k = seg.slice(0, idx).trim().toLowerCase();
        const v = sanitize(seg.slice(idx + 1), 60);
        if (k === 'full' || k === 'name') fullName = v;
        else if (k === 'short') shortName = sanitize(v, 40);
        else if (k === 'father' || k === 'f') father = sanitize(v, 40);
        else if (k === 'mother' || k === 'm') mother = sanitize(v, 40);
      }
      if (!shortName && fullName) shortName = fullName.split(/\s+/)[0];
      if (!fullName && shortName) fullName = shortName;
      return { fullName, shortName, father, mother };
    }
    const m = val.match(/^([^(]+?)\s*\(\s*(?:[SD]\/o\s*)?([^)]+)\)/i);
    if (!m) {
      const n = sanitize(val, 60);
      return { fullName: n, shortName: n.split(/\s+/)[0] || '', father: '', mother: '' };
    }
    const fullName = sanitize(m[1], 60);
    const shortName = fullName.split(/\s+/)[0] || '';
    const parts = m[2].split(/\s*(?:&|and|,)\s*/i).filter(Boolean);
    return {
      fullName,
      shortName: sanitize(shortName, 40),
      father: sanitize(parts[0] || '', 40),
      mother: sanitize(parts[1] || '', 40)
    };
  }

  function parseDetailsText(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const out = {
      ref: '',
      templateSlug: '',
      first: 'groom',
      groomFull: '',
      groomShort: '',
      groomFather: '',
      groomMother: '',
      brideFull: '',
      brideShort: '',
      brideFather: '',
      brideMother: '',
      date: '',
      time: '11:00 AM',
      venue: '',
      area: '',
      address: '',
      maps: '',
      language: 'en',
      phone: '',
      shareImageWanted: 'no',
      unparsed: []
    };

    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx === -1) {
        if (!/assalamu|new nikah|order/i.test(line)) out.unparsed.push(line);
        continue;
      }
      const key = line.slice(0, idx).trim().toLowerCase().replace(/\s+/g, ' ');
      const val = line.slice(idx + 1).trim();

      if (key === 'template' || key === 'design') {
        out.templateSlug = sanitize(val, 60).toLowerCase().replace(/\s+/g, '-');
      } else if (key === 'order ref' || key === 'ref' || key === 'site id' || key === 'site_id') {
        out.ref = sanitize(val, 40);
      } else if (key === 'first') {
        out.first = val.toLowerCase().startsWith('bride') ? 'bride' : 'groom';
      } else if (key === 'groom') {
        const p = parsePipePerson(val);
        out.groomFull = p.fullName;
        out.groomShort = p.shortName;
        out.groomFather = p.father;
        out.groomMother = p.mother;
      } else if (key === 'bride') {
        const p = parsePipePerson(val);
        out.brideFull = p.fullName;
        out.brideShort = p.shortName;
        out.brideFather = p.father;
        out.brideMother = p.mother;
      } else if (key === 'names' || key === 'couple') {
        const pair = val.split(/\s*(?:&|and)\s*/i);
        if (pair.length >= 2) {
          out.groomShort = out.groomShort || sanitize(pair[0], 40);
          out.brideShort = out.brideShort || sanitize(pair[1], 40);
        }
      } else if (key === 'date' || key === 'event date' || key === 'nikah date') {
        const d = normalizeDateString(val);
        if (d) out.date = d;
        else out.unparsed.push(line);
      } else if (key === 'time' || key === 'nikah time') {
        out.time = sanitize(val, 40);
      } else if (key === 'venue' || key === 'hall') {
        if (val.includes('|')) {
          const segs = val.split('|').map((s) => s.trim());
          out.venue = sanitize(segs[0], 60);
          for (let i = 1; i < segs.length; i++) {
            const si = segs[i].indexOf(':');
            if (si !== -1 && segs[i].slice(0, si).trim().toLowerCase() === 'area') {
              out.area = sanitize(segs[i].slice(si + 1), 60);
            }
          }
        } else {
          const parts = val.split(',').map((s) => s.trim());
          out.venue = sanitize(parts[0] || '', 60);
          if (parts.length > 1) out.area = sanitize(parts.slice(1).join(', '), 60);
        }
      } else if (key === 'area' || key === 'city') {
        out.area = sanitize(val, 60);
      } else if (key === 'address') {
        out.address = sanitize(val, 120);
      } else if (key === 'maps' || key === 'google maps' || key === 'map') {
        out.maps = sanitize(val, 240);
      } else if (key === 'language' || key === 'lang') {
        const l = val.toLowerCase().slice(0, 2);
        if (['en', 'ur', 'hi', 'ar'].includes(l)) out.language = l;
        else out.unparsed.push(line);
      } else if (key === 'phone' || key === 'whatsapp' || key === 'mobile') {
        out.phone = sanitize(val, 30);
      } else if (key === 'link preview image' || key === 'preview image' || key === 'share image') {
        out.shareImageWanted = /^y(es)?|true|1$/i.test(val) ? 'yes' : 'no';
      } else if (key === 'tier' || key === 'total' || key === 'price' || key === 'add-on' || key === 'notes') {
        // Known WhatsApp order metadata lines; ignore silently
      } else {
        out.unparsed.push(line);
      }
    }

    if (!out.ref) {
      const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
      const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
      out.ref = `NW-${stamp}-${rand}`;
    }
    return out;
  }

  function parseDelimitedSheet(text) {
    const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return { headers: [], rows: [] };
    const isTsv = lines[0].includes('\t');
    const splitRow = (line) => {
      if (isTsv) return line.split('\t').map((c) => c.trim());
      const cols = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          cols.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      cols.push(cur.trim());
      return cols;
    };
    const headers = splitRow(lines[0]);
    const rows = lines.slice(1).map((l) => {
      const vals = splitRow(l);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = vals[i] || ''; });
      return obj;
    });
    return { headers, rows };
  }

  function mapSheetRowToParsed(rowObj) {
    const find = (patterns) => {
      for (const [k, v] of Object.entries(rowObj)) {
        const lk = k.toLowerCase();
        if (patterns.some((rx) => rx.test(lk)) && String(v).trim()) return String(v).trim();
      }
      return '';
    };
    const gFull = find([/groom.*full/, /^groom\b/]);
    const gShort = find([/groom.*short/]) || (gFull.split(/\s+/)[0] || '');
    const bFull = find([/bride.*full/, /^bride\b/]);
    const bShort = find([/bride.*short/]) || (bFull.split(/\s+/)[0] || '');
    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return {
      ref: find([/ref/, /site.?id/]) || `NW-${stamp}-${rand}`,
      templateSlug: find([/template/, /design/]).toLowerCase().replace(/\s+/g, '-'),
      first: /bride/i.test(find([/first/, /order/])) ? 'bride' : 'groom',
      groomFull: sanitize(gFull, 60),
      groomShort: sanitize(gShort, 40),
      groomFather: sanitize(find([/groom.*father/]), 40),
      groomMother: sanitize(find([/groom.*mother/]), 40),
      brideFull: sanitize(bFull, 60),
      brideShort: sanitize(bShort, 40),
      brideFather: sanitize(find([/bride.*father/]), 40),
      brideMother: sanitize(find([/bride.*mother/]), 40),
      date: normalizeDateString(find([/date/])),
      time: sanitize(find([/time/]) || '11:00 AM', 40),
      venue: sanitize(find([/venue/, /hall/]), 60),
      area: sanitize(find([/area/, /city/]), 60),
      address: sanitize(find([/address/]), 120),
      maps: sanitize(find([/map/]), 240),
      language: sanitize(find([/lang/]) || 'en', 2).toLowerCase(),
      phone: sanitize(find([/phone/, /whatsapp/, /mobile/]), 30),
      shareImageWanted: /yes|true/i.test(find([/preview.*image/, /share.*image/])) ? 'yes' : 'no'
    };
  }

  // ---------------------------------------------------------------------------
  // Schema v1 Config Builder & Normalization (Full Config Builder Parity)
  // ---------------------------------------------------------------------------
  function buildDefaultConfig(p = {}, ref = '') {
    const gShort = sanitize(p.groomShort || '', 40);
    const bShort = sanitize(p.brideShort || '', 40);
    const gFull = sanitize(p.groomFull || gShort, 60);
    const bFull = sanitize(p.brideFull || bShort, 60);
    const ymd = sanitize(p.date || '', 20);
    const timeLabel = sanitize(p.time || '11:00 AM', 40);
    const derived = deriveEventDates(ymd, timeLabel);
    const siteId = sanitize(ref || p.ref || '', 40);
    const pairLabel = (p.first === 'bride' ? [bShort, gShort] : [gShort, bShort]).filter(Boolean).join(' & ') || 'Couple';

    return {
      schemaVersion: SCHEMA_VERSION,
      isSample: false,
      themePreset: 'maroon-gold',
      language: p.language || 'en',
      couple: {
        order: p.first === 'bride' ? 'bride' : 'groom',
        groom: {
          shortName: gShort,
          fullName: gFull,
          monogram: (gShort || gFull || 'G').charAt(0).toUpperCase(),
          prefix: 'S/o',
          father: sanitize(p.groomFather || '', 40),
          mother: sanitize(p.groomMother || '', 40),
          parents: ''
        },
        bride: {
          shortName: bShort,
          fullName: bFull,
          monogram: (bShort || bFull || 'B').charAt(0).toUpperCase(),
          prefix: 'D/o',
          father: sanitize(p.brideFather || '', 40),
          mother: sanitize(p.brideMother || '', 40),
          parents: ''
        }
      },
      event: {
        date: ymd,
        isoDateTime: derived.isoDateTime,
        dateLabel: derived.dateLabel,
        weekday: derived.weekday,
        miniDate: derived.miniDate,
        timeLabel,
        timezoneLabel: 'Indian Standard Time',
        durationHours: 1,
        ceremonyTitle: 'The Nikah Ceremony',
        calendarTitle: `${pairLabel} — Nikah Ceremony`,
        calendarDetails: 'With the blessings of Allah, we cordially invite you to the Nikah ceremony.'
      },
      venue: {
        name: sanitize(p.venue || '', 60),
        area: sanitize(p.area || '', 60),
        address: sanitize(p.address || '', 120),
        mapsUrl: sanitize(p.maps || '', 240),
        lat: '',
        lng: '',
        mapEmbedUrl: ''
      },
      text: {
        bismillah: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
        coverEyebrow: 'A CELEBRATION OF LOVE & FAITH',
        coverInvite: 'YOU ARE CORDIALLY INVITED',
        heroEyebrow: 'TOGETHER WITH OUR FAMILIES',
        heroTagline: 'WE ARE GETTING MARRIED',
        ceremonySubtitle: 'Together with our families, we humbly request the pleasure of your company for the Nikah ceremony.',
        footerLine: 'Your presence will make our day complete.',
        dua: 'بارك الله لكما وبارك عليكما وجمع بينكما في خير'
      },
      sections: {
        couple: true,
        ceremony: true,
        venue: true,
        countdown: true,
        wishes: true
      },
      guestbook: {
        siteId,
        supabaseUrl: sharedSettings.supabaseUrl || '',
        publishableKey: sharedSettings.publishableKey || ''
      },
      meta: {
        title: `${pairLabel} — Wedding Invitation`,
        description: [derived.dateLabel, p.venue, p.area].filter(Boolean).join(' · ') || 'You are cordially invited to our Nikah ceremony.',
        shareImage: 'og-share.jpg',
        siteUrl: '',
        locale: 'en_US'
      },
      share: {
        siteUrl: '',
        image: 'og-share.jpg',
        imageAlt: `${pairLabel} Wedding Invitation`
      }
    };
  }

  function normalizeConfig(raw, projectRef = '') {
    const base = buildDefaultConfig({}, projectRef);
    if (!raw || typeof raw !== 'object') return base;
    if (typeof raw.isSample === 'boolean') base.isSample = raw.isSample;
    if (raw.themePreset) base.themePreset = raw.themePreset;
    if (raw.theme?.preset) base.themePreset = raw.theme.preset;
    if (raw.language) base.language = raw.language;
    if (raw.couple) {
      base.couple.order = raw.couple.order === 'bride' ? 'bride' : 'groom';
      if (raw.couple.groom) Object.assign(base.couple.groom, raw.couple.groom);
      if (raw.couple.bride) Object.assign(base.couple.bride, raw.couple.bride);
    }
    if (raw.event) Object.assign(base.event, raw.event);
    if (raw.venue) Object.assign(base.venue, raw.venue);
    if (raw.text) Object.assign(base.text, raw.text);
    if (raw.sections) Object.assign(base.sections, raw.sections);
    if (raw.guestbook) Object.assign(base.guestbook, raw.guestbook);
    if (!base.guestbook.siteId && projectRef) base.guestbook.siteId = projectRef;
    if (!base.guestbook.supabaseUrl && sharedSettings.supabaseUrl) base.guestbook.supabaseUrl = sharedSettings.supabaseUrl;
    if (!base.guestbook.publishableKey && sharedSettings.publishableKey) base.guestbook.publishableKey = sharedSettings.publishableKey;
    if (raw.meta) Object.assign(base.meta, raw.meta);
    if (raw.share) Object.assign(base.share, raw.share);
    return base;
  }

  function formatParentsString(prefix, father, mother) {
    const f = sanitize(father, 40);
    const m = sanitize(mother, 40);
    const p = sanitize(prefix || '', 12);
    if (f && m) return `${p ? p + ' ' : ''}${f}\nand ${m}`;
    if (f) return `${p ? p + ' ' : ''}${f}`;
    if (m) return `${p ? p + ' ' : ''}${m}`;
    return '';
  }

  // ---------------------------------------------------------------------------
  // View Switching & Data Loading
  // ---------------------------------------------------------------------------
  function showClientsSubView(viewName) {
    const map = {
      list: 'clientsListView',
      new: 'clientsNewView',
      editor: 'clientsEditorView',
      settings: 'clientsSettingsView'
    };
    Object.entries(map).forEach(([k, id]) => {
      const el = $(id);
      if (el) el.style.display = k === viewName ? 'block' : 'none';
    });
  }

  function populateTemplateDropdowns() {
    const list = deps.getTemplates() || [];
    ['ncTemplate', 'clEdTemplate'].forEach((id) => {
      const sel = $(id);
      if (!sel) return;
      const prev = sel.value;
      sel.textContent = '';
      const blank = document.createElement('option');
      blank.value = '';
      blank.textContent = 'Select template...';
      sel.appendChild(blank);
      list.forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.slug;
        opt.textContent = t.name;
        sel.appendChild(opt);
      });
      if (prev) sel.value = prev;
    });
  }

  async function loadSharedSettings() {
    const client = deps.sb();
    if (!client) return;
    const { data } = await client
      .from('site_settings')
      .select('value')
      .eq('key', 'studio_settings')
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      sharedSettings = { ...DEFAULT_SHARED_SETTINGS, ...data.value };
    }
    if ($('csSbUrl')) $('csSbUrl').value = sharedSettings.supabaseUrl || '';
    if ($('csSbKey')) $('csSbKey').value = sharedSettings.publishableKey || '';
    if ($('csHostingNotes')) $('csHostingNotes').value = sharedSettings.hostingNotes || '';
    if ($('csMsgPreview')) $('csMsgPreview').value = sharedSettings.msgPreview || '';
    if ($('csMsgDelivery')) $('csMsgDelivery').value = sharedSettings.msgDelivery || '';
  }

  async function loadClients() {
    const client = deps.sb();
    if (!client) return;
    const { data, error } = await client
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false });

    const missingBanner = $('clientsMissingTableAlert');
    if (error) {
      if (isMissingTableError(error)) {
        if (missingBanner) missingBanner.style.display = 'block';
        projects = [];
        renderClientsTable();
        return;
      }
      deps.showAlert('Failed to load clients: ' + error.message, 'error');
      return;
    }
    if (missingBanner) missingBanner.style.display = 'none';
    projects = data || [];
    renderClientsTable();
  }

  // ---------------------------------------------------------------------------
  // Client List & CSV Export
  // ---------------------------------------------------------------------------
  function renderClientsTable() {
    const tbody = $('clientsTableBody');
    if (!tbody) return;
    tbody.textContent = '';

    const q = ($('clientsSearch')?.value || '').trim().toLowerCase();
    const filtered = projects.filter((p) => {
      if (!q) return true;
      return (
        String(p.client_name || '').toLowerCase().includes(q) ||
        String(p.ref || '').toLowerCase().includes(q) ||
        String(p.template_slug || '').toLowerCase().includes(q) ||
        String(p.site_url || '').toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'muted-cell';
      td.textContent = 'No clients found.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    filtered.forEach((p) => {
      const tr = document.createElement('tr');
      tr.className = 'client-row-clickable';
      tr.addEventListener('click', (e) => {
        if (e.target.closest('input[type="checkbox"]') || e.target.closest('a')) return;
        openClientEditor(p.id);
      });

      const tdName = document.createElement('td');
      const nameEl = document.createElement('strong');
      nameEl.textContent = p.client_name;
      const refSub = document.createElement('div');
      refSub.className = 'cell-sub';
      refSub.textContent = p.ref;
      tdName.append(nameEl, refSub);

      const tdTpl = document.createElement('td');
      tdTpl.textContent = p.template_slug || '—';

      const tdDate = document.createElement('td');
      tdDate.textContent = p.event_date || '—';

      const tdDone = document.createElement('td');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = p.status === 'live' || p.status === 'archived';
      cb.setAttribute('aria-label', `Mark ${p.client_name} done`);
      cb.addEventListener('change', () => toggleClientDone(p.id, cb.checked));
      tdDone.appendChild(cb);

      const tdUrl = document.createElement('td');
      if (p.site_url) {
        const a = document.createElement('a');
        a.href = p.site_url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = p.site_url.replace(/^https?:\/\//, '');
        tdUrl.appendChild(a);
      } else {
        tdUrl.textContent = '—';
      }

      tr.append(tdName, tdTpl, tdDate, tdDone, tdUrl);
      tbody.appendChild(tr);
    });
  }

  async function toggleClientDone(id, isDone) {
    const client = deps.sb();
    if (!client) return;
    const nextStatus = isDone ? 'live' : 'building';
    const { error } = await client
      .from('projects')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      deps.showAlert('Failed to update client: ' + error.message, 'error');
      return;
    }
    const local = projects.find((p) => p.id === id);
    if (local) local.status = nextStatus;
  }

  function exportClientsCsv() {
    const headers = ['ref', 'client_name', 'template_slug', 'event_date', 'done', 'site_url', 'phone'];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = [headers.join(',')];
    projects.forEach((p) => {
      rows.push(
        [
          p.ref,
          p.client_name,
          p.template_slug,
          p.event_date,
          p.status === 'live' || p.status === 'archived' ? 'yes' : 'no',
          p.site_url,
          p.phone
        ]
          .map(esc)
          .join(',')
      );
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nikwebs-clients-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------------------
  // New Client: 3 Modes
  // ---------------------------------------------------------------------------
  function setNewClientMode(mode) {
    $('ncModePasteBtn')?.classList.toggle('active', mode === 'paste');
    $('ncModeSheetBtn')?.classList.toggle('active', mode === 'sheet');
    $('ncModeManualBtn')?.classList.toggle('active', mode === 'manual');
    if ($('ncPasteBox')) $('ncPasteBox').style.display = mode === 'paste' ? 'block' : 'none';
    if ($('ncSheetBox')) $('ncSheetBox').style.display = mode === 'sheet' ? 'block' : 'none';
  }

  function fillNewClientFormFromParsed(p) {
    if ($('ncRef')) $('ncRef').value = p.ref || '';
    const pair = (p.first === 'bride' ? [p.brideShort, p.groomShort] : [p.groomShort, p.brideShort]).filter(Boolean).join(' & ');
    if ($('ncClientName')) $('ncClientName').value = pair || 'Client';
    if ($('ncTemplate') && p.templateSlug) {
      const match = Array.from($('ncTemplate').options).find(
        (o) => o.value === p.templateSlug || o.textContent.toLowerCase().includes(p.templateSlug)
      );
      if (match) $('ncTemplate').value = match.value;
    }
    if ($('ncFirst')) $('ncFirst').value = p.first === 'bride' ? 'bride' : 'groom';
    if ($('ncGroomFull')) $('ncGroomFull').value = p.groomFull || '';
    if ($('ncGroomShort')) $('ncGroomShort').value = p.groomShort || '';
    if ($('ncGroomFather')) $('ncGroomFather').value = p.groomFather || '';
    if ($('ncGroomMother')) $('ncGroomMother').value = p.groomMother || '';
    if ($('ncBrideFull')) $('ncBrideFull').value = p.brideFull || '';
    if ($('ncBrideShort')) $('ncBrideShort').value = p.brideShort || '';
    if ($('ncBrideFather')) $('ncBrideFather').value = p.brideFather || '';
    if ($('ncBrideMother')) $('ncBrideMother').value = p.brideMother || '';
    if ($('ncDate')) $('ncDate').value = p.date || '';
    if ($('ncTime')) $('ncTime').value = p.time || '';
    if ($('ncVenue')) $('ncVenue').value = p.venue || '';
    if ($('ncArea')) $('ncArea').value = p.area || '';
    if ($('ncAddress')) $('ncAddress').value = p.address || '';
    if ($('ncMaps')) $('ncMaps').value = p.maps || '';
    if ($('ncLanguage')) $('ncLanguage').value = p.language || 'en';
    if ($('ncPhone')) $('ncPhone').value = p.phone || '';
    if ($('ncShareImgWanted')) $('ncShareImgWanted').value = p.shareImageWanted || 'no';
  }

  function handleParseDetailsClick() {
    const raw = $('ncPasteInput')?.value || '';
    if (!raw.trim()) {
      deps.showAlert('Paste details first.', 'error');
      return;
    }
    const parsed = parseDetailsText(raw);
    fillNewClientFormFromParsed(parsed);

    const box = $('ncUnparsedBox');
    if (box) {
      if (parsed.unparsed.length) {
        box.style.display = 'block';
        box.textContent = 'Not understood (check manually): ' + parsed.unparsed.join(' | ');
      } else {
        box.style.display = 'none';
        box.textContent = '';
      }
    }
    deps.showAlert('Parsed details into confirmation form.', 'success');
  }

  function loadSheetText(rawText) {
    const { headers, rows } = parseDelimitedSheet(rawText);
    sheetHeaders = headers;
    sheetRows = rows;
    const sel = $('ncSheetRowSelect');
    if (!sel) return;
    sel.textContent = '';
    if (!rows.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No data rows found.';
      sel.appendChild(opt);
      return;
    }
    rows.forEach((r, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      const previewLabel = Object.values(r).filter(Boolean).slice(0, 3).join(' · ');
      opt.textContent = `Row ${idx + 1}: ${previewLabel}`;
      sel.appendChild(opt);
    });
    if ($('ncSheetMapPreview')) {
      $('ncSheetMapPreview').textContent = `Detected columns: ${headers.join(', ')}`;
    }
  }

  async function handleCreateClientSubmit(e) {
    e.preventDefault();
    const client = deps.sb();
    if (!client) return;

    const ref = sanitize($('ncRef')?.value, 40);
    const clientName = sanitize($('ncClientName')?.value, 60);
    if (!ref || !clientName) {
      deps.showAlert('Site ID / Ref and Client Name are required.', 'error');
      return;
    }

    const parsed = {
      ref,
      first: $('ncFirst')?.value === 'bride' ? 'bride' : 'groom',
      groomFull: $('ncGroomFull')?.value || '',
      groomShort: $('ncGroomShort')?.value || '',
      groomFather: $('ncGroomFather')?.value || '',
      groomMother: $('ncGroomMother')?.value || '',
      brideFull: $('ncBrideFull')?.value || '',
      brideShort: $('ncBrideShort')?.value || '',
      brideFather: $('ncBrideFather')?.value || '',
      brideMother: $('ncBrideMother')?.value || '',
      date: $('ncDate')?.value || '',
      time: $('ncTime')?.value || '11:00 AM',
      venue: $('ncVenue')?.value || '',
      area: $('ncArea')?.value || '',
      address: $('ncAddress')?.value || '',
      maps: $('ncMaps')?.value || '',
      language: $('ncLanguage')?.value || 'en'
    };

    const cfg = buildDefaultConfig(parsed, ref);
    const payload = {
      ref,
      client_name: clientName,
      phone: sanitize($('ncPhone')?.value, 30) || null,
      template_slug: sanitize($('ncTemplate')?.value, 60) || null,
      status: 'building',
      event_date: parsed.date || null,
      config: cfg
    };

    const { data, error } = await client.from('projects').insert(payload).select('*').single();
    if (error) {
      if (isMissingTableError(error)) {
        if ($('clientsMissingTableAlert')) $('clientsMissingTableAlert').style.display = 'block';
        deps.showAlert('Run the new SQL in Supabase', 'error');
        return;
      }
      deps.showAlert('Failed to create client: ' + error.message, 'error');
      return;
    }

    projects.unshift(data);
    renderClientsTable();
    openClientEditor(data.id);
  }

  // ---------------------------------------------------------------------------
  // Editor: Form Sync, Auto-Derived Dates, Live iPhone Preview, Autosave
  // ---------------------------------------------------------------------------
  function buildPreviewData(cfg) {
    return {
      first: cfg.couple?.order === 'bride' ? 'bride' : 'groom',
      groom: cfg.couple?.groom?.shortName || '',
      bride: cfg.couple?.bride?.shortName || '',
      gf: cfg.couple?.groom?.father || '',
      gm: cfg.couple?.groom?.mother || '',
      bf: cfg.couple?.bride?.father || '',
      bm: cfg.couple?.bride?.mother || '',
      date: cfg.event?.date || '',
      time: cfg.event?.timeLabel || '',
      venue: cfg.venue?.name || '',
      area: cfg.venue?.area || ''
    };
  }

  function buildPreviewUrl(baseDemoUrl, cfg) {
    const base = baseDemoUrl || '/maroon-gold-template/index.html';
    const sep = base.includes('?') ? '&' : '?';
    const params = new URLSearchParams();
    params.set('preview', '1');
    Object.entries(buildPreviewData(cfg)).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    return `${base}${sep}${params.toString()}`;
  }

  function scalePreview() {
    const wrap = $('clEdPreviewWrap');
    const iframe = $('clEdPreviewIframe');
    if (!wrap || !iframe) return;
    const w = wrap.clientWidth || 280;
    const scale = Math.min(1, w / 402);
    iframe.style.width = '402px';
    iframe.style.height = '874px';
    iframe.style.transform = `scale(${scale})`;
    iframe.style.transformOrigin = 'top left';
    wrap.style.height = `${Math.round(874 * scale)}px`;
  }

  function updateLivePreview(reloadTemplate = false) {
    const iframe = $('clEdPreviewIframe');
    if (!iframe || !activeProject || !activeConfig) return;
    const tpl = (deps.getTemplates() || []).find((t) => t.slug === ($('clEdTemplate')?.value || activeProject.template_slug));
    const demoBase = tpl?.demo_url || '/maroon-gold-template/index.html';

    if (reloadTemplate || demoBase !== lastIframeBaseUrl) {
      lastIframeBaseUrl = demoBase;
      iframe.src = buildPreviewUrl(demoBase, activeConfig);
      scalePreview();
      return;
    }

    try {
      iframe.contentWindow?.postMessage({ type: 'nikwebs-preview', data: buildPreviewData(activeConfig) }, '*');
    } catch (_) {
      iframe.src = buildPreviewUrl(demoBase, activeConfig);
    }
  }

  function updateWaPreviewCard() {
    if (!activeConfig) return;
    if ($('clWaPreviewTitle')) $('clWaPreviewTitle').textContent = activeConfig.meta?.title || 'Wedding Invitation';
    if ($('clWaPreviewDesc')) $('clWaPreviewDesc').textContent = activeConfig.meta?.description || 'You are cordially invited';
    const urlStr = activeConfig.share?.siteUrl || $('clEdLiveSiteUrl')?.value || 'https://nikwebs.in';
    let host = 'nikwebs.in';
    try { host = new URL(urlStr).hostname; } catch (_) {}
    if ($('clWaPreviewDomain')) $('clWaPreviewDomain').textContent = host;
    if (shareImageDataUrl && $('clWaPreviewImg')) $('clWaPreviewImg').src = shareImageDataUrl;
  }

  function updateClientMessages() {
    if (!activeProject || !activeConfig) return;
    const g = activeConfig.couple?.groom?.shortName;
    const b = activeConfig.couple?.bride?.shortName;
    const couple = (activeConfig.couple?.order === 'bride' ? [b, g] : [g, b]).filter(Boolean).join(' & ') || activeProject.client_name;
    const tpl = (deps.getTemplates() || []).find((t) => t.slug === ($('clEdTemplate')?.value || activeProject.template_slug));
    const previewUrl = buildPreviewUrl(tpl?.demo_url || '', activeConfig);
    const liveUrl = $('clEdLiveSiteUrl')?.value || activeConfig.share?.siteUrl || '(live URL pending)';
    const phone = $('clEdPhone')?.value || activeProject.phone || '';

    const fill = (t) =>
      String(t || '')
        .replace(/\{couple\}/g, couple)
        .replace(/\{preview_url\}/g, previewUrl)
        .replace(/\{site_url\}/g, liveUrl);

    const previewMsg = fill(sharedSettings.msgPreview);
    const deliveryMsg = fill(sharedSettings.msgDelivery);

    if ($('clEdPreviewMsgText')) $('clEdPreviewMsgText').value = previewMsg;
    if ($('clEdDeliveryMsgText')) $('clEdDeliveryMsgText').value = deliveryMsg;
    if ($('clEdWaPreviewBtn')) $('clEdWaPreviewBtn').href = waUrl(phone, previewMsg);
    if ($('clEdWaDeliveryBtn')) $('clEdWaDeliveryBtn').href = waUrl(phone, deliveryMsg);
  }

  function runPreDeliveryChecks(cfg, project) {
    const c = cfg || buildDefaultConfig({});
    const blockers = [];
    const warnings = [];

    if (!c.couple?.groom?.shortName) blockers.push('Groom short name is missing.');
    if (!c.couple?.bride?.shortName) blockers.push('Bride short name is missing.');
    if (!c.event?.date) blockers.push('Event date is missing.');
    if (!c.venue?.name) blockers.push('Venue name is missing.');
    if (!c.guestbook?.siteId || c.guestbook.siteId.length < 3) blockers.push('Guestbook site_id (3–40 chars) is required.');

    if (c.venue?.mapsUrl && !/^https:\/\/(maps\.google\.|goo\.gl\/maps|www\.google\.com\/maps|maps\.app\.goo\.gl)/i.test(c.venue.mapsUrl)) {
      warnings.push('Google Maps link should be a valid https:// Google Maps URL.');
    } else if (!c.venue?.mapsUrl) {
      warnings.push('Google Maps link is empty.');
    }

    const siteUrl = c.share?.siteUrl || project?.site_url || '';
    if (!/^https:\/\//i.test(siteUrl)) {
      warnings.push('Canonical Site URL (https://...) is missing — needed for absolute og:image URL.');
    }
    if (!c.guestbook?.supabaseUrl || !c.guestbook?.publishableKey) {
      warnings.push('Shared Supabase URL / Publishable Key not set in Shared Settings.');
    }
    if (!shareImageBlob) {
      warnings.push('No 1200×630 share image attached yet.');
    }

    const listEl = $('clEdChecksList');
    if (listEl) {
      listEl.textContent = '';
      blockers.forEach((msg) => {
        const d = document.createElement('div');
        d.className = 'check-item check-blocker';
        d.textContent = `Blocker: ${msg}`;
        listEl.appendChild(d);
      });
      warnings.forEach((msg) => {
        const d = document.createElement('div');
        d.className = 'check-item check-warning';
        d.textContent = `Warning: ${msg}`;
        listEl.appendChild(d);
      });
      if (!blockers.length && !warnings.length) {
        const d = document.createElement('div');
        d.className = 'check-item check-ok';
        d.textContent = 'All pre-delivery checks passed.';
        listEl.appendChild(d);
      }
    }

    const override = Boolean($('clEdExportAnyway')?.checked);
    if ($('clEdDownloadZipBtn')) $('clEdDownloadZipBtn').disabled = blockers.length > 0 && !override;
    return { blockers, warnings };
  }

  function openClientEditor(projectId) {
    const p = projects.find((item) => item.id === projectId);
    if (!p) return;
    populateTemplateDropdowns();
    activeProject = p;
    activeConfig = normalizeConfig(p.config, p.ref);
    shareImageBlob = null;
    shareImageDataUrl = '';

    if ($('clEdTitle')) $('clEdTitle').textContent = `${p.ref} — ${p.client_name}`;
    if ($('clEdSaveState')) $('clEdSaveState').textContent = 'Saved';
    if ($('clEdDone')) $('clEdDone').checked = p.status === 'live' || p.status === 'archived';

    // 30-day post-event reminder
    const remBadge = $('clEd30DayReminder');
    if (remBadge) {
      const showRem = p.event_date && (Date.now() - new Date(p.event_date).getTime()) / 86400000 >= 30;
      remBadge.style.display = showRem ? 'inline-block' : 'none';
    }

    if ($('clEdMode')) $('clEdMode').value = activeConfig.isSample ? 'sample' : 'real';
    if ($('clEdTemplate')) $('clEdTemplate').value = p.template_slug || '';
    if ($('clEdThemePreset')) $('clEdThemePreset').value = activeConfig.themePreset || 'maroon-gold';
    if ($('clEdLang')) $('clEdLang').value = activeConfig.language || 'en';
    if ($('clEdPhone')) $('clEdPhone').value = p.phone || '';
    if ($('clEdLiveSiteUrl')) $('clEdLiveSiteUrl').value = p.site_url || activeConfig.share?.siteUrl || '';
    if ($('clEdNotes')) $('clEdNotes').value = p.notes || '';

    if ($('clEdOrder')) $('clEdOrder').value = activeConfig.couple.order;
    if ($('clEdGroomShort')) $('clEdGroomShort').value = activeConfig.couple.groom.shortName || '';
    if ($('clEdGroomFull')) $('clEdGroomFull').value = activeConfig.couple.groom.fullName || '';
    if ($('clEdGroomMonogram')) $('clEdGroomMonogram').value = activeConfig.couple.groom.monogram || '';
    if ($('clEdGroomPrefix')) $('clEdGroomPrefix').value = activeConfig.couple.groom.prefix || 'S/o';
    if ($('clEdGroomFather')) $('clEdGroomFather').value = activeConfig.couple.groom.father || '';
    if ($('clEdGroomMother')) $('clEdGroomMother').value = activeConfig.couple.groom.mother || '';

    if ($('clEdBrideShort')) $('clEdBrideShort').value = activeConfig.couple.bride.shortName || '';
    if ($('clEdBrideFull')) $('clEdBrideFull').value = activeConfig.couple.bride.fullName || '';
    if ($('clEdBrideMonogram')) $('clEdBrideMonogram').value = activeConfig.couple.bride.monogram || '';
    if ($('clEdBridePrefix')) $('clEdBridePrefix').value = activeConfig.couple.bride.prefix || 'D/o';
    if ($('clEdBrideFather')) $('clEdBrideFather').value = activeConfig.couple.bride.father || '';
    if ($('clEdBrideMother')) $('clEdBrideMother').value = activeConfig.couple.bride.mother || '';

    if ($('clEdDate')) $('clEdDate').value = activeConfig.event.date || p.event_date || '';
    if ($('clEdTime')) $('clEdTime').value = activeConfig.event.timeLabel || '';
    if ($('clEdWeekday')) $('clEdWeekday').value = activeConfig.event.weekday || '';
    if ($('clEdDateLabel')) $('clEdDateLabel').value = activeConfig.event.dateLabel || '';
    if ($('clEdMiniDate')) $('clEdMiniDate').value = activeConfig.event.miniDate || '';
    if ($('clEdIsoDateTime')) $('clEdIsoDateTime').value = activeConfig.event.isoDateTime || '';
    if ($('clEdTimezone')) $('clEdTimezone').value = activeConfig.event.timezoneLabel || 'Indian Standard Time';
    if ($('clEdCeremonyTitle')) $('clEdCeremonyTitle').value = activeConfig.event.ceremonyTitle || '';
    if ($('clEdCalendarTitle')) $('clEdCalendarTitle').value = activeConfig.event.calendarTitle || '';
    if ($('clEdCalendarDetails')) $('clEdCalendarDetails').value = activeConfig.event.calendarDetails || '';

    if ($('clEdVenue')) $('clEdVenue').value = activeConfig.venue.name || '';
    if ($('clEdArea')) $('clEdArea').value = activeConfig.venue.area || '';
    if ($('clEdAddress')) $('clEdAddress').value = activeConfig.venue.address || '';
    if ($('clEdMapsUrl')) $('clEdMapsUrl').value = activeConfig.venue.mapsUrl || '';
    if ($('clEdLat')) $('clEdLat').value = activeConfig.venue.lat || '';
    if ($('clEdLng')) $('clEdLng').value = activeConfig.venue.lng || '';
    if ($('clEdMapEmbedUrl')) $('clEdMapEmbedUrl').value = activeConfig.venue.mapEmbedUrl || '';

    if ($('clEdBismillah')) $('clEdBismillah').value = activeConfig.text.bismillah || '';
    if ($('clEdCoverEyebrow')) $('clEdCoverEyebrow').value = activeConfig.text.coverEyebrow || '';
    if ($('clEdCoverInvite')) $('clEdCoverInvite').value = activeConfig.text.coverInvite || '';
    if ($('clEdHeroEyebrow')) $('clEdHeroEyebrow').value = activeConfig.text.heroEyebrow || '';
    if ($('clEdHeroTagline')) $('clEdHeroTagline').value = activeConfig.text.heroTagline || '';
    if ($('clEdCeremonySubtitle')) $('clEdCeremonySubtitle').value = activeConfig.text.ceremonySubtitle || '';
    if ($('clEdFooterLine')) $('clEdFooterLine').value = activeConfig.text.footerLine || '';
    if ($('clEdDua')) $('clEdDua').value = activeConfig.text.dua || '';

    if ($('clEdSecCouple')) $('clEdSecCouple').checked = activeConfig.sections.couple !== false;
    if ($('clEdSecCeremony')) $('clEdSecCeremony').checked = activeConfig.sections.ceremony !== false;
    if ($('clEdSecVenue')) $('clEdSecVenue').checked = activeConfig.sections.venue !== false;
    if ($('clEdSecCountdown')) $('clEdSecCountdown').checked = activeConfig.sections.countdown !== false;
    if ($('clEdSecWishes')) $('clEdSecWishes').checked = activeConfig.sections.wishes !== false;

    if ($('clEdMetaTitle')) $('clEdMetaTitle').value = activeConfig.meta.title || '';
    if ($('clEdMetaDesc')) $('clEdMetaDesc').value = activeConfig.meta.description || '';
    if ($('clEdShareUrl')) $('clEdShareUrl').value = activeConfig.share.siteUrl || '';
    if ($('clEdShareImgInfo')) $('clEdShareImgInfo').textContent = 'No custom share image attached yet.';

    if ($('clEdSiteId')) $('clEdSiteId').value = activeConfig.guestbook.siteId || p.ref || '';
    if ($('clEdSbUrl')) $('clEdSbUrl').value = activeConfig.guestbook.supabaseUrl || sharedSettings.supabaseUrl || '';
    if ($('clEdSbKey')) $('clEdSbKey').value = activeConfig.guestbook.publishableKey || sharedSettings.publishableKey || '';

    if ($('clEdMissingPackNotice')) $('clEdMissingPackNotice').style.display = 'none';

    updateWaPreviewCard();
    updateClientMessages();
    runPreDeliveryChecks(activeConfig, activeProject);
    showClientsSubView('editor');
    updateLivePreview(true);
  }

  function readEditorIntoConfig(autoDeriveDate = false) {
    if (!activeConfig) return;
    activeConfig.isSample = $('clEdMode')?.value === 'sample';
    activeConfig.themePreset = sanitize($('clEdThemePreset')?.value, 30) || 'maroon-gold';
    activeConfig.language = sanitize($('clEdLang')?.value, 10) || 'en';

    activeConfig.couple.order = $('clEdOrder')?.value === 'bride' ? 'bride' : 'groom';
    const gShort = sanitize($('clEdGroomShort')?.value, 40);
    const bShort = sanitize($('clEdBrideShort')?.value, 40);
    activeConfig.couple.groom.shortName = gShort;
    activeConfig.couple.groom.fullName = sanitize($('clEdGroomFull')?.value, 60);
    activeConfig.couple.groom.monogram = sanitize($('clEdGroomMonogram')?.value, 3) || (gShort ? gShort.charAt(0).toUpperCase() : '');
    activeConfig.couple.groom.prefix = sanitize($('clEdGroomPrefix')?.value, 12);
    activeConfig.couple.groom.father = sanitize($('clEdGroomFather')?.value, 40);
    activeConfig.couple.groom.mother = sanitize($('clEdGroomMother')?.value, 40);
    activeConfig.couple.groom.parents = formatParentsString(activeConfig.couple.groom.prefix, activeConfig.couple.groom.father, activeConfig.couple.groom.mother);

    activeConfig.couple.bride.shortName = bShort;
    activeConfig.couple.bride.fullName = sanitize($('clEdBrideFull')?.value, 60);
    activeConfig.couple.bride.monogram = sanitize($('clEdBrideMonogram')?.value, 3) || (bShort ? bShort.charAt(0).toUpperCase() : '');
    activeConfig.couple.bride.prefix = sanitize($('clEdBridePrefix')?.value, 12);
    activeConfig.couple.bride.father = sanitize($('clEdBrideFather')?.value, 40);
    activeConfig.couple.bride.mother = sanitize($('clEdBrideMother')?.value, 40);
    activeConfig.couple.bride.parents = formatParentsString(activeConfig.couple.bride.prefix, activeConfig.couple.bride.father, activeConfig.couple.bride.mother);

    const ymd = sanitize($('clEdDate')?.value, 20);
    const timeLabel = sanitize($('clEdTime')?.value, 40);
    activeConfig.event.date = ymd;
    activeConfig.event.timeLabel = timeLabel;
    if (autoDeriveDate && ymd) {
      const derived = deriveEventDates(ymd, timeLabel);
      if ($('clEdWeekday')) $('clEdWeekday').value = derived.weekday;
      if ($('clEdDateLabel')) $('clEdDateLabel').value = derived.dateLabel;
      if ($('clEdMiniDate')) $('clEdMiniDate').value = derived.miniDate;
      if ($('clEdIsoDateTime')) $('clEdIsoDateTime').value = derived.isoDateTime;
    }
    activeConfig.event.weekday = sanitize($('clEdWeekday')?.value, 20);
    activeConfig.event.dateLabel = sanitize($('clEdDateLabel')?.value, 40);
    activeConfig.event.miniDate = sanitize($('clEdMiniDate')?.value, 24);
    activeConfig.event.isoDateTime = sanitize($('clEdIsoDateTime')?.value, 35);
    activeConfig.event.timezoneLabel = sanitize($('clEdTimezone')?.value, 40);
    activeConfig.event.ceremonyTitle = sanitize($('clEdCeremonyTitle')?.value, 60);
    activeConfig.event.calendarTitle = sanitize($('clEdCalendarTitle')?.value, 80);
    activeConfig.event.calendarDetails = sanitize($('clEdCalendarDetails')?.value, 240);

    activeConfig.venue.name = sanitize($('clEdVenue')?.value, 60);
    activeConfig.venue.area = sanitize($('clEdArea')?.value, 60);
    activeConfig.venue.address = sanitize($('clEdAddress')?.value, 120);
    activeConfig.venue.mapsUrl = sanitize($('clEdMapsUrl')?.value, 240);
    activeConfig.venue.lat = sanitize($('clEdLat')?.value, 20);
    activeConfig.venue.lng = sanitize($('clEdLng')?.value, 20);
    activeConfig.venue.mapEmbedUrl = sanitize($('clEdMapEmbedUrl')?.value, 300);

    activeConfig.text.bismillah = sanitize($('clEdBismillah')?.value, 120);
    activeConfig.text.coverEyebrow = sanitize($('clEdCoverEyebrow')?.value, 80);
    activeConfig.text.coverInvite = sanitize($('clEdCoverInvite')?.value, 80);
    activeConfig.text.heroEyebrow = sanitize($('clEdHeroEyebrow')?.value, 80);
    activeConfig.text.heroTagline = sanitize($('clEdHeroTagline')?.value, 80);
    activeConfig.text.ceremonySubtitle = sanitize($('clEdCeremonySubtitle')?.value, 240);
    activeConfig.text.footerLine = sanitize($('clEdFooterLine')?.value, 120);
    activeConfig.text.dua = sanitize($('clEdDua')?.value, 120);

    activeConfig.sections.couple = Boolean($('clEdSecCouple')?.checked);
    activeConfig.sections.ceremony = Boolean($('clEdSecCeremony')?.checked);
    activeConfig.sections.venue = Boolean($('clEdSecVenue')?.checked);
    activeConfig.sections.countdown = Boolean($('clEdSecCountdown')?.checked);
    activeConfig.sections.wishes = Boolean($('clEdSecWishes')?.checked);

    activeConfig.meta.title = sanitize($('clEdMetaTitle')?.value, 90);
    activeConfig.meta.description = sanitize($('clEdMetaDesc')?.value, 180);
    const shareUrl = sanitize($('clEdShareUrl')?.value || $('clEdLiveSiteUrl')?.value, 200);
    activeConfig.share.siteUrl = shareUrl;
    activeConfig.meta.siteUrl = shareUrl;

    activeConfig.guestbook.siteId = sanitize($('clEdSiteId')?.value, 40);
    activeConfig.guestbook.supabaseUrl = sanitize($('clEdSbUrl')?.value, 180);
    activeConfig.guestbook.publishableKey = sanitize($('clEdSbKey')?.value, 300);
  }

  function scheduleAutosave(templateChanged = false, autoDeriveDate = false) {
    readEditorIntoConfig(autoDeriveDate);
    updateWaPreviewCard();
    updateClientMessages();
    updateLivePreview(templateChanged);
    runPreDeliveryChecks(activeConfig, activeProject);
    if ($('clEdSaveState')) $('clEdSaveState').textContent = 'Saving...';
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(persistEditorChanges, 600);
  }

  async function persistEditorChanges() {
    if (!activeProject || !activeConfig) return;
    const client = deps.sb();
    if (!client) return;

    const payload = {
      config: activeConfig,
      template_slug: sanitize($('clEdTemplate')?.value, 60) || null,
      status: $('clEdDone')?.checked ? 'live' : 'building',
      site_url: sanitize($('clEdLiveSiteUrl')?.value, 200) || null,
      phone: sanitize($('clEdPhone')?.value, 30) || null,
      notes: sanitize($('clEdNotes')?.value, 2000),
      event_date: activeConfig.event.date || null,
      updated_at: new Date().toISOString()
    };

    const { data, error } = await client
      .from('projects')
      .update(payload)
      .eq('id', activeProject.id)
      .select('*')
      .single();

    if (error) {
      if ($('clEdSaveState')) $('clEdSaveState').textContent = 'Save failed';
      deps.showAlert('Autosave failed: ' + error.message, 'error');
      return;
    }
    activeProject = data;
    const idx = projects.findIndex((p) => p.id === data.id);
    if (idx >= 0) projects[idx] = data;
    if ($('clEdSaveState')) $('clEdSaveState').textContent = 'Saved';
  }

  // ---------------------------------------------------------------------------
  // Share Image 1200x630 JPG < 300 KB
  // ---------------------------------------------------------------------------
  function handleShareImageSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 630;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(1200 / img.width, 630 / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (1200 - dw) / 2, (630 - dh) / 2, dw, dh);

      const tryExport = (quality) => {
        canvas.toBlob(
          (blob) => {
            if (!blob) return;
            if (blob.size > 300 * 1024 && quality > 0.5) {
              tryExport(quality - 0.1);
              return;
            }
            shareImageBlob = blob;
            shareImageDataUrl = canvas.toDataURL('image/jpeg', quality);
            const kb = Math.round(blob.size / 1024);
            if ($('clEdShareImgInfo')) $('clEdShareImgInfo').textContent = `Ready: og-share.jpg (1200×630, ${kb} KB)`;
            updateWaPreviewCard();
            runPreDeliveryChecks(activeConfig, activeProject);
          },
          'image/jpeg',
          quality
        );
      };
      tryExport(0.84);
    };
    img.src = objUrl;
  }

  // ---------------------------------------------------------------------------
  // Export Site Zip & Delete Wishes
  // ---------------------------------------------------------------------------
  function shouldStripEntry(path) {
    const clean = String(path || '').replace(/^\/+/, '').toLowerCase();
    if (!clean) return true;
    if (clean.startsWith('tools/') || clean.includes('/tools/')) return true;
    if (clean.startsWith('docs/') || clean.includes('/docs/')) return true;
    if (clean.includes('.sample.') || clean.endsWith('sample-data.json') || clean.endsWith('readme.md')) return true;
    return false;
  }

  function buildSiteConfigJs(cfg) {
    return `// Generated by Nikwebs Clients Studio (schema v${SCHEMA_VERSION})\nwindow.SITE_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
  }

  function rewriteIndexHtmlMeta(html, cfg) {
    const title = (cfg.meta?.title || 'Wedding Invitation').replace(/[<>&]/g, '');
    const desc = (cfg.meta?.description || '').replace(/["<>]/g, '');
    const siteUrl = (cfg.share?.siteUrl || '').replace(/["<>]/g, '').replace(/\/$/, '');
    const imgUrl = siteUrl ? `${siteUrl}/og-share.jpg` : 'og-share.jpg';

    let out = String(html || '');
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
    out = out.replace(/(<meta\s+name=["']description["']\s+content=["'])[^"']*(["'])/i, `$1${desc}$2`);
    out = out.replace(/(<meta\s+property=["']og:title["']\s+content=["'])[^"']*(["'])/i, `$1${title.replace(/"/g, '')}$2`);
    out = out.replace(/(<meta\s+property=["']og:description["']\s+content=["'])[^"']*(["'])/i, `$1${desc}$2`);
    if (siteUrl) {
      out = out.replace(/(<meta\s+property=["']og:url["']\s+content=["'])[^"']*(["'])/i, `$1${siteUrl}$2`);
    }
    if (shareImageBlob || siteUrl) {
      out = out.replace(/(<meta\s+property=["']og:image["']\s+content=["'])[^"']*(["'])/i, `$1${imgUrl}$2`);
    }
    return out;
  }

  async function downloadClientSiteZip() {
    if (!window.JSZip || !activeProject || !activeConfig) return;
    const { blockers } = runPreDeliveryChecks(activeConfig, activeProject);
    if (blockers.length && !$('clEdExportAnyway')?.checked) {
      deps.showAlert('Fix blockers or check "Export anyway" first.', 'error');
      return;
    }

    const tplSlug = $('clEdTemplate')?.value || activeProject.template_slug;
    const tpl = (deps.getTemplates() || []).find((t) => t.slug === tplSlug);
    if (!tpl || !tpl.pack_path) {
      if ($('clEdMissingPackNotice')) $('clEdMissingPackNotice').style.display = 'block';
      deps.showAlert('Upload the template pack in Templates.', 'error');
      return;
    }

    if ($('clEdMissingPackNotice')) $('clEdMissingPackNotice').style.display = 'none';
    const client = deps.sb();
    const { data, error } = await client.storage.from('template-packs').download(tpl.pack_path);
    if (error || !data) {
      if ($('clEdMissingPackNotice')) $('clEdMissingPackNotice').style.display = 'block';
      deps.showAlert('Could not download template pack: ' + (error?.message || 'missing'), 'error');
      return;
    }

    const sourceZip = await window.JSZip.loadAsync(data);
    const outZip = new window.JSZip();
    for (const entryPath of Object.keys(sourceZip.files)) {
      const f = sourceZip.files[entryPath];
      if (f.dir || shouldStripEntry(entryPath)) continue;
      if (entryPath.toLowerCase().endsWith('index.html')) {
        outZip.file(entryPath, rewriteIndexHtmlMeta(await f.async('string'), activeConfig));
      } else {
        outZip.file(entryPath, await f.async('uint8array'));
      }
    }
    outZip.file('config/site.config.js', buildSiteConfigJs(activeConfig));
    if (shareImageBlob) outZip.file('og-share.jpg', shareImageBlob);

    const blob = await outZip.generateAsync({ type: 'blob' });
    const safeRef = sanitize(activeProject.ref || 'site', 30).replace(/[^a-zA-Z0-9_-]/g, '-');
    const safeClient = sanitize(activeProject.client_name || 'client', 30).replace(/[^a-zA-Z0-9_-]/g, '-');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeRef}-${safeClient}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    deps.showAlert(`Downloaded ${safeRef}-${safeClient}.zip`, 'success');
  }

  async function deleteWishesForClient() {
    if (!activeProject || !activeConfig) return;
    const siteId = activeConfig.guestbook?.siteId || activeProject.ref;
    if (!window.confirm(`Delete all wishes for site_id "${siteId}"?`)) return;
    const client = deps.sb();
    const { error } = await client.from('wishes').delete().eq('site_id', siteId);
    if (error) {
      deps.showAlert('Failed to delete wishes: ' + error.message, 'error');
      return;
    }
    deps.showAlert(`Deleted wishes for ${siteId}.`, 'success');
  }

  async function saveSharedSettings(e) {
    e.preventDefault();
    const client = deps.sb();
    const next = {
      supabaseUrl: sanitize($('csSbUrl')?.value, 180),
      publishableKey: sanitize($('csSbKey')?.value, 300),
      hostingNotes: sanitize($('csHostingNotes')?.value, 500),
      msgPreview: sanitize($('csMsgPreview')?.value, 500),
      msgDelivery: sanitize($('csMsgDelivery')?.value, 500)
    };
    const { error } = await client
      .from('site_settings')
      .upsert({ key: 'studio_settings', value: next }, { onConflict: 'key' });
    if (error) {
      deps.showAlert('Failed to save shared settings: ' + error.message, 'error');
      return;
    }
    sharedSettings = next;
    deps.showAlert('Shared settings saved.', 'success');
  }

  // ---------------------------------------------------------------------------
  // Event Wiring
  // ---------------------------------------------------------------------------
  function bindEvents() {
    if (initialized) return;
    initialized = true;

    $('clientsSearch')?.addEventListener('input', renderClientsTable);
    $('clientsExportCsvBtn')?.addEventListener('click', exportClientsCsv);
    $('clientsSettingsBtn')?.addEventListener('click', () => showClientsSubView('settings'));
    $('csBackBtn')?.addEventListener('click', () => showClientsSubView('list'));
    $('clientsSettingsForm')?.addEventListener('submit', saveSharedSettings);

    $('newClientBtn')?.addEventListener('click', () => {
      populateTemplateDropdowns();
      setNewClientMode('paste');
      $('newClientForm')?.reset();
      if ($('ncUnparsedBox')) $('ncUnparsedBox').style.display = 'none';
      showClientsSubView('new');
    });
    $('ncBackBtn')?.addEventListener('click', () => showClientsSubView('list'));
    $('ncModePasteBtn')?.addEventListener('click', () => setNewClientMode('paste'));
    $('ncModeSheetBtn')?.addEventListener('click', () => setNewClientMode('sheet'));
    $('ncModeManualBtn')?.addEventListener('click', () => setNewClientMode('manual'));
    $('ncParseBtn')?.addEventListener('click', handleParseDetailsClick);

    $('ncSheetFile')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => loadSheetText(String(reader.result || ''));
      reader.readAsText(f);
    });
    $('ncParseSheetBtn')?.addEventListener('click', () => loadSheetText($('ncSheetPaste')?.value || ''));
    $('ncApplySheetRowBtn')?.addEventListener('click', () => {
      const idx = Number($('ncSheetRowSelect')?.value);
      if (Number.isNaN(idx) || !sheetRows[idx]) return;
      fillNewClientFormFromParsed(mapSheetRowToParsed(sheetRows[idx]));
      deps.showAlert('Applied sheet row to form.', 'success');
    });
    $('newClientForm')?.addEventListener('submit', handleCreateClientSubmit);

    $('clEdBackBtn')?.addEventListener('click', () => {
      showClientsSubView('list');
      renderClientsTable();
    });
    $('clEdGoTemplatesBtn')?.addEventListener('click', () => {
      document.querySelector('.tab-btn[data-tab="templates"]')?.click();
    });

    $('clEdGenMapBtn')?.addEventListener('click', () => {
      const q = [sanitize($('clEdVenue')?.value, 60), sanitize($('clEdArea')?.value, 60)].filter(Boolean).join(', ');
      if (!q || !$('clEdMapsUrl')) return;
      $('clEdMapsUrl').value = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
      scheduleAutosave(false, false);
    });

    $('clEdGroomShort')?.addEventListener('input', () => {
      const v = sanitize($('clEdGroomShort')?.value, 40);
      if ($('clEdGroomMonogram') && v) $('clEdGroomMonogram').value = v.charAt(0).toUpperCase();
    });
    $('clEdBrideShort')?.addEventListener('input', () => {
      const v = sanitize($('clEdBrideShort')?.value, 40);
      if ($('clEdBrideMonogram') && v) $('clEdBrideMonogram').value = v.charAt(0).toUpperCase();
    });

    $('clEdDate')?.addEventListener('change', () => scheduleAutosave(false, true));
    $('clEdTime')?.addEventListener('input', () => scheduleAutosave(false, true));
    $('clEdTemplate')?.addEventListener('change', () => scheduleAutosave(true, false));

    const stdIds = [
      'clEdMode', 'clEdThemePreset', 'clEdLang', 'clEdPhone', 'clEdLiveSiteUrl', 'clEdNotes', 'clEdDone',
      'clEdOrder', 'clEdGroomShort', 'clEdGroomFull', 'clEdGroomMonogram', 'clEdGroomPrefix', 'clEdGroomFather', 'clEdGroomMother',
      'clEdBrideShort', 'clEdBrideFull', 'clEdBrideMonogram', 'clEdBridePrefix', 'clEdBrideFather', 'clEdBrideMother',
      'clEdWeekday', 'clEdDateLabel', 'clEdMiniDate', 'clEdIsoDateTime', 'clEdTimezone', 'clEdCeremonyTitle', 'clEdCalendarTitle', 'clEdCalendarDetails',
      'clEdVenue', 'clEdArea', 'clEdAddress', 'clEdMapsUrl', 'clEdLat', 'clEdLng', 'clEdMapEmbedUrl',
      'clEdBismillah', 'clEdCoverEyebrow', 'clEdCoverInvite', 'clEdHeroEyebrow', 'clEdHeroTagline', 'clEdCeremonySubtitle', 'clEdFooterLine', 'clEdDua',
      'clEdSecCouple', 'clEdSecCeremony', 'clEdSecVenue', 'clEdSecCountdown', 'clEdSecWishes',
      'clEdMetaTitle', 'clEdMetaDesc', 'clEdShareUrl', 'clEdSiteId', 'clEdSbUrl', 'clEdSbKey'
    ];
    stdIds.forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => scheduleAutosave(false, false));
      el.addEventListener('change', () => scheduleAutosave(false, false));
    });

    $('clEdShareImgFile')?.addEventListener('change', handleShareImageSelect);
    $('clEdExportAnyway')?.addEventListener('change', () => runPreDeliveryChecks(activeConfig, activeProject));
    $('clEdDownloadZipBtn')?.addEventListener('click', downloadClientSiteZip);
    $('clEdDeleteWishesBtn')?.addEventListener('click', deleteWishesForClient);

    $('clEdCopyPreviewMsgBtn')?.addEventListener('click', () => {
      navigator.clipboard?.writeText($('clEdPreviewMsgText')?.value || '').then(() => deps.showAlert('Preview message copied.', 'success'));
    });
    $('clEdCopyDeliveryMsgBtn')?.addEventListener('click', () => {
      navigator.clipboard?.writeText($('clEdDeliveryMsgText')?.value || '').then(() => deps.showAlert('Delivery message copied.', 'success'));
    });

    window.addEventListener('resize', scalePreview);
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'nikwebs-preview-ready' && activeConfig) {
        try {
          $('clEdPreviewIframe')?.contentWindow?.postMessage({ type: 'nikwebs-preview', data: buildPreviewData(activeConfig) }, '*');
        } catch (_) {}
      }
    });
  }

  window.ADMIN_CLIENTS = {
    init(injected) {
      if (injected) deps = { ...deps, ...injected };
      bindEvents();
      populateTemplateDropdowns();
      loadSharedSettings();
      loadClients();
    },
    parseDetailsText,
    parseDelimitedSheet,
    mapSheetRowToParsed,
    buildDefaultConfig,
    normalizeConfig,
    deriveEventDates,
    runPreDeliveryChecks,
    buildSiteConfigJs,
    rewriteIndexHtmlMeta,
    shouldStripEntry,
    buildPreviewUrl,
    isMissingTableError
  };
})();
