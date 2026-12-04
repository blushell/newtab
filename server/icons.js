'use strict';
// Shortcut icons: fetched once from Google's favicon service, then kept in memory and on disk,
// and sent to the browser with a long cache time so new tabs show them straight away.
//
// Only a hostname is accepted, and the only address ever fetched is Google's favicon service.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DIR = process.env.ICON_CACHE_DIR || '/tmp/newtab-icons';
const SOURCE = process.env.ICON_SOURCE || 'https://www.google.com/s2/favicons'; // overridable for testing
const MAX_AGE_MS = 7 * 24 * 3600 * 1000; // re-check a site's icon once a week
const MISS_AGE_MS = 24 * 3600 * 1000; // sites with no icon are asked again after a day
const MAX_BYTES = 256 * 1024;
const MAX_MEMORY = 300;

const HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const memory = new Map(); // host -> { at, type, body } (body null = no icon)
const pending = new Map();

let diskOk = true;
try { fs.mkdirSync(DIR, { recursive: true }); } catch { diskOk = false; }

const fileFor = (host) => path.join(DIR, crypto.createHash('sha256').update(host).digest('hex').slice(0, 32));

function remember(host, entry) {
  memory.delete(host);
  memory.set(host, entry);
  if (memory.size > MAX_MEMORY) memory.delete(memory.keys().next().value); // drop the oldest
}

function readDisk(host) {
  if (!diskOk) return null;
  try {
    const raw = fs.readFileSync(fileFor(host));
    const nl = raw.indexOf(10);
    const meta = JSON.parse(raw.subarray(0, nl).toString());
    if (meta.host !== host) return null;
    return { at: meta.at, type: meta.type, body: meta.type ? raw.subarray(nl + 1) : null };
  } catch { return null; }
}

function writeDisk(host, entry) {
  if (!diskOk) return;
  const meta = Buffer.from(JSON.stringify({ host, at: entry.at, type: entry.type }) + '\n');
  fs.writeFile(fileFor(host), entry.body ? Buffer.concat([meta, entry.body]) : meta, () => {});
}

const fresh = (e) => e && Date.now() - e.at < (e.body ? MAX_AGE_MS : MISS_AGE_MS);

async function download(host) {
  const res = await fetch(`${SOURCE}?domain=${encodeURIComponent(host)}&sz=64`, {
    signal: AbortSignal.timeout(6000),
  });
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  // Google answers 404 (with a generic globe) when it has no icon for the site; the page then shows a letter.
  if (!res.ok || !type.startsWith('image/')) return { at: Date.now(), type: null, body: null };
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_BYTES) return { at: Date.now(), type: null, body: null };
  return { at: Date.now(), type, body };
}

// Returns { type, body } or null when there's no icon. Throws on an invalid host.
async function getIcon(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase().replace(/\.$/, '');
  if (!HOST_RE.test(host)) { const e = new Error('bad host'); e.kind = 'bad_host'; throw e; }

  let entry = memory.get(host);
  if (!fresh(entry)) {
    const disk = readDisk(host);
    if (disk && (fresh(disk) || !entry)) { entry = disk; remember(host, disk); }
  }
  if (fresh(entry)) return entry.body ? entry : null;

  if (!pending.has(host)) {
    pending.set(host, download(host)
      .then((got) => { remember(host, got); writeDisk(host, got); return got; })
      .finally(() => pending.delete(host)));
  }
  try {
    const got = await pending.get(host);
    return got.body ? got : null;
  } catch {
    // Google unreachable: an old copy beats nothing
    return entry && entry.body ? entry : null;
  }
}

module.exports = { getIcon };
