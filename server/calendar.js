/**
 * Minimal iCalendar (.ics) reader for newtab. No dependencies.
 *
 * Handles what Google Calendar's "secret address in iCal format" produces:
 * timed and all-day events, TZID time zones (with DST), repeating events
 * (DAILY / WEEKLY / MONTHLY / YEARLY with INTERVAL, COUNT, UNTIL, BYDAY,
 * BYMONTHDAY, BYMONTH), EXDATE exceptions, moved occurrences (RECURRENCE-ID)
 * and cancelled events.
 */
'use strict';

const DAY_MS = 864e5;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DEFAULT_TZ = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

// Outlook-style names that sometimes appear instead of IANA zones.
const WINDOWS_TZ = {
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
  'Atlantic Standard Time': 'America/Halifax', 'Newfoundland Standard Time': 'America/St_Johns',
  'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw',
  'AUS Eastern Standard Time': 'Australia/Sydney', 'Tokyo Standard Time': 'Asia/Tokyo',
  'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'UTC': 'UTC',
};

// ---------- Time zones ----------
const fmtCache = new Map();
function formatterFor(tz) {
  if (!fmtCache.has(tz)) {
    let f = null;
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    } catch { /* unknown zone */ }
    fmtCache.set(tz, f);
  }
  return fmtCache.get(tz);
}
function normaliseTz(tz) {
  if (!tz) return null;
  tz = tz.replace(/^\/+/, '');
  if (WINDOWS_TZ[tz]) return WINDOWS_TZ[tz];
  return formatterFor(tz) ? tz : null;
}
// Offset (local minus UTC, in ms) of a zone at a given instant.
function offsetAt(tz, utcMs) {
  const f = formatterFor(tz);
  if (!f) return 0;
  const p = {};
  for (const part of f.formatToParts(new Date(utcMs))) p[part.type] = part.value;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}
// Wall-clock time in a zone -> UTC milliseconds (DST-aware).
function wallToUtc(y, m, d, h, mi, s, tz) {
  const naive = Date.UTC(y, m - 1, d, h, mi, s);
  if (tz === 'UTC') return naive;
  const zone = tz || DEFAULT_TZ;
  let t = naive - offsetAt(zone, naive);
  const second = offsetAt(zone, t);
  if (naive - second !== t) t = naive - second;
  return t;
}

// ---------- Parsing ----------
function unfold(text) {
  return text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
}
function parseLine(line) {
  let inQuote = false, i = 0;
  for (; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuote = !inQuote;
    else if (ch === ':' && !inQuote) break;
  }
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const parts = head.split(';');
  const params = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: parts[0].toUpperCase(), params, value };
}
const unescapeText = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

// Returns { allDay, y, m, d, h, mi, s, tz } or null.
function parseDate(value, params, calTz) {
  const v = (value || '').trim();
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (m || params.VALUE === 'DATE') {
    m = m || /^(\d{4})(\d{2})(\d{2})/.exec(v);
    if (!m) return null;
    return { allDay: true, y: +m[1], m: +m[2], d: +m[3], h: 0, mi: 0, s: 0, tz: null };
  }
  m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(v);
  if (!m) return null;
  const tz = m[7] ? 'UTC' : normaliseTz(params.TZID) || calTz || null;
  return { allDay: false, y: +m[1], m: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6], tz };
}
const toMs = (dt) => (dt.allDay ? Date.UTC(dt.y, dt.m - 1, dt.d) : wallToUtc(dt.y, dt.m, dt.d, dt.h, dt.mi, dt.s, dt.tz));

function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec((v || '').trim());
  if (!m) return null;
  const ms = ((+m[2] || 0) * 7 * DAY_MS) + ((+m[3] || 0) * DAY_MS) + ((+m[4] || 0) * 3600e3) + ((+m[5] || 0) * 60e3) + ((+m[6] || 0) * 1e3);
  return m[1] === '-' ? -ms : ms;
}

function parseRRule(v) {
  const r = { FREQ: null, INTERVAL: 1, COUNT: null, UNTIL: null, BYDAY: null, BYMONTHDAY: null, BYMONTH: null, WKST: 1 };
  for (const part of v.split(';')) {
    const [k, val] = part.split('=');
    if (!val) continue;
    const key = k.toUpperCase();
    if (key === 'FREQ') r.FREQ = val.toUpperCase();
    else if (key === 'INTERVAL') r.INTERVAL = Math.max(1, parseInt(val, 10) || 1);
    else if (key === 'COUNT') r.COUNT = parseInt(val, 10) || null;
    else if (key === 'UNTIL') r.UNTIL = val;
    else if (key === 'BYDAY') r.BYDAY = val.split(',').map((d) => {
      const m = /^([+-]?\d+)?([A-Z]{2})$/i.exec(d.trim());
      return m ? { n: m[1] ? parseInt(m[1], 10) : 0, wd: WEEKDAYS.indexOf(m[2].toUpperCase()) } : null;
    }).filter((d) => d && d.wd >= 0);
    else if (key === 'BYMONTHDAY') r.BYMONTHDAY = val.split(',').map((n) => parseInt(n, 10)).filter(Boolean);
    else if (key === 'BYMONTH') r.BYMONTH = val.split(',').map((n) => parseInt(n, 10)).filter(Boolean);
    else if (key === 'WKST') r.WKST = Math.max(0, WEEKDAYS.indexOf(val.toUpperCase()));
  }
  return r.FREQ ? r : null;
}

