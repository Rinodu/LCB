/* ============================================================
   INFERNO — Limbus Company Story Archive (app.js)
   Modular Core Application built on 0ed96a8 + Wave 6 Overhaul
   ============================================================ */
(function () {
  'use strict';

  const STORAGE = {
    read: 'limbus-read',
    bookmarks: 'limbus-bookmarks',
    notes: 'limbus-notes',
    highlights: 'limbus-highlights',
    lastPos: 'limbus-last-pos',
    fontScale: 'limbus-font-scale',
    fontFamily: 'limbus-font-family',
    sfx: 'limbus-sfx'
  };

  let currentPage = 'index';
  let currentCantoId = null;
  let activeFilter = 'all';
  let searchQuery = '';
  let sfxEnabled = localStorage.getItem(STORAGE.sfx) !== 'false';
  let fontScale = parseFloat(localStorage.getItem(STORAGE.fontScale) || '1.06') || 1.06;
  let fontFamily = localStorage.getItem(STORAGE.fontFamily) || 'serif';
  let audioCtx = null;
  let constellationState = null;
  let constellationRAF = null;

  // ---------- Storage Helpers ----------
  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }
  function getReadSet() { return new Set(readJSON(STORAGE.read, [])); }
  function getBookmarks() { return new Set(readJSON(STORAGE.bookmarks, [])); }
  function getNotes() { return readJSON(STORAGE.notes, {}); }
  function getHighlights() { return readJSON(STORAGE.highlights, {}); }

  function hexToRgb(hex) {
    const m = (hex || '#c9a24b').replace('#', '').match(/.{1,2}/g);
    if (!m || m.length < 3) return '201, 162, 75';
    return m.slice(0, 3).map(x => parseInt(x, 16)).join(', ');
  }

  function setAccent(hex) {
    document.documentElement.style.setProperty('--accent', hex || '#c9a24b');
    document.documentElement.style.setProperty('--accent-rgb', hexToRgb(hex));
  }

  function estimateReadTime(canto) {
    const words = (canto.sections || []).reduce((acc, s) => acc + (s.p || []).join(' ').split(/\s+/).length, 0);
    return Math.max(2, Math.round(words / 185));
  }

  function showToast(msg) {
    const box = document.getElementById('toastContainer');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  // ---------- Web Audio Clockwork SFX ----------
  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }
  function playTone(freq, dur, type, vol) {
    if (!sfxEnabled) return;
    try {
      ensureAudio();
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol || 0.04, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }
  function sfxTick() { playTone(880, 0.045, 'triangle', 0.025); }
  function sfxChime() {
    playTone(523.25, 0.22, 'sine', 0.03);
    setTimeout(() => playTone(659.25, 0.26, 'sine', 0.025), 70);
  }

  // ---------- Emblem SVG Builder ----------
  function buildEmblemSvg(canto) {
    const col = canto.accent || '#c9a24b';
    return `<svg viewBox="0 0 80 80" width="56" height="56" aria-hidden="true">
      <circle class="em-draw" cx="40" cy="40" r="34" fill="none" stroke="${col}" stroke-width="1.6"/>
      <polygon class="em-draw" points="40,10 66,56 14,56" fill="none" stroke="${col}" stroke-width="1.2" opacity="0.75"/>
      <circle cx="40" cy="40" r="4" fill="${col}"/>
    </svg>`;
  }

  // ---------- Page Routing & History ----------
  function closeAllOverlays() {
    const cmd = document.getElementById('cmdOverlay');
    if (cmd) cmd.classList.remove('open');
    const pop = document.getElementById('settingsPopover');
    if (pop) pop.classList.remove('open');
    if (window.InfernoPlayer) window.InfernoPlayer.closeJukebox();
  }

  function showPage(name, pushHash = true) {
    closeAllOverlays();
    if (currentPage === 'reader' && name !== 'reader' && window.InfernoPlayer) {
      window.InfernoPlayer.stopChapterPlayer();
    }

    currentPage = name;
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const target = document.getElementById('page-' + name);
    if (target) {
      target.classList.add('active');
      if (window.InfernoMotion) window.InfernoMotion.animatePageEnter(target);
    }

    document.querySelectorAll('.nav-link').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.nav === name);
    });

    if (name !== 'reader') {
      const bg = document.getElementById('sinnerBg');
      if (bg) bg.classList.remove('visible');
      setAccent('#c9a24b');
      if (window.InfernoMotion) window.InfernoMotion.setAtmosphere('embers', '#c9a24b');
    }

    if (name === 'persons') renderPersons();
    else if (name === 'relations') initConstellationGraph();
    else if (name === 'timeline') renderTimeline();
    else if (name === 'glossary') renderGlossary('');
    else if (name === 'quotes') renderQuotes();
    else if (name === 'lobocorp') {
      renderLore('lobocorpContent', window.LOBOCORP_CONTENT);
      if (window.InfernoPlayer) window.InfernoPlayer.renderLoreTracks(document.getElementById('lobocorpOst'), 'Lobotomy Corporation');
    } else if (name === 'libraryruina') {
      renderLore('libraryruinaContent', window.LIBRARYRUINA_CONTENT);
      if (window.InfernoPlayer) window.InfernoPlayer.renderLoreTracks(document.getElementById('libraryruinaOst'), 'Library of Ruina');
    } else if (name === 'stats') renderStats();
    else if (name === 'index') {
      renderContinue();
      renderArchive();
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
    if (pushHash) {
      try {
        history.pushState({ page: name }, '', name === 'index' ? '#index' : '#' + name);
      } catch (_) {}
    }
  }

  // ---------- Archive & Continue Reading ----------
  function renderContinue() {
    const box = document.getElementById('continueBox');
    if (!box) return;
    const lastId = readJSON(STORAGE.lastPos, null);
    const canto = lastId && (window.CANTOS || []).find(c => c.id === lastId);
    if (!canto) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = `
      <div class="continue-card">
        <div>
          <div class="continue-meta">LANJUTKAN MEMBACA · ${canto.num}</div>
          <div class="continue-title">${canto.title} — ${canto.focus}</div>
        </div>
        <button type="button" class="btn-primary" id="continueResumeBtn">Lanjutkan &rarr;</button>
      </div>
    `;
    document.getElementById('continueResumeBtn').onclick = () => openCanto(canto.id);
  }

  function matchesFilter(canto, readSet, bmSet) {
    if (activeFilter === 'canto' && canto.group === 'intervallo') return false;
    if (activeFilter === 'intervallo' && canto.group !== 'intervallo') return false;
    if (activeFilter === 'bookmark' && !bmSet.has(canto.id)) return false;
    if (activeFilter === 'unread' && readSet.has(canto.id)) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    const hay = [canto.num, canto.title, canto.subtitle || '', canto.focus, canto.song || '', canto.quote || ''].join(' ').toLowerCase();
    return hay.includes(q);
  }

  function renderArchive() {
    const wrap = document.getElementById('archive');
    if (!wrap || !window.CANTOS) return;
    const readSet = getReadSet();
    const bmSet = getBookmarks();
    const filtered = window.CANTOS.filter(c => matchesFilter(c, readSet, bmSet));

    if (!filtered.length) {
      wrap.innerHTML = `<div class="empty-state">Tidak ada bab yang cocok dengan filter atau pencarianmu.</div>`;
      return;
    }

    const groups = [
      { key: 'main', label: 'Prolog & Canto Utama (I – X)', items: filtered.filter(c => c.group !== 'intervallo') },
      { key: 'intervallo', label: 'Intervallo (3.5 – 9.5)', items: filtered.filter(c => c.group === 'intervallo') }
    ].filter(g => g.items.length);

    wrap.innerHTML = groups.map(g => `
      <section class="archive-group">
        <div class="archive-group-header">
          <h2>${g.label}</h2>
          <span class="archive-group-count">${g.items.length} bab</span>
        </div>
        <div class="cards-grid">
          ${g.items.map(c => {
            const isRead = readSet.has(c.id);
            const isBm = bmSet.has(c.id);
            const rgb = hexToRgb(c.accent);
            return `
              <article class="canto-card" data-canto="${c.id}" style="--card-accent:${c.accent || '#c9a24b'};--card-rgb:${rgb}">
                <div class="card-accent-bar"></div>
                ${c.image ? `<img class="card-bg-portrait" src="${c.image}" alt="" loading="lazy">` : ''}
                <div class="card-top">
                  <span class="card-num">${c.num}</span>
                  <div class="card-badges">
                    ${c.videoId ? `<span class="badge-gold" title="Memiliki lagu YouTube OST">&#9834; OST</span>` : ''}
                    ${isBm ? `<span class="badge-gold">&#9733;</span>` : ''}
                    ${isRead ? `<span class="badge-gold">&#10003;</span>` : ''}
                  </div>
                </div>
                <div class="card-body">
                  <h3 class="card-title">${c.title}</h3>
                  ${c.subtitle ? `<div class="card-subtitle">${c.subtitle}</div>` : ''}
                  <p class="card-focus">${c.focus}</p>
                </div>
                <div class="card-footer">
                  <span>${estimateReadTime(c)} mnt baca</span>
                  ${c.song ? `<span class="card-song">&#9834; ${c.song}</span>` : `<span>${c.sigil || ''}</span>`}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </section>
    `).join('');

    wrap.querySelectorAll('.canto-card').forEach(card => {
      card.onclick = () => {
        sfxTick();
        openCanto(card.dataset.canto);
      };
      card.addEventListener('mousemove', e => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', (((e.clientX - rect.left) / rect.width) * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (((e.clientY - rect.top) / rect.height) * 100).toFixed(1) + '%');
      });
    });

    if (window.InfernoMotion) window.InfernoMotion.animateArchiveCards(wrap);
  }

  function renderRoadmap() {
    const sec = document.getElementById('roadmapSection');
    if (!sec || !window.ROADMAP_PREVIEW) return;
    const rm = window.ROADMAP_PREVIEW;
    sec.innerHTML = `
      <img class="roadmap-bg-outis" src="images/Outis_StandingSprite.png" alt="" loading="lazy">
      <div class="roadmap-header">
        <div>
          <h2>Roadmap Resmi · ${rm.season}</h2>
          <p class="subpage-desc">Pembaruan konten yang sudah diumumkan Project Moon (${rm.updatedAt})</p>
        </div>
      </div>
      <div class="roadmap-grid">
        ${(rm.items || []).map(it => `
          <article class="roadmap-item">
            <div class="roadmap-meta">${it.tag}</div>
            <h3>${it.title}</h3>
            <p>${it.desc}</p>
          </article>
        `).join('')}
      </div>
    `;
  }

  // ---------- Reader ----------
  function applyXrefAndHighlights(text, cantoId) {
    let out = text;
    if (window.XREF) {
      const keys = Object.keys(window.XREF).sort((a, b) => b.length - a.length);
      for (const k of keys) {
        const targetId = window.XREF[k];
        if (targetId === cantoId) continue;
        const safe = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`\\b(${safe})\\b(?![^<]*>)`, 'g');
        out = out.replace(re, `<span class="xref-link" data-xref="${targetId}" title="Buka arsip terkait">$1</span>`);
      }
    }
    const hlList = getHighlights()[cantoId] || [];
    for (const h of hlList) {
      if (!h) continue;
      const safe = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`(${safe})(?![^<]*>)`, 'g'), `<mark class="user-hl">$1</mark>`);
    }
    return out;
  }

  function openCanto(id, skipCurtain) {
    const canto = (window.CANTOS || []).find(c => c.id === id);
    if (!canto) return;
    currentCantoId = id;
    writeJSON(STORAGE.lastPos, id);
    try { history.pushState({ page: 'reader', cantoId: id }, '', '#canto/' + id); } catch (_) {}

    const renderNow = () => {
      setAccent(canto.accent);
      if (window.InfernoMotion) window.InfernoMotion.setAtmosphere(canto.atmosphere || 'embers', canto.accent);
      showPage('reader', false);

      const bg = document.getElementById('sinnerBg');
      if (bg) {
        if (canto.image) {
          bg.src = canto.image;
          bg.classList.add('visible');
        } else {
          bg.classList.remove('visible');
        }
      }

      document.getElementById('rEmblem').innerHTML = buildEmblemSvg(canto);
      document.getElementById('rNum').textContent = canto.num;
      document.getElementById('rTitle').textContent = canto.title;
      document.getElementById('rSubtitle').textContent = canto.subtitle || '';
      document.getElementById('rFocus').textContent = canto.focus;

      const hasProfile = canto.sinnerKey && window.SINNER_PROFILES && window.SINNER_PROFILES[canto.sinnerKey];
      document.getElementById('rMeta').innerHTML = `
        <span>${estimateReadTime(canto)} menit baca · ${(canto.sections || []).length} bagian</span>
        ${hasProfile ? `<button type="button" class="icon-btn" id="btnReaderProfile">Profil Sinner &rarr;</button>` : ''}
      `;
      const profBtn = document.getElementById('btnReaderProfile');
      if (profBtn) {
        profBtn.onclick = () => openSinnerDetail(canto.sinnerKey, canto.focus.split('·')[0].trim());
      }

      // TOC
      const toc = document.getElementById('rToc');
      toc.innerHTML = (canto.sections || []).map((s, idx) =>
        `<button type="button" class="toc-link ${idx === 0 ? 'active' : ''}" data-sec="sec-${idx}">${s.h}</button>`
      ).join('');
      toc.querySelectorAll('.toc-link').forEach(btn => {
        btn.onclick = () => {
          const el = document.getElementById(btn.dataset.sec);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
      });

      // Story Sections
      const storyEl = document.getElementById('rStory');
      storyEl.innerHTML = (canto.sections || []).map((s, idx) => `
        <section class="story-section" id="sec-${idx}">
          <h2>${s.h}</h2>
          ${(s.p || []).map(p => `<p>${applyXrefAndHighlights(p, id)}</p>`).join('')}
        </section>
      `).join('');

      storyEl.querySelectorAll('.xref-link').forEach(link => {
        link.onclick = () => { sfxTick(); openCanto(link.dataset.xref); };
      });

      // Quote with kinetic word spans
      const qEl = document.getElementById('rQuote');
      if (canto.quote) {
        qEl.style.display = 'block';
        qEl.innerHTML = canto.quote.split(' ').map(w => `<span class="q-word">${w}</span>`).join(' ');
      } else {
        qEl.style.display = 'none';
      }

      // Theme song panel (owned by InfernoPlayer)
      const themePanel = document.getElementById('rThemePanel');
      if (window.InfernoPlayer) {
        window.InfernoPlayer.mountChapterPlayer(themePanel, canto);
      }

      // Philosophy panel
      const phil = document.getElementById('rPhilosophy');
      phil.innerHTML = `<h3>Refleksi Filosofis</h3>` + (canto.philosophy || []).map(p => `<p>${p}</p>`).join('');

      // Notes
      const notesArea = document.getElementById('rNotes');
      const allNotes = getNotes();
      notesArea.value = allNotes[id] || '';
      document.getElementById('notesSaved').textContent = allNotes[id] ? 'Catatan tersimpan di browser ini.' : '';

      updateReaderActionButtons();

      // Prev / Next chapter nav
      const idx = window.CANTOS.findIndex(c => c.id === id);
      const prev = window.CANTOS[idx - 1];
      const next = window.CANTOS[idx + 1];
      const foot = document.getElementById('rFooterNav');
      foot.innerHTML = `
        ${prev ? `<button type="button" class="back-btn" id="prevChapterBtn">&larr; ${prev.num}: ${prev.title}</button>` : '<span></span>'}
        ${next ? `<button type="button" class="btn-primary" id="nextChapterBtn">${next.num}: ${next.title} &rarr;</button>` : '<button type="button" class="back-btn" data-nav="index">Selesai · Kembali ke Arsip</button>'}
      `;
      if (prev) document.getElementById('prevChapterBtn').onclick = () => openCanto(prev.id);
      if (next) document.getElementById('nextChapterBtn').onclick = () => openCanto(next.id);
      foot.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => showPage(b.dataset.nav));

      if (window.InfernoMotion) window.InfernoMotion.animateReaderContent();

      if (window.IntersectionObserver) {
        const tocObs = new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              toc.querySelectorAll('.toc-link').forEach(b => b.classList.toggle('active', b.dataset.sec === entry.target.id));
            }
          }
        }, { rootMargin: '-20% 0px -65% 0px' });
        storyEl.querySelectorAll('.story-section').forEach(s => tocObs.observe(s));
      }
    };

    sfxChime();
    if (skipCurtain || !window.InfernoMotion) renderNow();
    else window.InfernoMotion.playChapterCurtain(canto, renderNow);
  }

  function updateReaderActionButtons() {
    if (!currentCantoId) return;
    const isRead = getReadSet().has(currentCantoId);
    const isBm = getBookmarks().has(currentCantoId);
    const btnRead = document.getElementById('btnMarkRead');
    const btnBm = document.getElementById('btnBookmark');
    if (btnRead) {
      btnRead.classList.toggle('active', isRead);
      btnRead.textContent = isRead ? 'Selesai Dibaca ✓' : 'Tandai Selesai';
    }
    if (btnBm) {
      btnBm.classList.toggle('active', isBm);
      btnBm.textContent = isBm ? 'Bookmark ★' : 'Bookmark';
    }
  }

  // ---------- Dramatis Personae & Sinner Dossier ----------
  function renderPersons() {
    const grid = document.getElementById('personsGrid');
    if (!grid || !window.PERSONS) return;
    grid.innerHTML = window.PERSONS.map(p => {
      const pic = (window.PERSON_IMAGES || {})[p.name];
      const hasProfile = p.profileKey && window.SINNER_PROFILES && window.SINNER_PROFILES[p.profileKey];
      return `<article class="person-card ${hasProfile ? 'clickable' : ''}" data-profile="${hasProfile ? p.profileKey : ''}" data-name="${p.name}" data-canto="${(p.cantos && p.cantos[0]) || ''}">
        ${pic
          ? `<img class="person-avatar" src="${pic.img}" alt="${p.name}" style="object-position:${pic.pos};" loading="lazy">`
          : `<div class="person-initial">${p.name.charAt(0)}</div>`}
        <div class="person-info">
          <h3>${p.name}</h3>
          <p>${p.desc}</p>
          ${hasProfile ? `<span class="person-link-hint">Buka Dossier Sinner &rarr;</span>` : ''}
        </div>
      </article>`;
    }).join('');

    grid.querySelectorAll('.person-card.clickable').forEach(card => {
      card.onclick = () => {
        sfxTick();
        openSinnerDetail(card.dataset.profile, card.dataset.name);
      };
    });
  }

  function openSinnerDetail(profileKey, displayName) {
    const prof = (window.SINNER_PROFILES || {})[profileKey];
    if (!prof) return;
    try { history.pushState({ page: 'sinner-detail', profileKey, displayName }, '', '#sinner/' + profileKey); } catch (_) {}
    showPage('sinner-detail', false);

    const person = (window.PERSONS || []).find(p => p.profileKey === profileKey) || {};
    const pic = (window.PERSON_IMAGES || {})[displayName || person.name];
    document.getElementById('sdTitle').textContent = displayName || person.name || 'Dossier Sinner';
    document.getElementById('sdFocus').textContent = prof.literaryOrigin || '';

    const sections = [
      { label: 'Ringkasan Arc Psikologis', text: prof.arcSummary },
      { label: 'Sifat & Karakteristik', text: prof.traits },
      { label: 'Sikap Terhadap Sesama Sinner', text: prof.towardOthers },
      { label: 'Relasi Kunci', text: prof.relationships },
      { label: 'Konflik Batin Utama', text: prof.innerConflict },
      { label: 'Nilai Filosofis', text: prof.values }
    ].filter(s => s.text);

    const cantos = (person.cantos || []).map(cid => (window.CANTOS || []).find(c => c.id === cid)).filter(Boolean);

    document.getElementById('sdBody').innerHTML = `
      <div class="reader-panel" style="max-width:100%;">
        ${pic ? `<div style="display:flex;align-items:center;gap:1.25rem;margin-bottom:1.25rem;">
          <img src="${pic.img}" alt="${displayName || person.name}" style="width:88px;height:88px;border-radius:50%;object-fit:cover;object-position:${pic.pos};border:2px solid var(--clock-gold);">
          <div>
            <div class="theme-eyebrow">Sinner Dossier</div>
            <p style="color:var(--parchment-soft);margin:0;">${person.desc || ''}</p>
          </div>
        </div>` : ''}
        ${sections.map(s => `
          <div style="margin-bottom:1.25rem;">
            <h3>${s.label}</h3>
            <p>${s.text}</p>
          </div>
        `).join('')}
        ${cantos.length ? `
          <div style="margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--line);">
            <h3>Muncul di Bab</h3>
            <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.5rem;">
              ${cantos.map(c => `<button type="button" class="btn-primary" data-open-canto="${c.id}">${c.num}: ${c.title}</button>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    document.querySelectorAll('#sdBody [data-open-canto]').forEach(btn => {
      btn.onclick = () => openCanto(btn.dataset.openCanto);
    });
  }

  // ---------- Interactive Constellation Graph (RELATIONS = [[a, b], ...]) ----------
  function initConstellationGraph() {
    const canvas = document.getElementById('constellationCanvas');
    const infoCard = document.getElementById('constellationInfo');
    if (!canvas || !window.RELATIONS) return;

    const ctx = canvas.getContext('2d');
    const wrap = canvas.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = wrap ? wrap.clientWidth : 900;
    const h = wrap ? Math.max(540, wrap.clientHeight) : 540;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const nodeNames = Array.from(new Set(window.RELATIONS.flatMap(r => [r[0], r[1]]).filter(Boolean)));
    const sinnerSet = new Set((window.PERSONS || []).filter(p => p.profileKey).map(p => p.name));
    const innerNames = nodeNames.filter(n => sinnerSet.has(n));
    const outerNames = nodeNames.filter(n => !sinnerSet.has(n));

    const cx = w / 2;
    const cy = h / 2;
    const rInner = Math.min(w, h) * 0.22;
    const rOuter = Math.min(w, h) * 0.41;

    const nodes = [
      ...innerNames.map((name, i) => {
        const angle = (i / Math.max(1, innerNames.length)) * Math.PI * 2 - Math.PI / 2;
        return { name, angle, isSinner: true, r: 8, x: cx + Math.cos(angle) * rInner, y: cy + Math.sin(angle) * rInner };
      }),
      ...outerNames.map((name, i) => {
        const angle = (i / Math.max(1, outerNames.length)) * Math.PI * 2 - Math.PI / 2 + 0.12;
        return { name, angle, isSinner: false, r: 6, x: cx + Math.cos(angle) * rOuter, y: cy + Math.sin(angle) * rOuter };
      })
    ];

    constellationState = { w, h, nodes, dragging: null, hovered: null, selected: null };

    function updateInfo(node) {
      if (!infoCard) return;
      if (!node) {
        infoCard.innerHTML = `<h3>Pilih Simpul Tokoh</h3><p>Arahkan kursor atau klik salah satu bintang di konstelasi untuk melihat keterkaitan antar karakter.</p>`;
        return;
      }
      const links = window.RELATIONS.filter(r => r[0] === node.name || r[1] === node.name)
        .map(r => (r[0] === node.name ? r[1] : r[0]));
      const person = (window.PERSONS || []).find(p => p.name === node.name || p.name.startsWith(node.name));
      const hasProf = person && person.profileKey && window.SINNER_PROFILES && window.SINNER_PROFILES[person.profileKey];
      infoCard.innerHTML = `
        <h3>${node.name}</h3>
        <p>${person ? person.desc : 'Tokoh terkait dalam jaringan naratif Limbus Company.'}</p>
        <p style="margin-top:0.5rem;font-size:0.82rem;color:var(--clock-gold-bright);">Terhubung dengan: ${links.join(', ')}</p>
        ${hasProf ? `<button type="button" class="btn-primary" id="constOpenProf" style="margin-top:0.65rem;">Buka Dossier &rarr;</button>` : ''}
      `;
      const btn = document.getElementById('constOpenProf');
      if (btn && person) btn.onclick = () => openSinnerDetail(person.profileKey, person.name);
    }

    function getNodeAt(mx, my) {
      return constellationState.nodes.find(n => Math.hypot(n.x - mx, n.y - my) <= n.r + 8) || null;
    }

    function draw() {
      if (!constellationState || currentPage !== 'relations') {
        constellationRAF = null;
        return;
      }
      ctx.clearRect(0, 0, w, h);
      const active = constellationState.hovered || constellationState.selected;

      for (const [aName, bName] of window.RELATIONS) {
        const a = constellationState.nodes.find(n => n.name === aName);
        const b = constellationState.nodes.find(n => n.name === bName);
        if (!a || !b) continue;
        const isLit = active && (active.name === a.name || active.name === b.name);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.strokeStyle = isLit ? 'rgba(230, 195, 115, 0.88)' : (active ? 'rgba(201, 162, 75, 0.06)' : 'rgba(201, 162, 75, 0.22)');
        ctx.lineWidth = isLit ? 1.8 : 1;
        ctx.stroke();
      }

      for (const n of constellationState.nodes) {
        const isLit = active && active.name === n.name;
        ctx.beginPath();
        ctx.arc(n.x, n.y, isLit ? n.r + 3 : n.r, 0, Math.PI * 2);
        ctx.fillStyle = isLit ? '#e6c373' : (n.isSinner ? '#d8b268' : '#c43e4d');
        ctx.fill();

        const a = Math.atan2(n.y - cy, n.x - cx);
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const offset = n.r + 12;
        const lx = n.x + cosA * offset;
        const ly = n.y + sinA * offset;
        ctx.font = n.isSinner ? '600 12px "Plus Jakarta Sans", sans-serif' : '11.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = isLit ? '#efe7d6' : (n.isSinner ? '#e6c373' : '#cfc4ae');
        ctx.textAlign = cosA > 0.2 ? 'left' : (cosA < -0.2 ? 'right' : 'center');
        ctx.textBaseline = sinA > 0.4 ? 'top' : (sinA < -0.4 ? 'bottom' : 'middle');
        ctx.fillText(n.name, lx, ly);
      }
      constellationRAF = requestAnimationFrame(draw);
    }

    canvas.onmousemove = e => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (constellationState.dragging) {
        constellationState.dragging.x = mx;
        constellationState.dragging.y = my;
        return;
      }
      const hit = getNodeAt(mx, my);
      if (hit !== constellationState.hovered) {
        constellationState.hovered = hit;
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        if (hit && !constellationState.selected) updateInfo(hit);
      }
    };
    canvas.onmousedown = e => {
      const rect = canvas.getBoundingClientRect();
      const hit = getNodeAt(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        constellationState.dragging = hit;
        constellationState.selected = hit;
        updateInfo(hit);
      } else {
        constellationState.selected = null;
        updateInfo(null);
      }
    };
    window.addEventListener('mouseup', () => {
      if (constellationState) constellationState.dragging = null;
    });

    if (constellationRAF) cancelAnimationFrame(constellationRAF);
    constellationRAF = requestAnimationFrame(draw);
  }

  // ---------- Timeline, Glossary, Quotes, Lore, Stats ----------
  function renderTimeline() {
    const wrap = document.getElementById('timelineWrap');
    if (!wrap || !window.CANTOS) return;
    wrap.innerHTML = window.CANTOS.map(c => `
      <article class="timeline-item" data-canto="${c.id}">
        <div class="timeline-dot" style="background:${c.accent || '#c9a24b'}"></div>
        <div class="timeline-content">
          <div class="card-num">${c.num} ${c.song ? `· &#9834; ${c.song}` : ''}</div>
          <h3>${c.title}</h3>
          <p>${c.focus}</p>
        </div>
      </article>
    `).join('');
    wrap.querySelectorAll('.timeline-item').forEach(el => {
      el.onclick = () => openCanto(el.dataset.canto);
    });
  }

  function renderGlossary(filter) {
    const wrap = document.getElementById('glossaryWrap');
    if (!wrap || !window.GLOSSARY) return;
    const q = (filter || '').toLowerCase();
    const list = window.GLOSSARY.filter(g => !q || `${g.term} ${g.def}`.toLowerCase().includes(q));
    wrap.innerHTML = list.map(g => `
      <article class="glossary-card">
        <h3>${g.term}</h3>
        <p>${g.def}</p>
      </article>
    `).join('');
  }

  function renderQuotes() {
    const wrap = document.getElementById('quotesWrap');
    if (!wrap || !window.CANTOS) return;
    wrap.innerHTML = window.CANTOS.filter(c => c.quote).map(c => `
      <article class="quote-card" data-canto="${c.id}">
        <blockquote>${c.quote}</blockquote>
        <div class="quote-src">${c.num} — ${c.title}</div>
      </article>
    `).join('');
    wrap.querySelectorAll('.quote-card').forEach(el => {
      el.onclick = () => openCanto(el.dataset.canto);
    });
  }

  function renderLore(targetId, sections) {
    const wrap = document.getElementById(targetId);
    if (!wrap || !sections) return;
    wrap.innerHTML = sections.map(s => `
      <article class="reader-panel" style="max-width:100%;">
        <h3>${s.h}</h3>
        ${(s.p || []).map(p => `<p>${p}</p>`).join('')}
      </article>
    `).join('');
  }

  function renderStats() {
    const wrap = document.getElementById('statsWrap');
    const bmWrap = document.getElementById('bookmarksWrap');
    const readCount = getReadSet().size;
    const total = (window.CANTOS || []).length;
    const bmList = Array.from(getBookmarks());
    const notesCount = Object.values(getNotes()).filter(v => v && v.trim()).length;
    const hlCount = Object.values(getHighlights()).reduce((a, b) => a + (b ? b.length : 0), 0);

    if (wrap) {
      wrap.innerHTML = `
        <div class="stat-card"><div class="stat-val">${readCount}/${total}</div><div class="stat-label">Bab Selesai Dibaca</div></div>
        <div class="stat-card"><div class="stat-val">${bmList.length}</div><div class="stat-label">Bookmark</div></div>
        <div class="stat-card"><div class="stat-val">${notesCount}</div><div class="stat-label">Catatan Pribadi</div></div>
        <div class="stat-card"><div class="stat-val">${hlCount}</div><div class="stat-label">Sorotan Teks</div></div>
      `;
    }
    if (bmWrap) {
      if (!bmList.length) {
        bmWrap.innerHTML = `<p style="color:var(--parchment-dim);">Belum ada bookmark tersimpan.</p>`;
      } else {
        bmWrap.innerHTML = bmList.map(id => {
          const c = (window.CANTOS || []).find(x => x.id === id);
          return c ? `<button type="button" class="btn-primary" style="margin:0.3rem;" data-bm-canto="${c.id}">${c.num}: ${c.title}</button>` : '';
        }).join('');
        bmWrap.querySelectorAll('[data-bm-canto]').forEach(btn => {
          btn.onclick = () => openCanto(btn.dataset.bmCanto);
        });
      }
    }
  }

  // ---------- Command Palette (Ctrl+K) ----------
  function initCommandPalette() {
    const overlay = document.getElementById('cmdOverlay');
    const input = document.getElementById('cmdInput');
    const results = document.getElementById('cmdResults');
    if (!overlay || !input || !results) return;

    function buildResults(q) {
      const query = (q || '').trim().toLowerCase();
      const items = [];
      for (const c of (window.CANTOS || [])) {
        if (!query || `${c.num} ${c.title} ${c.focus} ${c.song || ''}`.toLowerCase().includes(query)) {
          items.push({ type: 'Bab', label: `${c.num}: ${c.title}`, sub: c.focus, action: () => openCanto(c.id) });
        }
      }
      if (window.InfernoPlayer) {
        for (const t of window.InfernoPlayer.getAllTracks()) {
          if (!query || `${t.title} ${t.artist} ${t.era}`.toLowerCase().includes(query)) {
            items.push({ type: 'OST', label: `♪ ${t.title}`, sub: `${t.artist} · ${t.era}`, action: () => window.InfernoPlayer.playInMiniPlayer(t) });
          }
        }
      }
      for (const p of (window.PERSONS || [])) {
        if (!query || `${p.name} ${p.desc}`.toLowerCase().includes(query)) {
          items.push({
            type: 'Tokoh',
            label: p.name,
            sub: p.desc.slice(0, 80) + '...',
            action: () => (p.profileKey ? openSinnerDetail(p.profileKey, p.name) : showPage('persons'))
          });
        }
      }
      for (const g of (window.GLOSSARY || [])) {
        if (!query || `${g.term} ${g.def}`.toLowerCase().includes(query)) {
          items.push({ type: 'Glosarium', label: g.term, sub: g.def.slice(0, 80) + '...', action: () => showPage('glossary') });
        }
      }

      results.innerHTML = items.slice(0, 18).map((it, i) => `
        <button type="button" class="cmd-item" data-cmd-idx="${i}">
          <span class="cmd-type">${it.type}</span>
          <span><strong>${it.label}</strong><br><small style="color:var(--parchment-dim)">${it.sub}</small></span>
        </button>
      `).join('') || `<div class="empty-inline">Tidak ditemukan hasil.</div>`;

      results.querySelectorAll('.cmd-item').forEach(btn => {
        btn.onclick = () => {
          overlay.classList.remove('open');
          items[Number(btn.dataset.cmdIdx)].action();
        };
      });
    }

    function openCmd() {
      overlay.classList.add('open');
      input.value = '';
      buildResults('');
      setTimeout(() => input.focus(), 40);
    }

    document.getElementById('cmdTrigger').onclick = openCmd;
    document.getElementById('cmdClose').onclick = () => overlay.classList.remove('open');
    overlay.onclick = e => { if (e.target === overlay) overlay.classList.remove('open'); };
    input.addEventListener('input', () => buildResults(input.value));

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmd();
      } else if (e.key === 'Escape') {
        overlay.classList.remove('open');
      }
    });
  }

  // ---------- Events & Init ----------
  function applyTypography() {
    document.documentElement.style.setProperty('--story-scale', String(fontScale));
    document.body.classList.toggle('font-sans', fontFamily === 'sans');
    const famBtn = document.getElementById('popFontFamily');
    if (famBtn) famBtn.textContent = fontFamily === 'sans' ? 'Sans' : 'Serif';
  }

  function initEvents() {
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.onclick = () => { sfxTick(); showPage(btn.dataset.nav); };
    });

    const heroStart = document.getElementById('heroStartBtn');
    if (heroStart) heroStart.onclick = () => openCanto(readJSON(STORAGE.lastPos, null) || 'prologue');

    const heroJb = document.getElementById('heroJukeboxBtn');
    if (heroJb && window.InfernoPlayer) heroJb.onclick = () => window.InfernoPlayer.openJukebox();

    const navJb = document.getElementById('btnJukebox');
    if (navJb && window.InfernoPlayer) navJb.onclick = () => window.InfernoPlayer.openJukebox();

    // Settings popover
    const btnSet = document.getElementById('btnSettings');
    const pop = document.getElementById('settingsPopover');
    if (btnSet && pop) {
      btnSet.onclick = e => {
        e.stopPropagation();
        pop.classList.toggle('open');
      };
      document.addEventListener('click', e => {
        if (!pop.contains(e.target) && e.target !== btnSet) pop.classList.remove('open');
      });
    }

    const changeScale = delta => {
      fontScale = Math.min(1.35, Math.max(0.88, +(fontScale + delta).toFixed(2)));
      localStorage.setItem(STORAGE.fontScale, String(fontScale));
      applyTypography();
    };
    document.getElementById('btnFontDown').onclick = () => changeScale(-0.06);
    document.getElementById('btnFontUp').onclick = () => changeScale(0.06);
    document.getElementById('popFontDown').onclick = () => changeScale(-0.06);
    document.getElementById('popFontUp').onclick = () => changeScale(0.06);
    document.getElementById('popFontFamily').onclick = () => {
      fontFamily = fontFamily === 'serif' ? 'sans' : 'serif';
      localStorage.setItem(STORAGE.fontFamily, fontFamily);
      applyTypography();
    };

    const sfxBtn = document.getElementById('sfxToggle');
    sfxBtn.textContent = `Suara: ${sfxEnabled ? 'ON' : 'OFF'}`;
    sfxBtn.onclick = () => {
      sfxEnabled = !sfxEnabled;
      localStorage.setItem(STORAGE.sfx, String(sfxEnabled));
      sfxBtn.textContent = `Suara: ${sfxEnabled ? 'ON' : 'OFF'}`;
    };

    const motBtn = document.getElementById('motionToggle');
    let redMot = localStorage.getItem('limbus-reduced-motion') === 'true';
    motBtn.textContent = `Gerak: ${redMot ? 'OFF' : 'ON'}`;
    motBtn.onclick = () => {
      redMot = !redMot;
      if (window.InfernoMotion) window.InfernoMotion.setReducedMotion(redMot);
      motBtn.textContent = `Gerak: ${redMot ? 'OFF' : 'ON'}`;
    };

    // Archive search & filter
    document.getElementById('archiveSearch').addEventListener('input', e => {
      searchQuery = e.target.value || '';
      renderArchive();
    });
    document.querySelectorAll('#arcFilter .seg-tab').forEach(tab => {
      tab.onclick = () => {
        document.querySelectorAll('#arcFilter .seg-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        activeFilter = tab.dataset.filter;
        renderArchive();
      };
    });

    // Reader actions
    document.getElementById('btnFocusMode').onclick = () => document.body.classList.toggle('focus-mode');
    document.getElementById('btnBookmark').onclick = () => {
      if (!currentCantoId) return;
      const bm = getBookmarks();
      if (bm.has(currentCantoId)) bm.delete(currentCantoId);
      else bm.add(currentCantoId);
      writeJSON(STORAGE.bookmarks, Array.from(bm));
      updateReaderActionButtons();
      showToast(bm.has(currentCantoId) ? 'Ditambahkan ke Bookmark' : 'Bookmark dihapus');
    };
    document.getElementById('btnMarkRead').onclick = e => {
      if (!currentCantoId) return;
      const rs = getReadSet();
      if (rs.has(currentCantoId)) rs.delete(currentCantoId);
      else {
        rs.add(currentCantoId);
        if (window.InfernoMotion) window.InfernoMotion.fireGoldenBurst(e.clientX, e.clientY);
      }
      writeJSON(STORAGE.read, Array.from(rs));
      updateReaderActionButtons();
    };
    document.getElementById('rNotes').addEventListener('input', e => {
      if (!currentCantoId) return;
      const all = getNotes();
      all[currentCantoId] = e.target.value;
      writeJSON(STORAGE.notes, all);
      document.getElementById('notesSaved').textContent = 'Tersimpan otomatis.';
    });

    document.getElementById('glossarySearch').addEventListener('input', e => renderGlossary(e.target.value));
    document.getElementById('resetGraphBtn').onclick = () => initConstellationGraph();
    document.getElementById('resetDataBtn').onclick = () => {
      Object.values(STORAGE).forEach(k => localStorage.removeItem(k));
      renderStats();
      showToast('Progres lokal telah direset.');
    };

    // Scroll progress bar & navbar
    window.addEventListener('scroll', () => {
      const nav = document.getElementById('navbar');
      if (nav) nav.classList.toggle('scrolled', window.scrollY > 24);
      const bar = document.getElementById('readProgress');
      if (bar && currentPage === 'reader') {
        const docH = document.documentElement.scrollHeight - window.innerHeight;
        bar.style.width = docH > 0 ? Math.min(100, (window.scrollY / docH) * 100) + '%' : '0%';
      } else if (bar) {
        bar.style.width = '0%';
      }
    }, { passive: true });

    window.addEventListener('popstate', () => handleHashRoute(true));

    const hlBtn = document.getElementById('hlPopup');
    const storyBox = document.getElementById('rStory');
    if (hlBtn && storyBox) {
      document.addEventListener('mouseup', () => {
        if (currentPage !== 'reader' || !currentCantoId) { hlBtn.style.display = 'none'; return; }
        const sel = window.getSelection();
        const txt = sel ? sel.toString().trim() : '';
        if (txt.length >= 4 && txt.length <= 180 && storyBox.contains(sel.anchorNode)) {
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          hlBtn.style.display = 'block';
          hlBtn.style.left = Math.max(12, rect.left + rect.width / 2 - 45) + 'px';
          hlBtn.style.top = Math.max(64, rect.top + window.scrollY - 38) + 'px';
          hlBtn.dataset.sel = txt;
        } else {
          hlBtn.style.display = 'none';
        }
      });
      hlBtn.onclick = () => {
        const txt = hlBtn.dataset.sel;
        if (!txt || !currentCantoId) return;
        const all = getHighlights();
        all[currentCantoId] = Array.from(new Set([...(all[currentCantoId] || []), txt]));
        writeJSON(STORAGE.highlights, all);
        hlBtn.style.display = 'none';
        openCanto(currentCantoId, true);
        showToast('Teks disorot');
      };
    }
  }

  function handleHashRoute(fromPop) {
    const h = location.hash || '';
    if (h.startsWith('#canto/')) {
      openCanto(h.slice(7), fromPop);
    } else if (h.startsWith('#sinner/')) {
      openSinnerDetail(h.slice(8));
    } else {
      const page = h.replace('#', '') || 'index';
      if (document.getElementById('page-' + page)) showPage(page, false);
      else showPage('index', false);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTypography();
    if (window.InfernoMotion) {
      window.InfernoMotion.init();
      window.InfernoMotion.playSplashAndHero();
    }
    if (window.InfernoPlayer) {
      window.InfernoPlayer.init({ onOpenChapter: id => openCanto(id) });
    }
    renderContinue();
    renderArchive();
    renderRoadmap();
    initCommandPalette();
    initEvents();
    if (location.hash && location.hash !== '#index') handleHashRoute(true);
  });
})();
