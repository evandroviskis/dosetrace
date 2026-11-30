'use strict';
/**
 * One account's Premium state in RevenueCat, shared by api/adm-premium.js (3.2: read the plan before and after a
 * change) and api/adm-snapshot.js (F2, docs/specs/redesenho-f2.md: the daily copy of every real account's plan).
 * Vercel does not route files that start with "_". No key is read here: each caller passes its own
 * { key, project, ent } and the abort signal of its own timeout. Nothing here logs.
 *
 * RevenueCat API v2 (read 2026-10-22):
 *   GET /v2/projects/{p}/customers/{id}                 customer_information:customers:read
 *   GET /v2/projects/{p}/customers/{id}/subscriptions   customer_information:subscriptions:read
 *   GET /v2/projects/{p}/customers/{id}/purchases       customer_information:purchases:read
 * A subscription in a free trial has status "trialing".
 */

const ENTITLEMENT_LOOKUP_KEY = 'DoseTrace Pro';
// The app's hard-coded Premium accounts (lib/purchases.js DEVELOPER_EMAILS; a test keeps them equal).
const WHITELIST = [
  'jootaerre@gmail.com',
  'hello@dosetrace.io',
  'appreview@dosetrace.io',
  'victor.s.engenharia@gmail.com',
  'jootaerre@yahoo.com.br',
  'jeovane_m@live.com',
];
const RC_BASE = 'https://api.revenuecat.com/v2';
const STORE_KINDS = { app_store: 'app_store', mac_app_store: 'app_store', play_store: 'play_store' };

