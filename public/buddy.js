/* Pixel turtle that lives on top of the search bar.
   Exposes window.NewtabBuddy = { mount(form), setEnabled(on), setMotion(allowed), react(type, data) }. */
(() => {
  'use strict';

  // ---------- Sprite ----------
  const PX = 3; // screen pixels per sprite pixel
  const PAL = {
    k: '#1C2A1F', S: '#3E9B4F', s: '#2B6E37', h: '#86D886', b: '#D9B866', B: '#A8863F',
    g: '#8FD37E', G: '#5EA850', e: '#0E120E', p: '#F29CA3', w: '#FFFFFF',
  };
  const BASE = [
    '......kkkkkk..........',
    '....kkhhSSSSkk........',
    '...khhSsSSSsSSk..kkk..',
    '..khSSsssSsssSSkkgggk.',
    '..kSSsSSsssSSsSkggwek.',
    '.kSSssSSSsSSSssSgggpk.',
    'Gkbbbbbbbbbbbbbbkgggk.',
    '..kBBBBBBBBBBBBk.kkk..',
    '...kgk......kgk.......',
    '...kGk......kGk.......',
    '...kkk......kkk.......',
  ];
  const W = BASE[0].length, H = BASE.length;
  const grid = (rows) => rows.map((r) => r.split(''));
  const str = (g) => g.map((r) => r.join(''));

  function withLegs(rows, back, front) {
    const g = grid(rows);
    const pats = [['k', 'g', 'k'], ['k', 'G', 'k'], ['k', 'k', 'k']];
    for (let i = 0; i < 3; i++) {
      g[8 + i] = Array(W).fill('.');
      for (const x0 of [back, front]) for (let j = 0; j < 3; j++) g[8 + i][x0 + j] = pats[i][j];
    }
    return str(g);
  }
  function shiftHead(rows, dy) {
    const g = grid(rows);
    const head = [];
    for (let y = 1; y <= 8; y++) { head[y] = g[y].slice(17, 22); for (let x = 17; x < 22; x++) g[y][x] = '.'; }
    for (let y = 1; y <= 8; y++) {
      const ty = y + dy;
      if (ty < 0 || ty >= H) continue;
      for (let i = 0; i < 5; i++) if (head[y][i] !== '.') g[ty][17 + i] = head[y][i];
    }
    return str(g);
  }
  const eyes = (rows, from, to) => rows.map((r) => r.replace(/w/g, from).replace(/e/g, to));
  function inShell() {
    const g = grid(BASE);
    for (let y = 0; y < H; y++) for (let x = 17; x < W; x++) g[y][x] = '.';
    g[3][16] = '.'; g[4][16] = 'k'; g[5][16] = 'k'; g[6][0] = '.';
    for (let y = 8; y < H; y++) g[y] = Array(W).fill('.');
    const rows = str(g).slice(0, 8);
    return [...Array(3).fill('.'.repeat(W)), ...rows];
  }
  const FRAMES = {
    idle: BASE,
    walk1: withLegs(BASE, 2, 13),
    walk2: withLegs(BASE, 4, 11),
    blink: eyes(BASE, 'g', 'k'),
    happy: eyes(BASE, 'k', 'g'),
    lookUp: shiftHead(BASE, -1),
    chew: shiftHead(BASE, 1),
    sleep: eyes(shiftHead(BASE, 1), 'g', 'k'),
    shell: inShell(),
  };
  const NS = 'http://www.w3.org/2000/svg';
  // Builds a crisp pixel-art <svg> from rows of palette letters.
  function pixelSvg(rows, palette, scale) {
    const w = rows[0].length, h = rows.length;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w * scale);
    svg.setAttribute('height', h * scale);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    rows.forEach((r, y) => {
      for (let x = 0; x < w;) {
        const c = r[x];
        let n = 1;
        while (x + n < w && r[x + n] === c) n++; // merge runs of one colour
        if (palette[c]) {
          const rect = document.createElementNS(NS, 'rect');
          rect.setAttribute('x', x); rect.setAttribute('y', y);
          rect.setAttribute('width', n); rect.setAttribute('height', 1);
          rect.setAttribute('fill', palette[c]);
          svg.append(rect);
        }
        x += n;
      }
    });
    return svg;
  }
  const svgCache = {};
  const frameSvg = (name) => (svgCache[name] || (svgCache[name] = pixelSvg(FRAMES[name], PAL, PX))).cloneNode(true);

  // Tiny pixel icons for effects (5x5).
  const ICONS = {
    heart: ['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..'],
    plus: ['..y..', '..y..', 'yyyyy', '..y..', '..y..'],
    bang: ['..y..', '..y..', '..y..', '.....', '..y..'],
    ask: ['.ccc.', '...c.', '..cc.', '.....', '..c..'],
    zed: ['zzzz.', '..z..', '.z...', 'zzzz.', '.....'],
    leaf: ['...gg', '..ggG', '.gGG.', 'gG...', 'k....'],
  };
  const ICON_PAL = { r: '#F7768E', y: '#F2C14E', c: '#C9D1D9', z: '#AEB7C2', g: '#8FD37E', G: '#5EA850', k: '#6B4F2A' };
  const iconSvg = (name, size = 3) => pixelSvg(ICONS[name], ICON_PAL, size);

  // ---------- State ----------
  const SPRITE_W = W * PX, SPRITE_H = H * PX;
  let root, body, art, fx, bubble, form;
  let enabled = false, motion = true;
  let x = 0, facing = 1, frame = 'idle';
  let busy = false, sleeping = false, walking = false, reacting = false;
  let walkLegs = 0, walkEnd = 0, munchTimer = 0, leafEl = null;
  let timers = [];
  let lastActivity = Date.now();
  let clicks = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; }; // idle activities
  let reactTimers = [], kickTimer = 0, blinkTimer = 0;
  const rlater = (fn, ms) => { const t = setTimeout(fn, ms); reactTimers.push(t); return t; };
  function clearReaction() {
    reactTimers.forEach(clearTimeout); reactTimers = [];
    clearInterval(kickTimer);
    if (body) body.classList.remove('wobble', 'spin', 'flipped');
  }
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const maxX = () => Math.max(0, (form ? form.clientWidth : 600) - SPRITE_W - 24);

  function setFrame(name) {
    if (frame === name || !art) return;
    frame = name;
    art.replaceChildren(frameSvg(name));
  }
  function setFacing(dir) { facing = dir; art.style.transform = dir < 0 ? 'scaleX(-1)' : ''; }
  function place(nx, ms = 0) {
    x = Math.max(0, Math.min(maxX(), nx));
    root.style.transition = ms ? `left ${ms}ms linear` : 'none';
    root.style.left = (12 + x) + 'px';
  }

  // ---------- Effects ----------
  function particle(icon, opts = {}) {
    if (!fx) return;
    const n = document.createElement('span');
    n.className = 'buddy-particle' + (opts.float ? ' float' : '');
    n.append(iconSvg(icon, opts.size || 3));
    n.style.left = (SPRITE_W / 2 + (opts.dx || 0) + (facing > 0 ? 10 : -10)) + 'px';
    n.style.animationDelay = (opts.delay || 0) + 'ms';
    fx.append(n);
    setTimeout(() => n.remove(), 1600 + (opts.delay || 0));
  }
  let bubbleTimer = 0;
  function say(text, ms = 2600) {
    if (!bubble) return;
    bubble.firstChild.textContent = text;
    bubble.hidden = false;
    bubble.classList.remove('pop'); void bubble.offsetWidth; bubble.classList.add('pop');
    // keep the bubble inside the search bar's width...
    const w = bubble.offsetWidth;
    const headX = facing > 0 ? 57 : 9; // where the turtle's head is in the sprite
    const want = headX - w / 2;
    const minLeft = -x + 3, maxLeft = (form.clientWidth - 24) - x - w - 3;
    const left = Math.round(Math.max(minLeft, Math.min(maxLeft, want)));
    bubble.style.left = left + 'px';
    // ...and point its tail at the turtle's head, snapped to the 3px pixel grid
    const tail = Math.max(6, Math.min(w - 15, headX - left - 4));
    bubble.style.setProperty('--tail', Math.round(tail / 3) * 3 + 'px');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, ms);
  }
  function hop() {
    if (!motion) return;
    body.classList.remove('hop'); void body.offsetWidth; body.classList.add('hop');
  }

  // ---------- Idle behaviours ----------
  function walkTo(target, then) {
    if (reacting) return; // a click reaction is in charge; it calls done() itself
    if (!motion) { then && then(); return; }
    target = Math.max(0, Math.min(maxX(), target));
    const dist = Math.abs(target - x);
    if (dist < 4) { then && then(); return; }
    setFacing(target > x ? 1 : -1);
    walking = true;
    const ms = dist / 38 * 1000;
    place(target, ms);
    let step = 0;
    walkLegs = setInterval(() => { if (!sleeping) setFrame(step++ % 2 ? 'walk1' : 'walk2'); }, 150);
    walkEnd = later(() => { clearInterval(walkLegs); walking = false; setFrame('idle'); then && then(); }, ms);
  }
  // Stop whatever it's doing right where it is (mid-walk, mid-snack).
  function halt() {
    if (walking) {
      clearInterval(walkLegs); clearTimeout(walkEnd);
      const here = root.getBoundingClientRect().left - form.getBoundingClientRect().left - 12;
      place(here); // cancels the sliding transition
      walking = false;
    }
    clearInterval(munchTimer);
    if (leafEl) { leafEl.remove(); leafEl = null; }
    setFrame('idle');
  }
  // ---------- Hide and seek: duck behind the search bar, peek out from behind another widget ----------
  let away = false, peekEl = null, peekBody = null, peekArt = null, peekFace = 1, peekTimers = [];
  const plater = (fn, ms) => { const t = setTimeout(fn, ms); peekTimers.push(t); return t; };
  const PEEK_TARGETS = [['#weather', ['left']], ['#claude', ['left', 'top']], ['#github', ['right', 'top']], ['#calendar', ['left', 'top']], ['#qbit', ['right', 'top']]];
  const SHOW = 44; // how much of the turtle shows when peeking round a side
  function peekSpots() {
    const spots = [];
    if (!document.getElementById('settings').hidden) return spots;
    for (const [sel, sides] of PEEK_TARGETS) {
      const n = document.querySelector(sel);
      if (!n || !n.offsetParent) continue;
      const r = n.getBoundingClientRect();
      if (!r.width) continue;
      for (const side of sides) {
        let box;
        if (side === 'left') box = { left: r.left - SHOW, top: r.bottom - SPRITE_H - 10, w: SHOW, h: SPRITE_H };
        else if (side === 'right') box = { left: r.right, top: r.bottom - SPRITE_H - 10, w: SHOW, h: SPRITE_H };
        else { if (r.width < SPRITE_W + 40) continue; box = { left: r.left + rand(16, r.width - SPRITE_W - 16), top: r.top - SPRITE_H + 2, w: SPRITE_W, h: SPRITE_H }; }
        if (box.left < 4 || box.top < 4 || box.left + box.w > innerWidth - 4 || box.top + box.h > innerHeight - 4) continue;
        spots.push({ side, box });
      }
    }
    return spots;
  }
  const hiddenTransform = (side) => (side === 'left' ? `translateX(${SHOW}px)` : side === 'right' ? `translateX(-${SHOW}px)` : 'translateY(36px)');
  function setPeekFrame(name) { if (peekArt) peekArt.replaceChildren(frameSvg(name)); }
  function peekParticle(icon) {
    if (!peekEl) return;
    const n = document.createElement('span');
    n.className = 'buddy-particle';
    n.append(iconSvg(icon, 3));
    n.style.left = (peekFace < 0 ? 12 : peekEl.offsetWidth - 12) + 'px';
    peekEl.querySelector('.buddy-peek-fx').append(n);
    setTimeout(() => n.remove(), 1400);
  }
  function hideAndSeek() {
    const spots = peekSpots();
    if (!spots.length || !motion) { done(); return; }
    const spot = pick(spots);
    away = true;
    root.classList.add('ducking'); // slide down behind the search bar
    later(() => { if (away) showPeek(spot); }, 650);
  }
  function showPeek({ side, box }) {
    root.style.visibility = 'hidden';
    const mk = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };
    peekEl = mk('div', 'buddy-peek');
    Object.assign(peekEl.style, { left: box.left + scrollX + 'px', top: box.top + scrollY + 'px', width: box.w + 'px', height: box.h + 'px' });
    const clip = mk('div', 'buddy-peek-clip');
    peekBody = mk('button', 'buddy-peek-body');
    peekBody.type = 'button';
    peekBody.setAttribute('aria-label', 'Turtle buddy, peeking. Click to send it home.');
    peekArt = mk('span', 'buddy-art');
    peekFace = side === 'left' ? -1 : side === 'right' ? 1 : pick([1, -1]);
    if (peekFace < 0) peekArt.style.transform = 'scaleX(-1)';
    setPeekFrame('idle');
    peekBody.style.left = (side === 'right' ? SHOW - SPRITE_W : 0) + 'px'; // show the head end
    peekBody.style.transform = hiddenTransform(side);
    peekBody.append(peekArt); clip.append(peekBody); peekEl.append(mk('div', 'buddy-peek-fx'), clip);
    document.body.append(peekEl);
    peekBody.addEventListener('click', (e) => { e.stopPropagation(); activity(); peekParticle('heart'); comeHome(true); });
    void peekBody.offsetWidth;
    peekBody.style.transition = 'transform .5s cubic-bezier(.3, 1.3, .5, 1)';
    peekBody.style.transform = 'none';
    peekEl.dataset.side = side;
    // look around a bit while out
    plater(() => setPeekFrame('blink'), 900);
    plater(() => setPeekFrame('idle'), 1040);
    plater(() => { setPeekFrame('lookUp'); if (Math.random() < 0.5) peekParticle(pick(['bang', 'ask'])); }, 1600);
    plater(() => setPeekFrame('idle'), 2400);
    plater(() => setPeekFrame('blink'), 2900);
    plater(() => setPeekFrame('idle'), 3040);
    plater(() => comeHome(false), rand(3600, 5200));
  }
  function comeHome(fast) {
    if (!away) return;
    peekTimers.forEach(clearTimeout); peekTimers = [];
    const el = peekEl, bodyEl = peekBody;
    peekEl = peekBody = peekArt = null;
    const back = () => {
      if (el) el.remove();
      away = false;
      clearTimers(); // drop anything queued while away
      place(rand(0, maxX()));
      setFacing(Math.random() < 0.5 ? 1 : -1);
      setFrame('idle');
      root.classList.remove('ducking');
      root.classList.add('sunk');          // start hidden behind the bar...
      root.style.visibility = '';
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('sunk'))); // ...and pop up
      busy = false; reacting = false;
      scheduleIdle();
    };
    if (!el || !bodyEl) { back(); return; }
    const ms = fast ? 220 : 420;
    bodyEl.style.transition = `transform ${ms}ms ease-in`;
    bodyEl.style.transform = hiddenTransform(el.dataset.side);
    setTimeout(back, ms + 250);
  }
  function abandonPeek() { // instant cleanup (turned off, restarted)
    peekTimers.forEach(clearTimeout); peekTimers = [];
    if (peekEl) peekEl.remove();
    peekEl = peekBody = peekArt = null;
    away = false;
    if (root) { root.style.visibility = ''; root.classList.remove('ducking'); }
  }

  const IDLE_ACTIONS = [
    [4, () => walkTo(rand(0, maxX()), done)],
    [2, () => { setFacing(-facing); later(() => { setFacing(-facing); done(); }, rand(700, 1400)); }], // look around
    [2, () => { setFrame('lookUp'); later(() => { setFrame('idle'); done(); }, 1200); }],            // stretch
    [1, () => { hop(); later(done, 500); }],
    [2, eatLeaf],
    [2, () => later(done, rand(1500, 3000))],                                                        // just sit
    [1.5, hideAndSeek],                                                                              // pop out elsewhere
  ];
  function done() { busy = false; scheduleIdle(); }
  function scheduleIdle() {
    if (!enabled || !motion) return;
    later(() => {
      if (busy || sleeping || walking || away) return scheduleIdle();
      busy = true;
      const total = IDLE_ACTIONS.reduce((s, [w]) => s + w, 0);
      let r = Math.random() * total;
      for (const [w, fn] of IDLE_ACTIONS) { if ((r -= w) < 0) { fn(); return; } }
      done();
    }, rand(3500, 8000));
  }
  function eatLeaf() {
    // a leaf appears a little ahead; the turtle walks over and munches it
    const ahead = x + facing * rand(40, 90);
    const target = Math.max(0, Math.min(maxX(), ahead));
    const leaf = document.createElement('span');
    leaf.className = 'buddy-leaf';
    leaf.append(iconSvg('leaf', 3));
    const leafX = target + (facing > 0 ? SPRITE_W - 6 : -9);
    leaf.style.left = (12 + leafX) + 'px';
    form.append(leaf);
    leafEl = leaf;
    later(() => { if (reacting) return; walkTo(target, () => {
      setFacing(leafX > x ? 1 : -1);
      let n = 0;
      munchTimer = setInterval(() => {
        setFrame(n % 2 ? 'idle' : 'chew');
        leaf.style.transform = `scale(${Math.max(0.2, 1 - n * 0.14)})`;
        if (++n > 6) {
          clearInterval(munchTimer); leaf.remove(); leafEl = null; setFrame('happy');
          particle('plus');
          later(() => { setFrame('idle'); done(); }, 900);
        }
      }, 260);
    }); }, 500);
  }
  function blinkLoop() {
    clearTimeout(blinkTimer);
    blinkTimer = setTimeout(() => {
      if (enabled && !sleeping && !busy && frame === 'idle') {
        setFrame('blink');
        setTimeout(() => { if (frame === 'blink') setFrame('idle'); }, 140);
      }
      if (enabled) blinkLoop();
    }, rand(2500, 6000));
  }

  // ---------- Sleep ----------
  let zTimer = 0;
  function sleep() {
    if (sleeping || busy) return;
    sleeping = true;
    setFrame('sleep');
    const z = () => { particle('zed', { float: true, size: 3 }); zTimer = setTimeout(z, 1400); };
    z();
  }
  function wake() {
    if (!sleeping) return;
    sleeping = false;
    clearTimeout(zTimer);
    setFrame('idle');
    particle('bang');
    hop();
  }
  function activity() {
    lastActivity = Date.now();
    if (sleeping) wake();
  }

  // ---------- Reactions ----------
  function onClickBuddy() {
    activity();
    const now = Date.now();
    clicks = clicks.filter((t) => now - t < 2500).concat(now);
    if (reacting && clicks.length < 3) return;
    clearTimers();      // cancel the idle activity in progress (and the next one queued)
    clearReaction();    // and any reaction still playing
    halt();
    busy = true; reacting = true;
    const finish = () => { reacting = false; done(); };
    if (clicks.length >= 3) {
      // too many pokes: flips over and kicks its legs
      clicks = [];
      body.classList.add('flipped');
      let n = 0;
      kickTimer = setInterval(() => setFrame(n++ % 2 ? 'walk1' : 'idle'), 110); // legs flail in the air
      say(pick(['Whoa!', 'Help, I’m upside down!', 'Not again…']));
      rlater(() => { clearInterval(kickTimer); body.classList.remove('flipped'); setFrame('idle'); hop(); finish(); }, 2200);
      return;
    }
    const r = Math.random();
    if (r < 0.45) {
      // hides in its shell, wobbles, pops back out
      setFrame('shell');
      body.classList.add('wobble');
      rlater(() => {
        body.classList.remove('wobble');
        setFrame('idle'); hop(); particle('bang');
        rlater(finish, 500);
      }, 1400);
    } else if (r < 0.8) {
      setFrame('happy'); hop();
      particle('heart', { dx: -8 }); particle('heart', { dx: 6, delay: 180 }); particle('heart', { dx: -1, delay: 360 });
      say(pick(['Hi!', 'Hehe', ':)', 'Hello friend', 'Boop!']), 1600);
      rlater(() => { setFrame('idle'); finish(); }, 1200);
    } else {
      body.classList.add('spin');
      particle('plus');
      rlater(() => { body.classList.remove('spin'); finish(); }, 700);
    }
  }

  let lastNod = 0, bangSaid = false;
  const REACTIONS = {
    'search-focus'() {
      activity();
      if (busy || walking) return;
      // look toward where you type (the left of the bar)
      setFacing(x > 40 ? -1 : 1);
      setFrame('lookUp');
      particle('ask');
      bangSaid = false;
      later(() => { if (frame === 'lookUp') setFrame('idle'); }, 900);
    },
    typing(data) {
      activity();
      const v = (data && data.value) || '';
      if (v.startsWith('!') && !bangSaid) { bangSaid = true; say(pick(['Ooh, a bang!', 'Bang bang!', 'Shortcut time'])); return; }
      // nod along as you type
      const now = Date.now();
      if (busy || walking || now - lastNod < 160) return;
      lastNod = now;
      setFrame('chew');
      setTimeout(() => { if (frame === 'chew') setFrame('idle'); }, 110);
    },
    date(data) {
      activity();
      if (!data) return;
      hop();
      particle(data.count ? 'bang' : 'plus');
      let text;
      if (data.count) text = data.count > 1 ? `${data.title} +${data.count - 1} more` : data.title;
      else text = data.today ? pick(['Nothing today. Nap time?', 'Free day!']) : pick(['Free day!', 'Nothing planned', 'All clear']);
      if (data.today && data.count) text = 'Today: ' + text;
      say(text, 3200);
    },
  };

  // ---------- Public API ----------
  function mount(searchForm) {
    if (root) return;
    form = searchForm;
    const mk = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
    root = mk('div', 'buddy');
    root.hidden = true;
    root.classList.toggle('still', !motion);
    fx = mk('div', 'buddy-fx');
    bubble = mk('div', 'buddy-bubble');
    bubble.append(mk('span', 'buddy-bubble-text'));
    bubble.hidden = true;
    const clip = mk('div', 'buddy-clip');
    body = mk('button', 'buddy-body');
    body.type = 'button';
    body.setAttribute('aria-label', 'Turtle buddy. Click to say hi.');
    art = mk('span', 'buddy-art');
    body.append(art); clip.append(body); root.append(fx, bubble, clip);
    frame = '';
    setFrame('idle');
    body.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClickBuddy(); });
    body.addEventListener('animationend', () => body.classList.remove('hop'));
    form.append(root);
    ['pointermove', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, activity, { passive: true }));
    setInterval(() => { if (enabled && motion && !sleeping && !busy && !away && Date.now() - lastActivity > 90e3) sleep(); }, 5000);
    window.addEventListener('resize', () => { if (away) comeHome(true); else if (root) place(x); });
  }
  function start() {
    abandonPeek();
    clearTimers(); clearReaction(); clearTimeout(blinkTimer);
    busy = false; walking = false; reacting = false;
    place(rand(0, maxX()));
    setFacing(Math.random() < 0.5 ? 1 : -1);
    setFrame('idle');
    // pop up from behind the bar
    if (motion) {
      root.classList.add('sunk');
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('sunk')));
    }
    blinkLoop();
    scheduleIdle();
  }
  window.NewtabBuddy = {
    mount,
    setEnabled(on) {
      if (!root || on === enabled) return;
      enabled = on;
      root.hidden = !on;
      form.classList.toggle('with-buddy', on);
      if (on) start(); else { abandonPeek(); clearTimers(); clearReaction(); clearTimeout(blinkTimer); halt(); sleeping = false; clearTimeout(zTimer); }
    },
    setMotion(allowed) {
      if (allowed === motion) return;
      motion = allowed;
      if (root) root.classList.toggle('still', !allowed);
      if (enabled) start();
    },
    // Starts a round of hide-and-seek now (it also happens on its own now and then).
    hideAndSeek() { if (enabled && motion && !away && !busy && !walking && !sleeping) { busy = true; hideAndSeek(); } },
    react(type, data) {
      if (!enabled || !REACTIONS[type]) return;
      if (away) { comeHome(true); return; } // come back when you use the page
      REACTIONS[type](data);
    },
  };
})();
