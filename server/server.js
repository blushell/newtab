/**
 * newtab server — serves the new tab page and your Claude usage.
 * Plain Node.js, no dependencies.
 *
 * Environment variables:
 *   PORT                 port to listen on (default 8080)
 *   CLAUDE_SESSION_KEY   your claude.ai `sessionKey` cookie (enables /api/claude-usage)
 *   ACCESS_TOKEN         optional; if set, /api/claude-usage requires `Authorization: Bearer <token>`
 *   CLAUDE_ORG_ID        optional; skip the organisation lookup
 *   CACHE_SECONDS        how long to reuse a usage reading (default 60)
 *   PUBLIC_DIR           folder with index.html etc. (default ../public next to this file)
 *   CALENDAR_ICS         Google Calendar "secret address in iCal format" (several: separate with commas)
 *   CALENDAR_COLORS      optional colours for those calendars, e.g. #7AA2F7,#2FD25A
 *   QBIT_URL             qBittorrent Web UI address the server can reach (enables /api/qbit)
 *   QBIT_USERNAME / QBIT_PASSWORD   qBittorrent Web UI login
 *   QBIT_PUBLIC_URL      optional address for the "Open" link (defaults to QBIT_URL)
 *   CLAUDE_BASE          override https://claude.ai/api (testing only)
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { parseICS, expandEvents } = require('./calendar');
const qbit = require('./qbit');
const { getIcon } = require('./icons');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.resolve(process.env.PUBLIC_DIR || path.join(__dirname, '..', 'public'));
const SESSION_KEY = (process.env.CLAUDE_SESSION_KEY || '').trim();
const ACCESS_TOKEN = (process.env.ACCESS_TOKEN || '').trim();
const CACHE_MS = (Number(process.env.CACHE_SECONDS) || 60) * 1000;
const CLAUDE_BASE = (process.env.CLAUDE_BASE || 'https://claude.ai/api').replace(/\/$/, '');
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const log = (...args) => console.log(new Date().toISOString(), ...args);

// ---------- Claude usage ----------
let cachedOrg = process.env.CLAUDE_ORG_ID || null;
let cache = null; // { at, body }
let inFlight = null; // share one upstream request between simultaneous tabs

function tagged(kind, message) {
  const e = new Error(message);
  e.kind = kind;
  return e;
}

async function claudeGet(p) {
  const res = await fetch(CLAUDE_BASE + p, {
    redirect: 'manual',
    headers: {
      Cookie: `sessionKey=${SESSION_KEY}`,
      'User-Agent': BROWSER_UA,
      Accept: 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://claude.ai/settings/usage',
    },
    signal: AbortSignal.timeout(15000),
  });
  const type = res.headers.get('content-type') || '';
  if (res.headers.get('cf-mitigated') === 'challenge' || (!type.includes('json') && (res.status === 403 || res.status === 503))) {
    throw tagged('blocked', 'claude.ai blocked the request (bot protection)');
  }
  if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
    throw tagged('session_expired', 'claude.ai rejected the session key');
  }
  if (!res.ok) throw tagged('upstream', `claude.ai returned ${res.status}`);
  return res.json();
}

const hasChat = (o) => ((o.capabilities || []).includes('chat') ? 1 : 0);

async function fetchUsage() {
  if (cachedOrg) {
    try {
      return await claudeGet(`/organizations/${cachedOrg}/usage`);
    } catch (err) {
      if (err.kind !== 'upstream' || process.env.CLAUDE_ORG_ID) throw err;
      cachedOrg = null; // look it up again below
    }
  }
  const orgs = await claudeGet('/organizations');
  if (!Array.isArray(orgs) || !orgs.length) throw tagged('session_expired', 'No Claude organisation found for this session');
  // Same choice as claude.ai's own usage page: the chat-capable organisation first.
  for (const o of [...orgs].sort((a, b) => hasChat(b) - hasChat(a))) {
    let usage = null;
    try { usage = await claudeGet(`/organizations/${o.uuid}/usage`); } catch (e) { if (e.kind !== 'upstream') throw e; }
    if (usage && (usage.five_hour || usage.seven_day)) {
      if (cachedOrg !== o.uuid) log('using Claude organisation', o.uuid);
      cachedOrg = o.uuid;
      return usage;
    }
  }
  throw tagged('upstream', 'No usage limits found for this account');
}

async function getUsage() {
  if (cache && Date.now() - cache.at < CACHE_MS) return { body: cache.body, hit: true };
  if (!inFlight) {
    inFlight = fetchUsage()
      .then((u) => {
        const body = {
          five_hour: u.five_hour ?? null,
          seven_day: u.seven_day ?? null,
          seven_day_opus: u.seven_day_opus ?? null,
          fetched_at: new Date().toISOString(),
        };
        cache = { at: Date.now(), body };
        return body;
      })
      .finally(() => { inFlight = null; });
  }
  return { body: await inFlight, hit: false };
}

function tokenOk(req) {
  if (!ACCESS_TOKEN) return true;
  const auth = req.headers.authorization || '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(ACCESS_TOKEN).digest();
  return given.length > 0 && crypto.timingSafeEqual(a, b);
}

async function handleUsage(req, res) {
  if (!SESSION_KEY) return sendJson(res, 503, { error: 'not_configured', message: 'Set CLAUDE_SESSION_KEY on the container.' });
  if (!tokenOk(req)) return sendJson(res, 401, { error: 'unauthorized' });
  try {
    const { body, hit } = await getUsage();
    sendJson(res, 200, body, { 'X-Cache': hit ? 'HIT' : 'MISS' });
  } catch (err) {
    log('claude usage failed:', err.kind || 'error', err.message);
    // Always 502 for claude.ai problems so the page never mistakes them for a wrong ACCESS_TOKEN.
    sendJson(res, 502, { error: err.kind || 'upstream', message: err.message });
  }
}

// ---------- Calendar ----------
const CAL_URLS = (process.env.CALENDAR_ICS || '').split(/[\s,]+/).filter(Boolean).map((u) => u.replace(/^webcal:\/\//i, 'https://'));
const CAL_COLORS = (process.env.CALENDAR_COLORS || '').split(/[\s,]+/).filter(Boolean);
const PALETTE = ['#7AA2F7', '#2FD25A', '#E0AF68', '#F7768E', '#BB9AF7', '#7DCFFF'];
const CAL_CACHE_MS = 5 * 60 * 1000;
const calCache = new Map(); // url -> { at, parsed, pending }

async function loadCalendarFeed(url) {
  const hit = calCache.get(url);
  if (hit && hit.parsed && Date.now() - hit.at < CAL_CACHE_MS) return hit.parsed;
  if (hit && hit.pending) return hit.pending;
  const pending = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'text/calendar, */*' } });
    if (!res.ok) throw tagged('upstream', `calendar returned ${res.status}`);
    const parsed = parseICS(await res.text());
    calCache.set(url, { at: Date.now(), parsed });
    return parsed;
  })();
  calCache.set(url, { ...(hit || {}), pending });
  try { return await pending; } catch (err) {
    const prev = calCache.get(url);
    calCache.set(url, { at: prev && prev.at, parsed: prev && prev.parsed });
    if (prev && prev.parsed) return prev.parsed; // stale beats nothing
    throw err;
  }
}

