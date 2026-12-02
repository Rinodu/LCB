/* ============================================================
   INFERNO — Animation & Atmosphere Engine (window.InfernoMotion)
   GSAP 3 + ScrollTrigger + Anime.js + DPI-aware Canvas
   ============================================================ */
(function () {
  'use strict';

  const MOODS = {
    'embers':          { count: 44, speedY: -0.42, drift: 0.25, size: [1.2, 2.8], color: '#c9a24b', glow: true },
    'ash':             { count: 48, speedY: 0.35,  drift: 0.4,  size: [1.0, 2.5], color: '#9b907b', glow: false },
    'frost':           { count: 52, speedY: 0.45,  drift: 0.35, size: [1.2, 3.0], color: '#a8d5e5', glow: true },
    'gold-wings':      { count: 46, speedY: -0.36, drift: 0.32, size: [1.5, 3.2], color: '#e6c373', glow: true },
    'abyssal-rain':    { count: 65, speedY: 1.65,  drift: -0.25,size: [1.0, 2.0], color: '#5fa8d3', glow: false },
    'violet-storm':    { count: 50, speedY: -0.28, drift: 0.5,  size: [1.4, 3.0], color: '#b185db', glow: true },
    'carnival-sparks': { count: 54, speedY: -0.5,  drift: 0.45, size: [1.3, 2.9], color: '#f4a261', glow: true },
    'jade-mist':       { count: 38, speedY: -0.2,  drift: 0.22, size: [1.8, 3.6], color: '#74c69d', glow: true },
    'crimson-threads': { count: 48, speedY: -0.45, drift: 0.3,  size: [1.3, 2.8], color: '#c93b4b', glow: true },
    'solar-glare':     { count: 40, speedY: -0.25, drift: 0.2,  size: [1.4, 3.2], color: '#ffd166', glow: true },
    'clockwork':       { count: 42, speedY: -0.3,  drift: 0.18, size: [1.2, 2.6], color: '#c9a24b', glow: true },
    'neon-warp':       { count: 58, speedY: -0.85, drift: 0.1,  size: [1.1, 2.4], color: '#72efdd', glow: true }
  };

  let reducedMotion = false;
  let currentMood = 'embers';
  let currentAccent = '#c9a24b';
  let audioPlaying = false;
  let rafId = null;
  let particles = [];
  let canvas = null;
  let ctx = null;
  let burstCanvas = null;
  let burstCtx = null;
  let bursts = [];
  let burstRaf = null;

  function hexToRgb(hex) {
    const clean = (hex || '#c9a24b').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return '201, 162, 75';
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (burstCanvas) {
      burstCanvas.width = Math.floor(w * dpr);
      burstCanvas.height = Math.floor(h * dpr);
      burstCanvas.style.width = w + 'px';
      burstCanvas.style.height = h + 'px';
      if (burstCtx) burstCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function spawnParticles() {
    const cfg = MOODS[currentMood] || MOODS.embers;
    const w = window.innerWidth;
    const h = window.innerHeight;
    particles = Array.from({ length: cfg.count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: cfg.size[0] + Math.random() * (cfg.size[1] - cfg.size[0]),
      vy: cfg.speedY * (0.6 + Math.random() * 0.8),
      vx: (Math.random() - 0.5) * cfg.drift,
      alpha: 0.25 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2
    }));
  }

  function tickParticles() {
    if (reducedMotion || document.hidden || !ctx) {
      rafId = null;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cfg = MOODS[currentMood] || MOODS.embers;
    const rgb = hexToRgb(currentAccent || cfg.color);
    const boost = audioPlaying ? 1.35 : 1;

    ctx.clearRect(0, 0, w, h);
    for (const p of particles) {
      p.phase += 0.02;
      p.x += p.vx + Math.sin(p.phase) * 0.18;
      p.y += p.vy * boost;
      if (p.y < -12) p.y = h + 12;
      if (p.y > h + 12) p.y = -12;
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb}, ${p.alpha})`;
      if (cfg.glow) {
        ctx.shadowBlur = 8;
        ctx.shadowColor = `rgba(${rgb}, 0.6)`;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    rafId = requestAnimationFrame(tickParticles);
  }

  function startParticles() {
    if (reducedMotion || document.hidden || !ctx) return;
    if (!rafId) rafId = requestAnimationFrame(tickParticles);
  }

  function stopParticles() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  function init() {
    canvas = document.getElementById('infernoCanvas');
    ctx = canvas ? canvas.getContext('2d') : null;
    burstCanvas = document.getElementById('burstCanvas');
    burstCtx = burstCanvas ? burstCanvas.getContext('2d') : null;

    if (window.gsap && window.ScrollTrigger) {
      window.gsap.registerPlugin(window.ScrollTrigger);
    }

    const pref = localStorage.getItem('limbus-reduced-motion');
    const sysReduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reducedMotion = pref !== null ? pref === 'true' : sysReduce;
    document.body.classList.toggle('reduced-motion', reducedMotion);

    resizeCanvases();
    spawnParticles();
    startParticles();

    window.addEventListener('resize', resizeCanvases, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopParticles();
      else startParticles();
    });
  }

  function setReducedMotion(val) {
    reducedMotion = !!val;
    localStorage.setItem('limbus-reduced-motion', String(reducedMotion));
    document.body.classList.toggle('reduced-motion', reducedMotion);
    if (reducedMotion) stopParticles();
    else {
      spawnParticles();
      startParticles();
    }
  }

  function setAtmosphere(atmosphereKey, accentHex) {
    currentMood = MOODS[atmosphereKey] ? atmosphereKey : 'embers';
    currentAccent = accentHex || MOODS[currentMood].color;
    spawnParticles();
    if (!reducedMotion) startParticles();
  }

  function hideSplashNow() {
    const splash = document.getElementById('splashScreen');
    if (!splash) return;
    splash.classList.add('hidden');
    splash.style.display = 'none';
    splash.style.pointerEvents = 'none';
    try { sessionStorage.setItem('inferno-seen', '1'); } catch (_) {}
  }

  function playSplashAndHero() {
    const splash = document.getElementById('splashScreen');
    const alreadySeen = (() => {
      try { return sessionStorage.getItem('inferno-seen') === '1'; } catch (_) { return false; }
    })();

    if (!splash || reducedMotion || alreadySeen) {
      hideSplashNow();
      animateHero();
      return;
    }

    splash.addEventListener('click', hideSplashNow, { once: true });
    // Guaranteed failsafe so splash never blocks UI on slow devices/mobile
    const failsafe = setTimeout(hideSplashNow, 1200);

    if (window.anime) {
      window.anime({
        targets: '#splashScreen .sp-draw',
        strokeDashoffset: [window.anime.setDashoffset, 0],
        duration: 600,
        delay: window.anime.stagger(60),
        easing: 'easeInOutQuad'
      });
    }

    if (window.gsap) {
      window.gsap.to(splash, {
        opacity: 0,
        duration: 0.35,
        delay: 0.55,
        ease: 'power2.out',
        onComplete: () => {
          clearTimeout(failsafe);
          hideSplashNow();
          animateHero();
        }
      });
    } else {
      setTimeout(() => {
        clearTimeout(failsafe);
        hideSplashNow();
        animateHero();
      }, 650);
    }
  }

  function animateHero() {
    if (reducedMotion || !window.gsap) return;
    window.gsap.fromTo(
      '.hero-stage > *',
      { y: 18, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.6, stagger: 0.07, ease: 'power3.out', clearProps: 'transform,opacity' }
    );
  }

  function playChapterCurtain(canto, onMidpoint) {
    const curtain = document.getElementById('chapterTransition');
    if (!curtain || reducedMotion || !window.gsap) {
      if (typeof onMidpoint === 'function') onMidpoint();
      return;
    }
    const ctNum = document.getElementById('ctNum');
    const ctTitle = document.getElementById('ctTitle');
    if (ctNum) ctNum.textContent = canto.num || '';
    if (ctTitle) ctTitle.textContent = canto.title || '';

    curtain.classList.add('active');
    curtain.style.pointerEvents = 'auto';

    if (window.anime) {
      window.anime({
        targets: '.ct-path',
        strokeDashoffset: [window.anime.setDashoffset, 0],
        duration: 450,
        easing: 'easeInOutSine'
      });
    }

    const cleanup = () => {
      curtain.classList.remove('active');
      curtain.style.pointerEvents = 'none';
    };

    window.gsap.timeline()
      .fromTo(curtain, { opacity: 0 }, { opacity: 1, duration: 0.24, ease: 'power2.out' })
      .call(() => { if (typeof onMidpoint === 'function') onMidpoint(); })
      .to(curtain, { opacity: 0, duration: 0.32, delay: 0.18, ease: 'power2.in', onComplete: cleanup });
  }

  function animatePageEnter(pageEl) {
    if (!pageEl || reducedMotion || !window.gsap) return;
    window.gsap.fromTo(pageEl, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' });
  }

  function animateArchiveCards(containerEl) {
    if (!containerEl || reducedMotion || !window.gsap) return;
    const cards = containerEl.querySelectorAll('.canto-card');
    if (!cards.length) return;
    window.gsap.fromTo(
      cards,
      { y: 16, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.42, stagger: 0.03, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
  }

  function animateReaderContent() {
    if (reducedMotion) return;
    if (window.anime) {
      window.anime({
        targets: '#rEmblem .em-draw',
        strokeDashoffset: [window.anime.setDashoffset, 0],
        duration: 950,
        delay: window.anime.stagger(100),
        easing: 'easeInOutQuad'
      });
      window.anime({
        targets: '#rQuote .q-word',
        opacity: [0, 1],
        translateY: [8, 0],
        delay: window.anime.stagger(28, { start: 180 }),
        duration: 420,
        easing: 'easeOutQuad'
      });
    }
    if (window.gsap) {
      window.gsap.fromTo(
        '.story-section',
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, stagger: 0.07, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    }
  }

  function fireGoldenBurst(x, y) {
    if (reducedMotion || !burstCtx) return;
    const cx = typeof x === 'number' ? x : window.innerWidth / 2;
    const cy = typeof y === 'number' ? y : window.innerHeight / 2;
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.2;
      const spd = 2.2 + Math.random() * 4.2;
      bursts.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 1.5 + Math.random() * 2.5,
        life: 1
      });
    }
    if (!burstRaf) {
      const step = () => {
        burstCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        bursts = bursts.filter(b => b.life > 0.02);
        for (const b of bursts) {
          b.x += b.vx;
          b.y += b.vy;
          b.vy += 0.08;
          b.life *= 0.93;
          burstCtx.beginPath();
          burstCtx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          burstCtx.fillStyle = `rgba(230, 195, 115, ${b.life})`;
          burstCtx.fill();
        }
        burstRaf = bursts.length ? requestAnimationFrame(step) : null;
      };
      burstRaf = requestAnimationFrame(step);
    }
  }

  function setAudioPlaying(playing, accentHex) {
    audioPlaying = !!playing;
    if (accentHex) currentAccent = accentHex;
    document.querySelectorAll('.audio-eq').forEach(el => {
      el.classList.toggle('playing', audioPlaying);
    });
  }

  window.InfernoMotion = {
    init,
    setReducedMotion,
    setAtmosphere,
    playSplashAndHero,
    animateHero,
    playChapterCurtain,
    animatePageEnter,
    animateArchiveCards,
    animateReaderContent,
    fireGoldenBurst,
    setAudioPlaying
  };
})();
