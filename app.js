/* ============================================================
   INFERNO — Limbus Company Story Archive
   Application Controller (app.js)
   ============================================================ */

(() => {
  'use strict';

  const STORAGE_KEY = 'inferno_archive_v4';
  const DEFAULT_STATE = {
    read: [],
    bookmarks: [],
    notes: {},
    highlights: {},
    lastRead: null,
    fontScale: 1.06,
    fontFamily: 'serif',
    sfxEnabled: true,
    reducedMotion: false
  };

  let state = loadState();
  let currentPage = 'index';
  let currentCantoId = null;
  let currentFilter = 'all';
  let currentSearch = '';
  let glossaryQuery = '';
  let constellationState = null;

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...parsed,
        read: Array.isArray(parsed.read) ? parsed.read : [],
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
        highlights: parsed.highlights && typeof parsed.highlights === 'object' ? parsed.highlights : {}
      };
    } catch {
      return { ...DEFAULT_STATE };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function showToast(msg, type = 'info') {
    const host = $('#toastHost');
    if (!host) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    host.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, 2600);
  }

  function applyTypography() {
    document.documentElement.style.setProperty('--story-scale', String(state.fontScale));
    document.documentElement.classList.toggle('story-sans', state.fontFamily === 'sans');
    const popVal = $('#popFontVal');
    if (popVal) popVal.textContent = `${Math.round(state.fontScale * 100)}%`;
    const label = state.fontFamily === 'sans' ? 'Sans' : 'Serif';
    const btnF = $('#btnFontFamily');
    const popF = $('#popFontFamily');
    if (btnF) btnF.textContent = label;
    if (popF) popF.textContent = label;
  }

  function applyMotionPreference() {
    document.documentElement.classList.toggle('reduced-motion', !!state.reducedMotion);
    const btn = $('#btnMotionToggle');
    const pop = $('#popMotionToggle');
    if (btn) btn.textContent = state.reducedMotion ? 'Tenang' : 'Gerak';
    if (pop) pop.textContent = state.reducedMotion ? 'Tenang' : 'Penuh';
    window.InfernoMotion?.setReducedMotion?.(!!state.reducedMotion);
  }

  function applySfxPreference() {
    const pop = $('#popSfxToggle');
    if (pop) pop.textContent = state.sfxEnabled ? 'Aktif' : 'Mati';
    window.InfernoMotion?.setSfxEnabled?.(!!state.sfxEnabled);
  }

  // ---------- Navigation & History API ----------
  const VALID_PAGES = new Set([
    'index', 'reader', 'persons', 'sinner-detail', 'relations',
    'timeline', 'glossary', 'quotes', 'lobocorp', 'libraryruina', 'stats'
  ]);

  function navigateTo(page, opts = {}) {
    const targetPage = VALID_PAGES.has(page) ? page : 'index';
    const { push = true, hash = null, cantoId = null, sinnerKey = null } = opts;

    if (currentPage === 'reader' && targetPage !== 'reader') {
      window.InfernoPlayer?.stopChapterPlayer?.();
      document.body.classList.remove('focus-mode');
    }

    currentPage = targetPage;
    $$('.page').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `page-${targetPage}`);
    });

    const navTarget = targetPage === 'reader' ? 'index' : (targetPage === 'sinner-detail' ? 'persons' : targetPage);
    $$('.nav-link').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === navTarget);
    });

    if (targetPage === 'index') {
      document.documentElement.style.removeProperty('--accent');
      window.InfernoMotion?.setAtmosphere?.('embers');
      renderContinueBox();
      renderArchive();
    } else if (targetPage === 'reader' && cantoId) {
      openCanto(cantoId, { push: false });
    } else if (targetPage === 'persons') {
      renderPersons();
    } else if (targetPage === 'sinner-detail' && sinnerKey) {
      renderSinnerDetail(sinnerKey);
    } else if (targetPage === 'relations') {
      renderRelations();
    } else if (targetPage === 'timeline') {
      renderTimeline();
    } else if (targetPage === 'glossary') {
      renderGlossary();
    } else if (targetPage === 'quotes') {
      renderQuotes();
    } else if (targetPage === 'lobocorp') {
      renderLoreStack('#lobocorpContent', typeof LOBOCORP_CONTENT !== 'undefined' ? LOBOCORP_CONTENT : []);
    } else if (targetPage === 'libraryruina') {
      renderLoreStack('#libraryruinaContent', typeof LIBRARYRUINA_CONTENT !== 'undefined' ? LIBRARYRUINA_CONTENT : []);
    } else if (targetPage === 'stats') {
      renderStats();
    }

    if (push) {
      const nextHash = hash || (targetPage === 'index' ? '#index' : `#${targetPage}`);
      try {
        history.pushState({ page: targetPage, cantoId, sinnerKey }, '', nextHash);
      } catch {
        window.location.hash = nextHash;
      }
    }

    window.scrollTo({ top: 0, behavior: state.reducedMotion ? 'auto' : 'smooth' });
    updateReadProgress();
    window.InfernoMotion?.initReaderChoreography?.($('#page-reader'));
  }

  function handleHashRoute(hashStr, push = false) {
    const clean = (hashStr || window.location.hash || '').replace(/^#/, '').trim();
    if (!clean || clean === 'index') {
      navigateTo('index', { push });
      return;
    }

    if (clean.startsWith('sinner-')) {
      const key = clean.slice('sinner-'.length);
      if (typeof SINNER_PROFILES !== 'undefined' && SINNER_PROFILES[key]) {
        navigateTo('sinner-detail', { push, sinnerKey: key, hash: `#${clean}` });
        return;
      }
    }

    if (typeof CANTOS !== 'undefined') {
      const canto = CANTOS.find((c) => c.id === clean);
      if (canto) {
        openCanto(canto.id, { push });
        return;
      }
    }

    if (VALID_PAGES.has(clean)) {
      navigateTo(clean, { push, hash: `#${clean}` });
      return;
    }

    navigateTo('index', { push: false });
  }

  // ---------- Index / Archive ----------
  function renderContinueBox() {
    const box = $('#continueBox');
    const titleEl = $('#continueTitle');
    const metaEl = $('#continueMeta');
    const card = $('#continueCard');
    if (!box || !card || typeof CANTOS === 'undefined') return;

    const target = CANTOS.find((c) => c.id === state.lastRead) || CANTOS[0];
    if (!target) {
      box.style.display = 'none';
      return;
    }
    box.style.display = '';
    if (metaEl) metaEl.textContent = state.lastRead ? `Lanjutkan membaca · ${target.num}` : `Mulai dari · ${target.num}`;
    if (titleEl) titleEl.textContent = target.title;
    card.onclick = () => openCanto(target.id);
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCanto(target.id);
      }
    };
  }

  function renderArchive() {
    const root = $('#archive');
    if (!root || typeof CANTOS === 'undefined') return;

    const q = currentSearch.trim().toLowerCase();
    const filtered = CANTOS.filter((c) => {
      if (currentFilter === 'canto' && c.group !== 'canto' && c.group !== 'prolog') return false;
      if (currentFilter === 'intervallo' && c.group !== 'intervallo') return false;
      if (currentFilter === 'unread' && state.read.includes(c.id)) return false;
      if (currentFilter === 'bookmarked' && !state.bookmarks.includes(c.id)) return false;

      if (!q) return true;
      const hay = `${c.num} ${c.title} ${c.subtitle || ''} ${c.focus || ''} ${c.quote || ''} ${c.song || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      root.innerHTML = `<div class="empty-state">Tidak ada bab yang cocok dengan filter atau pencarianmu.</div>`;
      return;
    }

    root.innerHTML = `<div class="archive-grid">${filtered.map((c) => {
      const isRead = state.read.includes(c.id);
      const isBookmarked = state.bookmarks.includes(c.id);
      const imgHtml = c.image
        ? `<img class="card-thumb" src="${escHtml(c.image)}" alt="${escHtml(c.title)}" loading="lazy">`
        : '';
      return `
        <article class="canto-card ${isRead ? 'is-read' : ''}" data-canto="${escHtml(c.id)}" style="--card-accent:${escHtml(c.accent || '#c9a24b')}">
          ${imgHtml}
          <div class="card-body">
            <div class="card-top-row">
              <span class="card-num">${escHtml(c.num)}</span>
              <div class="card-badges">
                ${isBookmarked ? '<span class="badge badge-gold">Bookmark</span>' : ''}
                ${isRead ? '<span class="badge badge-read">Selesai</span>' : ''}
              </div>
            </div>
            <h2 class="card-title">${escHtml(c.title)}</h2>
            ${c.subtitle ? `<div class="card-subtitle">${escHtml(c.subtitle)}</div>` : ''}
            <p class="card-focus">${escHtml(c.focus)}</p>
          </div>
        </article>
      `;
    }).join('')}</div>`;

    $$('.canto-card', root).forEach((card) => {
      card.addEventListener('click', () => openCanto(card.dataset.canto));
    });
    window.InfernoMotion?.animateArchiveCards?.(root);
  }

  function renderRoadmap() {
    const sec = $('#roadmapSection');
    if (!sec || typeof ROADMAP_PREVIEW === 'undefined') return;
    const items = Array.isArray(ROADMAP_PREVIEW.items) ? ROADMAP_PREVIEW.items : [];
    sec.innerHTML = `
      <div class="roadmap-header">
        <h2>${escHtml(ROADMAP_PREVIEW.heading || 'Peta Jalan Arsip')}</h2>
        <p>${escHtml(ROADMAP_PREVIEW.lead || '')}</p>
      </div>
      <div class="roadmap-grid">
        ${items.map((it) => `
          <div class="roadmap-card">
            <span class="roadmap-tag">${escHtml(it.tag || '')}</span>
            <h3>${escHtml(it.title || '')}</h3>
            <p>${escHtml(it.desc || '')}</p>
          </div>
        `).join('')}
      </div>
    `;
  }

  // ---------- Reader ----------
  function applyXref(htmlText) {
    if (typeof XREF === 'undefined' || !XREF) return htmlText;
    let out = htmlText;
    const keys = Object.keys(XREF).sort((a, b) => b.length - a.length);
    for (const term of keys) {
      const targetId = XREF[term];
      if (!targetId) continue;
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b(${escaped})\\b(?![^<]*>)`, 'i');
      out = out.replace(re, `<button type="button" class="xref-link" data-xref="${escHtml(targetId)}">$1</button>`);
    }
    return out;
  }

  function applySavedHighlights(htmlText, cantoId) {
    const list = state.highlights[cantoId] || [];
    let out = htmlText;
    for (const h of list) {
      if (!h.text) continue;
      const escaped = h.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(${escaped})(?![^<]*>)`);
      out = out.replace(re, `<mark class="user-hl" data-hl-id="${escHtml(h.id)}">$1</mark>`);
    }
    return out;
  }

  function openCanto(cantoId, opts = {}) {
    if (typeof CANTOS === 'undefined') return;
    const canto = CANTOS.find((c) => c.id === cantoId);
    if (!canto) return;

    const { push = true } = opts;
    currentCantoId = canto.id;
    state.lastRead = canto.id;
    saveState();

    window.InfernoMotion?.playChapterCurtain?.(canto);
    window.InfernoMotion?.setAtmosphere?.(canto.atmosphere || 'embers', canto.accent);

    if (canto.accent) {
      document.documentElement.style.setProperty('--accent', canto.accent);
    }

    currentPage = 'reader';
    $$('.page').forEach((sec) => sec.classList.toggle('active', sec.id === 'page-reader'));
    $$('.nav-link').forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === 'index'));

    // Header
    const rHeader = $('#rHeader');
    if (rHeader) {
      rHeader.innerHTML = `
        <div class="reader-emblem" aria-hidden="true">${escHtml(canto.sigil || '⏳')}</div>
        <div class="reader-num">${escHtml(canto.num)}</div>
        <h1 class="reader-title">${escHtml(canto.title)}</h1>
        ${canto.subtitle ? `<div class="reader-subtitle">${escHtml(canto.subtitle)}</div>` : ''}
        <p class="reader-focus">${escHtml(canto.focus || '')}</p>
        <div class="reader-meta-line">
          <span>${escHtml(canto.certainty || 'Arsip Kanon')}</span>
          ${canto.sinnerKey ? `<button type="button" class="meta-link" data-sinner="${escHtml(canto.sinnerKey)}">Profil Sinner &rarr;</button>` : ''}
        </div>
      `;
      const sBtn = $('.meta-link', rHeader);
      if (sBtn) {
        sBtn.addEventListener('click', () => {
          navigateTo('sinner-detail', { sinnerKey: sBtn.dataset.sinner, hash: `#sinner-${sBtn.dataset.sinner}` });
        });
      }
    }

    // Mini TOC & Story Body
    const rMiniToc = $('#rMiniToc');
    const rStoryBody = $('#rStoryBody');
    const sections = Array.isArray(canto.sections) ? canto.sections : [];

    if (rMiniToc) {
      rMiniToc.innerHTML = `
        <div class="toc-label">Daftar Bagian</div>
        ${sections.map((s, idx) => `<a class="toc-link" href="#sec-${idx}">${escHtml(s.heading)}</a>`).join('')}
      `;
    }

    if (rStoryBody) {
      rStoryBody.innerHTML = sections.map((s, idx) => {
        const paras = String(s.body || '')
          .split(/\n\n+/)
          .map((p) => {
            let html = escHtml(p.trim());
            html = applyXref(html);
            html = applySavedHighlights(html, canto.id);
            return `<p>${html}</p>`;
          })
          .join('');
        const hq = s.highlightQuote
          ? `<blockquote class="section-highlight">${escHtml(s.highlightQuote)}</blockquote>`
          : '';
        return `
          <section class="story-section" id="sec-${idx}">
            <h2>${escHtml(s.heading)}</h2>
            ${paras}
            ${hq}
          </section>
        `;
      }).join('');

      $$('.xref-link', rStoryBody).forEach((btn) => {
        btn.addEventListener('click', () => openCanto(btn.dataset.xref));
      });
    }

    // Quote Panel
    const rQuote = $('#rQuotePanel');
    if (rQuote) {
      if (canto.quote) {
        rQuote.style.display = '';
        rQuote.innerHTML = `
          <p>“${escHtml(canto.quote)}”</p>
          ${canto.quoteSpeaker ? `<footer>— ${escHtml(canto.quoteSpeaker)}</footer>` : ''}
        `;
      } else {
        rQuote.style.display = 'none';
      }
    }

    // Theme / OST Panel
    const rTheme = $('#rThemePanel');
    if (rTheme) {
      if (canto.song || canto.videoId || (Array.isArray(canto.tracks) && canto.tracks.length)) {
        rTheme.hidden = false;
        rTheme.style.display = '';
        rTheme.innerHTML = `
          <h3>Lagu Tema Puncak</h3>
          <p class="song-title">${escHtml(canto.song || 'OST Bab')} ${canto.songArtist ? `<span class="song-artist">— ${escHtml(canto.songArtist)}</span>` : ''}</p>
          ${canto.songNote ? `<p class="song-note">${escHtml(canto.songNote)}</p>` : ''}
          <div id="chapterPlayerSlot"></div>
        `;
        const slot = $('#chapterPlayerSlot', rTheme);
        if (slot && window.InfernoPlayer?.mountChapterPlayer) {
          window.InfernoPlayer.mountChapterPlayer(slot, canto);
        }
      } else {
        rTheme.hidden = true;
        rTheme.style.display = 'none';
      }
    }

    // Philosophy Panel
    const rPhil = $('#rPhilosophyPanel');
    if (rPhil) {
      if (canto.philosophy && canto.philosophy.body) {
        rPhil.style.display = '';
        rPhil.innerHTML = `
          <h3>${escHtml(canto.philosophy.label || 'Refleksi Filosofis')}</h3>
          <p>${escHtml(canto.philosophy.body)}</p>
        `;
      } else {
        rPhil.style.display = 'none';
      }
    }

    // Notes
    const rNotes = $('#rNotes');
    const notesSaved = $('#notesSaved');
    if (rNotes) {
      rNotes.value = state.notes[canto.id] || '';
      if (notesSaved) notesSaved.textContent = state.notes[canto.id] ? 'Tersimpan di browser.' : '';
    }

    // Action Bar state
    updateReaderButtons();

    // Footer Prev / Next
    const rFooter = $('#rFooterNav');
    if (rFooter) {
      const idx = CANTOS.findIndex((c) => c.id === canto.id);
      const prev = idx > 0 ? CANTOS[idx - 1] : null;
      const next = idx >= 0 && idx < CANTOS.length - 1 ? CANTOS[idx + 1] : null;
      rFooter.innerHTML = `
        ${prev ? `<button type="button" class="nav-pill" data-goto="${escHtml(prev.id)}">&larr; ${escHtml(prev.num)}: ${escHtml(prev.title)}</button>` : '<span></span>'}
        ${next ? `<button type="button" class="nav-pill" data-goto="${escHtml(next.id)}">${escHtml(next.num)}: ${escHtml(next.title)} &rarr;</button>` : '<span></span>'}
      `;
      $$('[data-goto]', rFooter).forEach((btn) => {
        btn.addEventListener('click', () => openCanto(btn.dataset.goto));
      });
    }

    if (push) {
      const nextHash = `#${canto.id}`;
      try {
        history.pushState({ page: 'reader', cantoId: canto.id }, '', nextHash);
      } catch {
        window.location.hash = nextHash;
      }
    }

    window.scrollTo({ top: 0, behavior: state.reducedMotion ? 'auto' : 'smooth' });
    updateReadProgress();
    window.InfernoMotion?.initReaderChoreography?.($('#page-reader'));
  }

  function updateReaderButtons() {
    if (!currentCantoId) return;
    const isBookmarked = state.bookmarks.includes(currentCantoId);
    const isRead = state.read.includes(currentCantoId);
    const btnBm = $('#btnBookmark');
    const btnRead = $('#btnMarkRead');
    if (btnBm) {
      btnBm.classList.toggle('active', isBookmarked);
      btnBm.textContent = isBookmarked ? 'Tersimpan' : 'Bookmark';
    }
    if (btnRead) {
      btnRead.classList.toggle('active', isRead);
      btnRead.textContent = isRead ? 'Sudah Dibaca ✓' : 'Tandai Selesai';
    }
  }

  // ---------- Dramatis Personae & Sinner Detail ----------
  function renderPersons() {
    const grid = $('#personsGrid');
    if (!grid || typeof PERSONS === 'undefined') return;
    const imgs = typeof PERSON_IMAGES !== 'undefined' ? PERSON_IMAGES : {};

    grid.innerHTML = PERSONS.map((p) => {
      const imgObj = imgs[p.name];
      const imgSrc = typeof imgObj === 'string' ? imgObj : (imgObj?.img || '');
      const imgPos = typeof imgObj === 'object' && imgObj?.pos ? imgObj.pos : 'center top';
      const hasDossier = !!(p.sinnerKey && typeof SINNER_PROFILES !== 'undefined' && SINNER_PROFILES[p.sinnerKey]);
      return `
        <article class="person-card ${hasDossier ? 'has-dossier' : ''}" ${hasDossier ? `data-sinner="${escHtml(p.sinnerKey)}"` : ''}>
          <div class="person-avatar">
            ${imgSrc ? `<img src="${escHtml(imgSrc)}" alt="${escHtml(p.name)}" style="object-position:${escHtml(imgPos)}" loading="lazy">` : `<span>${escHtml(p.name.slice(0, 2).toUpperCase())}</span>`}
          </div>
          <div class="person-info">
            <div class="person-role">${escHtml(p.role || '')}</div>
            <h3 class="person-name">${escHtml(p.name)}</h3>
            <p class="person-desc">${escHtml(p.desc || '')}</p>
            ${hasDossier ? '<span class="person-link-hint">Buka Dossier Sinner &rarr;</span>' : ''}
          </div>
        </article>
      `;
    }).join('');

    $$('.person-card[data-sinner]', grid).forEach((card) => {
      card.addEventListener('click', () => {
        const key = card.dataset.sinner;
        navigateTo('sinner-detail', { sinnerKey: key, hash: `#sinner-${key}` });
      });
    });
  }

  function renderSinnerDetail(key) {
    const profile = typeof SINNER_PROFILES !== 'undefined' ? SINNER_PROFILES[key] : null;
    const titleEl = $('#sdTitle');
    const focusEl = $('#sdFocus');
    const bodyEl = $('#sdBody');
    if (!profile || !bodyEl) {
      if (bodyEl) bodyEl.innerHTML = '<div class="empty-state">Profil Sinner tidak ditemukan.</div>';
      return;
    }

    if (titleEl) titleEl.textContent = profile.name || 'Profil Sinner';
    if (focusEl) focusEl.textContent = profile.subtitle || profile.origin || '';

    const imgs = typeof PERSON_IMAGES !== 'undefined' ? PERSON_IMAGES : {};
    const imgObj = imgs[profile.name];
    const imgSrc = typeof imgObj === 'string' ? imgObj : (imgObj?.img || profile.image || '');

    bodyEl.innerHTML = `
      <div class="lore-card sinner-hero-card">
        ${imgSrc ? `<img class="sinner-portrait" src="${escHtml(imgSrc)}" alt="${escHtml(profile.name)}">` : ''}
        <div>
          <h2>${escHtml(profile.name)}</h2>
          ${profile.origin ? `<p class="sinner-origin">Asal Sastra: ${escHtml(profile.origin)}</p>` : ''}
          ${profile.conflict ? `<p>${escHtml(profile.conflict)}</p>` : ''}
          ${profile.cantoId ? `<button type="button" class="btn-primary" data-open-canto="${escHtml(profile.cantoId)}">Baca Canto Terkait &rarr;</button>` : ''}
        </div>
      </div>
      ${(profile.sections || []).map((s) => `
        <div class="lore-card">
          <h3>${escHtml(s.heading)}</h3>
          <p>${escHtml(s.body)}</p>
        </div>
      `).join('')}
    `;

    $$('[data-open-canto]', bodyEl).forEach((btn) => {
      btn.addEventListener('click', () => openCanto(btn.dataset.openCanto));
    });
  }

  // ---------- Interactive Constellation Graph ----------
  function renderRelations() {
    const canvas = $('#constellationCanvas');
    const infoCard = $('#constellationInfo');
    if (!canvas || typeof RELATIONS === 'undefined') return;

    const ctx = canvas.getContext('2d');
    const wrap = canvas.parentElement;
    const w = wrap ? wrap.clientWidth : 900;
    const h = wrap ? Math.max(460, wrap.clientHeight) : 540;
    canvas.width = w;
    canvas.height = h;

    if (!constellationState || constellationState.w !== w) {
      const nodeNames = Array.from(new Set(RELATIONS.flatMap((r) => [r.from, r.to])));
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.36;
      const nodes = nodeNames.map((name, i) => {
        const angle = (i / nodeNames.length) * Math.PI * 2;
        return {
          name,
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          r: 8
        };
      });
      constellationState = { w, h, nodes, dragging: null, hovered: null, selected: null };
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const { nodes, hovered, selected } = constellationState;
      const activeNode = hovered || selected;

      RELATIONS.forEach((rel) => {
        const a = nodes.find((n) => n.name === rel.from);
        const b = nodes.find((n) => n.name === rel.to);
        if (!a || !b) return;
        const isHot = activeNode && (a.name === activeNode.name || b.name === activeNode.name);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = isHot ? 'rgba(230, 195, 115, 0.85)' : 'rgba(201, 162, 75, 0.22)';
        ctx.lineWidth = isHot ? 2 : 1;
        ctx.stroke();
      });

      nodes.forEach((n) => {
        const isHot = activeNode && n.name === activeNode.name;
        ctx.beginPath();
        ctx.arc(n.x, n.y, isHot ? 11 : n.r, 0, Math.PI * 2);
        ctx.fillStyle = isHot ? '#e6c373' : '#c9a24b';
        ctx.fill();
        ctx.strokeStyle = '#08070b';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = '12px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = isHot ? '#efe7d6' : '#cfc4ae';
        ctx.textAlign = 'center';
        ctx.fillText(n.name, n.x, n.y - 14);
      });
    }

    function hitTest(mx, my) {
      return constellationState.nodes.find((n) => Math.hypot(n.x - mx, n.y - my) <= 16) || null;
    }

    function updateInfo(node) {
      if (!infoCard || !node) return;
      const links = RELATIONS.filter((r) => r.from === node.name || r.to === node.name);
      infoCard.innerHTML = `
        <h3>${escHtml(node.name)}</h3>
        <ul class="constellation-list">
          ${links.map((l) => {
            const other = l.from === node.name ? l.to : l.from;
            return `<li><strong>${escHtml(other)}</strong> — ${escHtml(l.label || '')}</li>`;
          }).join('')}
        </ul>
      `;
    }

    canvas.onmousedown = (e) => {
      const rect = canvas.getBoundingClientRect();
      const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        constellationState.dragging = hit;
        constellationState.selected = hit;
        updateInfo(hit);
        draw();
      }
    };

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (constellationState.dragging) {
        constellationState.dragging.x = Math.max(24, Math.min(canvas.width - 24, mx));
        constellationState.dragging.y = Math.max(24, Math.min(canvas.height - 24, my));
        draw();
        return;
      }
      const hit = hitTest(mx, my);
      if (hit !== constellationState.hovered) {
        constellationState.hovered = hit;
        canvas.style.cursor = hit ? 'pointer' : 'default';
        draw();
      }
    };

    window.addEventListener('mouseup', () => {
      if (constellationState) constellationState.dragging = null;
    });

    const resetBtn = $('#resetGraphBtn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        constellationState = null;
        renderRelations();
      };
    }

    draw();
  }

  // ---------- Timeline, Glossary, Quotes, Lore, Stats ----------
  function renderTimeline() {
    const wrap = $('#timelineWrap');
    if (!wrap || typeof CANTOS === 'undefined') return;
    wrap.innerHTML = CANTOS.map((c) => `
      <div class="timeline-item" data-canto="${escHtml(c.id)}">
        <div class="timeline-dot"></div>
        <div class="timeline-content">
          <span class="card-num">${escHtml(c.num)}</span>
          <h3>${escHtml(c.title)}</h3>
          <p>${escHtml(c.focus || '')}</p>
        </div>
      </div>
    `).join('');
    $$('.timeline-item', wrap).forEach((el) => {
      el.addEventListener('click', () => openCanto(el.dataset.canto));
    });
  }

  function renderGlossary() {
    const wrap = $('#glossaryWrap');
    if (!wrap || typeof GLOSSARY === 'undefined') return;
    const q = glossaryQuery.trim().toLowerCase();
    const items = GLOSSARY.filter((g) => !q || `${g.term} ${g.def}`.toLowerCase().includes(q));
    wrap.innerHTML = items.map((g) => `
      <article class="glossary-card">
        <h3>${escHtml(g.term)}</h3>
        <p>${escHtml(g.def)}</p>
      </article>
    `).join('');
  }

  function renderQuotes() {
    const wrap = $('#quotesWrap');
    if (!wrap || typeof CANTOS === 'undefined') return;
    wrap.innerHTML = CANTOS.filter((c) => c.quote).map((c) => `
      <blockquote class="quote-card" data-canto="${escHtml(c.id)}">
        <p>“${escHtml(c.quote)}”</p>
        <footer>
          <span>${escHtml(c.quoteSpeaker || 'Anonim')}</span>
          <span>${escHtml(c.num)} · ${escHtml(c.title)}</span>
        </footer>
      </blockquote>
    `).join('');
    $$('.quote-card', wrap).forEach((el) => {
      el.addEventListener('click', () => openCanto(el.dataset.canto));
    });
  }

  function renderLoreStack(selector, items) {
    const wrap = $(selector);
    if (!wrap) return;
    wrap.innerHTML = (items || []).map((item) => `
      <article class="lore-card">
        <h2>${escHtml(item.heading || item.title || '')}</h2>
        <p>${escHtml(item.body || '')}</p>
      </article>
    `).join('');
  }

  function renderStats() {
    const wrap = $('#statsWrap');
    const bmWrap = $('#bookmarksWrap');
    const total = typeof CANTOS !== 'undefined' ? CANTOS.length : 0;
    const hlCount = Object.values(state.highlights).reduce((acc, arr) => acc + (arr?.length || 0), 0);
    const noteCount = Object.values(state.notes).filter((v) => v && v.trim()).length;

    if (wrap) {
      wrap.innerHTML = `
        <div class="stat-card"><div class="stat-val">${state.read.length}/${total}</div><div class="stat-label">Bab Selesai Dibaca</div></div>
        <div class="stat-card"><div class="stat-val">${state.bookmarks.length}</div><div class="stat-label">Bookmark Tersimpan</div></div>
        <div class="stat-card"><div class="stat-val">${hlCount}</div><div class="stat-label">Sorotan Teks</div></div>
        <div class="stat-card"><div class="stat-val">${noteCount}</div><div class="stat-label">Catatan Pribadi</div></div>
      `;
    }

    if (bmWrap && typeof CANTOS !== 'undefined') {
      const bms = CANTOS.filter((c) => state.bookmarks.includes(c.id));
      bmWrap.innerHTML = bms.length
        ? bms.map((c) => `<button type="button" class="nav-pill" data-canto="${escHtml(c.id)}">${escHtml(c.num)}: ${escHtml(c.title)}</button>`).join('')
        : '<p class="empty-inline">Belum ada bookmark tersimpan.</p>';
      $$('[data-canto]', bmWrap).forEach((btn) => {
        btn.addEventListener('click', () => openCanto(btn.dataset.canto));
      });
    }
  }

  // ---------- Command Palette (Ctrl+K) ----------
  function openCmdPalette() {
    const overlay = $('#cmdOverlay');
    const input = $('#cmdInput');
    if (!overlay || !input) return;
    overlay.classList.add('open');
    input.value = '';
    renderCmdResults('');
    setTimeout(() => input.focus(), 20);
  }

  function closeCmdPalette() {
    const overlay = $('#cmdOverlay');
    if (overlay) overlay.classList.remove('open');
  }

  function renderCmdResults(query) {
    const res = $('#cmdResults');
    if (!res) return;
    const q = query.trim().toLowerCase();
    const items = [];

    if (typeof CANTOS !== 'undefined') {
      CANTOS.forEach((c) => {
        if (!q || `${c.num} ${c.title} ${c.focus}`.toLowerCase().includes(q)) {
          items.push({ type: 'Bab', label: `${c.num} — ${c.title}`, action: () => openCanto(c.id) });
        }
      });
    }
    if (typeof PERSONS !== 'undefined') {
      PERSONS.forEach((p) => {
        if (!q || `${p.name} ${p.role}`.toLowerCase().includes(q)) {
          items.push({
            type: 'Tokoh',
            label: `${p.name} (${p.role})`,
            action: () => p.sinnerKey
              ? navigateTo('sinner-detail', { sinnerKey: p.sinnerKey, hash: `#sinner-${p.sinnerKey}` })
              : navigateTo('persons', { hash: '#persons' })
          });
        }
      });
    }
    if (typeof GLOSSARY !== 'undefined') {
      GLOSSARY.forEach((g) => {
        if (!q || g.term.toLowerCase().includes(q)) {
          items.push({ type: 'Glosarium', label: g.term, action: () => navigateTo('glossary', { hash: '#glossary' }) });
        }
      });
    }

    const slice = items.slice(0, 12);
    res.innerHTML = slice.length
      ? slice.map((it, i) => `<button type="button" class="cmd-item" data-idx="${i}"><span class="cmd-type">${escHtml(it.type)}</span><span>${escHtml(it.label)}</span></button>`).join('')
      : '<div class="empty-state">Tidak ada hasil.</div>';

    $$('.cmd-item', res).forEach((btn, i) => {
      btn.addEventListener('click', () => {
        closeCmdPalette();
        slice[i].action();
      });
    });
  }

  // ---------- Reading Progress ----------
  function updateReadProgress() {
    const fill = $('#readProgressFill');
    if (!fill) return;
    const doc = document.documentElement;
    const scrollTop = window.scrollY || doc.scrollTop || 0;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const pct = Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100));
    fill.style.width = `${pct.toFixed(1)}%`;
  }

  // ---------- Event Wiring ----------
  function bindEvents() {
    $$('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nav = btn.dataset.nav;
        navigateTo(nav, { hash: `#${nav}` });
      });
    });

    $('#heroJumpCantoX')?.addEventListener('click', () => openCanto('canto10'));
    $('#heroOpenJukebox')?.addEventListener('click', () => window.InfernoPlayer?.openJukebox?.());
    $('#btnJukebox')?.addEventListener('click', () => window.InfernoPlayer?.openJukebox?.());
    $('#btnCmdPalette')?.addEventListener('click', openCmdPalette);
    $('#cmdClose')?.addEventListener('click', closeCmdPalette);
    $('#cmdOverlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'cmdOverlay') closeCmdPalette();
    });
    $('#cmdInput')?.addEventListener('input', (e) => renderCmdResults(e.target.value));

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmdPalette();
      } else if (e.key === 'Escape') {
        closeCmdPalette();
        const pop = $('#settingsPopover');
        if (pop && !pop.hidden) {
          pop.hidden = true;
          $('#btnSettings')?.setAttribute('aria-expanded', 'false');
        }
      }
    });

    // Settings popover
    $('#btnSettings')?.addEventListener('click', () => {
      const pop = $('#settingsPopover');
      const btn = $('#btnSettings');
      if (!pop || !btn) return;
      pop.hidden = !pop.hidden;
      btn.setAttribute('aria-expanded', String(!pop.hidden));
    });

    const changeFont = (delta) => {
      state.fontScale = Math.min(1.4, Math.max(0.85, Number((state.fontScale + delta).toFixed(2))));
      saveState();
      applyTypography();
    };
    const toggleFamily = () => {
      state.fontFamily = state.fontFamily === 'serif' ? 'sans' : 'serif';
      saveState();
      applyTypography();
    };
    const toggleMotion = () => {
      state.reducedMotion = !state.reducedMotion;
      saveState();
      applyMotionPreference();
      showToast(state.reducedMotion ? 'Mode gerak tenang aktif.' : 'Mode gerak penuh aktif.');
    };
    const toggleSfx = () => {
      state.sfxEnabled = !state.sfxEnabled;
      saveState();
      applySfxPreference();
    };

    $('#btnFontDown')?.addEventListener('click', () => changeFont(-0.06));
    $('#btnFontUp')?.addEventListener('click', () => changeFont(0.06));
    $('#popFontDown')?.addEventListener('click', () => changeFont(-0.06));
    $('#popFontUp')?.addEventListener('click', () => changeFont(0.06));
    $('#btnFontFamily')?.addEventListener('click', toggleFamily);
    $('#popFontFamily')?.addEventListener('click', toggleFamily);
    $('#btnMotionToggle')?.addEventListener('click', toggleMotion);
    $('#popMotionToggle')?.addEventListener('click', toggleMotion);
    $('#popSfxToggle')?.addEventListener('click', toggleSfx);

    $('#btnFocusMode')?.addEventListener('click', () => {
      document.body.classList.toggle('focus-mode');
      showToast(document.body.classList.contains('focus-mode') ? 'Mode fokus aktif.' : 'Mode fokus dimatikan.');
    });

    $('#btnBookmark')?.addEventListener('click', () => {
      if (!currentCantoId) return;
      const idx = state.bookmarks.indexOf(currentCantoId);
      if (idx >= 0) {
        state.bookmarks.splice(idx, 1);
        showToast('Bookmark dihapus.');
      } else {
        state.bookmarks.push(currentCantoId);
        showToast('Bab disimpan ke bookmark.');
      }
      saveState();
      updateReaderButtons();
    });

    $('#btnMarkRead')?.addEventListener('click', (e) => {
      if (!currentCantoId) return;
      if (!state.read.includes(currentCantoId)) {
        state.read.push(currentCantoId);
        saveState();
        updateReaderButtons();
        window.InfernoMotion?.fireGoldenBurst?.(e.clientX, e.clientY);
        showToast('Bab ditandai selesai dibaca!');
      } else {
        state.read = state.read.filter((id) => id !== currentCantoId);
        saveState();
        updateReaderButtons();
        showToast('Tanda selesai dibaca dihapus.');
      }
    });

    $('#rNotes')?.addEventListener('input', (e) => {
      if (!currentCantoId) return;
      state.notes[currentCantoId] = e.target.value;
      saveState();
      const ns = $('#notesSaved');
      if (ns) ns.textContent = 'Tersimpan otomatis.';
    });

    // Archive search & filter
    $('#archiveSearch')?.addEventListener('input', (e) => {
      currentSearch = e.target.value;
      renderArchive();
    });
    $$('#arcFilter .seg-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        $$('#arcFilter .seg-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        currentFilter = tab.dataset.filter || 'all';
        renderArchive();
      });
    });

    $('#glossarySearch')?.addEventListener('input', (e) => {
      glossaryQuery = e.target.value;
      renderGlossary();
    });

    $('#resetDataBtn')?.addEventListener('click', () => {
      state = { ...DEFAULT_STATE };
      saveState();
      renderStats();
      showToast('Progres lokal telah direset.');
    });

    // Text highlight popup
    const hlPopup = $('#hlPopup');
    document.addEventListener('mouseup', () => {
      if (!hlPopup || currentPage !== 'reader') return;
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (text.length >= 4 && text.length <= 240 && $('#rStoryBody')?.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        hlPopup.style.left = `${Math.max(12, rect.left + rect.width / 2 - 48)}px`;
        hlPopup.style.top = `${Math.max(12, rect.top + window.scrollY - 40)}px`;
        hlPopup.classList.add('visible');
        hlPopup.onclick = () => {
          if (!currentCantoId) return;
          state.highlights[currentCantoId] = state.highlights[currentCantoId] || [];
          state.highlights[currentCantoId].push({ id: Date.now().toString(36), text });
          saveState();
          hlPopup.classList.remove('visible');
          sel.removeAllRanges();
          openCanto(currentCantoId, { push: false });
          showToast('Teks disorot.');
        };
      } else {
        hlPopup.classList.remove('visible');
      }
    });

    window.addEventListener('scroll', updateReadProgress, { passive: true });
    window.addEventListener('popstate', () => handleHashRoute(window.location.hash, false));
    window.addEventListener('hashchange', () => handleHashRoute(window.location.hash, false));
  }

  // ---------- Init ----------
  function init() {
    applyTypography();
    applyMotionPreference();
    applySfxPreference();
    bindEvents();
    renderRoadmap();
    handleHashRoute(window.location.hash, false);
    window.InfernoMotion?.init?.();
    window.InfernoPlayer?.init?.();

    const splash = $('#splashScreen');
    if (splash) {
      const dismissSplash = () => {
        splash.classList.add('hidden');
        splash.style.pointerEvents = 'none';
      };
      splash.addEventListener('click', dismissSplash, { once: true });
      setTimeout(dismissSplash, state.reducedMotion ? 300 : 2000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
