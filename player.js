/* ============================================================
   INFERNO — YouTube Soundtrack & Jukebox Controller (window.InfernoPlayer)
   ============================================================ */
(function () {
  'use strict';

  const LS_LOOP = 'limbus-loop';
  const LS_AUTOPLAY = 'limbus-autoplay';

  let loopEnabled = localStorage.getItem(LS_LOOP) !== 'false';
  let autoplayEnabled = localStorage.getItem(LS_AUTOPLAY) !== 'false';
  let currentChapterMount = null;
  let currentCanto = null;
  let currentTrack = null; // { title, artist, videoId, note, chapterId }
  let dockedTrack = null;
  let dockCollapsed = false;
  let jukeboxEra = 'Semua';
  let jukeboxQuery = '';
  let onOpenChapterCb = null;

  function getAllTracks() {
    const map = new Map();
    const list = Array.isArray(window.SOUNDTRACKS) ? window.SOUNDTRACKS : [];
    for (const t of list) {
      if (t && t.videoId && !map.has(t.videoId)) {
        map.set(t.videoId, { ...t });
      }
    }
    const cantos = Array.isArray(window.CANTOS) ? window.CANTOS : [];
    for (const c of cantos) {
      if (c && c.videoId && !map.has(c.videoId)) {
        map.set(c.videoId, {
          id: 'canto-' + c.id,
          era: c.group === 'intervallo' ? 'Limbus Company — Intervallo' : 'Limbus Company — Prolog & Canto',
          title: c.song || c.title,
          artist: c.songArtist || 'Mili',
          chapterId: c.id,
          videoId: c.videoId,
          note: c.songNote || c.num
        });
      }
    }
    return Array.from(map.values());
  }

  function buildEmbedUrl(videoId, forceAutoplay) {
    const auto = forceAutoplay || autoplayEnabled ? 1 : 0;
    const loop = loopEnabled ? 1 : 0;
    const params = [
      `autoplay=${auto}`,
      'playsinline=1',
      `loop=${loop}`,
      `playlist=${encodeURIComponent(videoId)}`,
      'rel=0',
      'modestbranding=1',
      'enablejsapi=1'
    ].join('&');
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params}`;
  }

  function createIframe(videoId, title, forceAutoplay) {
    const iframe = document.createElement('iframe');
    iframe.src = buildEmbedUrl(videoId, forceAutoplay);
    iframe.title = title || 'Limbus Company YouTube Soundtrack';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('allowfullscreen', '');
    return iframe;
  }

  function updateNavbarCount() {
    const badge = document.getElementById('jukeboxCount');
    if (badge) badge.textContent = String(getAllTracks().length);
  }

  function stopChapterPlayer() {
    if (currentChapterMount) {
      const frame = currentChapterMount.querySelector('.yt-player-frame');
      if (frame) frame.innerHTML = '';
    }
  }

  function renderChapterTheater(panelEl, canto, track) {
    currentChapterMount = panelEl;
    currentCanto = canto;
    currentTrack = track;

    const isDockedHere = dockedTrack && dockedTrack.videoId === track.videoId;
    const tracksList = Array.isArray(canto.tracks) && canto.tracks.length ? canto.tracks : null;

    panelEl.style.display = 'block';
    panelEl.innerHTML = `
      <div class="theme-theater">
        <div class="theme-theater-header">
          <div>
            <div class="theme-eyebrow">Tema Musik · YouTube OST</div>
            <div class="theme-track-title">${track.title}</div>
            <div class="theme-track-artist">${track.artist || 'Mili'}</div>
          </div>
          <div class="audio-eq ${isDockedHere || autoplayEnabled ? 'playing' : ''}" aria-hidden="true">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
        </div>
        ${track.note ? `<p class="theme-track-note">${track.note}</p>` : ''}
        ${tracksList ? `
          <div class="track-pills">
            ${tracksList.map((t, idx) => `
              <button type="button" class="track-pill ${t.videoId === track.videoId ? 'active' : ''}" data-track-idx="${idx}">
                ♪ ${t.title}
              </button>
            `).join('')}
          </div>
        ` : ''}
        ${isDockedHere ? `
          <div class="yt-docked-placeholder">
            <p>Lagu ini sedang diputar di <strong>Mini-Player Dock</strong>.</p>
            <button type="button" class="player-btn active" id="btnRestoreFromDock">Kembalikan ke Halaman</button>
          </div>
        ` : `<div class="yt-player-frame" id="chapterYtFrame"></div>`}
        <div class="player-controls">
          <button type="button" class="player-btn ${loopEnabled ? 'active' : ''}" id="btnToggleLoop">Loop: ${loopEnabled ? 'ON' : 'OFF'}</button>
          <button type="button" class="player-btn ${autoplayEnabled ? 'active' : ''}" id="btnToggleAuto">Autoplay: ${autoplayEnabled ? 'ON' : 'OFF'}</button>
          <button type="button" class="player-btn" id="btnDockMini">Putar di Mini-Player</button>
          <a class="player-btn" href="https://www.youtube.com/watch?v=${encodeURIComponent(track.videoId)}" target="_blank" rel="noopener noreferrer">Buka di YouTube &#8599;</a>
        </div>
      </div>
    `;

    if (!isDockedHere) {
      const frameBox = panelEl.querySelector('#chapterYtFrame');
      if (frameBox) frameBox.appendChild(createIframe(track.videoId, track.title, false));
      if (window.InfernoMotion) window.InfernoMotion.setAudioPlaying(autoplayEnabled, canto.accent);
    } else {
      const restoreBtn = panelEl.querySelector('#btnRestoreFromDock');
      if (restoreBtn) {
        restoreBtn.onclick = () => {
          closeMiniPlayer();
          renderChapterTheater(panelEl, canto, track);
        };
      }
    }

    if (tracksList) {
      panelEl.querySelectorAll('.track-pill').forEach(btn => {
        btn.onclick = () => {
          const picked = tracksList[Number(btn.dataset.trackIdx)];
          if (picked && picked.videoId) {
            renderChapterTheater(panelEl, canto, { ...picked, chapterId: canto.id });
          }
        };
      });
    }

    const loopBtn = panelEl.querySelector('#btnToggleLoop');
    if (loopBtn) {
      loopBtn.onclick = () => {
        loopEnabled = !loopEnabled;
        localStorage.setItem(LS_LOOP, String(loopEnabled));
        renderChapterTheater(panelEl, canto, track);
      };
    }

    const autoBtn = panelEl.querySelector('#btnToggleAuto');
    if (autoBtn) {
      autoBtn.onclick = () => {
        autoplayEnabled = !autoplayEnabled;
        localStorage.setItem(LS_AUTOPLAY, String(autoplayEnabled));
        renderChapterTheater(panelEl, canto, track);
      };
    }

    const dockBtn = panelEl.querySelector('#btnDockMini');
    if (dockBtn) {
      dockBtn.onclick = () => {
        playInMiniPlayer(track);
        renderChapterTheater(panelEl, canto, track);
      };
    }
  }

  function mountChapterPlayer(panelEl, canto) {
    if (!panelEl) return;
    stopChapterPlayer();
    currentChapterMount = panelEl;
    currentCanto = canto;

    if (!canto || !canto.videoId) {
      panelEl.style.display = 'block';
      panelEl.innerHTML = `
        <div class="theme-theater">
          <div class="theme-eyebrow">Tema Musik</div>
          <p class="theme-track-note">Belum ada lagu tema YouTube khusus untuk bab ini. Kamu tetap bisa memutar seluruh soundtrack Project Moon lewat Jukebox.</p>
          <div class="player-controls">
            <button type="button" class="player-btn active" id="btnOpenJukeboxInline">&#9834; Buka OST Jukebox</button>
          </div>
        </div>
      `;
      const jbBtn = panelEl.querySelector('#btnOpenJukeboxInline');
      if (jbBtn) jbBtn.onclick = () => openJukebox();
      return;
    }

    const track = {
      title: canto.song || canto.title,
      artist: canto.songArtist || 'Mili',
      videoId: canto.videoId,
      note: canto.songNote || '',
      chapterId: canto.id
    };
    renderChapterTheater(panelEl, canto, track);
  }

  function playInMiniPlayer(trackObj) {
    if (!trackObj || !trackObj.videoId) return;
    stopChapterPlayer();
    dockedTrack = { ...trackObj };
    dockCollapsed = false;

    const dock = document.getElementById('miniPlayerDock');
    if (!dock) return;
    dock.classList.add('open');
    dock.innerHTML = `
      <div class="mini-dock-head">
        <div class="audio-eq playing" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
        <div class="mini-dock-meta">
          <div class="mini-dock-title">${trackObj.title}</div>
          <div class="mini-dock-artist">${trackObj.artist || 'Mili'}</div>
        </div>
        <div class="mini-dock-actions">
          ${trackObj.chapterId ? `<button type="button" class="mini-dock-btn" id="miniOpenChap" title="Buka bab">Bab</button>` : ''}
          <button type="button" class="mini-dock-btn" id="miniToggleCollapse" title="Lipat/Buka video">_</button>
          <button type="button" class="mini-dock-btn" id="miniClose" title="Tutup player">&times;</button>
        </div>
      </div>
      <div class="mini-dock-video" id="miniDockVideo"></div>
    `;

    const videoBox = dock.querySelector('#miniDockVideo');
    if (videoBox) videoBox.appendChild(createIframe(trackObj.videoId, trackObj.title, true));

    const openChapBtn = dock.querySelector('#miniOpenChap');
    if (openChapBtn && typeof onOpenChapterCb === 'function') {
      openChapBtn.onclick = () => onOpenChapterCb(trackObj.chapterId);
    }

    const colBtn = dock.querySelector('#miniToggleCollapse');
    if (colBtn) {
      colBtn.onclick = () => {
        dockCollapsed = !dockCollapsed;
        videoBox.classList.toggle('collapsed', dockCollapsed);
      };
    }

    const closeBtn = dock.querySelector('#miniClose');
    if (closeBtn) closeBtn.onclick = closeMiniPlayer;

    if (window.InfernoMotion) window.InfernoMotion.setAudioPlaying(true);
    if (currentChapterMount && currentCanto && currentTrack && currentTrack.videoId === trackObj.videoId) {
      renderChapterTheater(currentChapterMount, currentCanto, currentTrack);
    }
    renderJukeboxBody();
  }

  function closeMiniPlayer() {
    dockedTrack = null;
    const dock = document.getElementById('miniPlayerDock');
    if (dock) {
      dock.classList.remove('open');
      dock.innerHTML = '';
    }
    if (window.InfernoMotion) window.InfernoMotion.setAudioPlaying(false);
    renderJukeboxBody();
  }

  function renderJukeboxBody() {
    const modal = document.getElementById('jukeboxModal');
    if (!modal || !modal.classList.contains('open')) return;
    const body = modal.querySelector('#jukeboxBody');
    const pillsWrap = modal.querySelector('#jukeboxEraPills');
    const titleEl = modal.querySelector('#jukeboxTitle');
    if (!body) return;

    const all = getAllTracks();
    if (titleEl) titleEl.textContent = `OST Jukebox (${all.length} Lagu)`;

    const eras = ['Semua', ...Array.from(new Set(all.map(t => t.era || 'Lainnya')))];
    if (pillsWrap) {
      pillsWrap.innerHTML = eras.map(era => `
        <button type="button" class="track-pill ${jukeboxEra === era ? 'active' : ''}" data-era="${era}">${era.replace('Limbus Company — ', '')}</button>
      `).join('');
      pillsWrap.querySelectorAll('.track-pill').forEach(btn => {
        btn.onclick = () => {
          jukeboxEra = btn.dataset.era;
          renderJukeboxBody();
        };
      });
    }

    const q = jukeboxQuery.trim().toLowerCase();
    const filtered = all.filter(t => {
      if (jukeboxEra !== 'Semua' && (t.era || 'Lainnya') !== jukeboxEra) return false;
      if (!q) return true;
      return `${t.title} ${t.artist} ${t.note || ''}`.toLowerCase().includes(q);
    });

    if (!filtered.length) {
      body.innerHTML = `<p class="theme-track-note">Tidak ada lagu yang cocok dengan pencarian.</p>`;
      return;
    }

    const grouped = new Map();
    for (const t of filtered) {
      const era = t.era || 'Lainnya';
      if (!grouped.has(era)) grouped.set(era, []);
      grouped.get(era).push(t);
    }

    body.innerHTML = Array.from(grouped.entries()).map(([era, tracks]) => `
      <div class="jukebox-era-group">
        <div class="jukebox-era-title">${era}</div>
        <div class="jukebox-track-list">
          ${tracks.map(t => {
            const isPlaying = dockedTrack && dockedTrack.videoId === t.videoId;
            return `
              <div class="jukebox-track-item ${isPlaying ? 'active' : ''}">
                <div class="jukebox-track-info">
                  <div class="jukebox-track-name">${t.title}</div>
                  <div class="jukebox-track-sub">${t.artist}${t.note ? ' · ' + t.note : ''}</div>
                </div>
                <div class="jukebox-track-actions">
                  <button type="button" class="player-btn ${isPlaying ? 'active' : ''}" data-play-vid="${t.videoId}">
                    ${isPlaying ? 'Diputar' : '&#9654; Putar'}
                  </button>
                  ${t.chapterId ? `<button type="button" class="player-btn" data-open-chap="${t.chapterId}">Bab</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('');

    body.querySelectorAll('[data-play-vid]').forEach(btn => {
      btn.onclick = () => {
        const track = all.find(x => x.videoId === btn.dataset.playVid);
        if (track) playInMiniPlayer(track);
      };
    });

    body.querySelectorAll('[data-open-chap]').forEach(btn => {
      btn.onclick = () => {
        const chapId = btn.dataset.openChap;
        closeJukebox();
        if (typeof onOpenChapterCb === 'function') onOpenChapterCb(chapId);
      };
    });
  }

  function openJukebox() {
    const modal = document.getElementById('jukeboxModal');
    if (!modal) return;
    modal.classList.add('open');
    document.body.classList.add('jukebox-open');
    renderJukeboxBody();
    const search = modal.querySelector('#jukeboxSearch');
    if (search) setTimeout(() => search.focus(), 60);
  }

  function closeJukebox() {
    const modal = document.getElementById('jukeboxModal');
    if (modal) modal.classList.remove('open');
    document.body.classList.remove('jukebox-open');
  }

  function renderLoreTracks(containerEl, eraName) {
    if (!containerEl) return;
    const tracks = getAllTracks().filter(t => t.era === eraName);
    if (!tracks.length) return;
    containerEl.innerHTML = `
      <div class="lore-ost-strip">
        <h3>&#9834; Soundtrack Resmi — ${eraName}</h3>
        <div class="lore-ost-grid">
          ${tracks.map(t => `
            <div class="jukebox-track-item">
              <div class="jukebox-track-info">
                <div class="jukebox-track-name">${t.title}</div>
                <div class="jukebox-track-sub">${t.artist}</div>
              </div>
              <button type="button" class="player-btn" data-lore-vid="${t.videoId}">&#9654; Putar</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    containerEl.querySelectorAll('[data-lore-vid]').forEach(btn => {
      btn.onclick = () => {
        const track = tracks.find(x => x.videoId === btn.dataset.loreVid);
        if (track) playInMiniPlayer(track);
      };
    });
  }

  function init(options) {
    onOpenChapterCb = options && options.onOpenChapter ? options.onOpenChapter : null;
    updateNavbarCount();

    const modal = document.getElementById('jukeboxModal');
    if (modal) {
      const backdrop = modal.querySelector('.jukebox-backdrop');
      const closeBtn = modal.querySelector('#jukeboxCloseBtn');
      const search = modal.querySelector('#jukeboxSearch');
      if (backdrop) backdrop.onclick = closeJukebox;
      if (closeBtn) closeBtn.onclick = closeJukebox;
      if (search) {
        search.addEventListener('input', () => {
          jukeboxQuery = search.value || '';
          renderJukeboxBody();
        });
      }
    }

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeJukebox();
    });
  }

  window.InfernoPlayer = {
    init,
    mountChapterPlayer,
    stopChapterPlayer,
    playInMiniPlayer,
    closeMiniPlayer,
    openJukebox,
    closeJukebox,
    renderLoreTracks,
    getAllTracks
  };
})();