/** Parses an .ics file into { name, events: [...] }. */
function parseICS(text) {
  const lines = unfold(text).split('\n');
  let calName = '', calTz = null;
  const events = [];
  let cur = null, depth = 0;
  for (const raw of lines) {
    if (!raw) continue;
    const { name, params, value } = parseLine(raw);
    if (name === 'BEGIN') {
      if (value.toUpperCase() === 'VEVENT' && !cur) { cur = { exdates: [] }; depth = 0; }
      else if (cur) depth++;
      continue;
    }
    if (name === 'END') {
      if (cur && depth === 0 && value.toUpperCase() === 'VEVENT') { events.push(cur); cur = null; }
      else if (cur) depth--;
      continue;
    }
    if (!cur) {
      if (name === 'X-WR-CALNAME') calName = unescapeText(value);
      else if (name === 'X-WR-TIMEZONE') calTz = normaliseTz(value.trim());
      continue;
    }
    if (depth > 0) continue; // skip VALARM etc.
    switch (name) {
      case 'UID': cur.uid = value.trim(); break;
      case 'SUMMARY': cur.title = unescapeText(value); break;
      case 'LOCATION': cur.location = unescapeText(value); break;
      case 'STATUS': cur.status = value.trim().toUpperCase(); break;
      case 'DTSTART': cur.dtstart = { value, params }; break;
      case 'DTEND': cur.dtend = { value, params }; break;
      case 'DURATION': cur.duration = value; break;
      case 'RRULE': cur.rrule = value; break;
      case 'RECURRENCE-ID': cur.recurrenceId = { value, params }; break;
      case 'EXDATE': for (const v of value.split(',')) cur.exdates.push({ value: v, params }); break;
      default: break;
    }
  }

  const out = [];
  for (const e of events) {
    if (!e.dtstart) continue;
    const start = parseDate(e.dtstart.value, e.dtstart.params, calTz);
    if (!start) continue;
    let durMs;
    const end = e.dtend && parseDate(e.dtend.value, e.dtend.params, calTz);
    if (end) durMs = toMs(end) - toMs(start);
    else if (e.duration) durMs = parseDuration(e.duration);
    if (durMs == null || durMs < 0) durMs = start.allDay ? DAY_MS : 0;
    out.push({
      uid: e.uid || '',
      title: e.title || '(No title)',
      location: e.location || '',
      cancelled: e.status === 'CANCELLED',
      start,
      durMs,
      rrule: e.rrule ? parseRRule(e.rrule) : null,
      exdates: new Set(e.exdates.map((x) => parseDate(x.value, x.params, calTz)).filter(Boolean).map(toMs)),
      recurrenceId: e.recurrenceId ? (() => { const r = parseDate(e.recurrenceId.value, e.recurrenceId.params, calTz); return r ? toMs(r) : null; })() : null,
    });
  }
  return { name: calName, tz: calTz, events: out };
}

// ---------- Repeating events ----------
// Civil-date helpers working on UTC dates (no time zone involved).
const civil = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function nthWeekdayOfMonth(y, m, wd, n) {
  const dim = daysInMonth(y, m);
  if (n > 0) {
    const first = civil(y, m, 1).getUTCDay();
    const day = 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
    return day <= dim ? [day] : [];
  }
  if (n < 0) {
    const last = civil(y, m, dim).getUTCDay();
    const day = dim - ((last - wd + 7) % 7) + (n + 1) * 7;
    return day >= 1 ? [day] : [];
  }
  const days = [];
  for (let d = 1; d <= dim; d++) if (civil(y, m, d).getUTCDay() === wd) days.push(d);
  return days;
}
function daysForMonth(y, m, r, startDay) {
  let days;
  if (r.BYMONTHDAY) {
    const dim = daysInMonth(y, m);
    days = r.BYMONTHDAY.map((d) => (d < 0 ? dim + 1 + d : d)).filter((d) => d >= 1 && d <= dim);
  } else if (r.BYDAY) {
    days = [].concat(...r.BYDAY.map((b) => nthWeekdayOfMonth(y, m, b.wd, b.n)));
  } else {
    days = startDay <= daysInMonth(y, m) ? [startDay] : [];
  }
  return [...new Set(days)].sort((a, b) => a - b);
}