class RcError extends Error {
  constructor(kind, http, retryAfter) { super(kind); this.kind = kind; this.http = http == null ? null : http; this.retryAfter = retryAfter == null ? null : retryAfter; }
}
// signal: a function returning a fresh AbortSignal per call (the caller's timeout), or null.
async function rcFetch(rc, method, pathname, body, signal) {
  let r;
  try {
    r = await fetch(RC_BASE + `/projects/${encodeURIComponent(rc.project)}` + pathname, {
      method,
      headers: Object.assign({ Authorization: `Bearer ${rc.key}`, Accept: 'application/json' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
      signal: typeof signal === 'function' ? signal() : undefined,
    });
  } catch (e) {
    throw new RcError('timeout', null);
  }
  let j = null;
  try { j = await r.json(); } catch (e) { j = null; }
  if (r.ok) return { status: r.status, j };
  if (r.status === 401 || r.status === 403) throw new RcError('permission', r.status);
  if (r.status === 404) throw new RcError('missing', r.status);
  if (r.status === 429) {
    const ra = Number(r.headers && r.headers.get ? r.headers.get('retry-after') : NaN);
    const backoff = j && Number(j.backoff_ms);
    throw new RcError('rate', 429, Number.isFinite(ra) && ra > 0 ? Math.ceil(ra) : (Number.isFinite(backoff) && backoff > 0 ? Math.ceil(backoff / 1000) : 60));
  }
  if (r.status >= 500) throw new RcError('down', r.status);
  throw new RcError('rejected', r.status);
}
const custPath = (id) => `/customers/${encodeURIComponent(id)}`;
const items = (x) => (x && Array.isArray(x.items) ? x.items : Array.isArray(x) ? x : []);

// The customer's Premium-related state, read fresh. A customer RevenueCat does not know yet reads as free.
async function readRc(rc, id, signal) {
  let cust;
  try { cust = await rcFetch(rc, 'GET', custPath(id), null, signal); } catch (e) { if (e.kind === 'missing') return { exists: false, active: [], subs: [], purchases: [] }; throw e; }
  const [subs, purchases] = await Promise.all([
    rcFetch(rc, 'GET', custPath(id) + '/subscriptions?limit=100', null, signal),
    rcFetch(rc, 'GET', custPath(id) + '/purchases?limit=100', null, signal),
  ]);
  return { exists: true, active: items(cust.j && cust.j.active_entitlements), subs: items(subs.j), purchases: items(purchases.j) };
}

const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
function grantsEnt(x, ent) {
  return items(x && x.entitlements).some((e) => e && (e.id === ent || e.lookup_key === ENTITLEMENT_LOOKUP_KEY));
}
// Plan + sources: whitelist (app list), app_store / play_store subscription, Lifetime purchase, promotional
// (a grant: RevenueCat lists it as a "promotional" subscription; an active entitlement no subscription or
// purchase explains is a grant too — the only other way to get one). PR5. A store subscription still in its
// free trial carries trial: true (F2-3).
function planState(email, raw, ent, nowMs) {
  const sources = [];
  if (email && WHITELIST.includes(String(email).trim().toLowerCase())) sources.push({ kind: 'whitelist', expires_at: null });
  let promoEnd = null, explained = false;
  for (const s of (raw && raw.subs) || []) {
    if (!s || !s.gives_access || !grantsEnt(s, ent)) continue;
    const end = s.current_period_ends_at != null ? Number(s.current_period_ends_at) : (s.ends_at != null ? Number(s.ends_at) : null);
    if (end != null && end <= nowMs) continue;
    explained = true;
    if (s.store === 'promotional') { promoEnd = promoEnd == null ? end : Math.max(promoEnd, end); continue; }
    const src = { kind: STORE_KINDS[s.store] || 'other_store', expires_at: iso(end) };
    if (s.status === 'trialing') src.trial = true;
    sources.push(src);
  }
  for (const p of (raw && raw.purchases) || []) {
    if (p && p.status === 'owned' && grantsEnt(p, ent)) { explained = true; sources.push({ kind: 'lifetime', expires_at: null }); }
  }
  const act = ((raw && raw.active) || []).find((a) => a && a.entitlement_id === ent && (a.expires_at == null || Number(a.expires_at) > nowMs));
  if (promoEnd == null && act && !explained && act.expires_at != null) promoEnd = Number(act.expires_at);
  if (promoEnd != null) sources.push({ kind: 'promotional', expires_at: iso(promoEnd) });
  const order = ['app_store', 'play_store', 'other_store', 'lifetime', 'promotional', 'whitelist'];
  sources.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const premium = sources.length > 0;
  let revoke = 'ok';
  if (promoEnd == null) {
    const kinds = sources.map((s) => s.kind);
    revoke = !premium ? 'not_premium' : kinds.some((k) => /store/.test(k)) ? 'source_store' : kinds.includes('lifetime') ? 'source_lifetime' : 'source_whitelist';
  }
  // The latest end among the sources (null = no end: whitelist, Lifetime purchase, or a store row without one).
  const ends = sources.map((s) => s.expires_at);
  const expires = !premium ? null : ends.some((e) => e == null) ? null : ends.sort().pop();
  return { premium, sources, revoke, promo_expires_at: iso(promoEnd), expires_at: expires, source: premium ? sources.map((s) => s.kind).join('+') : 'free' };
}

// F2-3: the one plan of the daily copy, from planState. The first source that applies wins:
//   pago      a store subscription that is paid (not in its free trial)  store = app_store | play_store | other_store
//   trial     a store subscription in its free trial                     store = the same
//   vitalicio a Lifetime purchase                                          store = null
//   cortesia  Premium given by the panel (promotional) or the app list    store = 'panel' | 'whitelist'
//   gratis    none of these                                                store = null, expires_at = null
function planOf(state) {
  const src = (state && state.sources) || [];
  const store = src.filter((s) => /store/.test(s.kind));
  const paid = store.filter((s) => !s.trial), trial = store.filter((s) => s.trial);
  const latest = (list) => (list.some((s) => s.expires_at == null) ? null : list.map((s) => s.expires_at).sort().pop() || null);
  if (paid.length) return { plan: 'pago', store: paid[0].kind, expires_at: latest(paid) };
  if (trial.length) return { plan: 'trial', store: trial[0].kind, expires_at: latest(trial) };
  if (src.some((s) => s.kind === 'lifetime')) return { plan: 'vitalicio', store: null, expires_at: null };
  const promo = src.find((s) => s.kind === 'promotional');
  if (promo) return { plan: 'cortesia', store: 'panel', expires_at: promo.expires_at };
  if (src.some((s) => s.kind === 'whitelist')) return { plan: 'cortesia', store: 'whitelist', expires_at: null };
  return { plan: 'gratis', store: null, expires_at: null };
}

module.exports = { ENTITLEMENT_LOOKUP_KEY, WHITELIST, RC_BASE, STORE_KINDS, RcError, rcFetch, custPath, items, readRc, iso, grantsEnt, planState, planOf };
