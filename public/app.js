/* newtab — a calm new tab page. No build step, no dependencies.
   Weather: OpenWeatherMap (free API key, saved in this browser only). */
(() => {
  'use strict';

  // ---------- Settings ----------
  const STORE_KEY = 'newtab.settings.v1';
  const DEFAULTS = {
    show: { logo: true, weather: true, clock: true, search: true, shortcuts: true, claude: true, github: true },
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
    const engine = ENGINES[settings.engine] || ENGINES.google;
    $('q').placeholder = `Search ${engine.name} or type a URL`;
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
  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('q').value.trim();
    if (!q) return;
    if (looksLikeUrl(q)) {
      location.href = /^[a-z][a-z0-9+.-]*:\/\//i.test(q) ? q : 'https://' + q;
    } else {
      location.href = (ENGINES[settings.engine] || ENGINES.google).url + encodeURIComponent(q);
    }
  });
  // Press "/" anywhere to jump to the search box.
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === '/' && !['input', 'textarea', 'select'].includes(tag)) { e.preventDefault(); $('q').focus(); }
    if (e.key === 'Escape' && !$('settings').hidden) toggleSettings(false);
  });

  // ---------- Shortcuts ----------
  function safeUrl(u) {
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : 'https://' + u);
      return ['http:', 'https:'].includes(url.protocol) ? url : null;
    } catch { return null; }
  }
  function renderShortcuts() {
    const nav = $('shortcuts');
    nav.replaceChildren();
    for (const s of settings.shortcuts) {
      const url = safeUrl(s.url);
      if (!url) continue;
      const letter = (s.name || url.hostname).trim().charAt(0).toUpperCase();
      const icon = el('span', { class: 'shortcut-icon' });
      const img = el('img', { alt: '', src: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=64` });
      img.addEventListener('error', () => { icon.replaceChildren(letter); });
      icon.append(img);
      nav.append(el('a', { class: 'shortcut', href: url.href, title: url.hostname }, [icon, el('span', { class: 'shortcut-name', text: s.name || url.hostname })]));
    }
  }

  // ---------- Weather (OpenWeatherMap) ----------
  // Weather icons live as <symbol>s in index.html; this just picks one.
  const setWxIcon = (name) => { $('weather-icon-use').setAttribute('href', '#wx-' + name); };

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
      $('weather-temp').textContent = Math.round(now.main.temp) + '°';
      $('weather-desc').textContent = name ? `${text} · ${name}` : text;
      $('weather-hilo').textContent = `H ${Math.round(Math.max(...temps))}°  L ${Math.round(Math.min(...temps))}°`;
      $('weather').title = `${text}${name ? ' in ' + name : ''} · feels like ${Math.round(now.main.feels_like)}°`;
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
      const events = await cachedJSON('gh-events', `https://api.github.com/users/${encodeURIComponent(user)}/events/public?per_page=30`, 10 * 6e4,
        { headers: { Accept: 'application/vnd.github+json' } });
      const ev = events.find((e) => e.type === 'PushEvent') || events[0];
      $('gh-last').textContent = ev ? `${ev.repo.name.split('/').pop()} · ${relTime(new Date(ev.created_at))}` : '';
    } catch { $('gh-last').textContent = ''; }
  }

  // ---------- Settings drawer ----------
  const form = $('settings-form');
  function fillForm() {
    for (const input of form.elements) {
      if (!input.name) continue;
      if (input.name.startsWith('show.')) input.checked = !!settings.show[input.name.slice(5)];
      else if (input.name === 'clock24') input.value = String(settings.clock24);
      else if (input.name in settings) input.value = settings[input.name];
    }
    renderShortcutEditor();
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
    if (!t.name || t.closest('.shortcut-editor')) return;
    const before = JSON.stringify([settings.claudeToken, settings.weatherKey, settings.location, settings.units, settings.githubUser, settings.claudeUrl, settings.show]);
    if (t.name.startsWith('show.')) settings.show[t.name.slice(5)] = t.checked;
    else if (t.name === 'clock24') settings.clock24 = t.value === 'true';
    else settings[t.name] = t.value;
    saveSettings();
    applyLook();
    tick();
    const after = JSON.stringify([settings.claudeToken, settings.weatherKey, settings.location, settings.units, settings.githubUser, settings.claudeUrl, settings.show]);
    if (before !== after) {
      clearTimeout(refetchTimer);
      refetchTimer = setTimeout(refreshAll, 600); // wait for typing to settle
    }
  });

  function renderShortcutEditor() {
    const box = $('shortcut-editor');
    box.replaceChildren();
    settings.shortcuts.forEach((s, i) => {
      const update = (field) => (e) => { settings.shortcuts[i][field] = e.target.value; saveSettings(); renderShortcuts(); };
      const move = (dir) => () => {
        const j = i + dir;
        if (j < 0 || j >= settings.shortcuts.length) return;
        [settings.shortcuts[i], settings.shortcuts[j]] = [settings.shortcuts[j], settings.shortcuts[i]];
        saveSettings(); renderShortcuts(); renderShortcutEditor();
      };
      box.append(el('div', { class: 'shortcut-row' }, [
        el('input', { type: 'text', value: s.name, placeholder: 'Name', 'aria-label': `Shortcut ${i + 1} name`, oninput: update('name') }),
        el('input', { type: 'url', value: s.url, placeholder: 'https://…', 'aria-label': `Shortcut ${i + 1} address`, oninput: update('url') }),
        el('button', { type: 'button', class: 'mini-btn', 'aria-label': 'Move up', text: '↑', onclick: move(-1) }),
        el('button', { type: 'button', class: 'mini-btn', 'aria-label': 'Move down', text: '↓', onclick: move(1) }),
        el('button', { type: 'button', class: 'mini-btn', 'aria-label': `Remove ${s.name || 'shortcut'}`, text: '✕',
          onclick: () => { settings.shortcuts.splice(i, 1); saveSettings(); renderShortcuts(); renderShortcutEditor(); } })
      ]));
    });
  }
  $('shortcut-add').addEventListener('click', () => {
    settings.shortcuts.push({ name: '', url: '' });
    saveSettings(); renderShortcutEditor();
    const rows = $('shortcut-editor').querySelectorAll('.shortcut-row input');
    if (rows.length) rows[rows.length - 2].focus();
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
  function refreshAll() { loadWeather(); loadClaude(); loadGitHub(); }

  renderAll();
  renderGrid(null);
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); refreshAll(); } });
})();
