'use strict';
/**
 * DoseTrace admin metrics endpoint (Vercel serverless, dependency-free).
 *
 * Security: ALL secrets live in Vercel environment variables and never reach the
 * browser. Every request needs the admin's own Supabase session (docs/specs/admin-panel.md
 * Phase 3 › 3.1): "Authorization: Bearer <access token>" of an allow-listed account (admin_users)
 * signed in with password + TOTP (aal2), at most 12 h old; writes also need role admin, a TOTP
 * check in the last 15 min and Origin https://dosetrace.io. The checks live in api/_admAuth.js.
 * The old shared admin token is gone (AU6). A token-like query parameter is still refused (401).
 * Nothing here logs; tokens are never echoed.
 *
 * Sources (each degrades independently, so a missing key never breaks the page):
 *   - Supabase      : SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *                     (rpc/admin_metrics, admin_activity, admin_feature_adoption;
 *                      bodies versioned in supabase_admin_rpcs.sql)
 *   - RevenueCat    : REVENUECAT_API_KEY + REVENUECAT_PROJECT_ID (v2 overview metrics)
 *   - Google Play   : GOOGLE_PLAY_SA_JSON + GOOGLE_PLAY_BUCKET (stats bucket CSVs)
 *   - Apple ASC     : ASC_PRIVATE_KEY + ASC_ISSUER_ID + ASC_KEY_ID + ASC_VENDOR_NUMBER
 *                     (Sales Reports, last 30 daily summaries)
 * Every metric the panel shows is defined in docs/specs/admin-panel.md.
 */
const crypto = require('crypto');

const { checkAdmin } = require('./_admAuth.js');

async function fetchSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { status: 'not_configured' };
  const base = url.replace(/\/$/, '');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  try {
    // admin_activity is no longer called: analytics have no user_id since 2026-10-04.
    const [mr, fr, acr, alr] = await Promise.all([
      fetch(`${base}/rest/v1/rpc/admin_metrics`, { method: 'POST', headers, body: '{}' }),
      fetch(`${base}/rest/v1/rpc/admin_feature_adoption`, { method: 'POST', headers, body: '{}' }),
      fetch(`${base}/rest/v1/rpc/admin_accounts`, { method: 'POST', headers, body: '{}' }),
      fetch(`${base}/rest/v1/rpc/admin_accounts_list`, { method: 'POST', headers, body: '{}' }),
    ]);
    if (!mr.ok) return { status: 'error', message: `Supabase ${mr.status}: ${(await mr.text()).slice(0, 200)}` };
    const data = await mr.json();
    if (fr.ok) { try { data.feature_adoption = await fr.json(); } catch (e) { /* optional */ } }
    // Management view rows (admin_accounts). Missing until the Phase 2 SQL is applied.
    if (acr && acr.ok) { try { const j = await acr.json(); data.accounts = j.accounts; data.protocols_live = j.protocols_live; } catch (e) { /* optional */ } }
    // Contas tab rows (admin_accounts_list): real accounts only, for the admin's eyes.
    if (alr && alr.ok) { try { const j = await alr.json(); if (j && Array.isArray(j.rows)) data.accounts_list = { rows: j.rows, tests: Array.isArray(j.tests) ? j.tests : [], by_rule: j.by_rule == null ? null : Number(j.by_rule), test_excluded: j.test_excluded }; } catch (e) { /* optional */ } }
    return { status: 'ok', data };
  } catch (e) {
    return { status: 'error', message: String(e && e.message || e) };
  }
}

async function fetchRevenueCat() {
  const key = process.env.REVENUECAT_API_KEY;
  const project = process.env.REVENUECAT_PROJECT_ID;
  if (!key || !project) return { status: 'not_configured' };
  try {
    const r = await fetch(`https://api.revenuecat.com/v2/projects/${project}/metrics/overview`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
    if (!r.ok) return { status: 'error', message: `RevenueCat ${r.status}: ${(await r.text()).slice(0, 200)}` };
    return { status: 'ok', data: await r.json() };
  } catch (e) {
    return { status: 'error', message: String(e && e.message || e) };
  }
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Mint a Google OAuth access token from a service-account JSON (RS256, no deps).
async function googleAccessToken(sa, scope) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const input = header + '.' + claim;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(input), sa.private_key)
    .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + input + '.' + sig,
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('google token: ' + (j.error_description || j.error || 'none'));
  return j.access_token;
}

/**
 * Google Play install/rating stats come from the Play statistics export — a
 * Cloud Storage bucket of monthly UTF-16 CSVs — not from an API. The service
 * account (GOOGLE_PLAY_SA_JSON) needs the Play Console "View app information and
 * download bulk reports (read-only)" permission to read the bucket.
 */