/** Yields the civil dates ({y,m,d}) of a repeating event in order. */
function* occurrenceDates(start, r) {
  const s = start;
  const startDate = civil(s.y, s.m, s.d);
  const MAX_PERIODS = 5000;
  if (r.FREQ === 'DAILY') {
    for (let k = 0; k < MAX_PERIODS * 3; k++) {
      const d = new Date(startDate.getTime() + k * r.INTERVAL * DAY_MS);
      if (r.BYMONTH && !r.BYMONTH.includes(d.getUTCMonth() + 1)) continue;
      if (r.BYDAY && !r.BYDAY.some((b) => b.wd === d.getUTCDay())) continue;
      yield { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
    }
  } else if (r.FREQ === 'WEEKLY') {
    const wdays = (r.BYDAY ? r.BYDAY.map((b) => b.wd) : [startDate.getUTCDay()])
      .map((wd) => (wd - r.WKST + 7) % 7).sort((a, b) => a - b);
    const weekStart = new Date(startDate.getTime() - ((startDate.getUTCDay() - r.WKST + 7) % 7) * DAY_MS);
    for (let k = 0; k < MAX_PERIODS; k++) {
      const base = weekStart.getTime() + k * r.INTERVAL * 7 * DAY_MS;
      for (const off of wdays) {
        const d = new Date(base + off * DAY_MS);
        if (d < startDate) continue;
        yield { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
      }
    }
  } else if (r.FREQ === 'MONTHLY') {
    for (let k = 0; k < MAX_PERIODS; k++) {
      const mi = (s.m - 1) + k * r.INTERVAL;
      const y = s.y + Math.floor(mi / 12), m = (mi % 12) + 1;
      if (r.BYMONTH && !r.BYMONTH.includes(m)) continue;
      for (const d of daysForMonth(y, m, r, s.d)) {
        if (civil(y, m, d) < startDate) continue;
        yield { y, m, d };
      }
    }
  } else if (r.FREQ === 'YEARLY') {
    const months = r.BYMONTH || [s.m];
    for (let k = 0; k < MAX_PERIODS; k++) {
      const y = s.y + k * r.INTERVAL;
      for (const m of [...months].sort((a, b) => a - b)) {
        for (const d of daysForMonth(y, m, r, s.d)) {
          if (civil(y, m, d) < startDate) continue;
          yield { y, m, d };
        }
      }
    }
  }
}

/**
 * Expands parsed events into concrete occurrences overlapping [rangeFrom, rangeTo).
 * Returns [{ uid, title, location, allDay, startMs, endMs, startDate, endDate }].
 */
function expandEvents(events, rangeFrom, rangeTo) {
  const out = [];
  // Moved/edited single occurrences of repeating events, keyed by uid.
  const overrides = new Map();
  for (const e of events) {
    if (e.recurrenceId == null) continue;
    if (!overrides.has(e.uid)) overrides.set(e.uid, new Set());
    overrides.get(e.uid).add(e.recurrenceId);
  }

  const push = (e, startMs) => {
    const endMs = startMs + e.durMs;
    const allDay = e.start.allDay;
    // All-day dates are UTC midnights; widen by a day either side so time zones can't drop them.
    const lo = allDay ? rangeFrom - DAY_MS : rangeFrom, hi = allDay ? rangeTo + DAY_MS : rangeTo;
    if (startMs < hi && (endMs > lo || (endMs === startMs && startMs >= lo))) {
      const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
      out.push({
        uid: e.uid, title: e.title, location: e.location, allDay,
        start: allDay ? iso(startMs) : new Date(startMs).toISOString(),
        end: allDay ? iso(Math.max(endMs, startMs + DAY_MS)) : new Date(endMs).toISOString(),
        startMs,
      });
    }
  };

  for (const e of events) {
    if (e.cancelled) continue;
    if (!e.rrule || e.recurrenceId != null) { push(e, toMs(e.start)); continue; }

    const r = e.rrule;
    let untilMs = null;
    if (r.UNTIL) {
      const u = parseDate(r.UNTIL, {}, e.start.tz);
      if (u) untilMs = u.allDay ? toMs(u) + DAY_MS - 1 : toMs(u);
    }
    const moved = overrides.get(e.uid);
    let count = 0, guard = 0;
    for (const date of occurrenceDates(e.start, r)) {
      if (++guard > 20000) break;
      const s = e.start;
      const startMs = s.allDay ? Date.UTC(date.y, date.m - 1, date.d) : wallToUtc(date.y, date.m, date.d, s.h, s.mi, s.s, s.tz);
      if (untilMs != null && startMs > untilMs) break;
      count++;
      if (r.COUNT && count > r.COUNT) break;
      if (startMs >= rangeTo + DAY_MS) break;
      if (e.exdates.has(startMs) || (moved && moved.has(startMs))) continue;
      push(e, startMs);
    }
  }
  out.sort((a, b) => a.startMs - b.startMs);
  return out;
}

module.exports = { parseICS, expandEvents, wallToUtc };
