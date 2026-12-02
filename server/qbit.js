/**
 * qBittorrent Web UI (API v2) reader for newtab. No dependencies.
 *
 *   QBIT_URL         address of the qBittorrent Web UI as the server can reach it, e.g. http://10.0.0.135:8080
 *   QBIT_USERNAME    Web UI username (leave both empty if qBittorrent skips login for this server's IP)
 *   QBIT_PASSWORD    Web UI password
 *   QBIT_PUBLIC_URL  optional: the address your browser should open for "Open ↗" (defaults to QBIT_URL)
 */
'use strict';

const BASE = (process.env.QBIT_URL || '').trim().replace(/\/+$/, '');
const USER = process.env.QBIT_USERNAME || '';
const PASS = process.env.QBIT_PASSWORD || '';
const PUBLIC_URL = (process.env.QBIT_PUBLIC_URL || BASE).trim();
const CACHE_MS = 2500; // several tabs refreshing at once share one request

let sid = null;
let cache = null, inFlight = null;

function tagged(kind, message) {
  const e = new Error(message);
  e.kind = kind;
  return e;
}

async function login() {
  if (!USER && !PASS) throw tagged('auth', 'qBittorrent asked for a login; set QBIT_USERNAME and QBIT_PASSWORD');
  let res;
  try {
    res = await fetch(`${BASE}/api/v2/auth/login`, {
      method: 'POST',
      // qBittorrent's CSRF check wants Referer/Origin to match its own address
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: BASE, Origin: BASE },
      body: new URLSearchParams({ username: USER, password: PASS }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw tagged('offline', `Can't reach qBittorrent at ${BASE}`);
  }
  const text = (await res.text()).trim();
  if (res.status === 403) throw tagged('banned', 'qBittorrent has temporarily banned this IP after failed logins');
  // The session cookie is "SID" on older qBittorrent and "QBT_SID_<port>" on newer ones; keep whichever we get.
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  let found = null;
  for (const c of cookies) { const m = c.match(/^\s*((?:QBT_)?SID[^=;]*)=([^;]*)/i); if (m && m[2]) { found = `${m[1]}=${m[2]}`; break; } }
  // Success is "Ok." on older versions and an empty 200/204 on newer ones; "Fails." means a wrong login.
  if (!res.ok || text === 'Fails.' || (text && text !== 'Ok.')) {
    throw tagged('auth', `qBittorrent rejected the username or password (HTTP ${res.status}: ${text.slice(0, 60) || 'empty reply'})`);
  }
  if (!found && text !== 'Ok.') throw tagged('auth', `qBittorrent accepted the login but sent no session cookie (HTTP ${res.status})`);
  sid = found; // null when qBittorrent skips login for this address
}

// Both API calls can hit an expired session at once; let them share one login.
let loggingIn = null;
const loginOnce = () => loggingIn || (loggingIn = login().finally(() => { loggingIn = null; }));

async function api(path, retried = false) {
  let res;
  try {
    res = await fetch(`${BASE}/api/v2${path}`, {
      headers: { Referer: BASE, Origin: BASE, ...(sid ? { Cookie: sid } : {}) },
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw tagged('offline', `Can't reach qBittorrent at ${BASE}`);
  }
  if (res.status === 403 && !retried) { await loginOnce(); return api(path, true); }
  if (res.status === 403) throw tagged('auth', `qBittorrent logged in but then refused the session (cookie ${sid ? sid.split('=')[0] : 'none'})`);
  if (!res.ok) throw tagged('upstream', `qBittorrent returned ${res.status}`);
  return res.json();
}

// qBittorrent's many states, boiled down to what the widget shows.
function kindOf(state) {
  switch (state) {
    case 'downloading': case 'forcedDL': case 'metaDL': case 'forcedMetaDL': return 'dl';
    case 'stalledDL': return 'stalled';
    case 'queuedDL': case 'checkingDL': case 'checkingUP': case 'checkingResumeData': case 'allocating': case 'moving': return 'queued';
    case 'pausedDL': case 'stoppedDL': return 'paused';
    case 'uploading': case 'forcedUP': case 'stalledUP': case 'queuedUP': return 'seed';
    case 'pausedUP': case 'stoppedUP': return 'done';
    default: return 'error'; // error, missingFiles, unknown
  }
}
const ORDER = { dl: 0, stalled: 1, queued: 2, paused: 3, error: 4, seed: 5, done: 6 };

async function fetchStatus() {
  const [info, list] = await Promise.all([api('/transfer/info'), api('/torrents/info')]);
  const torrents = (Array.isArray(list) ? list : []).map((t) => ({
    name: t.name,
    kind: kindOf(t.state),
    progress: Math.max(0, Math.min(1, t.progress || 0)),
    size: t.size || t.total_size || 0,
    done: t.completed != null ? t.completed : Math.round((t.size || 0) * (t.progress || 0)),
    dlspeed: t.dlspeed || 0,
    upspeed: t.upspeed || 0,
    eta: t.eta != null && t.eta < 8640000 ? t.eta : null, // 8640000 means "never"
    added: t.added_on || 0,
    completed_on: t.completion_on || 0,
  }));
  torrents.sort((a, b) => (ORDER[a.kind] - ORDER[b.kind])
    || (a.kind === 'dl' ? (a.eta ?? 1e12) - (b.eta ?? 1e12) : 0)
    || (a.kind === 'seed' ? b.upspeed - a.upspeed : 0)
    || (b.completed_on - a.completed_on) || (b.added - a.added));
  const count = (k) => torrents.filter((t) => k.includes(t.kind)).length;
  return {
    webui: PUBLIC_URL,
    dl_speed: info.dl_info_speed || 0,
    up_speed: info.up_info_speed || 0,
    counts: { active: count(['dl', 'stalled']), queued: count(['queued']), paused: count(['paused']), seeding: count(['seed']), done: count(['done']), error: count(['error']), total: torrents.length },
    torrents: torrents.slice(0, 30).map(({ added, completed_on, ...t }) => t),
  };
}

async function status() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.body;
  if (!inFlight) {
    inFlight = fetchStatus()
      .then((body) => { cache = { at: Date.now(), body }; return body; })
      .finally(() => { inFlight = null; });
  }
  return inFlight;
}

module.exports = { configured: !!BASE, status, kindOf };