async function fetchGooglePlay() {
  const raw = process.env.GOOGLE_PLAY_SA_JSON;
  const bucket = process.env.GOOGLE_PLAY_BUCKET;
  const pkg = process.env.GOOGLE_PLAY_PACKAGE || 'io.outcom.dosetrace';
  if (!raw || !bucket) return { status: 'not_configured' };
  try {
    const sa = JSON.parse(raw);
    const at = await googleAccessToken(sa, 'https://www.googleapis.com/auth/devstorage.read_only');
    const col = (hdr, name) => hdr.findIndex(h => h.replace(/"/g, '').trim().toLowerCase() === name.toLowerCase());
    const num = v => { const n = Number(String(v == null ? '' : v).replace(/"/g, '').trim()); return isFinite(n) ? n : null; };
    async function listNames(prefix) {
      const listUrl = `https://storage.googleapis.com/storage/v1/b/${bucket}/o?prefix=${encodeURIComponent(prefix)}`;
      const lr = await fetch(listUrl, { headers: { Authorization: 'Bearer ' + at } });
      if (!lr.ok) throw new Error('list ' + lr.status + ': ' + (await lr.text()).slice(0, 140));
      const lj = await lr.json();
      return (lj.items || []).map(i => i.name).sort();
    }
    async function readCsv(name) {
      const dr = await fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`, { headers: { Authorization: 'Bearer ' + at } });
      if (!dr.ok) throw new Error('bucket read ' + dr.status + ' ' + name);
      const text = Buffer.from(await dr.arrayBuffer()).toString('utf16le').replace(/^\uFEFF/, '');
      const rows = text.split(/\r?\n/).filter(x => x.length).map(l => l.split(','));
      return { name, header: rows[0] || [], rows: rows.slice(1) };
    }
    async function latestCsv(prefix) {
      const names = await listNames(prefix);
      return names.length ? readCsv(names[names.length - 1]) : null;
    }
    const data = {};
    // MV-6 + S4: every monthly overview file (one per month since the app exists). The window rows
    // use the last STORE_DAYS days; the all-time total needs them all, since Google retired the
    // "Total User Installs" column (it reports 0 on every row, checked 2026-10-17).
    const overview = (await listNames('stats/installs/installs_' + pkg + '_')).filter(n => /_\d{6}_overview\.csv$/.test(n));
    const byDay = {};
    let installs = null;
    for (const name of overview) {
      const file = await readCsv(name);
      installs = file; // files are sorted, so the last one is the latest month
      const iD = col(file.header, 'Date'), iU = col(file.header, 'Daily User Installs'), iDev = col(file.header, 'Daily Device Installs');
      const iUn = col(file.header, 'Daily Device Uninstalls'); // card 121: per device (founder); no column = null (not measured), never 0
      if (iD < 0) continue;
      for (const r of file.rows) {
        const date = String(r[iD] || '').replace(/"/g, '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        byDay[date] = { date, user_installs: iU >= 0 ? (num(r[iU]) || 0) : 0, device_installs: iDev >= 0 ? (num(r[iDev]) || 0) : 0, device_uninstalls: iUn >= 0 ? num(r[iUn]) : null };
      }
    }
    data.days = Object.keys(byDay).sort().map(d => byDay[d]);
    const unDays = data.days.filter(d => d.device_uninstalls != null);
    data.uninstalls = unDays.length
      ? { status: 'ok', unit: 'device', latest_day: unDays[unDays.length - 1].date, total: unDays.reduce((s, d) => s + d.device_uninstalls, 0) }
      : { status: 'not_measured', reason: 'column_missing', unit: 'device', latest_day: null, total: null };
    if (installs && installs.rows.length) {
      const last = installs.rows[installs.rows.length - 1];
      const gi = n => { const i = col(installs.header, n); return i >= 0 ? num(last[i]) : null; };
      data.total_user_installs = data.days.reduce((s, d) => s + d.user_installs, 0);     // S4: all-time sum of daily user installs
      data.total_device_installs = data.days.reduce((s, d) => s + d.device_installs, 0);
      data.total_since = data.days.length ? data.days[0].date : null;
      data.active_device_installs = gi('Active Device Installs');
      const di = col(installs.header, 'Daily Device Installs');
      if (di >= 0) data.installs_this_month = installs.rows.reduce((s, r) => s + (num(r[di]) || 0), 0);
      data.month = (installs.name.match(/_(\d{6})_/) || [])[1] || null;
    }
    const ratings = await latestCsv('stats/ratings/ratings_' + pkg);
    if (ratings && ratings.rows.length) {
      const last = ratings.rows[ratings.rows.length - 1];
      const ti = col(ratings.header, 'Total Average Rating');
      if (ti >= 0) data.total_average_rating = num(last[ti]);
    }
    return { status: 'ok', data };
  } catch (e) {
    return { status: 'error', message: String(e && e.message || e) };
  }
}

/**
 * Apple App Store downloads via the App Store Connect API "Sales Reports"
 * (gzipped TSV, ES256-JWT auth). Downloads aren't a single number — we sum the
 * last 30 daily SALES SUMMARY reports (404 = a day with no sales, skipped).
 * Units for first-install product types are downloads; type 7* are updates.
 * Revenue stays with RevenueCat (a free app reports $0 proceeds here anyway).
 */
// Apple daily-report cache (admin_apple_days; founder 2026-11-02, live Apple fell to "timeout after 9 s").
// A closed UTC day never changes: the server keeps every day it has read and asks Apple only for the rest.
// Read failures fall back to asking Apple for every day; a failed write never fails the source.
const APPLE_NO_REPORT_AFTER_DAYS = 3; // a 404 for a day this old is "no sales that day", stored as report=false
const APPLE_RECHECK_DAYS = 14;        // a stored no-report day younger than this is asked again (Apple restates late)
async function appleCacheRead(oldestDay) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    const r = await fetch(url + '/rest/v1/admin_apple_days?select=day,downloads,redownloads,updates,report&day=gte.' + oldestDay, { headers: { apikey: key, Authorization: 'Bearer ' + key } });
    if (!r.ok) return null;
    const rows = await r.json();
    if (!Array.isArray(rows)) return null;
    const m = new Map();
    const young = d => Math.floor((Date.now() - Date.parse(d + 'T00:00:00Z')) / 86400000) < APPLE_RECHECK_DAYS;
    for (const row of rows) if (row && typeof row.day === 'string' && !(row.report === false && young(row.day.slice(0, 10)))) m.set(row.day.slice(0, 10), row);
    return m;
  } catch (e) { return null; }
}
async function appleCacheWrite(rows) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !rows.length) return;
  try {
    await fetch(url + '/rest/v1/admin_apple_days', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  } catch (e) { /* best effort */ }
}

async function fetchApple() {
  const key = (process.env.ASC_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  const issuer = process.env.ASC_ISSUER_ID;
  const kid = process.env.ASC_KEY_ID;
  const vendor = process.env.ASC_VENDOR_NUMBER;
  if (!key || !issuer || !kid || !vendor) return { status: 'not_configured' };
  try {
    const zlib = require('zlib');
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'ES256', kid, typ: 'JWT' }));
    const payload = b64url(JSON.stringify({ iss: issuer, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
    const input = head + '.' + payload;
    const sig = crypto.sign('SHA256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' })
      .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const token = input + '.' + sig;
    const ymd = d => d.toISOString().slice(0, 10);
    // MV-6: one daily report per full UTC day of the last STORE_DAYS days, in batches (ASC rate limit).
    const days = [];
    for (let b = 1; b <= STORE_DAYS; b++) days.push(ymd(new Date(Date.now() - b * 86400000)));
    const cached = (await appleCacheRead(days[days.length - 1])) || new Map();
    const toFetch = days.filter(d => !cached.has(d));
    const perDay = [];
    for (const row of cached.values()) if (row.report !== false) perDay.push({ date: row.day.slice(0, 10), downloads: row.downloads | 0, redownloads: row.redownloads | 0, updates: row.updates | 0 });
    const ageDays = date => Math.floor((Date.now() - Date.parse(date + 'T00:00:00Z')) / 86400000);
    for (let i = 0; i < toFetch.length; i += ASC_BATCH) {
      const reports = await Promise.all(toFetch.slice(i, i + ASC_BATCH).map(async date => {
        const url = 'https://api.appstoreconnect.apple.com/v1/salesReports?filter[frequency]=DAILY&filter[reportType]=SALES&filter[reportSubType]=SUMMARY&filter[version]=1_0&filter[vendorNumber]=' + vendor + '&filter[reportDate]=' + date;
        const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/a-gzip' } });
        if (r.status !== 200) return { date, status: r.status, tsv: null }; // 404 = Apple wrote no report; anything else = unknown, never stored
        try { return { date, status: 200, tsv: zlib.gunzipSync(Buffer.from(await r.arrayBuffer())).toString('utf8') }; }
        catch (e) { return { date, status: 0, tsv: null }; }
      }));
      const store = []; // written at the end of EACH batch, so a slow first load still keeps what it got
    for (const { date, status, tsv } of reports) {
      if (!tsv) { if (status === 404 && ageDays(date) >= APPLE_NO_REPORT_AFTER_DAYS) store.push({ day: date, downloads: 0, redownloads: 0, updates: 0, report: false }); continue; }
      const lines = tsv.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) continue;
      const hdr = lines[0].split('\t');
      const iType = hdr.indexOf('Product Type Identifier');
      const iUnits = hdr.indexOf('Units');
      if (iType < 0 || iUnits < 0) continue; // unknown layout: show nothing and store nothing
      let dl = 0, re = 0, up = 0;
      for (const line of lines.slice(1)) {
        const c = line.split('\t');
        const t = (c[iType] || '').trim();
        const u = parseInt((c[iUnits] || '0').trim(), 10) || 0;
        if (/^7/.test(t)) up += u;              // 7* = updates
        else if (/^3/.test(t)) re += u;         // 3* = redownloads
        else if (/^(1|F1)/.test(t)) dl += u;    // 1* / F1 = first installs (downloads)
      }
      perDay.push({ date, downloads: dl, redownloads: re, updates: up });
      store.push({ day: date, downloads: dl, redownloads: re, updates: up, report: true });
    }
      await appleCacheWrite(store);
    }
    perDay.sort((a, b) => (a.date < b.date ? -1 : 1));
    const last30 = perDay.filter(d => days.slice(0, 30).includes(d.date)); // the Details cards keep their 30-day window
    const latest = last30[last30.length - 1] || null;
    return {
      status: 'ok',
      data: {
        days: perDay,
        downloads_30d: last30.reduce((s, d) => s + d.downloads, 0),
        redownloads_30d: last30.reduce((s, d) => s + d.redownloads, 0),
        updates_30d: last30.reduce((s, d) => s + d.updates, 0),
        days_with_sales: last30.length,
        latest_day: latest ? latest.date : null,
        latest_day_downloads: latest ? latest.downloads : null,
        cached_days: cached.size,
        fetched_days: toFetch.length,
      },
    };
  } catch (e) {
    return { status: 'error', message: String(e && e.message || e) };
  }
}

// The panel never carries health data (founder 2026-11-02): per-dose adherence and biomarker names leave the answer
// here, even though the SQL still computes them (they return aggregated in a Partners view later).
// Decision 87 (founder 2026-11-30, "Seguir recomendação"): the Público block leaves the server as summed totals
// only. admin_metrics still returns one row per person (users_dim); those rows never leave this function. Per window
// (7/30/90 full UTC days by signup day, and all time): country, activity, gender and age RANGE, each group as a total,
// any group of 1-4 people as { lt5: true } (shown "<5"), in name order so their order says nothing about their size.
// The goal ("objetivo") is not counted at all.
const AUD_MIN = 5;
function ageRange(a) {
  if (a == null || !Number.isFinite(Number(a))) return 'unset';
  const n = Number(a);
  return n < 18 ? 'under_18' : n < 25 ? '18-24' : n < 35 ? '25-34' : n < 45 ? '35-44' : n < 55 ? '45-54' : '55+';
}
function audKey(v) { const s = v == null ? '' : String(v).trim(); return !s || s === '(unset)' ? 'unset' : s; }
function audCount(n) { return n > 0 && n < AUD_MIN ? { lt5: true } : { n }; }
function audGroups(list, keyFn) {
  const m = new Map();
  for (const u of list) { const k = keyFn(u); m.set(k, (m.get(k) || 0) + 1); }
  const big = [], small = [];
  for (const [k, n] of m) (n >= AUD_MIN ? big : small).push({ k, n });
  big.sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
  small.sort((a, b) => a.k.localeCompare(b.k));
  return big.map((x) => ({ k: x.k, n: x.n })).concat(small.map((x) => ({ k: x.k, lt5: true })));
}
function audienceTotals(udim, nowMs) {
  const rows = Array.isArray(udim) ? udim.filter((u) => u && typeof u === 'object') : [];
  const one = (list) => ({
    total: audCount(list.length),
    country: audGroups(list, (u) => audKey(u.country)),
    activity: audGroups(list, (u) => audKey(u.activity)),
    gender: audGroups(list, (u) => audKey(u.gender)),
    age: audGroups(list, (u) => ageRange(u.age)),
  });
  const windows = { all: one(rows) };
  for (const days of MV_WINDOWS) {
    const w = fullDayWindow(nowMs, days);
    windows[days] = one(rows.filter((u) => inWindow(String(u.signup_date || '').slice(0, 10), w)));
    windows[days].window = w;
  }
  return { min: AUD_MIN, windows };
}

function stripHealth(src, nowMs) {
  if (!src || !src.data) return src;
  const d = Object.assign({}, src.data); delete d.adherence; delete d.top_biomarkers;
  d.audience = audienceTotals(d.users_dim, nowMs == null ? Date.now() : nowMs); delete d.users_dim;
  return Object.assign({}, src, { data: d });
}

// Deadline for one outside source (ms). Vercel kills the function at maxDuration (vercel.json: 30 s), so
// every source must answer or be dropped well before that. Tests shorten it through ADM_SOURCE_DEADLINE_MS.
const SOURCE_DEADLINE_MS = 9000;
function sourceDeadlineMs() { const v = Number(process.env.ADM_SOURCE_DEADLINE_MS); return v > 0 ? v : SOURCE_DEADLINE_MS; }
// Resolves to the source result, or to { status: "error", message: "timeout after Ns" } when it is late.
// Records "<label>;dur=<ms>" for the Server-Timing header (durations only, never data).
function withDeadline(label, promise, timing) {
  const ms = sourceDeadlineMs();
  const t0 = Date.now();
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ status: "error", message: "timeout after " + Math.round(ms / 1000) + "s" }), ms); });
  return Promise.race([Promise.resolve(promise).catch((e) => ({ status: "error", message: String(e && e.message || e) })), late])
    .then((r) => { clearTimeout(timer); if (timing) timing.push(label + ";dur=" + (Date.now() - t0)); return r; });
}

// ---------------------------------------------------------------------------
// Management view (docs/specs/admin-panel.md "Phase 2 — Management view").
// The pure functions below are exported for __tests__/admManagement.test.js.
// Everything is computed here, server-side: the browser gets counts, never ids.
// ---------------------------------------------------------------------------
const DAY_MS = 86400000;
const RC_ANON_PREFIX = '$RCAnonymousID';
const MV_WINDOWS = [7, 30, 90];
const STORE_DAYS = 91;   // MV-6: store reports fetched for the last 91 full days (covers the 90-day window)
const ASC_BATCH = 32;    // concurrent ASC sales-report requests per batch (ASC allows far more per hour)

function utcDay(ms) { return new Date(ms).toISOString().slice(0, 10); }
function addDaysStr(day, n) { return utcDay(Date.parse(day + 'T00:00:00Z') + n * DAY_MS); }

// MV-0: the last `days` full UTC days, ending today 00:00 UTC (today excluded).
// `back` shifts by whole periods (1 = the previous period). End is exclusive.
function fullDayWindow(nowMs, days, back = 0) {
  const end = addDaysStr(utcDay(nowMs), -days * back);
  return { start: addDaysStr(end, -days), end };
}
function inWindow(day, w) { return !!day && day >= w.start && day < w.end; }

// MV-0 platform rule: Apple sign-in is iOS always (lib/supabase.js:275-276). Otherwise
// collect event / push / session signals together: all agree -> that platform,
// disagree -> 'mixed', none -> 'unknown'. No signal outranks another.
function platformOf(a) {
  if (a && a.apple) return 'ios';
  const seen = new Set();
  for (const k of ['ev', 'pu', 'ua']) {
    for (const v of (a && a[k]) || []) {
      const p = String(v).toLowerCase();
      if (p === 'ios' || p === 'android') seen.add(p);
    }
  }
  if (seen.size === 0) return 'unknown';
  if (seen.size > 1) return 'mixed';
  return [...seen][0];
}

// Unknown always includes mixed; `mixed` is shown as a sub-count, never split out.
function splitPlatforms(rows) {
  const s = { total: rows.length, ios: 0, android: 0, unknown: 0, mixed: 0 };
  for (const r of rows) {
    const p = platformOf(r);
    if (p === 'ios') s.ios++;
    else if (p === 'android') s.android++;
    else { s.unknown++; if (p === 'mixed') s.mixed++; }
  }
  return s;
}

// H1–H4: real new customers per window vs the previous period, split by platform.
function headlineCards(accounts, nowMs) {
  const real = accounts.filter((a) => !a.t);
  return MV_WINDOWS.map((days) => {
    const window = fullDayWindow(nowMs, days);
    const previous = fullDayWindow(nowMs, days, 1);
    const cur = real.filter((a) => inWindow(a.c, window));
    const prev = real.filter((a) => inWindow(a.c, previous)).length;
    const count = cur.length;
    return {
      days, window, previous, count, prev, delta: count - prev,
      pct: prev ? Math.round(((count - prev) / prev) * 1000) / 10 : null,
      platforms: splitPlatforms(cur),
    };
  });
}

// W1–W5: one cohort (real accounts created in the window); each step counts
// accounts from that cohort that reached it at any time up to now.
const FUNNEL_STEPS = [
  ['W1', () => true],
  ['W2', (a) => !!a.e],
  ['W3', (a) => !!a.o],
  ['W4', (a) => !!a.pr],
  ['W5', (a) => !!a.d],
];
function funnel(accounts, w) {
  const cohort = accounts.filter((a) => !a.t && inWindow(a.c, w));
  return FUNNEL_STEPS.map(([id, reached]) => ({ id, ...splitPlatforms(cohort.filter(reached)) }));
}

function isAnonymousRcId(id) { return typeof id === 'string' && id.startsWith(RC_ANON_PREFIX); }

// X2–X6 for one window. RevenueCat rows only when the customers list was readable;
// an id the match step didn't classify is never guessed: it breaks the X3 check.
function reconciliation(accounts, rc, w) {
  const inW = accounts.filter((a) => inWindow(a.c, w));
  const x2 = { all: inW.length, test: inW.filter((a) => a.t).length, real: inW.filter((a) => !a.t).length };
  if (!rc || rc.status !== 'ok') return { window: w, x2, rc: { status: rc ? rc.status : 'not_configured' } };
  const ids = rc.customers.filter((c) => inWindow(c.day, w));
  let x4 = 0, real = 0, test = 0, x6 = 0, unclassified = 0;
  for (const c of ids) {
    if (isAnonymousRcId(c.id)) { x4++; continue; }
    const m = rc.match ? rc.match[c.id] : undefined;
    if (m === 'real') real++;
    else if (m === 'test') test++;
    else if (m === 'none') x6++;
    else unclassified++;
  }
  const x3 = ids.length;
  const diff = x3 - (x4 + real + test + x6);
  return {
    window: w, x2,
    rc: { status: 'ok', x3, x4, x5: { real, test }, x6, unclassified, check_ok: diff === 0, diff, real_not_in_rc: x2.real - real },
  };
}

// G1: new customers per day, last `days` full UTC days, by platform, real only.
function dailyNew(accounts, nowMs, days = 90) {
  const window = fullDayWindow(nowMs, days);
  const out = [];
  for (let d = window.start; d < window.end; d = addDaysStr(d, 1)) out.push({ d, ios: 0, android: 0, unknown: 0 });
  const idx = Object.fromEntries(out.map((r, i) => [r.d, i]));
  for (const a of accounts) {
    if (a.t || !inWindow(a.c, window)) continue;
    const p = platformOf(a);
    const r = out[idx[a.c]];
    if (p === 'ios') r.ios++; else if (p === 'android') r.android++; else r.unknown++;
  }
  return { window, days: out };
}

// G4 (Resumo por perguntas): new real accounts per ISO week (Monday 00:00 UTC), last `weeks` weeks, current week
// included; the delta compares the current (partial) week with the previous full one.
function weeklyNew(accounts, nowMs, weeks = 12) {
  const thisWeek = isoWeekStart(utcDay(nowMs));
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ w: addDaysStr(thisWeek, -7 * i), n: 0, ios: 0, android: 0, unknown: 0 });
  const idx = Object.fromEntries(out.map((r, i) => [r.w, i]));
  for (const acc of accounts) {
    if (acc.t || !acc.c) continue;
    const r = out[idx[isoWeekStart(acc.c)]];
    if (!r) continue;
    r.n++;
    const p = platformOf(acc);
    if (p === 'ios') r.ios++; else if (p === 'android') r.android++; else r.unknown++;
  }
  const this_week = out[out.length - 1].n, prev_week = out.length > 1 ? out[out.length - 2].n : 0;
  return { weeks: out, this_week, prev_week, delta: this_week - prev_week };
}

// Campaign marks (admin_annotations). Read with the service key; a missing table is "not_configured" (the
// migration was not applied yet), never an error that hides the rest of the panel.
async function fetchAnnotations() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { status: 'not_configured' };
  try {
    const r = await fetch(url + '/rest/v1/admin_annotations?select=id,day,label,channel&order=day.asc&limit=500', { headers: { apikey: key, Authorization: 'Bearer ' + key } });
    if (r.status === 404) return { status: 'not_configured' };
    if (!r.ok) return { status: 'error', message: 'annotations ' + r.status };
    const rows = await r.json();
    return { status: 'ok', rows: Array.isArray(rows) ? rows.map((x) => ({ id: x.id, day: String(x.day).slice(0, 10), label: x.label, channel: x.channel || null })) : [] };
  } catch (e) { return { status: 'error', message: String(e && e.message || e) }; }
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// POST { action: 'annotation_add', day, label, channel? } | { action: 'annotation_delete', id } → [code, body]
async function annotationWrite(body) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [503, { error: 'not_configured' }];
  const b = body && typeof body === 'object' ? body : {};
  const H = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  if (b.action === 'annotation_add') {
    const day = typeof b.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.day) && !Number.isNaN(Date.parse(b.day + 'T00:00:00Z')) ? b.day : null;
    const label = typeof b.label === 'string' ? b.label.trim() : '';
    const channel = typeof b.channel === 'string' && b.channel.trim() ? b.channel.trim().slice(0, 40) : null;
    if (!day || !label || label.length > 80) return [400, { error: 'invalid', fields: { day: !!day, label: !!label && label.length <= 80 } }];
    const r = await fetch(url + '/rest/v1/admin_annotations', { method: 'POST', headers: Object.assign({ Prefer: 'return=representation' }, H), body: JSON.stringify({ day, label, channel }) });
    if (!r.ok) return [r.status === 404 ? 503 : 502, { error: r.status === 404 ? 'not_configured' : 'insert_failed', status: r.status }];
    const rows = await r.json();
    return [200, { ok: true, row: Array.isArray(rows) ? rows[0] : rows }];
  }
  if (b.action === 'annotation_delete') {
    if (!UUID_RE.test(String(b.id || ''))) return [400, { error: 'invalid' }];
    const r = await fetch(url + '/rest/v1/admin_annotations?id=eq.' + b.id, { method: 'DELETE', headers: H });
    if (!r.ok) return [502, { error: 'delete_failed', status: r.status }];
    return [200, { ok: true }];
  }
  return [400, { error: 'unknown_action' }];
}

// G2: weekly signup cohorts (ISO weeks, Monday 00:00 UTC), real only. Cell n = members
// with >=1 analytics event in week n (a floor: there is no app-open event).
function isoWeekStart(day) {
  const ms = Date.parse(day + 'T00:00:00Z');
  return utcDay(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
}
function weeklyCohorts(accounts, nowMs, weeks = 8) {
  const thisWeek = isoWeekStart(utcDay(nowMs));
  const cohorts = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const week = addDaysStr(thisWeek, -7 * i);
    const members = accounts.filter((a) => !a.t && a.c && isoWeekStart(a.c) === week);
    const cells = [];
    for (let n = 0; n <= i; n++) cells.push(members.filter((a) => (a.w || []).includes(n)).length);
    cohorts.push({ week, size: members.length, cells });
  }
  return cohorts;
}

// A1 activation (Panel #009): among real accounts registered in the last 30 days
// (today included, UTC calendar days), the share with >=1 dose_logs row of any date.
// Same window on both sides; test accounts excluded on both sides (admin_is_test).
function activationRate(accounts, nowMs) {
  const today = utcDay(nowMs);
  const window = { start: addDaysStr(today, -30), end: addDaysStr(today, 1) };
  const cohort = accounts.filter((a) => !a.t && inWindow(a.c, window));
  const num = cohort.filter((a) => !!a.d).length;
  const den = cohort.length;
  return { window, num, den, rate: den ? Math.round((num / den) * 1000) / 10 : null, filtered: true };
}

// Panel #016: the Gmail name.number rule, mirrored from admin_is_test for the page filter only.
const TEST_RULE = /^[a-z]+\.[0-9]{5,6}@gmail\.com$/;
function matchesTestRule(email) { return TEST_RULE.test(String(email || '').trim().toLowerCase()); }

// Panel #016: the panel's only write. Validates the body, then calls admin_mark_test (all or
// nothing, audit row per email with the admin's user_id as the actor, never touches auth.users).
// Returns [status, body].
const MARK_ACTIONS = { mark_test: true, unmark_test: false };
function parseMarkBody(body) {
  let b = body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return { error: 'invalid json' }; } }
  if (!b || typeof b !== 'object' || !(b.action in MARK_ACTIONS)) return { error: 'invalid action' };
  if (!Array.isArray(b.emails) || !b.emails.length) return { error: 'emails must be a non-empty array' };
  if (b.emails.length > 200) return { error: 'max 200 emails per call' };
  const emails = [];
  for (const e of b.emails) {
    if (typeof e !== 'string') return { error: 'emails must be strings' };
    const v = e.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(v)) return { error: 'invalid email' };
    if (!emails.includes(v)) emails.push(v);
  }
  return { emails, mark: MARK_ACTIONS[b.action] };
}
async function markTests(body, actor) {
  const parsed = parseMarkBody(body);
  if (parsed.error) return [400, { error: parsed.error }];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(actor || ''))) return [401, { error: 'Unauthorized' }];
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [503, { error: 'Supabase not configured' }];
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/admin_mark_test`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_emails: parsed.emails, p_mark: parsed.mark, p_actor: actor }),
    });
    const text = await r.text();
    if (!r.ok) {
      let msg = text.slice(0, 300);
      try { const jj = JSON.parse(text); msg = String(jj.message || jj.error || msg); } catch (e) { /* keep text */ }
      return [r.status >= 500 ? 502 : 400, { error: msg }];
    }
    return [200, JSON.parse(text)];
  } catch (e) {
    return [502, { error: String(e && e.message || e) }];
  }
}

// MV-6 W0 / X1: store downloads on the same full UTC days as the cohort window. Apple:
// first installs (1*/F1*), redownloads (3*) and updates (7*) summed per day; Google: the
// overview CSV's "Daily User Installs" and "Daily Device Installs". A day without a report
// is listed in `missing` (Apple writes no report on a day without activity; Google lags
// a few days) — shown, never estimated. Non-ok source statuses pass through untouched.
function storeWindow(apple, google, w) {
  const days = [];
  for (let d = w.start; d < w.end; d = addDaysStr(d, 1)) days.push(d);
  function sum(src, fields) {
    if (!src || src.status !== 'ok') return src && src.status ? { status: src.status, ...(src.message ? { message: src.message } : {}) } : { status: 'not_configured' };
    const rows = (src.data && Array.isArray(src.data.days) ? src.data.days : []).filter((r) => inWindow(r.date, w));
    const have = new Set(rows.map((r) => r.date));
    const out = { status: 'ok' };
    for (const f of fields) out[f] = rows.reduce((s, r) => s + (Number(r[f]) || 0), 0);
    out.days_reported = have.size;
    out.days_total = days.length;
    out.missing = days.filter((d) => !have.has(d));
    out.latest = rows.length ? rows.map((r) => r.date).sort().pop() : null;
    if (fields.includes('device_installs')) { // Google only: uninstalls per device; null (not 0) when no day in the window carries the figure
      const un = rows.filter((r) => r.device_uninstalls != null && isFinite(Number(r.device_uninstalls)));
      out.uninstalls = un.length
        ? { device: un.reduce((s, r) => s + Number(r.device_uninstalls), 0), latest: un.map((r) => r.date).sort().pop(), why: null }
        : { device: null, latest: null, why: 'not_measured' };
    }
    return out;
  }
  return { apple: sum(apple, ['downloads', 'redownloads', 'updates']), google: sum(google, ['user_installs', 'device_installs']) };
}

function buildManagement(sb, rc, nowMs, stores) {
  const accounts = Array.isArray(sb.accounts) ? sb.accounts : [];
  const st = stores || {};
  const windows = {};
  for (const days of MV_WINDOWS) {
    const w = fullDayWindow(nowMs, days);
    windows[days] = { window: w, funnel: funnel(accounts, w), recon: reconciliation(accounts, rc, w), store: storeWindow(st.apple, st.google_play, w) };
  }
  return {
    headline: headlineCards(accounts, nowMs),
    activation: activationRate(accounts, nowMs),
    test_count: accounts.filter((a) => a.t).length,
    real_all_time: accounts.filter((a) => !a.t).length,
    protocols_live: sb.protocols_live == null ? null : Number(sb.protocols_live),
    windows,
    g1: dailyNew(accounts, nowMs, 90),
    g4: weeklyNew(accounts, nowMs, 12),
    g2: weeklyCohorts(accounts, nowMs, 8),
    rc_status: rc ? rc.status : 'not_configured',
    rc_match_status: rc && rc.match_status ? rc.match_status : null,
  };
}

// RevenueCat v2 customers list: limit 100, follow next_page to the end (capped), keep
// only id + first-seen UTC day. 401/403 = the key lacks customers:read (no fallback).
const RC_BASE = 'https://api.revenuecat.com';
const RC_MAX_PAGES = 100;
function rcFirstSeenDay(v) {
  if (v == null) return null;
  const ms = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(ms) ? utcDay(ms) : null;
}
async function fetchRevenueCatCustomers() {
  const key = process.env.REVENUECAT_API_KEY;
  const project = process.env.REVENUECAT_PROJECT_ID;
  if (!key || !project) return { status: 'not_configured' };
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
  let url = `${RC_BASE}/v2/projects/${encodeURIComponent(project)}/customers?limit=100`;
  const customers = [];
  try {
    for (let page = 0; url; page++) {
      if (page >= RC_MAX_PAGES) return { status: 'incomplete', customers };
      const r = await fetch(url, { headers });
      if (r.status === 401 || r.status === 403) return { status: 'no_permission', http: r.status };
      if (!r.ok) return { status: 'error', http: r.status };
      const j = await r.json();
      for (const c of j.items || []) customers.push({ id: String(c.id), day: rcFirstSeenDay(c.first_seen_at) });
      const next = j.next_page;
      url = next ? (/^https?:\/\//.test(next) ? next : RC_BASE + (next.startsWith('/') ? '' : '/') + next) : null;
    }
    return { status: 'ok', customers };
  } catch (e) {
    return { status: 'error', message: String(e && e.message || e) };
  }
}

// Classify identified RevenueCat ids first seen in the last 90 full days via the
// service-role RPC admin_match_ids (exact full-id join). Ids stay server-side.
async function withRcMatch(rc, nowMs) {
  if (!rc || rc.status !== 'ok') return rc;
  const w = fullDayWindow(nowMs, 90);
  const ids = [...new Set(rc.customers.filter((c) => inWindow(c.day, w) && !isAnonymousRcId(c.id)).map((c) => c.id))];
  if (!ids.length) return { ...rc, match: {}, match_status: 'ok' };
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { ...rc, match: {}, match_status: 'not_configured' };
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/admin_match_ids`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_ids: ids }),
    });
    if (!r.ok) return { ...rc, match: {}, match_status: 'error' };
    return { ...rc, match: (await r.json()) || {}, match_status: 'ok' };
  } catch (e) {
    return { ...rc, match: {}, match_status: 'error' };
  }
}

// ---------------------------------------------------------------------------
// Site visits and store-button taps by origin (docs/specs/download-page.md §1 item 8, §3).
// GET /api/adm?part=site → { generated_at, site }. A separate read so the summary keeps its calls and speed.
// site = { since, windows: { 7|30|90|today: { window, visits_total, clicks_total, visits: [...], clicks: [...] } } }
// or { missing: true } while the site_hits migration is not applied. Creators show their display name and their
// clicks add the old /go/<creator>/<platform> links (creator_clicks: iPhone → ios, Android → android, computer → other).
// Counts only: no person, no address, no time of day.
// ---------------------------------------------------------------------------
const SITE_LABELS = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', x: 'X', reddit: 'Reddit', threads: 'Threads', email: 'E-mail', site: 'dosetrace.io', google: 'Google', bing: 'Bing', outro_site: 'Other site', direto: 'Direct', qr: 'QR code', outro: 'Other', criador: 'Creator' };
const pct1 = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

// rows: site_hits rows; clicks: creator_clicks rows; creators: { id → { code, name, is_test } }; w: { start, end } (end exclusive).
function buildSiteWindow(rows, clicks, creators, w) {
  const keyOf = (origin, cid) => (origin === 'criador' && cid ? 'criador:' + cid : origin);
  const base = (origin, cid) => {
    const cr = cid ? creators[cid] : null;
    const o = { origin, label: cr ? cr.name : (SITE_LABELS[origin] || origin) };
    if (origin === 'criador') { o.creator = cr ? cr.code : null; if (cr && cr.is_test) o.is_test = true; }
    return o;
  };
  const visits = {}, taps = {};
  const tap = (origin, cid) => { const k = keyOf(origin, cid); if (!taps[k]) taps[k] = Object.assign(base(origin, cid), { ios: 0, android: 0, other: 0 }); return taps[k]; };
  for (const r of rows) {
    const day = String(r.day).slice(0, 10);
    if (!inWindow(day, w)) continue;
    const n = Number(r.n) || 0;
    if (r.event === 'visit') { const k = keyOf(r.origin, r.creator_id); if (!visits[k]) visits[k] = Object.assign(base(r.origin, r.creator_id), { n: 0 }); visits[k].n += n; }
    else if (r.event === 'click_ios') tap(r.origin, r.creator_id).ios += n;
    else if (r.event === 'click_android') tap(r.origin, r.creator_id).android += n;
  }
  for (const k of clicks) {
    if (!inWindow(String(k.day).slice(0, 10), w)) continue;
    const t = tap('criador', k.creator_id), n = Number(k.n) || 0;
    if (k.device === 'ios') t.ios += n; else if (k.device === 'android') t.android += n; else t.other += n;
  }
  const visitList = Object.values(visits).filter((v) => v.n > 0);
  const visits_total = visitList.reduce((a, v) => a + v.n, 0);
  for (const v of visitList) v.pct = pct1(v.n, visits_total);
  visitList.sort((a, b) => b.n - a.n || String(a.label).localeCompare(String(b.label)));
  const clickList = [];
  for (const [k, t] of Object.entries(taps)) {
    t.total = t.ios + t.android + t.other;
    if (!t.total) continue;
    t.visits = visits[k] ? visits[k].n : 0;
    t.pct_of_visits = pct1(t.total, t.visits);
    clickList.push(t);
  }
  clickList.sort((a, b) => b.total - a.total || String(a.label).localeCompare(String(b.label)));
  return { window: w, visits_total, clicks_total: clickList.reduce((a, t) => a + t.total, 0), visits: visitList, clicks: clickList };
}

function buildSite(rows, clicks, creators, since, nowMs) {
  const windows = {};
  for (const days of MV_WINDOWS) windows[days] = buildSiteWindow(rows, clicks, creators, fullDayWindow(nowMs, days));
  const today = utcDay(nowMs);
  windows.today = buildSiteWindow(rows, clicks, creators, { start: today, end: addDaysStr(today, 1) });
  return { since: since || null, windows };
}

async function siteRows(base, H, path) {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) {
    const r = await fetch(base + '/rest/v1/' + path, { headers: Object.assign({ Range: from + '-' + (from + 999), 'Range-Unit': 'items' }, H) });
    if (!r.ok) { const e = new Error('site ' + r.status); e.status = r.status; throw e; }
    const rows = await r.json();
    if (!Array.isArray(rows)) break;
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

async function fetchSite(nowMs) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { error: 'not_configured' };
  const base = url.replace(/\/$/, '');
  const H = { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' };
  const start = fullDayWindow(nowMs, 90).start;
  let rows, first;
  try {
    [rows, first] = await Promise.all([
      siteRows(base, H, 'site_hits?select=day,origin,creator_id,event,n&day=gte.' + start),
      siteRows(base, H, 'site_hits?select=day&order=day.asc&limit=1'),
    ]);
  } catch (e) {
    if (e && e.status === 404) return { missing: true };
    return { error: 'load_failed' };
  }
  // The old /go links and the creators' names; a failure here only loses names and old clicks, never the visits.
  let clicks = [], creators = {};
  try { clicks = await siteRows(base, H, 'creator_clicks?select=creator_id,day,device,n&day=gte.' + start); } catch (e) { clicks = []; }
  const ids = new Set(rows.filter((r) => r.creator_id).map((r) => r.creator_id).concat(clicks.map((k) => k.creator_id)));
  if (ids.size) {
    try { for (const c of await siteRows(base, H, 'creators?select=id,code,display_name,is_test')) if (ids.has(c.id)) creators[c.id] = { code: c.code, name: c.display_name, is_test: !!c.is_test }; } catch (e) { creators = {}; }
  }
  return buildSite(rows, clicks, creators, first[0] ? String(first[0].day).slice(0, 10) : null, nowMs);
}

// ---------------------------------------------------------------------------
// F2 (docs/specs/redesenho-f2.md, design "101 A"): the daily plan copy, read apart from the summary so the summary
// keeps its calls and speed. GET /api/adm?part=plans → { generated_at, plans }.
// plans = { since, days: [{ day, mrr_cents, currency, active_subs, trials, courtesies, real_accounts }] (the last 90
// UTC days, today included, only days that have a copy), latest: that list's newest row or null,
// by_user: { <account id>: { p: plan, s: store, e: end } } of the newest copy } or { missing: true } while the
// migration 20261202000000_admin_plan_days.sql is not applied. Admin session only, like the Contas list (which
// already carries ids and e-mails). No e-mail and no health data here.
// ---------------------------------------------------------------------------
const PLAN_KEYS = ['pago', 'trial', 'cortesia', 'vitalicio', 'gratis'];
async function fetchPlans(nowMs) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { error: 'not_configured' };
  const base = url.replace(/\/$/, '');
  const H = { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' };
  const start = addDaysStr(utcDay(nowMs), -89);
  let days;
  try {
    days = await siteRows(base, H, 'admin_metric_days?select=day,mrr_cents,currency,active_subs,trials,courtesies,real_accounts&day=gte.' + start + '&order=day.asc');
  } catch (e) {
    if (e && e.status === 404) return { missing: true };
    return { error: 'load_failed' };
  }
  const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const list = days.filter((d) => d && d.day).map((d) => ({ day: String(d.day).slice(0, 10), mrr_cents: num(d.mrr_cents), currency: d.currency || null, active_subs: num(d.active_subs) || 0, trials: num(d.trials) || 0, courtesies: num(d.courtesies) || 0, real_accounts: num(d.real_accounts) || 0 }));
  const latest = list.length ? list[list.length - 1] : null;
  const by_user = {};
  if (latest) {
    let rows;
    try { rows = await siteRows(base, H, 'admin_plan_days?select=user_id,plan,store,expires_at&day=eq.' + latest.day); } catch (e) { return { error: 'load_failed' }; }
    for (const r of rows) if (r && UUID_RE.test(String(r.user_id)) && PLAN_KEYS.includes(r.plan)) by_user[String(r.user_id).toLowerCase()] = { p: r.plan, s: r.store || null, e: r.expires_at || null };
  }
  return { start, days: list, latest, by_user };
}

// Card 121 (founder): the Premium funnel per week. GET /api/adm?part=premium → { generated_at, premium }.
// Read from public.analytics_events like the other panel reads (service key, PostgREST; no new SQL): the app writes
// paywall_viewed, paywall_cta_tapped and purchase_completed with user_id always null and the device in
// properties->>'install_id'. premium = { start, weeks: [{ week (Monday, UTC), partial (the running week), <event>: { events, devices } }] }
// for the last 8 UTC weeks, or { missing: true } without the table. A week with no event is a measured 0. Distinct
// devices count each install_id once per week and type; an event without install_id counts as an event only.
// Install ids never leave the server. It is a floor: only signed-in accounts that did not turn measurement off.
const PREMIUM_EVENTS = ['paywall_viewed', 'paywall_cta_tapped', 'purchase_completed'];
function weekStartOf(day) { const dow = new Date(day + 'T00:00:00Z').getUTCDay(); return addDaysStr(day, -((dow + 6) % 7)); }
function premiumWeeks(rows, nowMs) {
  const cur = weekStartOf(utcDay(nowMs)), start = addDaysStr(cur, -49);
  const weeks = [], by = {};
  for (let i = 0; i < 8; i++) {
    const w = { week: addDaysStr(start, i * 7), partial: i === 7 };
    for (const e of PREMIUM_EVENTS) w[e] = { events: 0, devices: 0 };
    weeks.push(w); by[w.week] = { w, seen: {} };
  }
  for (const r of rows || []) {
    if (!r || !PREMIUM_EVENTS.includes(r.event) || !r.created_at) continue;
    const ms = Date.parse(r.created_at);
    if (!isFinite(ms)) continue;
    const slot = by[weekStartOf(utcDay(ms))];
    if (!slot) continue;
    slot.w[r.event].events++;
    if (r.install_id) {
      const k = r.event + '|' + r.install_id;
      if (!slot.seen[k]) { slot.seen[k] = true; slot.w[r.event].devices++; }
    }
  }
  return { start, weeks };
}
async function fetchPremium(nowMs) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { error: 'not_configured' };
  const base = url.replace(/\/$/, '');
  const H = { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' };
  const start = addDaysStr(weekStartOf(utcDay(nowMs)), -49);
  let rows;
  try {
    rows = await siteRows(base, H, 'analytics_events?select=event,created_at,install_id:properties->>install_id&event=in.(' + PREMIUM_EVENTS.join(',') + ')&created_at=gte.' + start + 'T00:00:00Z&order=created_at.asc');
  } catch (e) {
    if (e && e.status === 404) return { missing: true };
    return { error: 'load_failed' };
  }
  return premiumWeeks(rows, nowMs);
}

// RS5 (founder 2026-11-30, "você precisa me relembrar só talvez em mais 4, 5, 6, 7 dias"): what the admin already did
// from the panel, so "Precisa de você" can wait before asking again. GET /api/adm?part=acted → { generated_at, acted }.
// acted = { <account id>: { resend: <iso>, message: <iso> } }: the newest successful (status ok) resend_confirmation /
// message_send of the last 30 days, only for accounts of the Contas list (admin_accounts_list), or { missing: true }
// without the log table. Admin role only. Ids and times only: no e-mail, no text, no health data.
const ACTED_KIND = { resend_confirmation: 'resend', message_send: 'message' };
async function fetchActed(nowMs) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { error: 'not_configured' };
  const base = url.replace(/\/$/, '');
  const H = { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' };
  const since = new Date(nowMs - 30 * 864e5).toISOString();
  let log, list;
  try {
    [log, list] = await Promise.all([
      siteRows(base, H, 'admin_actions_log?select=at,action,user_id,status&status=eq.ok&action=in.(resend_confirmation,message_send)&at=gte.' + encodeURIComponent(since) + '&order=at.desc'),
      fetch(base + '/rest/v1/rpc/admin_accounts_list', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: '{}' }),
    ]);
  } catch (e) {
    if (e && e.status === 404) return { missing: true };
    return { error: 'load_failed' };
  }
  if (!list || !list.ok) return { error: 'load_failed' };
  const scope = new Set();
  try {
    const j = await list.json();
    for (const r of [].concat(Array.isArray(j && j.rows) ? j.rows : [], Array.isArray(j && j.tests) ? j.tests : [])) if (r && r.id) scope.add(String(r.id).toLowerCase());
  } catch (e) { return { error: 'load_failed' }; }
  const sinceMs = Date.parse(since), out = {};
  for (const r of log) {
    const kind = r && r.status === 'ok' ? ACTED_KIND[r.action] : null;
    const ms = r ? Date.parse(r.at) : NaN;
    if (!kind || !Number.isFinite(ms) || ms < sinceMs || !UUID_RE.test(String(r.user_id))) continue;
    const id = String(r.user_id).toLowerCase();
    if (!scope.has(id)) continue;
    const iso = new Date(ms).toISOString();
    if (!out[id]) out[id] = {};
    if (!out[id][kind] || Date.parse(out[id][kind]) < ms) out[id][kind] = iso;
  }
  return out;
}

// F2-9: the funnel steps a Contas row is stuck at: it reached the step before and not this one (2..5, the W2..W5 of
// funnel()). Needs admin_accounts rows that carry the account id (migration 20261202010000_admin_accounts_id.sql);
// without them the rows stay as they are and the page measures steps 2 and 3 from the row's own fields.
function attachFunnelStops(accounts, rows) {
  if (!Array.isArray(accounts) || !Array.isArray(rows)) return false;
  const byId = new Map();
  for (const a of accounts) if (a && a.id) byId.set(String(a.id).toLowerCase(), a);
  if (!byId.size) return false;
  for (const r of rows) {
    const a = r && r.id ? byId.get(String(r.id).toLowerCase()) : null;
    if (!a) continue;
    const reached = [true, true, !!a.e, !!a.o, !!a.pr, !!a.d];
    const stuck = [];
    for (let k = 2; k <= 5; k++) if (reached[k - 1] && !reached[k]) stuck.push(k);
    r.stuck = stuck;
  }
  return true;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const auth = await checkAdmin(req);
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }

  // Panel #016: the only write, now behind the admin session (role admin + step-up, AU6).
  if (auth.write) {
    if (String(req.method || '').toUpperCase() !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
    const act = req.body && req.body.action;
    const [code, out] = (act === 'annotation_add' || act === 'annotation_delete') ? await annotationWrite(req.body) : await markTests(req.body, auth.user.id);
    res.status(code).json(out);
    return;
  }

  // Site visits by origin: its own read (?part=site), admin session like the rest.
  if (new URL(req.url || '/', 'http://x').searchParams.get('part') === 'site') {
    const site = await withDeadline('site', fetchSite(Date.now()), null);
    res.status(200).json({ generated_at: new Date().toISOString(), site: site && site.status === 'error' ? { error: 'timeout' } : site });
    return;
  }
  // F2: the daily plan copy (?part=plans), apart from the summary like part=site.
  if (new URL(req.url || '/', 'http://x').searchParams.get('part') === 'plans') {
    const plans = await withDeadline('plans', fetchPlans(Date.now()), null);
    res.status(200).json({ generated_at: new Date().toISOString(), plans: plans && plans.status === 'error' ? { error: 'timeout' } : plans });
    return;
  }
  // Card 121: the Premium funnel per week (?part=premium), apart from the summary.
  if (new URL(req.url || '/', 'http://x').searchParams.get('part') === 'premium') {
    const premium = await withDeadline('premium', fetchPremium(Date.now()), null);
    res.status(200).json({ generated_at: new Date().toISOString(), premium: premium && premium.status === 'error' ? { error: 'timeout' } : premium });
    return;
  }
  // RS5: what the admin already did from the panel (?part=acted), apart from the summary; admin role only.
  if (new URL(req.url || '/', 'http://x').searchParams.get('part') === 'acted') {
    if (auth.role !== 'admin') { res.status(403).json({ error: 'Forbidden', code: 'role' }); return; }
    const acted = await withDeadline('acted', fetchActed(Date.now()), null);
    res.status(200).json({ generated_at: new Date().toISOString(), acted: acted && acted.status === 'error' ? { error: 'timeout' } : acted });
    return;
  }

  // Founder 2026-11-02 ("não carregou nada"): every outside source has a deadline, so one slow store or
  // RevenueCat call can never hold the whole panel past Vercel's limit; a late source shows "error: timeout".
  const timing = [];
  const timed = (label, p) => withDeadline(label, p, timing);
  const [supabase, revenuecat, google_play, apple, rcCustomers, annotations] = await Promise.all([
    timed("supabase", fetchSupabase()), timed("revenuecat", fetchRevenueCat()), timed("google_play", fetchGooglePlay()),
    timed("apple", fetchApple()), timed("rc_customers", fetchRevenueCatCustomers()), timed("annotations", fetchAnnotations()),
  ]);
  res.setHeader("Server-Timing", timing.join(", "));

  // Management view: built only when admin_accounts answered (Phase 2 SQL applied).
  let management = null;
  if (supabase.status === 'ok' && supabase.data && Array.isArray(supabase.data.accounts)) {
    const now = Date.now();
    management = buildManagement(supabase.data, await withRcMatch(rcCustomers, now), now, { apple, google_play });
    if (supabase.data.accounts_list) attachFunnelStops(supabase.data.accounts, supabase.data.accounts_list.rows); // F2-9
    delete supabase.data.accounts; // per-account rows (and their ids) stay server-side
  }

  res.status(200).json({
    generated_at: new Date().toISOString(),
    sources: { supabase: stripHealth(supabase), revenuecat, google_play, apple },
    management,
    annotations,
    me: { role: auth.role, device: !!auth.device },
  });
};

Object.assign(module.exports, {
  fullDayWindow, platformOf, splitPlatforms, headlineCards, funnel, reconciliation, activationRate, matchesTestRule, parseMarkBody,
  isAnonymousRcId, dailyNew, weeklyCohorts, weeklyNew, fetchAnnotations, annotationWrite, buildManagement, fetchRevenueCatCustomers, withRcMatch,
  storeWindow, fetchApple, fetchGooglePlay, withDeadline, SOURCE_DEADLINE_MS, ASC_BATCH, audienceTotals, ageRange,
  fetchSite, buildSite, buildSiteWindow, SITE_LABELS,
  fetchRevenueCat, fetchPlans, attachFunnelStops, fetchActed, premiumWeeks, fetchPremium,
});
