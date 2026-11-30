'use strict';
/**
 * Creators program — the public side (no admin session). Spec docs/specs/creators.md §4, §5, §7.3, §7.4, §11.
 *
 * POST /api/creator, JSON { op, ... }; the link token travels in the BODY (it lives after "#" in the URL, so it
 * never reaches a server log, a referer or this function's URL):
 *   invite_get    { token }            → the creator's name, code, platforms, country, the last review note.
 *   invite_submit { token, profile }   → validates per country, seals the profile (CREATOR_DATA_KEY), stores the
 *                                        masked copy; status becomes "submitted" (an active creator stays active).
 *   portal        { token }            → the creator's own numbers (counts under 5 as "<5", no person-level row).
 *   invite_hello  { token }            → partner program page (/divulgadores#i=<token>): { first_name, expires_at,
 *                                        accepted_at } and nothing else; stamps opened_at on the first valid view.
 *   invite_accept { token }            → "Quero ser divulgador DoseTrace": stamps accepted_at once; { ok, accepted_at }.
 *                                        Spec docs/specs/divulgadores.md DV3-DV5. Same 401 for every bad token.
 *   attribution   { code, source }     → with the APP user's "Authorization: Bearer <Supabase JWT>": first touch;
 *                 answer { ok, recorded, code, recorded_code, creator_source } (recorded_code = what stayed recorded).
 * GET ?op=attribution (same JWT) → { code, source } of the account, or { code: null, source: null }.
 * GET /api/creator?op=code&c=ANA-IG    → { valid, platform, benefit_text } for the app (nothing else about the creator).
 * Writes need Origin https://dosetrace.io except "attribution" (the app sends no Origin; its JWT is checked instead).
 * A bad or revoked token is always 401 with the same body. Nothing is logged.
 */
const C = require('./_creators.js');
const D = require('./_creatorsData.js');

const ORIGIN = 'https://dosetrace.io';
function header(req, name) { const v = (req.headers || {})[name]; return Array.isArray(v) ? v[0] : (v == null ? '' : String(v)); }
function json(res, status, o) { res.statusCode = status; if (typeof res.status === 'function') res.status(status); res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); res.end(JSON.stringify(o)); }
async function readBody(req) {
  if (req.body != null) { if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return null; } } return req.body; }
  return new Promise((resolve) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 64 * 1024) s = ''; }); req.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { resolve(null); } }); req.on('error', () => resolve(null)); });
}
const DENY = { error: 'unauthorized' };

// The live link of a kind by token hash, with its creator.
async function byToken(sb, kind, token) {
  if (!C.validToken(token)) return null;
  const h = C.tokenHash(token);
  const r = await D.rest(sb, `creator_links?select=id,creator_id,kind,expires_at,revoked_at,token_hash&token_hash=eq.${h}&kind=eq.${kind}`);
  if (!r.ok) { const e = new Error('db'); e.status = 503; throw e; }
  const l = Array.isArray(r.j) && r.j[0];
  if (!l || l.revoked_at || !C.safeEqual(l.token_hash, h)) return null;
  if (l.expires_at && Date.parse(l.expires_at) < Date.now()) return null;
  const c = await D.rest(sb, `creators?select=id,code,slug,display_name,country,platforms,status,is_test&id=eq.${encodeURIComponent(l.creator_id)}`);
  if (!c.ok) { const e = new Error('db'); e.status = 503; throw e; }
  const cr = Array.isArray(c.j) && c.j[0];
  if (!cr) return null;
  return { link: l, creator: cr };
}

async function opInviteGet(sb, b, res) {
  const x = await byToken(sb, 'invite', b.token);
  if (!x || x.creator.status === 'ended' || x.creator.status === 'rejected') return json(res, 401, DENY);
  const p = await D.rest(sb, `creator_profiles?select=review,review_note,submitted_at,country,method&creator_id=eq.${x.creator.id}&order=submitted_at.desc&limit=1`);
  const last = p.ok && Array.isArray(p.j) && p.j[0] ? p.j[0] : null;
  const c = x.creator;
  return json(res, 200, {
    name: c.display_name, code: c.code, platforms: c.platforms, country: c.country, status: c.status, is_test: c.is_test,
    codes: (c.platforms || []).map((pl) => ({ platform: pl, code: C.platformCode(c.code, pl), link: C.goLink(c.code, pl) })),
    last: last ? { review: last.review, note: last.review_note, submitted_at: last.submitted_at } : null,
    rules_version: C.RULES_VERSION, methods: { BR: C.methodsFor('BR'), US: C.methodsFor('US'), OTHER: C.methodsFor('PT') },
    expires_at: x.link.expires_at,
  });
}