async function handleCalendar(req, res, url) {
  if (!CAL_URLS.length) return sendJson(res, 503, { error: 'not_configured', message: 'Set CALENDAR_ICS on the container.' });
  if (!tokenOk(req)) return sendJson(res, 401, { error: 'unauthorized' });
  const from = Date.parse(url.searchParams.get('start') || '');
  const to = Date.parse(url.searchParams.get('end') || '');
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 120 * 864e5) {
    return sendJson(res, 400, { error: 'bad_range', message: 'start and end must be dates at most 120 days apart' });
  }
  const results = await Promise.allSettled(CAL_URLS.map(loadCalendarFeed));
  const events = [];
  let failed = 0;
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') { failed++; log(`calendar ${i + 1} failed:`, r.reason && r.reason.message); return; }
    const color = CAL_COLORS[i] || PALETTE[i % PALETTE.length];
    for (const ev of expandEvents(r.value.events, from, to)) {
      events.push({ title: ev.title, location: ev.location, allDay: ev.allDay, start: ev.start, end: ev.end, color, calendar: r.value.name || `Calendar ${i + 1}` });
    }
  });
  if (failed === CAL_URLS.length) return sendJson(res, 502, { error: 'upstream', message: "Couldn't load the calendar feed" });
  events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  sendJson(res, 200, { events, failed });
}

