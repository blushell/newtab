/* newtab — a calm new tab page. No build step, no dependencies.
   Weather: OpenWeatherMap (free API key, saved in this browser only). */
(() => {
  'use strict';

  // ---------- Settings ----------
  const STORE_KEY = 'newtab.settings.v1';
  const DEFAULTS = {
    show: { logo: true, weather: true, clock: true, search: true, shortcuts: true, claude: true, github: true, calendar: true, qbit: true, buddy: true },
    logoText: 'newtab',
    logoImage: '',
    clock24: true,
    accent: '#7AA2F7',
    engine: 'google',
    location: '',
    weatherKey: '',
    units: 'celsius',
    githubUser: '',
    claudeUrl: '',
    claudeToken: '',
    bangs: [],
    bgType: 'default',
    bgColor: '#0F1115',
    bgImage: '',
    bgDim: 35,
    bgBlur: 0,
    particles: false,
    particleStyle: 'constellation',
    particleAmount: 1,
    forceMotion: false,
    weekStart: 0,
    shortcuts: [
      { name: 'GitHub', url: 'https://github.com' },
      { name: 'Claude', url: 'https://claude.ai' },
      { name: 'Gmail', url: 'https://mail.google.com' },
      { name: 'Calendar', url: 'https://calendar.google.com' },
      { name: 'YouTube', url: 'https://youtube.com' },
      { name: 'Reddit', url: 'https://reddit.com' }
    ]
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return { ...clone(DEFAULTS), ...saved, show: { ...DEFAULTS.show, ...(saved.show || {}) } };
    } catch { return clone(DEFAULTS); }
  }
  let settings = loadSettings();
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* storage full or blocked */ }
  }

  // ---------- Small helpers ----------
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, children = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) n.append(c);
    return n;
  };

  // Cached fetch: keeps the last good answer in localStorage so the page paints instantly.
  async function cachedJSON(key, url, ttlMs, opts = {}) {
    const ck = 'newtab.cache.' + key;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(ck) || 'null'); } catch { /* ignore */ }
    if (cached && cached.url === url && Date.now() - cached.t < ttlMs) return cached.data;
    try {
      const res = await fetch(url, opts);
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      const data = await res.json();
      try { localStorage.setItem(ck, JSON.stringify({ t: Date.now(), url, data })); } catch { /* ignore */ }
      return data;
    } catch (err) {
      if (cached && cached.url === url) return cached.data; // stale beats nothing
      throw err;
    }
  }
  function cachedNow(key, url) {
    try {
      const c = JSON.parse(localStorage.getItem('newtab.cache.' + key) || 'null');
      return c && c.url === url ? c.data : null;
    } catch { return null; }
  }

  function relTime(date) {
    const s = Math.round((Date.now() - date.getTime()) / 1000);
    if (s < 60) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return m + 'm ago';
    const h = Math.round(m / 60); if (h < 24) return h + 'h ago';
    const d = Math.round(h / 24); if (d < 7) return d + 'd ago';
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // ---------- Background & particles ----------
  const UPLOAD_KEY = 'newtab.bgUpload';
  function bgImageUrl() {
    if (settings.bgType === 'upload') {
      try { return localStorage.getItem(UPLOAD_KEY) || ''; } catch { return ''; }
    }
    if (settings.bgType === 'url' && settings.bgImage.trim()) {
      const u = safeUrl(settings.bgImage.trim());
      return u ? u.href : '';
    }
    return '';
  }
  function applyBackground() {
    const bg = $('bg');
    const img = bgImageUrl();
    bg.style.backgroundColor = settings.bgType === 'color' ? settings.bgColor : '';
    bg.style.backgroundImage = img ? `url(${JSON.stringify(img)})` : 'none';
    bg.style.setProperty('--bg-dim', img ? String(settings.bgDim / 100) : '0');
    const blur = img ? Number(settings.bgBlur) || 0 : 0;
    bg.style.filter = blur ? `blur(${blur}px)` : '';
    bg.style.transform = blur ? 'scale(1.06)' : ''; // hide the soft edges blur leaves
  }
  function applyParticles() {
    if (!window.NewtabParticles) return;
    window.NewtabParticles.set({
      enabled: !!settings.particles,
      style: settings.particleStyle,
      amount: Number(settings.particleAmount) || 1,
      color: settings.accent,
      force: !!settings.forceMotion,
    });
    document.documentElement.classList.toggle('force-motion', !!settings.forceMotion);
    if (window.NewtabBuddy) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches && !settings.forceMotion;
      window.NewtabBuddy.setMotion(!still);
      window.NewtabBuddy.setEnabled(!!settings.show.buddy && !!settings.show.search);
    }
  }
  function syncSettingsVisibility() {
    document.querySelectorAll('[data-bg]').forEach((n) => { n.hidden = !n.dataset.bg.split(' ').includes(settings.bgType); });
    document.querySelectorAll('[data-particles]').forEach((n) => { n.hidden = !settings.particles; });
    $('motion-note').hidden = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let has = false;
    try { has = !!localStorage.getItem(UPLOAD_KEY); } catch { /* ignore */ }
    $('bg-upload-status').textContent = has ? 'Saved in this browser.' : 'No image yet.';
    $('bg-upload').textContent = has ? 'Replace image…' : 'Choose image…';
  }

  // Shrink big photos so they fit in browser storage (about 5 MB).
  async function storeUpload(file) {
    const status = $('bg-upload-status');
    status.textContent = 'Saving…';
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      let data = cv.toDataURL('image/jpeg', 0.85);
      if (data.length > 4.5e6) data = cv.toDataURL('image/jpeg', 0.7);
      localStorage.setItem(UPLOAD_KEY, data);
      settings.bgType = 'upload';
      saveSettings(); fillForm(); applyBackground();
    } catch (err) {
      status.textContent = err && err.name === 'QuotaExceededError' ? 'Too big to save. Try a smaller image.' : "Couldn't read that image.";
    }
  }
  $('bg-upload').addEventListener('click', () => {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => { if (input.files[0]) storeUpload(input.files[0]); });
    input.click();
  });

  // ---------- Apply settings to the page ----------
  function applyLook() {
    document.documentElement.style.setProperty('--accent', settings.accent);
    $('logo').hidden = !settings.show.logo;
    $('logo-text').textContent = settings.logoText;
    $('logo-text').hidden = !settings.logoText;
    const img = $('logo-img');
    if (settings.logoImage) { img.src = settings.logoImage; img.hidden = false; $('logo-mark').hidden = true; }
    else { img.removeAttribute('src'); img.hidden = true; $('logo-mark').hidden = false; }
    document.querySelectorAll('[data-widget]').forEach((n) => { n.hidden = !settings.show[n.dataset.widget]; });
    document.querySelector('.status').hidden = !settings.show.claude && !settings.show.github;
    $('cal-row').hidden = !settings.show.calendar && !settings.show.qbit;
    applyBackground();
    applyParticles();
    const engine = ENGINES[settings.engine] || ENGINES.google;
    $('q').placeholder = `Search ${engine.name}, type a URL, or !bang`;
  }

  // ---------- Clock ----------
  function tick() {
    const now = new Date();
    const t = $('time');
    if (settings.clock24) {
      t.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    } else {
      const h = now.getHours() % 12 || 12;
      t.textContent = `${h}:${pad(now.getMinutes())}`;
      t.append(el('span', { class: 'ampm', text: now.getHours() < 12 ? 'am' : 'pm' }));
    }
    $('date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  // ---------- Search ----------
  const ENGINES = {
    google: { name: 'Google', url: 'https://www.google.com/search?q=' },
    duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
    bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
    kagi: { name: 'Kagi', url: 'https://kagi.com/search?q=' },
    brave: { name: 'Brave', url: 'https://search.brave.com/search?q=' }
  };
  function looksLikeUrl(s) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return true;
    if (/\s/.test(s)) return false;
    return /^(localhost(:\d+)?|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(s);
  }
  // ---------- Bangs ----------
  // "%s" is replaced by the search terms. A bang with no terms opens the site itself.
  const BUILTIN_BANGS = [
    ['g', 'Google', 'https://www.google.com/search?q=%s'],
    ['gi', 'Google Images', 'https://www.google.com/search?tbm=isch&q=%s'],
    ['gn', 'Google News', 'https://news.google.com/search?q=%s'],
    ['maps', 'Google Maps', 'https://www.google.com/maps/search/%s'],
    ['tr', 'Google Translate', 'https://translate.google.com/?sl=auto&tl=en&text=%s'],
    ['ddg', 'DuckDuckGo', 'https://duckduckgo.com/?q=%s'],
    ['b', 'Bing', 'https://www.bing.com/search?q=%s'],
    ['k', 'Kagi', 'https://kagi.com/search?q=%s'],
    ['brave', 'Brave Search', 'https://search.brave.com/search?q=%s'],
    ['c', 'Claude', 'https://claude.ai/new?q=%s'],
    ['gpt', 'ChatGPT', 'https://chatgpt.com/?q=%s'],
    ['pplx', 'Perplexity', 'https://www.perplexity.ai/search?q=%s'],
    ['yt', 'YouTube', 'https://www.youtube.com/results?search_query=%s'],
    ['w', 'Wikipedia', 'https://en.wikipedia.org/w/index.php?search=%s'],
    ['wt', 'Wiktionary', 'https://en.wiktionary.org/w/index.php?search=%s'],
    ['r', 'Reddit', 'https://www.reddit.com/search/?q=%s'],
    ['x', 'X', 'https://x.com/search?q=%s'],
    ['hn', 'Hacker News', 'https://hn.algolia.com/?q=%s'],
    ['gh', 'GitHub', 'https://github.com/search?type=repositories&q=%s'],
    ['ghc', 'GitHub code', 'https://github.com/search?type=code&q=%s'],
    ['so', 'Stack Overflow', 'https://stackoverflow.com/search?q=%s'],
    ['mdn', 'MDN Web Docs', 'https://developer.mozilla.org/en-US/search?q=%s'],
    ['npm', 'npm', 'https://www.npmjs.com/search?q=%s'],
    ['pypi', 'PyPI', 'https://pypi.org/search/?q=%s'],
    ['crates', 'crates.io', 'https://crates.io/search?q=%s'],
    ['go', 'Go packages', 'https://pkg.go.dev/search?q=%s'],
    ['dh', 'Docker Hub', 'https://hub.docker.com/search?q=%s'],
    ['caniuse', 'Can I use', 'https://caniuse.com/?search=%s'],
    ['aw', 'Arch Wiki', 'https://wiki.archlinux.org/index.php?search=%s'],
    ['unraid', 'Unraid forums', 'https://forums.unraid.net/search/?q=%s'],
    ['a', 'Amazon.ca', 'https://www.amazon.ca/s?k=%s'],
    ['ebay', 'eBay.ca', 'https://www.ebay.ca/sch/i.html?_nkw=%s'],
    ['imdb', 'IMDb', 'https://www.imdb.com/find/?q=%s'],
    ['spotify', 'Spotify', 'https://open.spotify.com/search/%s'],
    ['twitch', 'Twitch', 'https://www.twitch.tv/search?term=%s'],
    ['wa', 'Wolfram Alpha', 'https://www.wolframalpha.com/input?i=%s'],
    ['ud', 'Urban Dictionary', 'https://www.urbandictionary.com/define.php?term=%s'],
  ].map(([t, n, u]) => ({ t, n, u }));

  function bangList() {
    const custom = (settings.bangs || [])
      .filter((b) => b.t && b.u)
      .map((b) => ({ t: b.t.replace(/^!+/, '').trim().toLowerCase(), n: b.n || b.t, u: b.u, custom: true }));
    const seen = new Set(custom.map((b) => b.t));
    return [...custom, ...BUILTIN_BANGS.filter((b) => !seen.has(b.t))];
  }
  const findBang = (t) => bangList().find((b) => b.t === t.toLowerCase());
  const bangHost = (b) => { try { return new URL(b.u.replace('%s', '')).hostname.replace(/^www\./, ''); } catch { return ''; } };

  // "!yt cats", "cats !yt" or "cats !yt more" all work, like DuckDuckGo.
  function parseBang(q) {
    const words = q.split(/\s+/);
    const i = words.findIndex((w) => /^![^\s!]+$/.test(w));
    if (i === -1) return null;
    const trigger = words[i].slice(1);
    const rest = words.filter((_, j) => j !== i).join(' ').trim();
    return { trigger, rest };
  }

  function bangUrl(q) {
    const p = parseBang(q);
    if (!p) return null;
    const b = findBang(p.trigger);
    if (!b) return 'https://duckduckgo.com/?q=' + encodeURIComponent(q); // DuckDuckGo knows 13,000+ bangs
    if (!p.rest) { try { return new URL(b.u.replace('%s', '')).origin; } catch { /* fall through */ } }
    return b.u.split('%s').join(encodeURIComponent(p.rest));
  }

  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('q').value.trim();
    if (!q) return;
    if (/^!bangs?$/i.test(q)) { showBangs(); return; }
    const viaBang = bangUrl(q);
    if (viaBang) location.href = viaBang;
    else if (looksLikeUrl(q)) location.href = /^[a-z][a-z0-9+.-]*:\/\//i.test(q) ? q : 'https://' + q;
    else location.href = (ENGINES[settings.engine] || ENGINES.google).url + encodeURIComponent(q);
  });

  const buddy = (type, data) => { if (window.NewtabBuddy) window.NewtabBuddy.react(type, data); };

  // ---------- Bang suggestions ----------
  const input = $('q');
  const menu = $('bang-menu');
  let menuItems = [];
  let active = -1;

  function bangMode(v) {
    const m = /^!bangs?(?:\s+(.*))?$/i.exec(v);
    if (m) return { kind: 'all', filter: (m[1] || '').trim().toLowerCase() };
    const s = /^!([^\s!]*)$/.exec(v);
    if (s) return { kind: 'suggest', filter: s[1].toLowerCase() };
    return null;
  }

  const rank = (b, f) => (b.t === f ? 0 : b.t.startsWith(f) ? 1 : 2);
  function renderMenu() {
    const mode = bangMode(input.value);
    if (!mode) return closeMenu();
    const all = bangList();
    let items;
    if (mode.kind === 'all') {
      items = all.filter((b) => !mode.filter || b.t.includes(mode.filter) || b.n.toLowerCase().includes(mode.filter));
      items.sort((x, y) => x.t.localeCompare(y.t));
    } else {
      const f = mode.filter;
      items = all
        .filter((b) => b.t.startsWith(f) || (f.length > 1 && b.n.toLowerCase().includes(f)))
        .sort((x, y) => rank(x, f) - rank(y, f) || x.t.length - y.t.length || x.t.localeCompare(y.t))
        .slice(0, 7);
    }
    menuItems = items;
    active = items.length ? 0 : -1;
    menu.replaceChildren();
    if (mode.kind === 'all') {
      menu.append(el('div', { class: 'bang-head' }, [
        el('span', { text: `All bangs · ${items.length}` }),
        el('span', { class: 'muted', text: 'Type to filter, or try any DuckDuckGo bang' })
      ]));
    }
    if (!items.length) {
      menu.append(el('div', { class: 'bang-empty', text: mode.kind === 'all' ? 'No bangs match.' : `!${mode.filter} isn't saved here, so it will go to DuckDuckGo.` }));
    }
    items.forEach((b, i) => {
      menu.append(el('div', {
        class: 'bang-item', role: 'option', id: 'bang-opt-' + i, 'aria-selected': String(i === active),
        onmousedown: (e) => { e.preventDefault(); pick(i); },
        onmousemove: () => setActive(i)
      }, [
        el('span', { class: 'bang-trigger', text: '!' + b.t }),
        el('span', { class: 'bang-name', text: b.n }),
        el('span', { class: 'bang-host', text: b.custom ? 'custom' : bangHost(b) })
      ]));
    });
    menu.classList.toggle('all', mode.kind === 'all');
    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(active);
  }
  function setActive(i) {
    active = i;
    menu.querySelectorAll('.bang-item').forEach((n, j) => n.setAttribute('aria-selected', String(j === i)));
    if (i >= 0) {
      input.setAttribute('aria-activedescendant', 'bang-opt-' + i);
      const n = $('bang-opt-' + i);
      if (n) n.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }
  function closeMenu() {
    menu.hidden = true;
    menuItems = []; active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function pick(i) {
    const b = menuItems[i];
    if (!b) return;
    input.value = '!' + b.t + ' ';
    closeMenu();
    input.focus();
    updateBangChip();
  }
  function showBangs() { input.value = '!bangs '; input.focus(); renderMenu(); }

  // Small label on the right of the search bar showing where a bang will go.
  function updateBangChip() {
    const chip = $('bang-chip');
    const p = parseBang(input.value);
    const b = p && p.trigger && !/^bangs?$/i.test(p.trigger) ? findBang(p.trigger) : null;
    if (p && !/^bangs?$/i.test(p.trigger) && /\s/.test(input.value)) {
      chip.textContent = b ? b.n : 'DuckDuckGo';
      chip.hidden = false;
    } else chip.hidden = true;
  }

  input.addEventListener('input', () => { renderMenu(); updateBangChip(); buddy('typing', { value: input.value }); });
  input.addEventListener('focus', () => { renderMenu(); buddy('search-focus'); });
  input.addEventListener('blur', () => setTimeout(closeMenu, 100));
  input.addEventListener('keydown', (e) => {
    if (menu.hidden || !menuItems.length) { if (e.key === 'Escape') closeMenu(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % menuItems.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((active - 1 + menuItems.length) % menuItems.length); }
    else if (e.key === 'Enter' && active >= 0) {
      const mode = bangMode(input.value);
      // "!yt" + Enter with nothing else typed opens the site; otherwise complete the bang.
      if (mode && mode.kind === 'suggest' && menuItems[active].t === mode.filter) { closeMenu(); return; }
      e.preventDefault(); pick(active);
    }
    else if (e.key === 'Tab') { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
  });

  // Keyboard: "/" jumps to search, and typing anywhere on the page starts a search.
  const isTyping = (t) => t && (['input', 'textarea', 'select'].includes((t.tagName || '').toLowerCase()) || t.isContentEditable);
  document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || !$('settings').hidden || !settings.show.search) {
      if (e.key === 'Escape' && !$('settings').hidden) toggleSettings(false);
      return;
    }
    if (e.key === '/') { e.preventDefault(); $('q').focus(); return; }
    // A plain printable key (no Ctrl/Alt/Cmd shortcuts) moves focus to search; the key then lands in the box.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) $('q').focus();
    if (e.key === 'Escape' && !$('settings').hidden) toggleSettings(false);
  });

  // ---------- Shortcuts ----------
  function safeUrl(u) {
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : 'https://' + u);
      return ['http:', 'https:'].includes(url.protocol) ? url : null;
    } catch { return null; }
  }
  // On the Docker server, icons come through it (fetched once, then cached); elsewhere straight from Google.
  const viaServer = /^https?:$/.test(location.protocol) && !location.hostname.endsWith('github.io');
  const faviconFor = (url) => viaServer
    ? `api/icon?host=${encodeURIComponent(url.hostname)}`
    : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=64`;
  // A custom icon may be a web address or an uploaded image (stored as a data: URL).
  function customIcon(s) {
    const v = (s.icon || '').trim();
    if (!v) return '';
    if (/^data:image\/(png|jpeg|gif|webp|svg\+xml);/i.test(v)) return v;
    const u = safeUrl(v);
    return u ? u.href : '';
  }
  // Fills `box` with the shortcut's icon: custom icon → site favicon → first letter.
  function fillIcon(box, s, url) {
    const letter = (s.name || (url ? url.hostname : '?')).trim().charAt(0).toUpperCase() || '?';
    const sources = [customIcon(s), url ? faviconFor(url) : ''].filter(Boolean);
    const img = el('img', { alt: '' });
    let n = 0;
    const next = () => { if (n < sources.length) img.src = sources[n++]; else box.replaceChildren(letter); };
    img.addEventListener('error', next);
    box.replaceChildren(img);
    box.classList.toggle('custom', !!customIcon(s));
    next();
  }
  function renderShortcuts() {
    const nav = $('shortcuts');
    nav.replaceChildren();
    for (const s of settings.shortcuts) {
      const url = safeUrl(s.url);
      if (!url) continue;
      const icon = el('span', { class: 'shortcut-icon' });
      fillIcon(icon, s, url);
      nav.append(el('a', { class: 'shortcut', href: url.href, title: url.hostname }, [icon, el('span', { class: 'shortcut-name', text: s.name || url.hostname })]));
    }
    scPage = 0;
    layoutShortcuts();
  }

  // ---------- Shortcut carousel ----------
  const SC_TILE = 70, SC_GAP = 8, SC_MAX = 8;
  let scPage = 0;
  function scPerPage() {
    // up to 8 per row; fewer when the window is narrow. The arrows (36px each side) may use the column's side padding.
    const room = Math.min(688, document.querySelector('.center').clientWidth) - 2 * 36;
    return Math.max(1, Math.min(SC_MAX, Math.floor((room + SC_GAP) / (SC_TILE + SC_GAP))));
  }
  function layoutShortcuts() {
    const nav = $('shortcuts'), total = nav.children.length;
    const per = scPerPage();
    const paged = total > per;
    const shown = paged ? per : total;
    $('sc-viewport').style.width = shown ? (shown * SC_TILE + (shown - 1) * SC_GAP + 6) + 'px' : '';
    const pages = Math.max(1, Math.ceil(total / per));
    scPage = Math.max(0, Math.min(scPage, pages - 1));
    // the last page shows the last 8, so it's always full
    const first = paged ? Math.min(scPage * per, total - per) : 0;
    nav.style.transform = first ? `translateX(${-first * (SC_TILE + SC_GAP)}px)` : '';
    $('sc-prev').hidden = $('sc-next').hidden = !paged;
    $('sc-prev').disabled = scPage === 0;
    $('sc-next').disabled = scPage >= pages - 1;
    // tiles that are off-screen shouldn't be reachable by Tab until you page to them
    [...nav.children].forEach((a, i) => { const off = paged && (i < first || i >= first + per); a.tabIndex = off ? -1 : 0; a.setAttribute('aria-hidden', String(off)); });
  }
  const scGo = (d) => { scPage += d; layoutShortcuts(); };
  $('sc-prev').addEventListener('click', () => scGo(-1));
  $('sc-next').addEventListener('click', () => scGo(1));
  // scroll sideways (trackpad, or Shift + mouse wheel) over the shortcuts to page through them
  let scWheelAt = 0;
  $('sc-carousel').addEventListener('wheel', (e) => {
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
    if (!dx || $('sc-next').hidden) return;
    e.preventDefault();
    const now = Date.now();
    if (now - scWheelAt < 350 || Math.abs(dx) < 8) return;
    scWheelAt = now;
    scGo(dx > 0 ? 1 : -1);
  }, { passive: false });
  window.addEventListener('resize', () => layoutShortcuts());

  // Shrink an uploaded icon to 128px so it's small enough to keep in settings.
  async function iconFromFile(file) {
    const bmp = await createImageBitmap(file);
    const size = 128, scale = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bmp.width * scale)); cv.height = Math.max(1, Math.round(bmp.height * scale));
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  }

  // ---------- Weather (OpenWeatherMap) ----------
  // Animated weather icons live as <template>s in index.html; this swaps one in.
  const setWxIcon = (name) => {
    const box = $('weather-icon');
    if (box.dataset.icon === name) return; // don't restart the animation on every refresh
    const tpl = $('wx-' + name) || $('wx-cloud');
    box.replaceChildren(tpl.content.cloneNode(true));
    box.dataset.icon = name;
  };

  // OpenWeatherMap condition codes: https://openweathermap.org/weather-conditions
  function iconFor(id, isDay) {
    if (id >= 200 && id < 300) return 'storm';
    if (id >= 300 && id < 600) return 'rain';
    if (id >= 600 && id < 700) return 'snow';
    if (id >= 700 && id < 800) return 'fog';
    if (id === 800) return isDay ? 'sun' : 'moon';
    if (id === 801 || id === 802) return isDay ? 'partly' : 'cloud';
    return 'cloud';
  }
  const fmtTemp = (n) => String(Math.round(n)).replace('-', '\u2212') + '°'; // real minus sign
  const capitalise = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  const OWM = 'https://api.openweathermap.org';
  function getBrowserPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('no geolocation'));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: '' }),
        reject, { timeout: 8000, maximumAge: 3600000 });
    });
  }
  async function resolvePlace(key) {
    const q = settings.location.trim();
    if (!q) return getBrowserPosition();
    // Accepts "Toronto", "Toronto, ON", "Toronto, Ontario, CA", "London, GB"…
    const parts = q.split(',').map((s) => s.trim()).filter(Boolean);
    const geo = await cachedJSON('geo', `${OWM}/geo/1.0/direct?q=${encodeURIComponent(parts[0])}&limit=5&appid=${encodeURIComponent(key)}`, 30 * 864e5);
    if (!Array.isArray(geo) || !geo.length) { const e = new Error('Place not found'); e.kind = 'place'; throw e; }
    const hints = parts.slice(1).map((h) => h.toLowerCase());
    const matches = (r) => hints.every((h) => [r.state, r.country].some((x) => x && x.toLowerCase().startsWith(h)) ||
      (h.length === 2 && r.state && r.state.split(/\s+/).map((w) => w[0]).join('').toLowerCase() === h) ||
      (h.length === 2 && STATE_CODES[h] && r.state === STATE_CODES[h]));
    const pick = (hints.length && geo.find(matches)) || geo[0];
    return { lat: pick.lat, lon: pick.lon, name: pick.name };
  }
  // Two-letter codes for Canadian provinces whose initials don't spell the code.
  const STATE_CODES = { on: 'Ontario', qc: 'Quebec', ab: 'Alberta', mb: 'Manitoba', sk: 'Saskatchewan', yt: 'Yukon', nu: 'Nunavut' };

  let wxPlace = null, wxToday = null;

  // ---------- Forecast panel ----------
  // Tries One Call 3.0 (8 days, needs to be switched on in your OpenWeatherMap account);
  // falls back to the free plan's 5-day / 3-hour forecast, grouped into days.
  async function forecastDays() {
    const { qs } = wxPlace;
    try {
      const d = await cachedJSON('onecall', `${OWM}/data/3.0/onecall?${qs}&exclude=current,minutely,hourly,alerts`, 60 * 6e4);
      if (!d || !Array.isArray(d.daily)) throw new Error('no daily');
      const off = d.timezone_offset || 0;
      return { full: true, days: d.daily.slice(0, 7).map((x) => ({ key: localKey(x.dt, off), dt: x.dt, off, hi: x.temp.max, lo: x.temp.min, id: x.weather[0].id, desc: capitalise(x.weather[0].description), pop: x.pop || 0 })) };
    } catch {
      const f = await cachedJSON('forecast5', `${OWM}/data/2.5/forecast?${qs}`, 30 * 6e4);
      const off = (f.city && f.city.timezone) || 0;
      const byDay = new Map();
      for (const e of f.list || []) {
        const k = localKey(e.dt, off);
        if (!byDay.has(k)) byDay.set(k, { key: k, dt: e.dt, off, hi: -Infinity, lo: Infinity, pop: 0, pick: null, pickGap: 99 });
        const g = byDay.get(k);
        g.hi = Math.max(g.hi, e.main.temp_max); g.lo = Math.min(g.lo, e.main.temp_min); g.pop = Math.max(g.pop, e.pop || 0);
        const hour = new Date((e.dt + off) * 1000).getUTCHours(), gap = Math.abs(hour - 13); // describe the day by its early afternoon
        if (gap < g.pickGap) { g.pick = e.weather[0]; g.pickGap = gap; }
      }
      const days = [...byDay.values()].map((g) => ({ ...g, id: g.pick.id, desc: capitalise(g.pick.description) }));
      if (days.length && wxToday) { // fold in what the weather box knows about today
        days[0].hi = Math.max(days[0].hi, wxToday.hi); days[0].lo = Math.min(days[0].lo, wxToday.lo);
      }
      return { full: false, days: days.slice(0, 6) };
    }
  }
  const localKey = (unix, off) => new Date((unix + off) * 1000).toISOString().slice(0, 10);
  async function loadForecast() {
    const list = $('fc-list'), note = $('fc-note');
    if (!wxPlace) { list.replaceChildren(el('li', { class: 'fc-empty', text: 'Set up weather in Settings first.' })); return; }
    $('fc-place').textContent = wxPlace.name || '';
    if (!list.children.length) list.append(el('li', { class: 'fc-empty', text: 'Loading…' }));
    let res;
    try { res = await forecastDays(); } catch { list.replaceChildren(el('li', { class: 'fc-empty', text: "Couldn't load the forecast." })); return; }
    const { days, full } = res;
    $('fc-title').textContent = full ? '7-day forecast' : 'Forecast';
    const lo = Math.min(...days.map((d) => d.lo)), hi = Math.max(...days.map((d) => d.hi)), span = Math.max(1, hi - lo);
    list.replaceChildren(...days.map((d, i) => {
      const icon = el('span', { class: 'fc-icon', 'aria-hidden': 'true' });
      icon.append(($('wx-' + iconFor(d.id, true)) || $('wx-cloud')).content.cloneNode(true));
      const bar = el('span');
      bar.style.left = ((d.lo - lo) / span * 100) + '%';
      bar.style.width = Math.max(4, (d.hi - d.lo) / span * 100) + '%';
      const dayName = i === 0 ? 'Today' : new Date((d.dt + d.off) * 1000).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
      const pop = d.pop >= 0.2 ? `${Math.round(d.pop * 10) * 10}%` : '';
      return el('li', { class: 'fc-row', title: `${d.desc}${pop ? ` · ${pop} chance of precipitation` : ''}` }, [
        el('span', { class: 'fc-day', text: dayName }),
        icon,
        el('span', { class: 'fc-pop', text: pop, 'aria-label': pop ? `${pop} chance of precipitation` : '' }),
        el('span', { class: 'fc-lo', text: fmtTemp(d.lo), 'aria-label': `low ${fmtTemp(d.lo)}` }),
        el('span', { class: 'fc-range', 'aria-hidden': 'true' }, [bar]),
        el('span', { class: 'fc-hi', text: fmtTemp(d.hi), 'aria-label': `high ${fmtTemp(d.hi)}` }),
      ]);
    }));
    note.hidden = true; // the free plan's 5 days are fine; the One Call tip lives in Settings
  }
  function toggleForecast(open) {
    const panel = $('forecast');
    panel.hidden = !open;
    $('weather').setAttribute('aria-expanded', String(open));
    if (open) loadForecast();
  }
  // Opens while the mouse is over the weather box (or the panel), closes shortly after it leaves.
  // Clicking/Enter still opens it for keyboard and touch.
  let fcCloseTimer = 0;
  const wrap = document.querySelector('.weather-wrap');
  wrap.addEventListener('mouseenter', () => { clearTimeout(fcCloseTimer); if ($('forecast').hidden) toggleForecast(true); });
  wrap.addEventListener('mouseleave', () => { clearTimeout(fcCloseTimer); fcCloseTimer = setTimeout(() => toggleForecast(false), 180); });
  $('weather').addEventListener('click', () => { if ($('forecast').hidden) toggleForecast(true); });
  wrap.addEventListener('focusout', (e) => { if (!wrap.contains(e.relatedTarget)) toggleForecast(false); });
  document.addEventListener('mousedown', (e) => {
    if (!$('forecast').hidden && !e.target.closest('.weather-wrap')) toggleForecast(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('forecast').hidden) { toggleForecast(false); $('weather').focus(); } });

  async function loadWeather() {
    if (!settings.show.weather) return;
    const key = settings.weatherKey.trim();
    const fail = (msg, sub) => {
      setWxIcon('cloud');
      $('weather-temp').textContent = '--°';
      $('weather-desc').textContent = msg;
      $('weather-hilo').textContent = sub;
    };
    if (!key) return fail('Add an OpenWeatherMap key', 'in Settings');
    try {
      const place = await resolvePlace(key);
      const units = settings.units === 'fahrenheit' ? 'imperial' : 'metric';
      const qs = `lat=${place.lat}&lon=${place.lon}&units=${units}&appid=${encodeURIComponent(key)}`;
      wxPlace = { name: place.name, qs };
      const [now, forecast] = await Promise.all([
        cachedJSON('weather', `${OWM}/data/2.5/weather?${qs}`, 10 * 6e4),
        cachedJSON('forecast', `${OWM}/data/2.5/forecast?${qs}&cnt=8`, 30 * 6e4).catch(() => null)
      ]);
      const cond = (now.weather && now.weather[0]) || {};
      const isDay = !String(cond.icon || '').endsWith('n');
      const name = place.name || now.name || '';
      // The free plan has no daily forecast, so take today's high/low from
      // the current reading plus the 3-hourly forecast for the rest of today.
      const offset = now.timezone || 0;
      const localDay = (unix) => new Date((unix + offset) * 1000).toISOString().slice(0, 10);
      const today = localDay(now.dt);
      const temps = [now.main.temp_max, now.main.temp_min, now.main.temp];
      for (const f of (forecast && forecast.list) || []) if (localDay(f.dt) === today) temps.push(f.main.temp_max, f.main.temp_min);
      const text = capitalise(cond.description || cond.main || '');
      setWxIcon(iconFor(cond.id, isDay));
      $('weather-temp').textContent = fmtTemp(now.main.temp);
      $('weather-desc').textContent = text;
      $('weather-hilo').textContent = `↑ ${fmtTemp(Math.max(...temps))}  ↓ ${fmtTemp(Math.min(...temps))}`;
      $('weather').title = `${text}${name ? ' in ' + name : ''} · feels like ${fmtTemp(now.main.feels_like)}`;
      wxPlace.name = name;
      wxToday = { hi: Math.max(...temps), lo: Math.min(...temps), id: cond.id, desc: text };
      if (!$('forecast').hidden) loadForecast();
    } catch (err) {
      if (err.kind === 'place') return fail('Place not found', 'check Settings');
      if (/^401/.test(err.message)) return fail('API key not working', 'new keys can take ~2h');
      if (!settings.location) return fail('Set a location', 'in Settings');
      fail("Couldn't load weather", 'will retry');
    }
  }

  // ---------- Claude usage ----------
  // Accepts either {session:{percent,resets_at}, week:{percent,resets_at}}
  // or Claude Code's shape {five_hour:{utilization,resets_at}, seven_day:{utilization,resets_at}}.
  function readUsage(part) {
    if (!part) return null;
    const pct = Number(part.percent ?? part.utilization ?? part.used_percent);
    if (!Number.isFinite(pct)) return null;
    const r = part.resets_at ?? part.resetsAt ?? part.reset;
    return { pct: Math.max(0, Math.min(100, pct)), reset: r ? new Date(r) : null };
  }
  function setBar(prefix, label, u, fmtReset) {
    const bar = $(`claude-${prefix}-bar`);
    if (!u) {
      $(`claude-${prefix}-pct`).textContent = '–';
      bar.style.width = '0%';
      return;
    }
    $(`claude-${prefix}-pct`).textContent = Math.round(u.pct) + '%';
    $(`claude-${prefix}-label`).textContent = u.reset && !isNaN(u.reset) ? `${label} · resets ${fmtReset(u.reset)}` : label;
    bar.style.width = u.pct + '%';
    bar.className = u.pct >= 90 ? 'high' : u.pct >= 70 ? 'warn' : '';
  }
  // Running as the browser extension? Then we may read claude.ai with the user's own sign-in.
  const EXT = window.browser || window.chrome; // Firefox exposes `browser`, Chromium `chrome`
  const IS_EXTENSION = !!(EXT && EXT.runtime && EXT.runtime.id);
  const CLAUDE_API = 'https://claude.ai/api';
  const ORG_KEY = 'newtab.claudeOrg';

  // Uses the same (undocumented) endpoints as claude.ai's own Settings → Usage page.
  async function fetchClaudeAi() {
    const get = async (path) => {
      const res = await fetch(CLAUDE_API + path, { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } });
      if (res.status === 401 || res.status === 403) { const e = new Error('signed out'); e.kind = 'auth'; throw e; }
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      return res.json();
    };
    let org = null;
    try { org = localStorage.getItem(ORG_KEY); } catch { /* ignore */ }
    if (org) {
      try { return await get(`/organizations/${org}/usage`); } catch (e) { if (e.kind === 'auth') throw e; }
    }
    const orgs = await get('/organizations');
    if (!Array.isArray(orgs) || !orgs.length) { const e = new Error('no org'); e.kind = 'auth'; throw e; }
    // Same choice as TP-AIUsage: the chat-capable org first, then the rest.
    const ordered = [...orgs].sort((a, b) => ((b.capabilities || []).includes('chat') ? 1 : 0) - ((a.capabilities || []).includes('chat') ? 1 : 0));
    for (const o of ordered) {
      try {
        const usage = await get(`/organizations/${o.uuid}/usage`);
        if (usage && (usage.five_hour || usage.seven_day)) {
          try { localStorage.setItem(ORG_KEY, o.uuid); } catch { /* ignore */ }
          return usage;
        }
      } catch (e) { if (e.kind === 'auth') throw e; }
    }
    throw new Error('no usage');
  }

  function claudeMessage(top, bottom, href) {
    $('claude-session-label').textContent = top;
    $('claude-week-label').textContent = bottom;
    setBar('session', 'Session', null); setBar('week', 'Week', null);
    $('claude').href = href || 'https://claude.ai/settings/usage';
  }

  // Fetch usage JSON from the newtab server (or a custom URL), sending the access token if set.
  async function fetchUsageUrl(url) {
    const headers = { Accept: 'application/json' };
    if (settings.claudeToken.trim()) headers.Authorization = 'Bearer ' + settings.claudeToken.trim();
    let res;
    try { res = await fetch(url, { headers, cache: 'no-store' }); } catch { throw Object.assign(new Error('offline'), { kind: 'offline' }); }
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }
    if (res.ok && body) return body;
    const kind = res.status === 401 ? 'token' : res.status === 404 ? 'missing' : (body && body.error) || 'upstream';
    throw Object.assign(new Error((body && body.message) || res.statusText), { kind });
  }

  // Where to get usage from, in order of preference.
  function claudeSource() {
    if (settings.claudeUrl.trim()) return 'url';
    if (IS_EXTENSION) return 'extension';
    if (/^https?:$/.test(location.protocol) && !location.hostname.endsWith('github.io')) return 'server';
    return null;
  }

  const CLAUDE_ERRORS = {
    token: () => [settings.claudeToken ? 'Wrong access token' : 'Access token needed', 'Add it in Settings'],
    not_configured: () => ['Not set up on the server', 'Set CLAUDE_SESSION_KEY'],
    session_expired: () => ['Session key expired', 'Update CLAUDE_SESSION_KEY'],
    blocked: () => ['claude.ai blocked the server', 'Will retry shortly'],
    missing: () => ['No usage endpoint here', 'Check Settings'],
    offline: () => ["Can't reach the server", 'Will retry shortly'],
  };

  let claudeCache = null; // last good reading, so a failed refresh doesn't blank the card
  async function loadClaude() {
    if (!settings.show.claude) return;
    const source = claudeSource();
    if (!source) return claudeMessage('Not connected', 'Run the newtab server, or add a URL', 'https://claude.ai/settings/usage');
    try {
      let d;
      if (source === 'url') {
        const u = settings.claudeUrl.trim();
        d = await fetchUsageUrl(u + (u.includes('?') ? '&' : '?') + '_=' + Math.floor(Date.now() / 6e4));
      } else if (source === 'extension') {
        d = await fetchClaudeAi();
      } else {
        d = await fetchUsageUrl('api/claude-usage');
      }
      claudeCache = d;
      const timeFmt = (dt) => dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !settings.clock24 });
      const dayFmt = (dt) => (dt - Date.now() < 864e5 ? timeFmt(dt) : dt.toLocaleDateString(undefined, { weekday: 'short' }));
      const session = readUsage(d.session ?? d.five_hour);
      const week = readUsage(d.week ?? d.seven_day);
      if (!session) $('claude-session-label').textContent = 'Session · no limit data';
      if (!week) $('claude-week-label').textContent = 'Week · no limit data';
      setBar('session', 'Session', session, timeFmt);
      setBar('week', 'Week', week, dayFmt);
      $('claude').href = 'https://claude.ai/settings/usage';
    } catch (err) {
      if (source === 'extension' && err.kind === 'auth') return claudeMessage('Signed out of claude.ai', 'Click to sign in', 'https://claude.ai/login');
      // Problems that need you to act are shown even if older numbers exist.
      const urgent = ['token', 'not_configured', 'session_expired', 'missing'].includes(err.kind);
      if (claudeCache && !urgent) return;
      const [top, bottom] = (CLAUDE_ERRORS[err.kind] || (() => ["Couldn't load usage", 'Will retry shortly']))();
      claudeMessage(top, bottom);
    }
  }

  // ---------- GitHub activity ----------
  const GH_DAYS = 54; // 18 columns x 3 rows
  function renderGrid(byDate) {
    const grid = $('gh-grid');
    grid.replaceChildren();
    const today = new Date();
    for (let i = GH_DAYS - 1; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = ymd(d);
      const c = byDate ? byDate.get(key) : null;
      const cell = el('span', { class: c && c.level ? 'l' + c.level : '' });
      cell.title = `${c ? c.count : 0} contribution${c && c.count === 1 ? '' : 's'} · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
      grid.append(cell);
    }
  }
  function streakFrom(byDate) {
    const d = new Date();
    let n = 0;
    // A streak that hasn't been extended yet today still counts.
    if (!(byDate.get(ymd(d)) || {}).count) d.setDate(d.getDate() - 1);
    while ((byDate.get(ymd(d)) || {}).count) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  async function loadGitHub() {
    if (!settings.show.github) return;
    const user = settings.githubUser.trim();
    const card = $('github');
    if (!user) {
      renderGrid(null);
      card.href = 'https://github.com';
      $('gh-streak').textContent = '–';
      $('gh-today').textContent = 'Add your username in Settings';
      $('gh-last').textContent = '';
      return;
    }
    card.href = `https://github.com/${encodeURIComponent(user)}`;
    try {
      const data = await cachedJSON('gh-contrib', `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(user)}?y=last`, 30 * 6e4);
      const byDate = new Map((data.contributions || []).map((c) => [c.date, c]));
      renderGrid(byDate);
      const streak = streakFrom(byDate);
      $('gh-streak').textContent = `${streak}-day streak`;
      const today = (byDate.get(ymd(new Date())) || {}).count || 0;
      $('gh-today').textContent = `${today} contribution${today === 1 ? '' : 's'} today`;
      $('gh-grid').setAttribute('aria-label', `GitHub contributions for the last ${GH_DAYS} days, ${streak}-day streak`);
    } catch {
      renderGrid(null);
      $('gh-streak').textContent = '–';
      $('gh-today').textContent = "Couldn't load contributions";
    }
    try {
      // Most recently pushed public repo. Unlike the events feed, this updates immediately.
      const repos = await cachedJSON('gh-repos', `https://api.github.com/users/${encodeURIComponent(user)}/repos?sort=pushed&direction=desc&per_page=1`, 5 * 6e4,
        { headers: { Accept: 'application/vnd.github+json' } });
      const repo = Array.isArray(repos) && repos[0];
      $('gh-last').textContent = repo ? `${repo.name} · ${relTime(new Date(repo.pushed_at))}` : '';
      if (repo) $('gh-last').title = `Last push: ${repo.full_name}`;
    } catch { $('gh-last').textContent = ''; }
  }

  // ---------- Calendar ----------
  const cal = {
    month: null,          // first day of the month on screen
    selected: null,       // 'YYYY-MM-DD' or null for "Coming up"
    monthEvents: new Map(),// 'YYYY-MM' -> { at, events }
    upcoming: null,       // { at, events }
    error: null,
  };
  const CAL_TTL = 5 * 6e4;
  const dayKey = (d) => ymd(d);
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const timeFmt = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !settings.clock24 }).replace(/\s?([ap])\.?m\.?$/i, (m, x) => ' ' + x.toLowerCase() + 'm');
  const calAvailable = () => /^https?:$/.test(location.protocol) && !location.hostname.endsWith('github.io');

  // Turn the API's events into Date objects once.
  function hydrate(list) {
    return list.map((e) => {
      if (e.allDay) {
        const [ys, ms, ds] = e.start.split('-').map(Number), [ye, me, de] = e.end.split('-').map(Number);
        return { ...e, s: new Date(ys, ms - 1, ds), e: new Date(ye, me - 1, de) };
      }
      return { ...e, s: new Date(e.start), e: new Date(e.end) };
    });
  }
  async function fetchEvents(from, to) {
    const d = await fetchUsageUrl(`api/calendar?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`);
    return hydrate(d.events || []);
  }
  const eventsOn = (list, day) => {
    const a = startOfDay(day), b = addDays(a, 1);
    return list.filter((ev) => ev.s < b && (ev.e > a || (+ev.e === +ev.s && ev.s >= a)));
  };
  function gridRange(month) {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const lead = (first.getDay() - settings.weekStart + 7) % 7;
    const start = addDays(first, -lead);
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((lead + days) / 7);
    return { start, end: addDays(start, weeks * 7), weeks };
  }

  function relLabel(ev, now) {
    if (ev.s <= now && ev.e > now) return { text: 'now', now: true };
    const mins = Math.round((ev.s - now) / 6e4);
    if (mins < 60) return { text: `in ${Math.max(1, mins)} min` };
    if (dayKey(ev.s) === dayKey(now)) {
      const h = Math.floor(mins / 60), m = mins % 60;
      return { text: m && h < 3 ? `in ${h} h ${m} min` : `in ${Math.round(mins / 60)} h` };
    }
    return null;
  }
  const dayName = (d, now) => {
    if (dayKey(d) === dayKey(now)) return 'Today';
    if (dayKey(d) === dayKey(addDays(now, 1))) return 'Tomorrow';
    // build "Thu 3" ourselves: some locales would give "3 Thu"
    return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`;
  };

  function renderNextUp() {
    const pill = $('next-up');
    const list = cal.upcoming && cal.upcoming.events;
    const now = new Date();
    if (!settings.show.calendar || !list) { pill.hidden = true; return; }
    const timed = list.filter((ev) => !ev.allDay && ev.e > now);
    const next = timed[0];
    if (!next) { pill.hidden = true; return; }
    const rel = relLabel(next, now);
    $('next-dot').style.background = next.color || 'var(--accent)';
    $('next-title').textContent = next.title;
    $('next-time').textContent = dayKey(next.s) === dayKey(now) ? timeFmt(next.s) : `${dayName(next.s, now)}, ${timeFmt(next.s)}`;
    const chip = $('next-chip');
    chip.textContent = rel ? (rel.now ? `now · until ${timeFmt(next.e)}` : rel.text) : '';
    chip.classList.toggle('now', !!(rel && rel.now));
    const moreToday = timed.filter((ev) => ev !== next && dayKey(ev.s) === dayKey(now)).length;
    $('next-more').textContent = moreToday ? `+${moreToday} more today` : '';
    pill.href = `https://calendar.google.com/calendar/r/day/${next.s.getFullYear()}/${next.s.getMonth() + 1}/${next.s.getDate()}`;
    pill.title = [next.title, next.location].filter(Boolean).join(' · ');
    pill.hidden = false;
  }

  function evRow(ev, now, showDay) {
    const past = ev.e <= now;
    // In the list, only flag what's happening now or starting within the hour.
    const rel = !past && !ev.allDay && (ev.s - now) < 36e5 ? relLabel(ev, now) : null;
    let when;
    if (ev.allDay) when = showDay ? dayName(ev.s, now) : 'All day';
    else when = showDay && dayKey(ev.s) !== dayKey(now) ? dayName(ev.s, now) : timeFmt(ev.s);
    const sub = [showDay && !ev.allDay && dayKey(ev.s) !== dayKey(now) ? timeFmt(ev.s) : '', ev.location].filter(Boolean).join(' · ');
    const chip = rel ? el('span', { class: 'chip' + (rel.now ? ' now' : ''), text: rel.now ? 'now' : rel.text }) : null;
    const bar = el('span', { class: 'cal-bar' }); bar.style.background = ev.color || 'var(--accent)';
    return el('li', { class: 'cal-ev' + (past ? ' past' : ''), title: ev.calendar || '' }, [
      bar,
      el('span', { class: 'when', text: when }),
      el('span', { class: 'what' }, [el('b', { text: ev.title }), sub ? el('span', { text: sub }) : null]),
      chip,
    ]);
  }

  function renderCalendar() {
    if (!settings.show.calendar) return;
    const now = new Date();
    if (!cal.month) cal.month = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthKey = `${cal.month.getFullYear()}-${pad(cal.month.getMonth() + 1)}`;
    const monthList = (cal.monthEvents.get(monthKey) || {}).events || [];
    $('cal-title').textContent = cal.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    // Month grid
    const grid = $('cal-grid');
    grid.replaceChildren();
    for (let i = 0; i < 7; i++) {
      const d = new Date(2023, 0, 1 + ((i + settings.weekStart) % 7)); // Jan 1 2023 was a Sunday
      grid.append(el('span', { class: 'cal-dow', 'aria-hidden': 'true', text: d.toLocaleDateString(undefined, { weekday: 'narrow' }) }));
    }
    const { start, weeks } = gridRange(cal.month);
    grid.classList.toggle('six', weeks === 6); // six-week months get slightly shorter rows
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i);
      const key = dayKey(d);
      const evs = eventsOn(monthList, d);
      const dots = el('span', { class: 'cal-dots' });
      for (const ev of evs.slice(0, 3)) { const dot = el('span'); dot.style.background = ev.color || 'var(--accent)'; dots.append(dot); }
      const label = `${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}${evs.length ? `, ${evs.length} event${evs.length === 1 ? '' : 's'}` : ''}`;
      grid.append(el('button', {
        type: 'button',
        class: 'cal-day' + (d.getMonth() !== cal.month.getMonth() ? ' other' : '') + (key === dayKey(now) ? ' today' : ''),
        'aria-label': label, 'aria-pressed': String(cal.selected === key),
        onclick: () => {
          cal.selected = cal.selected === key ? null : key;
          renderCalendar();
          if (cal.selected) buddy('date', { today: key === dayKey(now), count: evs.length, title: evs[0] && evs[0].title });
        },
      }, [el('span', { class: 'num', text: String(d.getDate()) }), dots]));
    }

    // Message (not set up, can't load…) under the month
    $('cal-msg').hidden = !cal.error;
    $('cal-msg').textContent = cal.error || '';
    renderDayPop();
  }

  // Day card that drops down under the date you clicked
  function renderDayPop() {
    const pop = $('cal-pop');
    if (!cal.selected) { pop.hidden = true; return; }
    const btn = $('cal-grid').querySelector('.cal-day[aria-pressed="true"]');
    if (!btn) { pop.hidden = true; return; }
    const now = new Date();
    const [y, m, d] = cal.selected.split('-').map(Number);
    const day = new Date(y, m - 1, d);
    $('cal-pop-title').textContent = (dayKey(day) === dayKey(now) ? 'Today · ' : '') + day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    $('cal-pop-open').href = `https://calendar.google.com/calendar/r/day/${y}/${m}/${d}`;
    const source = (cal.monthEvents.get(`${y}-${pad(m)}`) || {}).events || (cal.upcoming || {}).events || [];
    const evs = eventsOn(source, day);
    const list = $('cal-list');
    list.replaceChildren(...(evs.length ? evs.map((ev) => evRow(ev, now, false)) : [el('li', { class: 'cal-empty', text: cal.error ? cal.error : 'Nothing scheduled.' })]));
    pop.hidden = false;
    // sit just below the clicked day's row, or above it if there isn't room on screen
    const below = btn.offsetTop + btn.offsetHeight + 6;
    const spaceBelow = innerHeight - btn.getBoundingClientRect().bottom - 12;
    pop.style.top = (pop.offsetHeight > spaceBelow && btn.offsetTop - pop.offsetHeight - 6 > -btn.getBoundingClientRect().top + 8
      ? btn.offsetTop - pop.offsetHeight - 6
      : below) + 'px';
  }
  function closeDayPop() {
    if (!cal.selected) return;
    cal.selected = null;
    renderCalendar();
  }
  $('cal-pop-close').addEventListener('click', closeDayPop);
  document.addEventListener('mousedown', (e) => { if (cal.selected && !e.target.closest('#calendar')) closeDayPop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cal.selected) closeDayPop(); });

  const CAL_ERRORS = {
    not_configured: 'Add your calendar’s secret iCal address as CALENDAR_ICS on the newtab container.',
    token: 'Add the server access token in Settings to see your calendar.',
    upstream: "Couldn't load your calendar from Google. Will retry shortly.",
    offline: "Can't reach the newtab server.",
    missing: 'Calendar needs the newtab server (Docker).',
  };

  async function loadCalendar(force) {
    if (!settings.show.calendar) { $('next-up').hidden = true; return; }
    if (!calAvailable()) { cal.error = CAL_ERRORS.missing; renderCalendar(); return; }
    const now = new Date();
    if (!cal.month) cal.month = new Date(now.getFullYear(), now.getMonth(), 1);
    try {
      if (force || !cal.upcoming || Date.now() - cal.upcoming.at > CAL_TTL) {
        const events = await fetchEvents(startOfDay(now), addDays(startOfDay(now), 21));
        cal.upcoming = { at: Date.now(), events };
      }
      await loadMonth(cal.month, force);
      cal.error = null;
    } catch (err) {
      cal.error = CAL_ERRORS[err.kind] || CAL_ERRORS.upstream;
    }
    renderCalendar();
    renderNextUp();
  }
  async function loadMonth(month, force) {
    const key = `${month.getFullYear()}-${pad(month.getMonth() + 1)}`;
    const hit = cal.monthEvents.get(key);
    if (!force && hit && Date.now() - hit.at < CAL_TTL) return;
    const { start, end } = gridRange(month);
    cal.monthEvents.set(key, { at: Date.now(), events: await fetchEvents(start, end) });
  }
  async function changeMonth(delta) {
    cal.month = new Date(cal.month.getFullYear(), cal.month.getMonth() + delta, 1);
    cal.selected = null;
    renderCalendar();
    try { await loadMonth(cal.month); cal.error = null; } catch (err) { cal.error = CAL_ERRORS[err.kind] || CAL_ERRORS.upstream; }
    renderCalendar();
  }
  $('cal-prev').addEventListener('click', () => changeMonth(-1));
  $('cal-next').addEventListener('click', () => changeMonth(1));

  // ---------- qBittorrent ----------
  const qb = { data: null, error: null, timer: 0 };
  const fmtBytes = (n) => {
    if (!n) return '0 B';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1000)));
    const v = n / 1000 ** i;
    return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
  };
  const fmtSpeed = (n) => `${fmtBytes(n)}/s`;
  const fmtEta = (s) => {
    if (s == null) return '';
    if (s < 60) return 'under a min';
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    if (h < 24) return r ? `${h} h ${r} min` : `${h} h`;
    return `${Math.round(h / 24)} days`;
  };
  const QB_COLORS = { dl: '#7AA2F7', stalled: '#E0AF68', queued: '#9AA3AE', paused: '#6B7480', seed: '#2FD25A', done: '#2FD25A', error: '#F7768E' };
  const NS = 'http://www.w3.org/2000/svg';
  function ring(progress, color) {
    const r = 14, circ = 2 * Math.PI * r;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', 34); svg.setAttribute('height', 34); svg.setAttribute('viewBox', '0 0 34 34'); svg.setAttribute('aria-hidden', 'true');
    const mk = (attrs) => { const c = document.createElementNS(NS, 'circle'); for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, v); return c; };
    svg.append(
      mk({ cx: 17, cy: 17, r, fill: 'none', stroke: '#262B33', 'stroke-width': 4 }),
      mk({ class: 'fill', cx: 17, cy: 17, r, fill: 'none', stroke: color, 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-dasharray': `${(circ * progress).toFixed(1)} ${circ.toFixed(1)}`, transform: 'rotate(-90 17 17)' }),
    );
    return svg;
  }
  function qbRow(t) {
    const pct = Math.floor(t.progress * 100);
    const complete = t.kind === 'seed' || t.kind === 'done';
    const ringBox = el('span', { class: 'qb-ring' }, [ring(t.progress, QB_COLORS[t.kind] || '#7AA2F7'), el('b', { text: complete ? '✓' : String(pct) })]);
    const size = complete ? fmtBytes(t.size) : `${fmtBytes(t.done)} of ${fmtBytes(t.size)}`;
    let right;
    switch (t.kind) {
      case 'dl': right = [el('span', { class: 'down', text: `↓ ${fmtSpeed(t.dlspeed)}` }), el('span', { class: 'sub', text: t.eta != null ? fmtEta(t.eta) : '' })]; break;
      case 'stalled': right = [el('span', { class: 'sub', text: 'Stalled' }), el('span', { class: 'sub', text: 'no peers' })]; break;
      case 'queued': right = [el('span', { class: 'sub', text: 'Queued' })]; break;
      case 'paused': right = [el('span', { class: 'sub', text: 'Paused' })]; break;
      case 'seed': right = [el('span', { class: 'up', text: t.upspeed ? `↑ ${fmtSpeed(t.upspeed)}` : '↑ idle' }), el('span', { class: 'sub', text: 'seeding' })]; break;
      case 'done': right = [el('span', { class: 'sub', text: 'Done' })]; break;
      default: right = [el('span', { class: 'bad', text: 'Error' })];
    }
    return el('li', { class: 'qb-row' + (['paused', 'done', 'queued'].includes(t.kind) ? ' dim' : ''), title: `${t.name} · ${complete ? 'complete' : pct + '%'}` }, [
      ringBox,
      el('span', { class: 'qb-info' }, [el('b', { text: t.name }), el('span', { text: size })]),
      el('span', { class: 'qb-right' }, right),
    ]);
  }
  const QB_ROWS = 4;
  function renderQbit() {
    const list = $('qb-list');
    if (qb.error) {
      $('qb-summary').textContent = qb.error.short;
      $('qb-down').textContent = ''; $('qb-up').textContent = '';
      list.replaceChildren(el('li', { class: 'qb-empty', text: qb.error.long }));
      return;
    }
    const d = qb.data;
    if (!d) return;
    const c = d.counts;
    const parts = [];
    if (c.active) parts.push(`${c.active} active`);
    if (c.seeding) parts.push(`${c.seeding} seeding`);
    if (c.paused) parts.push(`${c.paused} paused`);
    if (c.queued) parts.push(`${c.queued} queued`);
    $('qb-summary').textContent = parts.join(' · ') || (c.total ? `${c.total} finished` : 'Nothing here yet');
    $('qb-down').textContent = `↓ ${fmtSpeed(d.dl_speed)}`;
    $('qb-up').textContent = `↑ ${fmtSpeed(d.up_speed)}`;
    if (d.webui) { $('qb-open').href = d.webui; $('qb-open').hidden = false; }
    if (!d.torrents.length) { list.replaceChildren(el('li', { class: 'qb-empty', text: 'No torrents. Add one in qBittorrent and it will show up here.' })); return; }
    // Show as many as fit beside the calendar (up to 4), and roll the rest into "+N more".
    const calCard = $('calendar');
    const limit = calCard.offsetParent && calCard.offsetTop === $('qbit').offsetTop ? calCard.offsetHeight : Infinity;
    let n = Math.min(QB_ROWS, d.torrents.length);
    const build = (k) => {
      const rows = d.torrents.slice(0, k).map(qbRow);
      if (d.torrents.length > k) rows.push(el('li', { class: 'qb-more', text: `+${d.torrents.length - k} more in qBittorrent` }));
      list.replaceChildren(...rows);
    };
    build(n);
    while (n > 1 && $('qbit').offsetHeight > limit + 1) build(--n);
  }
  const QB_ERRORS = {
    not_configured: { short: 'Not set up', long: 'Add QBIT_URL (and QBIT_USERNAME / QBIT_PASSWORD) to the newtab container.' },
    auth: { short: 'Login failed', long: 'qBittorrent rejected the login. Check QBIT_USERNAME and QBIT_PASSWORD on the container.' },
    banned: { short: 'Temporarily blocked', long: 'qBittorrent blocked the newtab server after too many failed logins. Fix the login, then restart qBittorrent (or wait for the ban to end, 1 hour by default).' },
    offline: { short: 'Not reachable', long: "The newtab server can't reach qBittorrent. Check QBIT_URL and that qBittorrent is running." },
    token: { short: 'Access token needed', long: 'Add the server access token in Settings.' },
    missing: { short: 'Needs the server', long: 'qBittorrent needs the newtab server (Docker).' },
    upstream: { short: "Couldn't load", long: "qBittorrent didn't answer properly. Will retry shortly." },
  };
  async function loadQbit() {
    if (!settings.show.qbit || document.hidden) return;
    if (!calAvailable()) { qb.error = QB_ERRORS.missing; renderQbit(); return; }
    try {
      qb.data = await fetchUsageUrl('api/qbit');
      qb.error = null;
    } catch (err) {
      // a single hiccup keeps the last good list; a setup problem is shown straight away
      if (!qb.data || ['not_configured', 'auth', 'banned', 'token', 'missing'].includes(err.kind)) qb.error = QB_ERRORS[err.kind] || QB_ERRORS.upstream;
    }
    renderQbit();
  }

  // ---------- Settings drawer ----------
  const form = $('settings-form');
  function fillForm() {
    for (const input of form.elements) {
      if (!input.name) continue;
      if (input.name.startsWith('show.')) input.checked = !!settings.show[input.name.slice(5)];
      else if (input.type === 'checkbox') input.checked = !!settings[input.name];
      else if (input.name === 'clock24') input.value = String(settings.clock24);
      else if (input.name in settings) input.value = settings[input.name];
    }
    renderShortcutEditor();
    renderBangEditor();
    syncSettingsVisibility();
    const src = claudeSource();
    $('claude-mode-hint').textContent =
      src === 'extension' ? 'Running as a browser add-on: usage is read from claude.ai with the account you are signed in to.'
      : src === 'server' ? 'Usage comes from the newtab server, which signs in to claude.ai with its CLAUDE_SESSION_KEY.'
      : src === 'url' ? 'Usage comes from the custom URL below.'
      : 'Open this page from the newtab server (Docker) to see Claude usage.';
  }
  function toggleSettings(open) {
    const panel = $('settings');
    panel.hidden = !open;
    $('settings-btn').setAttribute('aria-expanded', String(open));
    if (open) { fillForm(); $('settings-close').focus(); } else { $('settings-btn').focus(); }
  }
  $('settings-btn').addEventListener('click', () => toggleSettings($('settings').hidden));
  $('settings-close').addEventListener('click', () => toggleSettings(false));
  document.addEventListener('mousedown', (e) => {
    const panel = $('settings');
    if (!panel.hidden && !panel.contains(e.target) && !$('settings-btn').contains(e.target)) toggleSettings(false);
  });

  let refetchTimer = null;
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (!t.name || t.closest('.shortcut-editor, .bang-editor')) return;
    const before = JSON.stringify([settings.weekStart, settings.claudeToken, settings.weatherKey, settings.location, settings.units, settings.githubUser, settings.claudeUrl, settings.show]);
    if (t.name.startsWith('show.')) settings.show[t.name.slice(5)] = t.checked;
    else if (t.type === 'checkbox') settings[t.name] = t.checked;
    else if (t.type === 'range') settings[t.name] = Number(t.value);
    else if (t.name === 'clock24') settings.clock24 = t.value === 'true';
    else if (t.name === 'weekStart') { settings.weekStart = Number(t.value); cal.monthEvents.clear(); }
    else settings[t.name] = t.value;
    saveSettings();
    applyLook();
    syncSettingsVisibility();
    tick();
    const after = JSON.stringify([settings.weekStart, settings.claudeToken, settings.weatherKey, settings.location, settings.units, settings.githubUser, settings.claudeUrl, settings.show]);
    if (before !== after) {
      clearTimeout(refetchTimer);
      refetchTimer = setTimeout(refreshAll, 600); // wait for typing to settle
    }
  });

  function renderShortcutEditor() {
    const box = $('shortcut-editor');
    box.replaceChildren();
    settings.shortcuts.forEach((s, i) => {
      const save = () => { saveSettings(); renderShortcuts(); };
      const move = (dir) => () => {
        const j = i + dir;
        if (j < 0 || j >= settings.shortcuts.length) return;
        [settings.shortcuts[i], settings.shortcuts[j]] = [settings.shortcuts[j], settings.shortcuts[i]];
        saveSettings(); renderShortcuts(); renderShortcutEditor();
      };
      const preview = el('span', { class: 'shortcut-icon mini', 'aria-hidden': 'true' });
      const refreshPreview = () => fillIcon(preview, s, safeUrl(s.url));
      refreshPreview();

      const uploaded = /^data:/i.test(s.icon || '');
      const iconInput = el('input', {
        type: 'url', value: uploaded ? '' : (s.icon || ''),
        placeholder: uploaded ? 'Uploaded icon' : 'Icon address (optional)',
        'aria-label': `Shortcut ${i + 1} icon address`,
        oninput: (e) => { s.icon = e.target.value; save(); refreshPreview(); resetBtn.hidden = !s.icon; },
      });
      const resetBtn = el('button', {
        type: 'button', class: 'mini-btn', text: '↺', title: 'Use the site icon again',
        'aria-label': `Use the site icon for ${s.name || 'this shortcut'}`,
        onclick: () => { s.icon = ''; save(); renderShortcutEditor(); },
      });
      resetBtn.hidden = !s.icon;
      const uploadBtn = el('button', {
        type: 'button', class: 'mini-btn', text: '⤒', title: 'Upload an icon',
        'aria-label': `Upload an icon for ${s.name || 'this shortcut'}`,
        onclick: () => {
          const f = el('input', { type: 'file', accept: 'image/*' });
          f.addEventListener('change', async () => {
            if (!f.files[0]) return;
            try { s.icon = await iconFromFile(f.files[0]); save(); renderShortcutEditor(); }
            catch { iconInput.value = ''; iconInput.placeholder = "Couldn't read that image"; }
          });
          f.click();
        },
      });

      box.append(el('div', { class: 'shortcut-card' }, [
        el('div', { class: 'shortcut-line' }, [
          preview,
          el('input', { type: 'text', value: s.name, placeholder: 'Name', 'aria-label': `Shortcut ${i + 1} name`,
            oninput: (e) => { s.name = e.target.value; save(); refreshPreview(); } }),
          el('input', { type: 'url', value: s.url, placeholder: 'https://…', 'aria-label': `Shortcut ${i + 1} address`,
            oninput: (e) => { s.url = e.target.value; save(); refreshPreview(); } }),
        ]),
        el('div', { class: 'shortcut-line tools' }, [
          iconInput, uploadBtn, resetBtn,
          el('button', { type: 'button', class: 'mini-btn', 'aria-label': 'Move up', text: '↑', onclick: move(-1) }),
          el('button', { type: 'button', class: 'mini-btn', 'aria-label': 'Move down', text: '↓', onclick: move(1) }),
          el('button', { type: 'button', class: 'mini-btn', 'aria-label': `Remove ${s.name || 'shortcut'}`, text: '✕',
            onclick: () => { settings.shortcuts.splice(i, 1); saveSettings(); renderShortcuts(); renderShortcutEditor(); } }),
        ]),
      ]));
    });
  }
  function renderBangEditor() {
    const box = $('bang-editor');
    box.replaceChildren();
    settings.bangs.forEach((b, i) => {
      const update = (field) => (e) => { settings.bangs[i][field] = e.target.value; saveSettings(); };
      box.append(el('div', { class: 'bang-row' }, [
        el('input', { type: 'text', value: b.t, placeholder: 'yt', 'aria-label': `Bang ${i + 1} trigger`, oninput: update('t') }),
        el('input', { type: 'text', value: b.n || '', placeholder: 'Name', 'aria-label': `Bang ${i + 1} name`, oninput: update('n') }),
        el('input', { type: 'url', value: b.u, placeholder: 'https://example.com/search?q=%s', 'aria-label': `Bang ${i + 1} address`, oninput: update('u') }),
        el('button', { type: 'button', class: 'mini-btn', 'aria-label': `Remove bang ${b.t || i + 1}`, text: '✕',
          onclick: () => { settings.bangs.splice(i, 1); saveSettings(); renderBangEditor(); } })
      ]));
    });
  }
  $('bang-add').addEventListener('click', () => {
    settings.bangs.push({ t: '', n: '', u: '' });
    saveSettings(); renderBangEditor();
    const rows = $('bang-editor').querySelectorAll('.bang-row');
    rows[rows.length - 1].querySelector('input').focus();
  });
  $('bang-show').addEventListener('click', () => { toggleSettings(false); showBangs(); });

  $('shortcut-add').addEventListener('click', () => {
    settings.shortcuts.push({ name: '', url: '', icon: '' });
    saveSettings(); renderShortcutEditor();
    const cards = $('shortcut-editor').querySelectorAll('.shortcut-card');
    if (cards.length) cards[cards.length - 1].querySelector('input').focus();
  });

  $('settings-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'newtab-settings.json' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('settings-import').addEventListener('click', () => {
    const input = el('input', { type: 'file', accept: 'application/json,.json' });
    input.addEventListener('change', async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        settings = { ...clone(DEFAULTS), ...data, show: { ...DEFAULTS.show, ...(data.show || {}) } };
        if (!Array.isArray(settings.bangs)) settings.bangs = [];
        saveSettings(); fillForm(); renderAll(); refreshAll();
      } catch { $('settings-import').textContent = 'Invalid file'; setTimeout(() => { $('settings-import').textContent = 'Import'; }, 2000); }
    });
    input.click();
  });
  $('settings-reset').addEventListener('click', () => {
    if (!window.confirm('Reset all settings to the defaults?')) return;
    settings = clone(DEFAULTS);
    saveSettings(); fillForm(); renderAll(); refreshAll();
  });

  // ---------- Boot ----------
  function renderAll() { applyLook(); tick(); renderShortcuts(); }
  function refreshAll() { loadWeather(); loadClaude(); loadGitHub(); loadCalendar(); loadQbit(); }

  if (window.NewtabBuddy) window.NewtabBuddy.mount($('search-form'));
  renderAll();
  renderGrid(null);
  // Put the cursor in the search box as soon as the page opens (and when it's restored from history).
  const focusSearch = () => { if (settings.show.search && $('settings').hidden && !isTyping(document.activeElement)) $('q').focus({ preventScroll: true }); };
  focusSearch();
  window.addEventListener('pageshow', focusSearch);
  // Paint cached GitHub data straight away if we have it.
  if (settings.githubUser) {
    const c = cachedNow('gh-contrib', `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(settings.githubUser.trim())}?y=last`);
    if (c) renderGrid(new Map((c.contributions || []).map((x) => [x.date, x])));
  }
  refreshAll();

  // Keep the clock exact to the minute boundary, and refresh data now and then.
  setInterval(tick, 1000);
  setInterval(loadClaude, 2 * 6e4);
  setInterval(loadWeather, 15 * 6e4);
  setInterval(loadGitHub, 15 * 6e4);
  setInterval(() => loadCalendar(true), 5 * 6e4);
  setInterval(loadQbit, 5000); // downloads move fast; skipped while the tab is hidden
  // re-fit the download list whenever the calendar beside it changes height (month change, data loaded, resize)
  if ('ResizeObserver' in window) {
    let lastH = 0;
    new ResizeObserver(() => { const h = $('calendar').offsetHeight; if (h !== lastH) { lastH = h; renderQbit(); } }).observe($('calendar'));
  } else window.addEventListener('resize', () => renderQbit());
  setInterval(() => { renderNextUp(); if (!cal.selected) renderCalendar(); }, 30 * 1000); // keep countdowns fresh
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); refreshAll(); } });
})();