async function opInviteSubmit(sb, b, res) {
  const key = C.dataKey();
  if (!key) return json(res, 503, { error: 'not_configured' });
  const x = await byToken(sb, 'invite', b.token);
  if (!x || x.creator.status === 'ended' || x.creator.status === 'rejected') return json(res, 401, DENY);
  const v = C.validateProfile(b.profile);
  if (v.error) return json(res, 400, v);
  // Only the platforms of this creator may carry a handle.
  for (const p of Object.keys(v.profile.handles)) if ((x.creator.platforms || []).indexOf(p) < 0) return json(res, 400, { error: 'invalid', field: 'handles' });
  const row = { creator_id: x.creator.id, country: v.country, method: v.method, profile_enc: C.seal(v.profile, key), masked: v.masked, rules_version: C.RULES_VERSION };
  const ins = await D.rest(sb, 'creator_profiles', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (!ins.ok) return json(res, 503, { error: 'store' });
  const patch = { country: v.country, updated_at: new Date().toISOString() };
  if (x.creator.status === 'invited') patch.status = 'submitted';
  const up = await D.rest(sb, `creators?id=eq.${x.creator.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
  if (!up.ok) return json(res, 503, { error: 'store' });
  await D.rest(sb, `creator_links?id=eq.${x.link.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ last_used_at: new Date().toISOString() }) });
  return json(res, 200, { ok: true, masked: v.masked });
}

// Partner program page. The stamps are columns of migration 20261201000000: before it is applied the read fails
// (400) and the page still says hello; the acceptance then answers 503 (it cannot be recorded) and the page goes on
// to the next steps anyway.
async function inviteFor(sb, b) {
  const x = await byToken(sb, 'invite', b.token);
  if (!x || x.creator.status === 'ended' || x.creator.status === 'rejected') return null;
  const r = await D.rest(sb, `creator_links?select=opened_at,accepted_at&id=eq.${x.link.id}`);
  x.stamps = r.ok && Array.isArray(r.j) && r.j[0] ? r.j[0] : null;
  return x;
}
const W1 = { 'Content-Type': 'application/json', Prefer: 'return=minimal' };
async function opInviteHello(sb, b, res) {
  const x = await inviteFor(sb, b);
  if (!x) return json(res, 401, DENY);
  // First valid view only (the filter keeps the first time); a failed stamp does not hide the page.
  if (x.stamps && !x.stamps.opened_at) { try { await D.rest(sb, `creator_links?id=eq.${x.link.id}&opened_at=is.null`, { method: 'PATCH', headers: W1, body: JSON.stringify({ opened_at: new Date().toISOString() }) }); } catch (e) { /* stamp only */ } }
  return json(res, 200, { first_name: C.firstName(x.creator.display_name), expires_at: x.link.expires_at, accepted_at: (x.stamps && x.stamps.accepted_at) || null });
}
async function opInviteAccept(sb, b, res) {
  const x = await inviteFor(sb, b);
  if (!x) return json(res, 401, DENY);
  if (!x.stamps) return json(res, 503, { error: 'store' });
  if (x.stamps.accepted_at) return json(res, 200, { ok: true, accepted_at: x.stamps.accepted_at });
  const up = await D.rest(sb, `creator_links?id=eq.${x.link.id}&accepted_at=is.null`, { method: 'PATCH', headers: W1, body: JSON.stringify({ accepted_at: new Date().toISOString() }) });
  if (!up.ok) return json(res, 503, { error: 'store' });
  // Read back: two taps at the same moment keep the first time.
  const r = await D.rest(sb, `creator_links?select=accepted_at&id=eq.${x.link.id}`);
  const at = r.ok && Array.isArray(r.j) && r.j[0] ? r.j[0].accepted_at : null;
  if (!at) return json(res, 503, { error: 'store' });
  return json(res, 200, { ok: true, accepted_at: at });
}

