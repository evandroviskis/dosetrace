'use strict';
/**
 * DoseTrace admin panel: the daily copy of each real account's plan (Vercel serverless, dependency-free).
 * Spec: docs/specs/redesenho-f2.md (rows F2-2, F2-3, F2-4); design approved "101 A" (2026-11-30); decision 89.
 *
 * GET or POST /api/adm-snapshot. Called by the Vercel cron at 06:00 UTC (vercel.json; Vercel sends
 * "Authorization: Bearer <CRON_SECRET>") and by the panel once after it loads (the admin session, api/_admAuth.js).
 * Anything else gets the session check's 401/403, before any call.
 *
 * Answers 204 (no body) or 503 (no body). It never returns data, so it reveals nothing even to a caller that passed.
 *   1. Today's (UTC) admin_metric_days row exists → 204 at once: no RevenueCat call, nothing written.
 *   2. The tables are missing (migration 20261202000000_admin_plan_days.sql not applied) or a key is missing → 503,
 *      nothing written.
 *   3. Otherwise: the real accounts (admin_accounts_list, the same admin_is_test rule as the panel), then for each
 *      one its RevenueCat state, classified as the 3.2 Premium dialog classifies it (api/_rcPlan.js readRc +
 *      planState, then planOf), RC_POOL accounts at a time, RC_TIMEOUT_MS per call, the whole run inside RUN_BUDGET_MS.
 *      Any RevenueCat failure stops the run before a write → 503; the next call (cron or panel) tries again.
 *   4. All plan rows are written (upsert: a re-run of the same day merges), then the totals row (MRR from the same
 *      RevenueCat overview the panel shows). A day with a totals row is a complete copy.
 *   5. Rows older than 400 days are deleted from both tables (retention, F2-4).
 *
 * Keys (Vercel env, never sent anywhere else): SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY; REVENUECAT_API_KEY (the
 * read key api/adm.js uses; it needs customer_information customers/subscriptions/purchases read) +
 * REVENUECAT_PROJECT_ID + REVENUECAT_ENTITLEMENT_ID; CRON_SECRET. Nothing here logs: no key, no id, no e-mail.
 */
const crypto = require('crypto');
const { checkAdmin } = require('./_admAuth.js');
const { readRc, planState, planOf } = require('./_rcPlan.js');
const { fetchRevenueCat, withDeadline } = require('./adm.js');

const RC_TIMEOUT_MS = 4000;
const RC_POOL = 3;            // accounts read from RevenueCat at the same time (3 calls each)
const RUN_BUDGET_MS = 50000;  // under vercel.json maxDuration 60 s
const RETENTION_DAYS = 400;
const WRITE_CHUNK = 500;
const DAY_MS = 86400000;

function utcDay(ms) { return new Date(ms).toISOString().slice(0, 10); }

function cronOk(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const h = req && req.headers ? (req.headers.authorization || req.headers.Authorization || '') : '';
  const want = Buffer.from('Bearer ' + secret);
  const got = Buffer.from(String(h));
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function sbConf() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key, H: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' } } : null;
}
function rcConf() {
  const key = process.env.REVENUECAT_API_KEY;
  const project = process.env.REVENUECAT_PROJECT_ID;
  const ent = process.env.REVENUECAT_ENTITLEMENT_ID;
  return key && project && ent ? { key, project, ent } : null;
}

// The RevenueCat overview metric "mrr" → cents + currency (null when the overview did not answer).
function mrrOf(overview) {
  const ms = overview && overview.status === 'ok' && overview.data && Array.isArray(overview.data.metrics) ? overview.data.metrics : [];
  const m = ms.find((x) => x && x.id === 'mrr');
  if (!m || !Number.isFinite(Number(m.value))) return { mrr_cents: null, currency: null };
  return { mrr_cents: Math.max(0, Math.round(Number(m.value) * 100)), currency: m.unit === '$' || !m.unit ? 'USD' : (/^[A-Z]{3}$/.test(m.unit) ? m.unit : null) };
}

