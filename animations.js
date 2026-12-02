/**
 * INFERNO — Motion & Atmosphere Engine (window.InfernoMotion)
 * Orchestrates GSAP 3.12.5, ScrollTrigger 3.12.5, Anime.js 3.2.2, and DPI-aware Canvas 2D.
 */
(function (global) {
  'use strict';

  const MOODS = {
    embers:           { color: '#ff6b2b', count: 48, speed: 1.0, dir: 'up',     shape: 'circle' },
    ash:              { color: '#9ca3af', count: 55, speed: 0.55, dir: 'down',  shape: 'flake' },
    frost:            { color: '#bae6fd', count: 60, speed: 0.7, dir: 'down',   shape: 'crystal' },
    'gold-wings':     { color: '#d4af37', count: 40, speed: 0.85, dir: 'up',    shape: 'feather' },
    'abyssal-rain':   { color: '#38bdf8', count: 80, speed: 3.2, dir: 'diag',   shape: 'streak' },
    'violet-storm':   { color: '#a855f7', count: 52, speed: 1.4, dir: 'swirl',  shape: 'circle' },
    'carnival-sparks':{ color: '#f43f5e', count: 65, speed: 1.3, dir: 'swirl',  shape: 'confetti' },
    'jade-mist':      { color: '#10b981', count: 28, speed: 0.4, dir: 'drift',  shape: 'orb' },
    'crimson-threads':{ color: '#dc2626', count: 36, speed: 1.8, dir: 'down',   shape: 'thread' },
    'solar-glare':    { color: '#fde047', count: 44, speed: 0.75, dir: 'up',    shape: 'orb' },
    clockwork:        { color: '#d4af37', count: 30, speed: 0.5, dir: 'drift',  shape: 'gear' },
    'neon-warp':      { color: '#22d3ee', count: 70, speed: 3.6, dir: 'radial', shape: 'streak' }
  };

  const state = {
    initialized: false,
    reducedMotion: false,
    hidden: false,
    canvas: null,
    ctx: null,
    dpr: 1,
    width: 0,
    height: 0,
    rafId: null,
    moodKey: 'embers',
    accentHex: '#d4af37',
    particles: [],
    burstParticles: [],
    audioPlaying: false,
    audioTween: null,
    readerTriggers: [],
    resizeTimer: null
  };

  function hasGSAP() {
    return typeof global.gsap !== 'undefined';
  }

  function hasScrollTrigger() {
    return typeof global.ScrollTrigger !== 'undefined';
  }

  function hasAnime() {
    return typeof global.anime !== 'undefined';
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#d4af37').replace('#', '');
    const full = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function ensureCanvas() {
    if (state.canvas && document.body.contains(state.canvas)) return state.canvas;
    let canvas = document.getElementById('inferno-atmosphere-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'inferno-atmosphere-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      Object.assign(canvas.style, {
        position: 'fixed',
        inset: '0',
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: '1'
      });
      document.body.prepend(canvas);
    }
    state.canvas = canvas;
    state.ctx = canvas.getContext('2d');
    resizeCanvas();
    return canvas;
  }

  function resizeCanvas() {
    if (!state.canvas) return;
    state.dpr = Math.min(global.devicePixelRatio || 1, 2);
    state.width = global.innerWidth;
    state.height = global.innerHeight;
    state.canvas.width = Math.floor(state.width * state.dpr);
    state.canvas.height = Math.floor(state.height * state.dpr);
    if (state.ctx) {
      state.ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    }
  }

  function createParticle(mood) {
    const w = state.width || global.innerWidth || 1280;
    const h = state.height || global.innerHeight || 720;
    const angle = Math.random() * Math.PI * 2;
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.8,
      vy: (Math.random() * 0.8 + 0.4) * mood.speed,
      size: mood.shape === 'orb' ? Math.random() * 14 + 6 : Math.random() * 3.2 + 1.2,
      alpha: Math.random() * 0.55 + 0.2,
      phase: Math.random() * Math.PI * 2,
      rot: angle,
      vRot: (Math.random() - 0.5) * 0.04,
      hueShift: Math.random()
    };
  }

  function seedParticles() {
    const mood = MOODS[state.moodKey] || MOODS.embers;
    state.particles = [];
    for (let i = 0; i < mood.count; i++) {
      state.particles.push(createParticle(mood));
    }
  }

  function stepAndDraw() {
    if (state.reducedMotion || state.hidden || !state.ctx) {
      state.rafId = null;
      return;
    }

    const ctx = state.ctx;
    const w = state.width;
    const h = state.height;
    const mood = MOODS[state.moodKey] || MOODS.embers;
    const color = state.accentHex || mood.color;
    const energy = state.audioPlaying ? 1.45 : 1.0;

    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      p.phase += 0.02 * energy;
      p.rot += p.vRot * energy;

      if (mood.dir === 'up') {
        p.y -= p.vy * energy;
        p.x += Math.sin(p.phase) * 0.45 + p.vx * 0.3;
        if (p.y < -20) { p.y = h + 15; p.x = Math.random() * w; }
      } else if (mood.dir === 'down') {
        p.y += p.vy * energy;
        p.x += Math.sin(p.phase) * 0.35 + p.vx * 0.25;
        if (p.y > h + 20) { p.y = -15; p.x = Math.random() * w; }
      } else if (mood.dir === 'diag') {
        p.y += p.vy * 3.2 * energy;
        p.x -= p.vy * 0.9 * energy;
        if (p.y > h + 30 || p.x < -30) {
          p.y = -20;
          p.x = Math.random() * (w + 150);
        }
      } else if (mood.dir === 'radial') {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy) || 1;
        p.x += (dx / dist) * mood.speed * 1.4 * energy;
        p.y += (dy / dist) * mood.speed * 1.4 * energy;
        if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
          p.x = cx + (Math.random() - 0.5) * 60;
          p.y = cy + (Math.random() - 0.5) * 60;
        }
      } else {
        p.x += Math.cos(p.phase) * 0.6 * energy + p.vx * 0.4;
        p.y += Math.sin(p.phase * 0.8) * 0.5 * energy;
        if (p.x < -20) p.x = w + 15;
        if (p.x > w + 20) p.x = -15;
        if (p.y < -20) p.y = h + 15;
        if (p.y > h + 20) p.y = -15;
      }

      const particleColor = state.moodKey === 'carnival-sparks'
        ? `hsla(${Math.floor(p.hueShift * 360)}, 85%, 62%, ${p.alpha})`
        : hexToRgba(color, p.alpha);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = particleColor;
      ctx.strokeStyle = particleColor;

      if (mood.shape === 'streak' || mood.shape === 'thread') {
        ctx.lineWidth = mood.shape === 'thread' ? 1.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, p.size * (mood.shape === 'thread' ? 7 : 5));
        ctx.stroke();
      } else if (mood.shape === 'gear') {
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 1.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-p.size * 2, 0);
        ctx.lineTo(p.size * 2, 0);
        ctx.stroke();
      } else if (mood.shape === 'orb') {
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size);
        grad.addColorStop(0, hexToRgba(color, p.alpha * 0.8));
        grad.addColorStop(1, hexToRgba(color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (mood.shape === 'confetti' || mood.shape === 'feather') {
        ctx.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Golden burst particles
    for (let i = state.burstParticles.length - 1; i >= 0; i--) {
      const b = state.burstParticles[i];
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.08;
      b.vx *= 0.97;
      b.alpha -= 0.022;
      if (b.alpha <= 0) {
        state.burstParticles.splice(i, 1);
        continue;
      }
      ctx.fillStyle = hexToRgba('#facc15', b.alpha);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
      ctx.fill();
    }

    state.rafId = global.requestAnimationFrame(stepAndDraw);
  }

  function startLoop() {
    if (state.rafId || state.reducedMotion || state.hidden) return;
    ensureCanvas();
    state.rafId = global.requestAnimationFrame(stepAndDraw);
  }

  function stopLoop() {
    if (state.rafId) {
      global.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    if (state.ctx && state.reducedMotion) {
      state.ctx.clearRect(0, 0, state.width, state.height);
    }
  }

  function buildClockworkSVG(size, accent) {
    const ticks = Array.from({ length: 12 }, (_, i) => {
      const angle = i * 30;
      return `<line x1="60" y1="10" x2="60" y2="16" stroke="${accent}" stroke-width="1.5" transform="rotate(${angle} 60 60)" />`;
    }).join('');
    return `
      <svg class="inferno-clock-svg" width="${size}" height="${size}" viewBox="0 0 120 120" fill="none" aria-hidden="true">
        <circle class="clock-ring-outer" cx="60" cy="60" r="54" stroke="${accent}" stroke-width="1.5" stroke-dasharray="339.29" stroke-dashoffset="0" opacity="0.85" />
        <circle class="clock-ring-inner" cx="60" cy="60" r="42" stroke="${accent}" stroke-width="0.75" stroke-dasharray="4 4" opacity="0.5" />
        ${ticks}
        <line class="clock-hand-hour" x1="60" y1="60" x2="60" y2="30" stroke="${accent}" stroke-width="2" stroke-linecap="round" />
        <line class="clock-hand-min" x1="60" y1="60" x2="60" y2="20" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" />
        <circle cx="60" cy="60" r="3" fill="${accent}" />
      </svg>
    `;
  }

  const InfernoMotion = {
    init() {
      if (state.initialized) return;
      state.initialized = true;

      if (hasGSAP() && hasScrollTrigger()) {
        global.gsap.registerPlugin(global.ScrollTrigger);
      }

      const mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (mq && mq.matches) {
        state.reducedMotion = true;
      }

      state.hidden = Boolean(document.hidden);
      document.addEventListener('visibilitychange', () => {
        state.hidden = Boolean(document.hidden);
        if (state.hidden) stopLoop();
        else startLoop();
      });

      global.addEventListener('resize', () => {
        clearTimeout(state.resizeTimer);
        state.resizeTimer = setTimeout(resizeCanvas, 120);
      });

      ensureCanvas();
      this.setAtmosphere(state.moodKey, state.accentHex);
    },

    setReducedMotion(bool) {
      state.reducedMotion = Boolean(bool);
      if (state.reducedMotion) {
        stopLoop();
      } else {
        startLoop();
      }
    },

    setAtmosphere(atmosphereKey, accentHex) {
      const key = MOODS[atmosphereKey] ? atmosphereKey : 'embers';
      state.moodKey = key;
      state.accentHex = accentHex || MOODS[key].color;
      seedParticles();
      if (!state.reducedMotion && !state.hidden) {
        startLoop();
      }
    },

    playSplashAndHero() {
      const heroTargets = document.querySelectorAll('[data-hero-animate], .hero-title, .hero-subtitle, .hero-cta');
      const revealHero = () => {
        if (!heroTargets.length) return;
        if (state.reducedMotion || !hasGSAP()) {
          heroTargets.forEach((el) => {
            el.style.opacity = '1';
            el.style.transform = 'none';
          });
          return;
        }
        global.gsap.fromTo(
          heroTargets,
          { opacity: 0, y: 22 },
          { opacity: 1, y: 0, duration: 0.7, stagger: 0.1, ease: 'power3.out', clearProps: 'transform' }
        );
      };

      const splashEl = document.getElementById('splashScreen');
      const hideSplashEl = () => {
        if (splashEl) {
          splashEl.classList.add('hidden');
          splashEl.style.pointerEvents = 'none';
          splashEl.style.display = 'none';
        }
      };

      const seen = global.sessionStorage && global.sessionStorage.getItem('inferno_splash_seen');
      if (seen || state.reducedMotion) {
        hideSplashEl();
        revealHero();
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        let overlay = splashEl || document.getElementById('inferno-splash-overlay');
        if (!overlay) {
          overlay = document.createElement('div');
          overlay.id = 'inferno-splash-overlay';
          Object.assign(overlay.style, {
            position: 'fixed',
            inset: '0',
            zIndex: '9999',
            background: 'radial-gradient(circle at center, #14110f 0%, #070606 100%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '20px',
            color: '#f5f5f4'
          });
          overlay.innerHTML = `
            ${buildClockworkSVG(132, '#d4af37')}
            <div style="letter-spacing:0.35em;font-size:0.85rem;color:#d4af37;text-transform:uppercase;">INFERNO</div>
            <button type="button" id="inferno-splash-skip" style="margin-top:8px;padding:6px 16px;border:1px solid rgba(212,175,55,0.45);background:transparent;color:#d4af37;border-radius:999px;cursor:pointer;font-size:0.75rem;letter-spacing:0.15em;text-transform:uppercase;">Lewati</button>
          `;
          document.body.appendChild(overlay);
        }

        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          try { global.sessionStorage.setItem('inferno_splash_seen', '1'); } catch (_) {}
          const cleanup = () => {
            if (overlay === splashEl) {
              hideSplashEl();
            } else {
              overlay.remove();
            }
            revealHero();
            resolve();
          };
          if (hasGSAP()) {
            global.gsap.to(overlay, {
              opacity: 0,
              duration: 0.45,
              ease: 'power2.inOut',
              onComplete: cleanup
            });
          } else {
            cleanup();
          }
        };

        const skipBtn = overlay.querySelector('#inferno-splash-skip, #splashSkipBtn, [data-splash-skip], button');
        if (skipBtn) skipBtn.addEventListener('click', finish, { once: true });

        const ring = overlay.querySelector('.clock-ring-outer');
        const hand = overlay.querySelector('.clock-hand-min');
        if (hasAnime() && ring && hand) {
          global.anime({
            targets: ring,
            strokeDashoffset: [339.29, 0],
            easing: 'easeInOutSine',
            duration: 1100
          });
          global.anime({
            targets: hand,
            rotate: [0, 360],
            transformOrigin: '60px 60px',
            easing: 'easeInOutCubic',
            duration: 1200,
            complete: finish
          });
        } else {
          setTimeout(finish, 900);
        }
      });
    },

    playChapterCurtain(canto, onMidpoint) {
      if (state.reducedMotion) {
        if (typeof onMidpoint === 'function') onMidpoint();
        return Promise.resolve();
      }

      const accent = (canto && canto.accent) || '#d4af37';
      const roman = (canto && (canto.roman || canto.number)) || 'I';
      const title = (canto && canto.title) || '';

      return new Promise((resolve) => {
        let curtain = document.getElementById('inferno-chapter-curtain');
        if (!curtain) {
          curtain = document.createElement('div');
          curtain.id = 'inferno-chapter-curtain';
          Object.assign(curtain.style, {
            position: 'fixed',
            inset: '0',
            zIndex: '9998',
            background: '#090808',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '14px',
            opacity: '0',
            pointerEvents: 'all'
          });
          document.body.appendChild(curtain);
        }

        curtain.innerHTML = `
          ${buildClockworkSVG(104, accent)}
          <div style="font-size:1.4rem;letter-spacing:0.3em;color:${accent};font-weight:600;">CANTO ${roman}</div>
          ${title ? `<div style="font-size:0.9rem;letter-spacing:0.12em;color:#d6d3d1;">${title}</div>` : ''}
        `;

        if (hasGSAP()) {
          const tl = global.gsap.timeline({
            onComplete: () => {
              curtain.remove();
              resolve();
            }
          });
          tl.to(curtain, { opacity: 1, duration: 0.32, ease: 'power2.out' })
            .to(curtain.querySelector('.inferno-clock-svg'), { rotation: 90, duration: 0.45, ease: 'power2.inOut' }, '<')
            .add(() => { if (typeof onMidpoint === 'function') onMidpoint(); })
            .to(curtain, { opacity: 0, duration: 0.38, ease: 'power2.in', delay: 0.12 });
        } else {
          if (typeof onMidpoint === 'function') onMidpoint();
          curtain.remove();
          resolve();
        }
      });
    },

    animatePageEnter(pageEl) {
      if (!pageEl) return;
      if (state.reducedMotion || !hasGSAP()) {
        pageEl.style.opacity = '1';
        return;
      }
      global.gsap.fromTo(
        pageEl,
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out', clearProps: 'transform' }
      );
    },

    animateArchiveCards(containerEl) {
      if (!containerEl) return;
      const cards = containerEl.querySelectorAll('.canto-card, .archive-card, [data-card]');
      const targets = cards.length ? cards : containerEl.children;
      if (!targets || !targets.length) return;
      if (state.reducedMotion || !hasGSAP()) return;

      global.gsap.fromTo(
        targets,
        { opacity: 0, y: 22, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.45, stagger: 0.045, ease: 'power2.out', clearProps: 'transform' }
      );
    },

    initReaderChoreography(readerEl) {
      state.readerTriggers.forEach((st) => st.kill());
      state.readerTriggers = [];
      if (!readerEl || state.reducedMotion || !hasGSAP() || !hasScrollTrigger()) return;

      const blocks = readerEl.querySelectorAll('.reader-section, .canto-verse, blockquote, .quote-card, .philosophy-card, .music-card, [data-reveal]');
      blocks.forEach((el) => {
        const tween = global.gsap.fromTo(
          el,
          { opacity: 0, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.55,
            ease: 'power2.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 86%',
              once: true
            }
          }
        );
        if (tween.scrollTrigger) state.readerTriggers.push(tween.scrollTrigger);
      });

      const progressBar = document.querySelector('#reading-progress-bar, [data-reading-progress]');
      const progressTrigger = global.ScrollTrigger.create({
        trigger: readerEl,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
        onUpdate: (self) => {
          const pct = (self.progress * 100).toFixed(2);
          document.documentElement.style.setProperty('--reading-progress', `${pct}%`);
          if (progressBar) progressBar.style.width = `${pct}%`;
        }
      });
      state.readerTriggers.push(progressTrigger);
    },

    fireGoldenBurst(x, y) {
      if (state.reducedMotion) return;
      ensureCanvas();
      for (let i = 0; i < 26; i++) {
        const angle = (Math.PI * 2 * i) / 26 + (Math.random() - 0.5) * 0.3;
        const speed = Math.random() * 4.5 + 1.8;
        state.burstParticles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          size: Math.random() * 2.6 + 1.2,
          alpha: 1
        });
      }
      startLoop();
    },

    setAudioPlaying(playing, accentHex) {
      state.audioPlaying = Boolean(playing);
      if (accentHex) state.accentHex = accentHex;

      const rings = document.querySelectorAll('[data-audio-ring], .audio-clockwork-ring, #audio-visualizer-ring');
      if (state.audioTween) {
        state.audioTween.kill();
        state.audioTween = null;
      }

      if (rings.length && hasGSAP() && !state.reducedMotion) {
        if (state.audioPlaying) {
          state.audioTween = global.gsap.to(rings, {
            rotation: '+=360',
            duration: 12,
            repeat: -1,
            ease: 'none'
          });
        }
      }
    }
  };

  global.InfernoMotion = InfernoMotion;
})(window);