async function opPortal(sb, b, res) {
  const x = await byToken(sb, 'portal', b.token);
  if (!x || x.creator.status === 'rejected' || ((x.creator.status === 'invited' || x.creator.status === 'submitted') && !x.creator.is_test)) return json(res, 401, DENY);
  const now = Date.now();
  const data = await D.load(sb, x.creator.id);
  const built = D.build(data, now);
  const st = built.creators.find((s) => s.id === x.creator.id);
  if (!st) return json(res, 401, DENY);
  // Awaited: Vercel freezes the function once it has answered, so a write left running is lost (live 2026-11-20).
  // A failed stamp does not hide the portal.
  try { await D.rest(sb, `creator_links?id=eq.${x.link.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ last_used_at: new Date(now).toISOString() }) }); } catch (e) { /* stamp only */ }
  const view = D.portalView(st, built.program);
  view.months_list = built.months;
  view.codes = (st.platforms || []).map((pl) => ({ platform: pl, code: C.platformCode(st.code, pl), link: C.goLink(st.code, pl) }));
  view.generated_at = new Date(now).toISOString();
  return json(res, 200, view);
}

async function opCode(sb, q, res) {
  const pc = C.parseCode(q.get('c'));
  if (!pc) return json(res, 200, { valid: false, reason: 'unknown' });
  const r = await D.rest(sb, `creators?select=status,is_test,platforms&code=eq.${encodeURIComponent(pc.base)}`);
  if (!r.ok) return json(res, 503, { error: 'unavailable' });
  const c = Array.isArray(r.j) && r.j[0];
  if (!c || c.status === 'rejected' || ((c.status === 'invited' || c.status === 'submitted') && !c.is_test)) return json(res, 200, { valid: false, reason: 'unknown' });
  if (c.status === 'ended' || c.status === 'paused') return json(res, 200, { valid: false, reason: 'ended' });
  if (pc.platform && (c.platforms || []).indexOf(pc.platform) < 0) return json(res, 200, { valid: false, reason: 'unknown' });
  const s = await D.rest(sb, 'creator_program_settings?select=benefit_text&id=eq.1');
  const benefit = s.ok && Array.isArray(s.j) && s.j[0] ? s.j[0].benefit_text || null : null;
  return json(res, 200, { valid: true, code: pc.code, platform: pc.platform, benefit_text: benefit });
}

// The app user behind "Authorization: Bearer <Supabase JWT>": { user } or { status } to answer with.
async function appUser(sb, req) {
  const auth = header(req, 'authorization');
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!jwt) return { status: 401 };
  let user = null;
  try {
    const r = await fetch(`${sb.url}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_ANON_KEY || sb.key, Authorization: `Bearer ${jwt}` } });
    if (r.status >= 500) return { status: 503 };
    if (!r.ok) return { status: 401 };
    user = await r.json();
  } catch (e) { return { status: 503 }; }
  if (!user || !C.UUID_RE.test(String(user.id))) return { status: 401 };
  return { user };
}
function denyUser(res, u) { return u.status === 503 ? json(res, 503, { error: 'unavailable' }) : json(res, 401, DENY); }

// The code that stayed recorded for the account (first touch wins), or null.
async function recordedFor(sb, userId) {
  const r = await D.rest(sb, `creator_attributions?select=code,source&user_id=eq.${encodeURIComponent(userId)}`);
  if (!r.ok) return undefined;
  const a = Array.isArray(r.j) && r.j[0];
  return a ? { code: a.code, source: a.source } : null;
}

// Decision 96 A (founder 2026-11-30): before the account's first purchase (INITIAL_PURCHASE, trials included, or any
// purchase event) the code may be changed or taken out and the last one wins; after it, the code is locked.
// true / false, or undefined when the store cannot be read (the caller then answers 503 and changes nothing).
async function purchased(sb, userId) {
  const id = encodeURIComponent(userId);
  const [a, o] = await Promise.all([
    D.rest(sb, `rc_events?select=type&app_user_id=eq.${id}`),
    D.rest(sb, `rc_events?select=type&original_app_user_id=eq.${id}`),
  ]);
  if (!a.ok || !o.ok) return undefined;
  const rows = [].concat(Array.isArray(a.j) ? a.j : [], Array.isArray(o.j) ? o.j : []);
  return rows.some((e) => C.PURCHASE_TYPES.indexOf(e.type) >= 0);
}

// GET ?op=attribution with the app's JWT: { code, source, locked } (code null when none). The app uses it for the
// RevenueCat attribute and to make the field read-only once locked (spec AP3).
async function opAttributionGet(sb, req, res) {
  const u = await appUser(sb, req);
  if (!u.user) return denyUser(res, u);
  const [rec, locked] = await Promise.all([recordedFor(sb, u.user.id), purchased(sb, u.user.id)]);
  if (rec === undefined || locked === undefined) return json(res, 503, { error: 'unavailable' });
  return json(res, 200, Object.assign(rec || { code: null, source: null }, { locked }));
}