// ---------- qBittorrent ----------
async function handleQbit(req, res) {
  if (!qbit.configured) return sendJson(res, 503, { error: 'not_configured', message: 'Set QBIT_URL on the container.' });
  if (!tokenOk(req)) return sendJson(res, 401, { error: 'unauthorized' });
  try {
    sendJson(res, 200, await qbit.status());
  } catch (err) {
    log('qbittorrent failed:', err.kind || 'error', err.message);
    sendJson(res, 502, { error: err.kind || 'upstream', message: err.message });
  }
}

// ---------- Shortcut icons ----------
async function handleIcon(req, res, url) {
  try {
    const icon = await getIcon(url.searchParams.get('host'));
    if (!icon) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
      return res.end('No icon');
    }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': icon.type,
      'Content-Length': icon.body.length,
      // the browser keeps it for a week, so new tabs don't ask again
      'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
    });
    res.end(req.method === 'HEAD' ? undefined : icon.body);
  } catch (err) {
    if (err.kind === 'bad_host') return sendJson(res, 400, { error: 'bad_host' });
    log('icon error:', err.message);
    sendJson(res, 500, { error: 'internal' });
  }
}

// ---------- HTTP ----------
function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return sendJson(res, 400, { error: 'bad_path' }); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return sendJson(res, 403, { error: 'forbidden' });

  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const etag = `"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      // fonts never change, so keep them; everything else revalidates so updates to the image show up straight away
      'Cache-Control': rel.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ETag: etag,
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method_not_allowed' });
  if (pathname === '/healthz') return sendJson(res, 200, { ok: true });
  if (pathname === '/api/config') {
    return sendJson(res, 200, { claude: !!SESSION_KEY, calendar: CAL_URLS.length > 0, qbit: qbit.configured, tokenRequired: !!ACCESS_TOKEN });
  }
  if (pathname === '/api/claude-usage') return void handleUsage(req, res);
  if (pathname === '/api/qbit') return void handleQbit(req, res);
  if (pathname === '/api/icon') return void handleIcon(req, res, new URL(req.url, 'http://localhost'));
  if (pathname === '/api/calendar') return void handleCalendar(req, res, new URL(req.url, 'http://localhost')).catch((err) => { log('calendar error:', err.message); sendJson(res, 500, { error: 'internal' }); });
  if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not_found' });
  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  log(`newtab listening on :${PORT}`);
  log(SESSION_KEY ? 'Claude usage: enabled' : 'Claude usage: disabled (CLAUDE_SESSION_KEY not set)');
  log(CAL_URLS.length ? `Calendar: ${CAL_URLS.length} feed(s)` : 'Calendar: disabled (CALENDAR_ICS not set)');
  log(qbit.configured ? 'qBittorrent: enabled' : 'qBittorrent: disabled (QBIT_URL not set)');
  if (SESSION_KEY && !ACCESS_TOKEN) log('Note: ACCESS_TOKEN not set, so anyone who can reach this server can read your Claude usage.');
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { log('shutting down'); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
}
