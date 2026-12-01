/* Background particles for newtab. Exposes window.NewtabParticles.set({ enabled, style, amount, color }). */
(() => {
  'use strict';

  const canvas = document.getElementById('particles');
  const ctx = canvas.getContext('2d');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let opts = { enabled: false, style: 'constellation', amount: 1, color: '#7AA2F7', force: false };
  let parts = [];
  let w = 0, h = 0, dpr = 1;
  let raf = 0, last = 0;
  const mouse = { x: -1e4, y: -1e4 };

  const rand = (a, b) => a + Math.random() * (b - a);
  function hexToRgb(hex) {
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [122, 162, 247];
  }
  let rgb = hexToRgb(opts.color);
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  // ---------- Styles ----------
  const STYLES = {
    // Drifting dots that join up with lines when close, and reach toward the mouse.
    constellation: {
      density: 1 / 14000, max: 180,
      make: () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-0.25, 0.25), vy: rand(-0.25, 0.25), r: rand(1, 2.2) }),
      step(p, dt) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10; else if (p.y > h + 10) p.y = -10;
      },
      draw() {
        const link = 130, link2 = link * link;
        ctx.lineWidth = 1;
        for (let i = 0; i < parts.length; i++) {
          const a = parts[i];
          for (let j = i + 1; j < parts.length; j++) {
            const b = parts[j];
            const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
            if (d2 < link2) {
              ctx.strokeStyle = rgba(rgb, (1 - Math.sqrt(d2) / link) * 0.22);
              ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            }
          }
          const mx = a.x - mouse.x, my = a.y - mouse.y, md = Math.sqrt(mx * mx + my * my);
          if (md < 180) {
            ctx.strokeStyle = rgba(rgb, (1 - md / 180) * 0.45);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
          }
        }
        for (const p of parts) {
          ctx.fillStyle = rgba(rgb, 0.75);
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
      },
    },

    // Gentle snowfall with a little sideways sway.
    snow: {
      density: 1 / 9000, max: 260,
      make: (anywhere) => {
        const r = rand(0.8, 2.8);
        return { x: rand(0, w), y: anywhere ? rand(0, h) : rand(-20, -4), r, vy: 0.25 + r * 0.22, phase: rand(0, Math.PI * 2), a: rand(0.35, 0.85) };
      },
      step(p, dt, t) {
        p.y += p.vy * dt;
        p.x += Math.sin(t / 1400 + p.phase) * 0.25 * dt;
        if (p.y > h + 6) Object.assign(p, STYLES.snow.make(false));
      },
      draw() {
        for (const p of parts) {
          ctx.fillStyle = `rgba(230,236,245,${p.a})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
      },
    },

    // Warm glowing specks that wander and pulse.
    fireflies: {
      density: 1 / 26000, max: 90,
      make: () => ({ x: rand(0, w), y: rand(0, h), ang: rand(0, Math.PI * 2), sp: rand(0.15, 0.4), r: rand(1.4, 2.6), phase: rand(0, Math.PI * 2), rate: rand(1800, 3600) }),
      step(p, dt) {
        p.ang += rand(-0.05, 0.05) * dt;
        p.x += Math.cos(p.ang) * p.sp * dt; p.y += Math.sin(p.ang) * p.sp * dt;
        if (p.x < -20) p.x = w + 20; else if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20; else if (p.y > h + 20) p.y = -20;
      },
      draw(t) {
        for (const p of parts) {
          const glow = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / p.rate * Math.PI * 2 + p.phase));
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 7);
          g.addColorStop(0, `rgba(255,214,120,${0.55 * glow})`);
          g.addColorStop(1, 'rgba(255,214,120,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 7, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = `rgba(255,236,180,${0.9 * glow})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
      },
    },

    // A still starfield that slowly twinkles, with the odd shooting star.
    stars: {
      density: 1 / 5000, max: 400,
      make: () => ({ x: rand(0, w), y: rand(0, h), r: rand(0.4, 1.5), phase: rand(0, Math.PI * 2), rate: rand(2500, 6000), base: rand(0.25, 0.8) }),
      step() {},
      draw(t, dt) {
        for (const p of parts) {
          const a = p.base * (0.55 + 0.45 * Math.sin(t / p.rate * Math.PI * 2 + p.phase));
          ctx.fillStyle = `rgba(235,240,255,${a})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
        // Shooting star now and then.
        if (!shooting && Math.random() < 0.0015 * dt) {
          shooting = { x: rand(w * 0.2, w), y: rand(0, h * 0.4), life: 0 };
        }
        if (shooting) {
          shooting.life += dt;
          const len = 120, k = shooting.life / 50;
          const x = shooting.x - k * 14, y = shooting.y + k * 6;
          const grad = ctx.createLinearGradient(x, y, x + len, y - len * 0.43);
          grad.addColorStop(0, 'rgba(255,255,255,0.8)');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = grad; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y - len * 0.43); ctx.stroke();
          if (shooting.life > 60) shooting = null;
        }
      },
    },
  };
  let shooting = null;

  // ---------- Engine ----------
  const style = () => STYLES[opts.style] || STYLES.constellation;
  const stillOnly = () => reduceMotion.matches && !opts.force; // system asks for less motion, and the user hasn't overridden it

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function populate() {
    const s = style();
    const n = Math.min(s.max, Math.round(w * h * s.density * opts.amount));
    parts = Array.from({ length: n }, () => s.make(true));
  }

  function frame(now) {
    // dt is in 60fps "ticks", so speeds are the same on any refresh rate.
    const dt = Math.min(3, last ? (now - last) / 16.67 : 1);
    last = now;
    const s = style();
    ctx.clearRect(0, 0, w, h);
    for (const p of parts) s.step(p, dt, now);
    s.draw(now, dt);
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(raf); raf = 0; last = 0;
  }

  function start() {
    stop();
    if (!opts.enabled) { ctx.clearRect(0, 0, w, h); canvas.hidden = true; return; }
    canvas.hidden = false;
    resize(); populate();
    if (stillOnly()) {
      // Draw a single still frame instead of animating.
      ctx.clearRect(0, 0, w, h); style().draw(performance.now(), 0);
      return;
    }
    if (!document.hidden) raf = requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { if (opts.enabled) { resize(); populate(); if (!raf) start(); } });
  document.addEventListener('visibilitychange', () => {
    if (!opts.enabled || stillOnly()) return;
    if (document.hidden) stop(); else if (!raf) raf = requestAnimationFrame(frame);
  });
  window.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse.x = mouse.y = -1e4; });
  reduceMotion.addEventListener('change', start);

  window.NewtabParticles = {
    set(next) {
      const changed = next.style !== opts.style || next.amount !== opts.amount || next.enabled !== opts.enabled || next.force !== opts.force;
      opts = { ...opts, ...next };
      rgb = hexToRgb(opts.color);
      if (changed) start();
    },
  };
})();