// POST { op: 'attribution_remove' } with the app's JWT: takes the code out only before the first purchase.
async function opAttributionRemove(sb, req, res) {
  const u = await appUser(sb, req);
  if (!u.user) return denyUser(res, u);
  const [rec, locked] = await Promise.all([recordedFor(sb, u.user.id), purchased(sb, u.user.id)]);
  if (rec === undefined || locked === undefined) return json(res, 503, { error: 'unavailable' });
  if (locked || !rec) return json(res, 200, { ok: true, removed: false, recorded_code: rec ? rec.code : null, creator_source: rec ? rec.source : null, locked });
  const del = await D.rest(sb, `creator_attributions?user_id=eq.${encodeURIComponent(u.user.id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  if (!del.ok) return json(res, 503, { error: 'store' });
  return json(res, 200, { ok: true, removed: true, recorded_code: null, creator_source: null, locked: false });
}

// The app's record (spec AP5): the account is the JWT's subject, never a body field.
async function opAttribution(sb, req, b, res) {
  const u = await appUser(sb, req);
  if (!u.user) return denyUser(res, u);
  const user = u.user;
  const pc = C.parseCode(b.code);
  const source = String(b.source || '');
  if (!pc || ['typed', 'link', 'play_referrer'].indexOf(source) < 0) return json(res, 400, { error: 'invalid' });
  const r = await D.rest(sb, `creators?select=id,status,platforms,is_test&code=eq.${encodeURIComponent(pc.base)}`);
  if (!r.ok) return json(res, 503, { error: 'unavailable' });
  const c = Array.isArray(r.j) && r.j[0];
  const live = c && (c.status === 'active' || (c.is_test && c.status !== 'ended' && c.status !== 'rejected'));
  if (!live) return json(res, 200, { ok: false, reason: 'unknown' });
  if (pc.platform && (c.platforms || []).indexOf(pc.platform) < 0) return json(res, 200, { ok: false, reason: 'unknown' });
  const [prev, locked] = await Promise.all([recordedFor(sb, user.id), purchased(sb, user.id)]);
  if (prev === undefined || locked === undefined) return json(res, 503, { error: 'unavailable' });
  const answer = (recorded, rec) => json(res, 200, { ok: true, recorded, code: pc.code, recorded_code: rec ? rec.code : null, creator_source: rec ? rec.source : null, locked });
  const row = { user_id: user.id, creator_id: c.id, platform: pc.platform, code: pc.code, source, first_seen_at: new Date().toISOString() };
  // After the first purchase the recorded code stays and the app shows it read-only. An account that bought with no
  // code gets the typed one recorded as late (creators.md section 6: kept, never commissioned; first_seen_at after
  // the purchase is what makes it late), so phone, RevenueCat and server show the same code.
  if (locked) {
    if (prev) return answer(false, prev);
    const ins = await D.rest(sb, 'creator_attributions?on_conflict=user_id', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(row) });
    if (!ins.ok) return json(res, 503, { error: 'store' });
    const kept = Array.isArray(ins.j) && ins.j.length > 0 ? { code: pc.code, source } : await recordedFor(sb, user.id);
    return answer(false, kept || null);
  }
  let w;
  if (prev) w = await D.rest(sb, `creator_attributions?user_id=eq.${encodeURIComponent(user.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  else w = await D.rest(sb, 'creator_attributions?on_conflict=user_id', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(row) });
  if (!w.ok) return json(res, 503, { error: 'store' });
  return answer(true, { code: pc.code, source });
}

async function handler(req, res) {
  const sb = D.sbConf();
  const method = String(req.method || 'GET').toUpperCase();
  let q; try { q = new URL(req.url || '/', 'http://x').searchParams; } catch (e) { q = new URLSearchParams(); }
  try {
    if (method === 'GET') {
      const op = q.get('op');
      if (op !== 'code' && op !== 'attribution') return json(res, 404, { error: 'not_found' });
      if (!sb) return json(res, 503, { error: 'not_configured' });
      if (op === 'attribution') return await opAttributionGet(sb, req, res);
      return await opCode(sb, q, res);
    }
    if (method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return json(res, 405, { error: 'method' }); }
    const b = await readBody(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) return json(res, 400, { error: 'invalid' });
    if (b.op !== 'attribution' && b.op !== 'attribution_remove' && header(req, 'origin') !== ORIGIN) return json(res, 403, { error: 'origin' });
    if (!sb) return json(res, 503, { error: 'not_configured' });
    if (b.op === 'invite_get') return await opInviteGet(sb, b, res);
    if (b.op === 'invite_submit') return await opInviteSubmit(sb, b, res);
    if (b.op === 'portal') return await opPortal(sb, b, res);
    if (b.op === 'invite_hello') return await opInviteHello(sb, b, res);
    if (b.op === 'invite_accept') return await opInviteAccept(sb, b, res);
    if (b.op === 'attribution') return await opAttribution(sb, req, b, res);
    if (b.op === 'attribution_remove') return await opAttributionRemove(sb, req, res);
    return json(res, 400, { error: 'invalid' });
  } catch (e) {
    return json(res, 503, { error: 'unavailable' });
  }
}

module.exports = handler;