// Reads every account with at most `pool` in flight; resolves to the list in the same order, or throws on the first failure.
async function readAll(rc, rows, nowMs, deadlineMs) {
  const out = new Array(rows.length);
  let next = 0, failed = null;
  const signal = () => AbortSignal.timeout(RC_TIMEOUT_MS);
  async function worker() {
    while (!failed && next < rows.length) {
      const i = next++;
      if (Date.now() > deadlineMs) { failed = new Error('budget'); return; }
      const r = rows[i];
      try {
        const raw = await readRc(rc, r.id, signal);
        out[i] = Object.assign({ user_id: r.id }, planOf(planState(r.email, raw, rc.ent, nowMs)));
      } catch (e) { failed = e; return; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(RC_POOL, rows.length) }, worker));
  if (failed) throw failed;
  return out;
}

async function upsert(sb, table, rows) {
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
    const r = await fetch(sb.url + '/rest/v1/' + table, { method: 'POST', headers: Object.assign({ Prefer: 'resolution=merge-duplicates,return=minimal' }, sb.H), body: JSON.stringify(rows.slice(i, i + WRITE_CHUNK)) });
    if (!r.ok) return false;
  }
  return true;
}

let RUNNING = null; // one run per instance at a time; a second call waits for the first one's answer
async function runSnapshot(nowMs) {
  const sb = sbConf(), rc = rcConf();
  if (!sb || !rc) return 503;
  const day = utcDay(nowMs);
  try {
    const have = await fetch(sb.url + '/rest/v1/admin_metric_days?select=day&day=eq.' + day, { headers: sb.H });
    if (!have.ok) return 503; // 404: the tables are not there yet
    const rows = await have.json();
    if (Array.isArray(rows) && rows.length) return 204;

    const lr = await fetch(sb.url + '/rest/v1/rpc/admin_accounts_list', { method: 'POST', headers: sb.H, body: '{}' });
    if (!lr.ok) return 503;
    const list = await lr.json();
    const real = (list && Array.isArray(list.rows) ? list.rows : []).filter((r) => r && typeof r.id === 'string');

    const plans = await readAll(rc, real, nowMs, Date.now() + RUN_BUDGET_MS);
    const overview = await withDeadline('revenuecat', fetchRevenueCat(), null);

    if (!(await upsert(sb, 'admin_plan_days', plans.map((p) => ({ day, user_id: p.user_id, plan: p.plan, store: p.store, expires_at: p.expires_at }))))) return 503;
    const count = (k) => plans.filter((p) => p.plan === k).length;
    const totals = Object.assign({ day }, mrrOf(overview), { active_subs: count('pago'), trials: count('trial'), courtesies: count('cortesia'), real_accounts: real.length });
    if (!(await upsert(sb, 'admin_metric_days', [totals]))) return 503;

    const old = utcDay(Date.parse(day + 'T00:00:00Z') - RETENTION_DAYS * DAY_MS);
    for (const t of ['admin_plan_days', 'admin_metric_days']) {
      try { await fetch(sb.url + '/rest/v1/' + t + '?day=lt.' + old, { method: 'DELETE', headers: sb.H }); } catch (e) { /* retention is best effort */ }
    }
    return 204;
  } catch (e) {
    return 503;
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!cronOk(req)) {
    const auth = await checkAdmin(req);
    if (!auth.ok) { res.status(auth.status).json(auth.body); return; }
  }
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') { res.status(405).end(); return; }
  if (!RUNNING) RUNNING = runSnapshot(Date.now()).finally(() => { RUNNING = null; });
  const code = await RUNNING;
  res.status(code).end();
};

Object.assign(module.exports, { runSnapshot, cronOk, mrrOf, RC_TIMEOUT_MS, RC_POOL, RETENTION_DAYS });
