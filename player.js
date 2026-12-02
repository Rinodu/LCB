(function (global) {
  'use strict';

  const STORAGE_LOOP = 'limbus-loop';
  const STORAGE_AUTOPLAY = 'limbus-autoplay';

  const state = {
    initialized: false,
    ytApiReady: false,
    ytApiLoading: false,
    ytPlayer: null,
    miniYtPlayer: null,
    currentTrack: null,
    currentCanto: null,
    isPlaying: false,
    isDocked: false,
    loop: true,
    autoplay: false,
    chapterMountEl: null,
    jukeboxOpen: false,
    jukeboxFilter: '',
    jukeboxEra: 'ALL',
    options: {}
  };

  function readBoolStorage(key, defaultVal) {
    try {
      const val = global.localStorage.getItem(key);
      if (val === null) return defaultVal;
      return val === 'true';
    } catch (_) {
      return defaultVal;
    }
  }

  function writeBoolStorage(key, val) {
    try {
      global.localStorage.setItem(key, val ? 'true' : 'false');
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildEmbedUrl(videoId, { autoplay, loop }) {
    const params = new URLSearchParams({
      autoplay: autoplay ? '1' : '0',
      playsinline: '1',
      loop: loop ? '1' : '0',
      rel: '0',
      modestbranding: '1',
      enablejsapi: '1'
    });
    if (loop) {
      params.set('playlist', videoId);
    }
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
  }

  function loadYouTubeIframeAPI() {
    if (global.YT && global.YT.Player) {
      state.ytApiReady = true;
      return;
    }
    if (state.ytApiLoading) return;
    state.ytApiLoading = true;

    const prevCallback = global.onYouTubeIframeAPIReady;
    global.onYouTubeIframeAPIReady = function () {
      state.ytApiReady = true;
      state.ytApiLoading = false;
      if (typeof prevCallback === 'function') {
        try { prevCallback(); } catch (_) {}
      }
      attachYTPlayerIfNeeded();
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  }

  function attachYTPlayerIfNeeded() {
    if (!state.ytApiReady || !global.YT || !global.YT.Player) return;

    const chapterIframe = document.getElementById('infernoChapterIframe');
    if (chapterIframe && !state.ytPlayer) {
      try {
        state.ytPlayer = new global.YT.Player('infernoChapterIframe', {
          events: {
            onStateChange: function (e) {
              if (e.data === global.YT.PlayerState.PLAYING) {
                setPlayingState(true, state.currentTrack?.accent);
              } else if (
                e.data === global.YT.PlayerState.PAUSED ||
                e.data === global.YT.PlayerState.ENDED
              ) {
                setPlayingState(false);
              }
            }
          }
        });
      } catch (_) {}
    }

    const miniIframe = document.getElementById('infernoMiniIframe');
    if (miniIframe && !state.miniYtPlayer) {
      try {
        state.miniYtPlayer = new global.YT.Player('infernoMiniIframe', {
          events: {
            onStateChange: function (e) {
              if (e.data === global.YT.PlayerState.PLAYING) {
                setPlayingState(true, state.currentTrack?.accent);
              } else if (
                e.data === global.YT.PlayerState.PAUSED ||
                e.data === global.YT.PlayerState.ENDED
              ) {
                setPlayingState(false);
              }
            }
          }
        });
      } catch (_) {}
    }
  }

  function setPlayingState(playing, accent) {
    state.isPlaying = Boolean(playing);
    const color = accent || state.currentTrack?.accent || '#c9a24b';
    if (global.InfernoMotion && typeof global.InfernoMotion.setAudioPlaying === 'function') {
      global.InfernoMotion.setAudioPlaying(state.isPlaying, color);
    }
    updatePlayButtonsUI();
  }

  function sendIframeCommand(iframeEl, func) {
    if (!iframeEl || !iframeEl.contentWindow) return;
    try {
      iframeEl.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: func, args: '' }),
        '*'
      );
    } catch (_) {}
  }

  function togglePlayPause() {
    const targetPlayer = state.isDocked ? state.miniYtPlayer : state.ytPlayer;
    const targetIframe = document.getElementById(
      state.isDocked ? 'infernoMiniIframe' : 'infernoChapterIframe'
    );

    if (state.isPlaying) {
      if (targetPlayer && typeof targetPlayer.pauseVideo === 'function') {
        targetPlayer.pauseVideo();
      } else {
        sendIframeCommand(targetIframe, 'pauseVideo');
      }
      setPlayingState(false);
    } else {
      if (targetPlayer && typeof targetPlayer.playVideo === 'function') {
        targetPlayer.playVideo();
      } else {
        sendIframeCommand(targetIframe, 'playVideo');
      }
      setPlayingState(true, state.currentTrack?.accent);
    }
  }

  function updatePlayButtonsUI() {
    const chapterBtn = document.getElementById('btnChapterPlayPause');
    if (chapterBtn) {
      chapterBtn.textContent = state.isPlaying ? '⏸ Jeda' : '▶ Putar';
      chapterBtn.setAttribute('aria-pressed', state.isPlaying ? 'true' : 'false');
    }
    const miniBtn = document.getElementById('btnMiniPlayPause');
    if (miniBtn) {
      miniBtn.textContent = state.isPlaying ? '⏸' : '▶';
      miniBtn.setAttribute('aria-label', state.isPlaying ? 'Jeda' : 'Putar');
    }
  }

  function getTracksForCanto(canto) {
    if (!canto) return [];
    if (Array.isArray(canto.tracks) && canto.tracks.length > 0) {
      return canto.tracks
        .filter((t) => t && t.videoId)
        .map((t) => ({
          title: t.title || canto.song || 'Tema Musik',
          artist: t.artist || canto.songArtist || 'Project Moon / Mili',
          role: t.role || '',
          note: t.note || canto.songNote || '',
          videoId: t.videoId,
          accent: canto.accent || '#c9a24b',
          source: canto.num ? `${canto.num} — ${canto.title}` : canto.title
        }));
    }
    if (canto.videoId) {
      return [
        {
          title: canto.song || 'Tema Musik',
          artist: canto.songArtist || 'Project Moon / Mili',
          role: 'Tema Utama',
          note: canto.songNote || '',
          videoId: canto.videoId,
          accent: canto.accent || '#c9a24b',
          source: canto.num ? `${canto.num} — ${canto.title}` : canto.title
        }
      ];
    }
    return [];
  }

  function destroyChapterIframe() {
    if (state.ytPlayer && typeof state.ytPlayer.destroy === 'function') {
      try { state.ytPlayer.destroy(); } catch (_) {}
    }
    state.ytPlayer = null;
    const mount = document.getElementById('playerMount');
    if (mount) {
      mount.innerHTML = '';
    }
  }

  function destroyMiniIframe() {
    if (state.miniYtPlayer && typeof state.miniYtPlayer.destroy === 'function') {
      try { state.miniYtPlayer.destroy(); } catch (_) {}
    }
    state.miniYtPlayer = null;
    const dock = document.getElementById('miniPlayerDock');
    if (dock) {
      dock.innerHTML = '';
      dock.classList.remove('active', 'show');
      dock.hidden = true;
    }
    state.isDocked = false;
  }

  function renderChapterIframe(track) {
    const mount = document.getElementById('playerMount');
    if (!mount || !track || !track.videoId) return;

    // Ensure two YouTube videos never play simultaneously
    if (state.isDocked) {
      destroyMiniIframe();
    }
    destroyChapterIframe();

    const iframe = document.createElement('iframe');
    iframe.id = 'infernoChapterIframe';
    iframe.title = track.title || 'Tema Musik';
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    iframe.setAttribute('allowfullscreen', '');
    iframe.src = buildEmbedUrl(track.videoId, {
      autoplay: state.autoplay,
      loop: state.loop
    });
    mount.appendChild(iframe);

    state.currentTrack = track;
    if (state.autoplay) {
      setPlayingState(true, track.accent);
    } else {
      setPlayingState(false);
    }
    attachYTPlayerIfNeeded();
  }

  function mountChapterPlayer(mountEl, canto) {
    const target = mountEl || document.getElementById('rThemePanel');
    if (!target) return;

    state.chapterMountEl = target;
    state.currentCanto = canto;
    const tracks = getTracksForCanto(canto);

    if (tracks.length === 0) {
      destroyChapterIframe();
      target.innerHTML = `
        <div class="theme-panel-label">Tema Musik</div>
        <p class="no-song">Belum ada tema musik terverifikasi untuk bab ini.</p>
      `;
      if (!state.isDocked) {
        setPlayingState(false);
      }
      return;
    }

    const activeTrack = tracks[0];
    const pillsHtml =
      tracks.length > 1
        ? `<div class="theme-track-pills" role="tablist" aria-label="Pilih Trek">
            ${tracks
              .map(
                (t, idx) => `
              <button type="button" class="theme-track-pill${idx === 0 ? ' active' : ''}" data-track-idx="${idx}">
                ${escapeHtml(t.title)}${t.role ? ` <span class="pill-role">(${escapeHtml(t.role)})</span>` : ''}
              </button>`
              )
              .join('')}
          </div>`
        : '';

    target.innerHTML = `
      <div class="theme-panel-header">
        <div class="theme-panel-label">Tema Musik</div>
        <div class="theme-panel-song" id="themeTrackTitle">${escapeHtml(activeTrack.title)}</div>
        <div class="theme-panel-artist" id="themeTrackArtist">${escapeHtml(activeTrack.artist)}</div>
        <div class="theme-panel-note" id="themeTrackNote">${escapeHtml(activeTrack.note)}</div>
      </div>
      ${pillsHtml}
      <div class="player-box ratio-16x9" id="playerMount"></div>
      <div class="player-controls" id="chapterPlayerControls">
        <button type="button" class="player-btn" id="btnChapterPlayPause" aria-pressed="false">▶ Putar</button>
        <button type="button" class="player-btn${state.loop ? ' active' : ''}" id="btnChapterLoop" aria-pressed="${state.loop ? 'true' : 'false'}">
          🔁 Loop: ${state.loop ? 'ON' : 'OFF'}
        </button>
        <button type="button" class="player-btn${state.autoplay ? ' active' : ''}" id="btnChapterAutoplay" aria-pressed="${state.autoplay ? 'true' : 'false'}">
          ⚡ Autoplay: ${state.autoplay ? 'ON' : 'OFF'}
        </button>
        <button type="button" class="player-btn" id="btnDockMiniPlayer">📌 Putar di Mini-Player</button>
        <a class="player-btn player-ext-link" id="linkOpenYoutube" href="https://www.youtube.com/watch?v=${encodeURIComponent(activeTrack.videoId)}" target="_blank" rel="noopener noreferrer">
          Buka di YouTube ↗
        </a>
      </div>
    `;

    renderChapterIframe(activeTrack);

    // Wire track selector pills
    target.querySelectorAll('.theme-track-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-track-idx'));
        const chosen = tracks[idx];
        if (!chosen) return;

        target.querySelectorAll('.theme-track-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        const titleEl = document.getElementById('themeTrackTitle');
        const artistEl = document.getElementById('themeTrackArtist');
        const noteEl = document.getElementById('themeTrackNote');
        const ytLink = document.getElementById('linkOpenYoutube');
        if (titleEl) titleEl.textContent = chosen.title;
        if (artistEl) artistEl.textContent = chosen.artist;
        if (noteEl) noteEl.textContent = chosen.note;
        if (ytLink) ytLink.href = `https://www.youtube.com/watch?v=${encodeURIComponent(chosen.videoId)}`;

        renderChapterIframe(chosen);
      });
    });

    // Wire controls
    const btnPlay = document.getElementById('btnChapterPlayPause');
    if (btnPlay) {
      btnPlay.addEventListener('click', () => {
        state.isDocked = false;
        togglePlayPause();
      });
    }

    const btnLoop = document.getElementById('btnChapterLoop');
    if (btnLoop) {
      btnLoop.addEventListener('click', () => {
        state.loop = !state.loop;
        writeBoolStorage(STORAGE_LOOP, state.loop);
        btnLoop.classList.toggle('active', state.loop);
        btnLoop.setAttribute('aria-pressed', state.loop ? 'true' : 'false');
        btnLoop.textContent = `🔁 Loop: ${state.loop ? 'ON' : 'OFF'}`;
        if (state.currentTrack && !state.isDocked) {
          renderChapterIframe(state.currentTrack);
        }
      });
    }

    const btnAuto = document.getElementById('btnChapterAutoplay');
    if (btnAuto) {
      btnAuto.addEventListener('click', () => {
        state.autoplay = !state.autoplay;
        writeBoolStorage(STORAGE_AUTOPLAY, state.autoplay);
        btnAuto.classList.toggle('active', state.autoplay);
        btnAuto.setAttribute('aria-pressed', state.autoplay ? 'true' : 'false');
        btnAuto.textContent = `⚡ Autoplay: ${state.autoplay ? 'ON' : 'OFF'}`;
      });
    }

    const btnDock = document.getElementById('btnDockMiniPlayer');
    if (btnDock) {
      btnDock.addEventListener('click', () => {
        if (state.currentTrack) {
          playTrack(state.currentTrack);
        }
      });
    }
  }

  function renderMiniPlayer(track) {
    let dock = document.getElementById('miniPlayerDock');
    if (!dock) {
      dock = document.createElement('aside');
      dock.id = 'miniPlayerDock';
      document.body.appendChild(dock);
    }

    destroyChapterIframe();
    if (state.miniYtPlayer && typeof state.miniYtPlayer.destroy === 'function') {
      try { state.miniYtPlayer.destroy(); } catch (_) {}
      state.miniYtPlayer = null;
    }

    state.isDocked = true;
    state.currentTrack = track;

    dock.hidden = false;
    dock.classList.add('active', 'show');
    dock.innerHTML = `
      <div class="mini-player-inner">
        <div class="mini-player-video">
          <iframe
            id="infernoMiniIframe"
            title="${escapeHtml(track.title)}"
            referrerpolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowfullscreen
            src="${buildEmbedUrl(track.videoId, { autoplay: true, loop: state.loop })}">
          </iframe>
        </div>
        <div class="mini-player-meta">
          <div class="mini-player-title">${escapeHtml(track.title)}</div>
          <div class="mini-player-artist">${escapeHtml(track.artist || 'Project Moon / Mili')}</div>
        </div>
        <div class="mini-player-actions">
          <button type="button" class="mini-btn" id="btnMiniPlayPause" aria-label="Jeda">⏸</button>
          <a class="mini-btn" href="https://www.youtube.com/watch?v=${encodeURIComponent(track.videoId)}" target="_blank" rel="noopener noreferrer" title="Buka di YouTube">↗</a>
          <button type="button" class="mini-btn" id="btnMiniClose" aria-label="Tutup Mini-Player">✕</button>
        </div>
      </div>
    `;

    const btnPlay = document.getElementById('btnMiniPlayPause');
    if (btnPlay) {
      btnPlay.addEventListener('click', togglePlayPause);
    }
    const btnClose = document.getElementById('btnMiniClose');
    if (btnClose) {
      btnClose.addEventListener('click', () => {
        destroyMiniIframe();
        setPlayingState(false);
      });
    }

    setPlayingState(true, track.accent);
    attachYTPlayerIfNeeded();
  }

  function playTrack(trackObj) {
    if (!trackObj || !trackObj.videoId) return;
    renderMiniPlayer(trackObj);
  }

  function stopChapterPlayer() {
    destroyChapterIframe();
    if (!state.isDocked) {
      setPlayingState(false);
    }
  }

  function collectAllTracks() {
    const seen = new Set();
    const list = [];

    if (Array.isArray(global.SOUNDTRACKS)) {
      global.SOUNDTRACKS.forEach((t) => {
        if (!t || !t.videoId || seen.has(t.videoId)) return;
        seen.add(t.videoId);
        list.push({
          title: t.title || 'Untitled Track',
          artist: t.artist || 'Project Moon / Mili',
          era: t.era || 'Limbus Company',
          source: t.source || t.canto || '',
          note: t.note || '',
          videoId: t.videoId,
          accent: t.accent || '#c9a24b'
        });
      });
    }

    if (Array.isArray(global.CANTOS)) {
      global.CANTOS.forEach((c) => {
        if (!c) return;
        const era =
          c.group === 'intervallo'
            ? 'Limbus Company — Intervallo'
            : 'Limbus Company — Prolog & Canto';
        const cantoTracks = getTracksForCanto(c);
        cantoTracks.forEach((t) => {
          if (!t.videoId || seen.has(t.videoId)) return;
          seen.add(t.videoId);
          list.push({
            title: t.title,
            artist: t.artist,
            era: era,
            source: t.source,
            note: t.note,
            videoId: t.videoId,
            accent: t.accent
          });
        });
      });
    }

    return list;
  }

  function renderJukeboxContent() {
    const modal = document.getElementById('jukeboxModal');
    if (!modal) return;

    const allTracks = collectAllTracks();
    const eras = ['ALL', ...Array.from(new Set(allTracks.map((t) => t.era)))];
    const query = state.jukeboxFilter.trim().toLowerCase();

    const filtered = allTracks.filter((t) => {
      if (state.jukeboxEra !== 'ALL' && t.era !== state.jukeboxEra) return false;
      if (!query) return true;
      return (
        t.title.toLowerCase().includes(query) ||
        t.artist.toLowerCase().includes(query) ||
        t.source.toLowerCase().includes(query) ||
        t.era.toLowerCase().includes(query)
      );
    });

    const grouped = new Map();
    filtered.forEach((t) => {
      if (!grouped.has(t.era)) grouped.set(t.era, []);
      grouped.get(t.era).push(t);
    });

    let groupsHtml = '';
    if (grouped.size === 0) {
      groupsHtml = `<p class="jukebox-empty">Tidak ada lagu yang cocok dengan pencarian.</p>`;
    } else {
      grouped.forEach((tracks, eraName) => {
        groupsHtml += `
          <section class="jukebox-era-group">
            <h3 class="jukebox-era-title">${escapeHtml(eraName)}</h3>
            <div class="jukebox-track-list">
              ${tracks
                .map((t) => {
                  const isActive = state.currentTrack && state.currentTrack.videoId === t.videoId;
                  return `
                    <button type="button" class="jukebox-track-item${isActive ? ' active' : ''}" data-video-id="${escapeHtml(t.videoId)}">
                      <div class="jukebox-track-main">
                        <span class="jukebox-track-title">${escapeHtml(t.title)}</span>
                        <span class="jukebox-track-artist">${escapeHtml(t.artist)}${t.source ? ` · ${escapeHtml(t.source)}` : ''}</span>
                      </div>
                      <span class="jukebox-track-play">${isActive && state.isPlaying ? '⏸' : '▶'}</span>
                    </button>`;
                })
                .join('')}
            </div>
          </section>
        `;
      });
    }

    modal.innerHTML = `
      <div class="jukebox-backdrop" data-jukebox-close="true"></div>
      <div class="jukebox-drawer" role="dialog" aria-modal="true" aria-label="OST Jukebox">
        <header class="jukebox-header">
          <div>
            <div class="jukebox-eyebrow">Arsip Audio Project Moon</div>
            <h2 class="jukebox-title">OST Jukebox (${allTracks.length} Lagu)</h2>
          </div>
          <button type="button" class="jukebox-close-btn" id="btnCloseJukebox" aria-label="Tutup Jukebox">✕</button>
        </header>
        <div class="jukebox-toolbar">
          <input type="search" id="jukeboxSearchInput" class="jukebox-search" placeholder="Cari judul lagu, artis, atau Canto..." value="${escapeHtml(state.jukeboxFilter)}" />
          <div class="jukebox-era-pills">
            ${eras
              .map(
                (era) => `
              <button type="button" class="jukebox-era-pill${state.jukeboxEra === era ? ' active' : ''}" data-era="${escapeHtml(era)}">
                ${era === 'ALL' ? 'Semua Era' : escapeHtml(era)}
              </button>`
              )
              .join('')}
          </div>
        </div>
        <div class="jukebox-body">${groupsHtml}</div>
      </div>
    `;

    const closeBtn = document.getElementById('btnCloseJukebox');
    if (closeBtn) closeBtn.addEventListener('click', closeJukebox);

    modal.querySelectorAll('[data-jukebox-close="true"]').forEach((el) => {
      el.addEventListener('click', closeJukebox);
    });

    const searchInput = document.getElementById('jukeboxSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.jukeboxFilter = e.target.value;
        renderJukeboxContent();
        const freshInput = document.getElementById('jukeboxSearchInput');
        if (freshInput) {
          freshInput.focus();
          freshInput.setSelectionRange(freshInput.value.length, freshInput.value.length);
        }
      });
    }

    modal.querySelectorAll('.jukebox-era-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.jukeboxEra = btn.getAttribute('data-era') || 'ALL';
        renderJukeboxContent();
      });
    });

    modal.querySelectorAll('.jukebox-track-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = btn.getAttribute('data-video-id');
        const track = allTracks.find((t) => t.videoId === vid);
        if (track) {
          playTrack(track);
          renderJukeboxContent();
        }
      });
    });
  }

  function openJukebox() {
    let modal = document.getElementById('jukeboxModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'jukeboxModal';
      document.body.appendChild(modal);
    }
    state.jukeboxOpen = true;
    modal.hidden = false;
    modal.classList.add('open', 'show');
    renderJukeboxContent();
  }

  function closeJukebox() {
    const modal = document.getElementById('jukeboxModal');
    state.jukeboxOpen = false;
    if (modal) {
      modal.classList.remove('open', 'show');
      modal.hidden = true;
    }
  }

  function init(options) {
    if (state.initialized) return;
    state.initialized = true;
    state.options = options || {};
    state.loop = readBoolStorage(STORAGE_LOOP, true);
    state.autoplay = readBoolStorage(STORAGE_AUTOPLAY, false);

    loadYouTubeIframeAPI();

    if (!document.getElementById('miniPlayerDock')) {
      const dock = document.createElement('aside');
      dock.id = 'miniPlayerDock';
      dock.hidden = true;
      document.body.appendChild(dock);
    }

    if (!document.getElementById('jukeboxModal')) {
      const modal = document.createElement('div');
      modal.id = 'jukeboxModal';
      modal.hidden = true;
      document.body.appendChild(modal);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.jukeboxOpen) {
        closeJukebox();
      }
    });
  }

  global.InfernoPlayer = {
    init,
    mountChapterPlayer,
    playTrack,
    stopChapterPlayer,
    openJukebox,
    closeJukebox
  };
})(window);
