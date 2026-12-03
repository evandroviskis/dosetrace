'use strict';
// The referral (creator) code typed on the entry offer — app side of the creators program
// (admin-panel/codigo/docs/specs/creators-app-side.md, "Contrato já no ar"). Pure CommonJS with the
// storage, the RevenueCat call, the token and fetch passed in, so it runs under node --test
// (__tests__/referralCode.test.js); lib/referralSync.js passes the app's own (AsyncStorage,
// lib/purchases setCreatorAttributes, the Supabase session token, the global fetch).
//  - Aplicar asks the server (GET /api/creator?op=code): valid (+ benefit_text) | unknown | ended.
//    Offline, a server error or an odd answer = "could not check now": nothing is applied.
//  - A valid code is kept on the phone (its own key), sent to RevenueCat as creator_code /
//    creator_source (AP4) — again right before every purchase — and recorded on the server
//    (POST /api/creator op attribution, the user's JWT, AP5). A record that could not be sent
//    stays pending (its own key) and flushPendingAttribution sends it on the next open.
//  - The server record is the truth: when the POST answers recorded_code (admin-panel api/creator.js)
//    and it differs from the code on the phone, that code replaces it and goes to RevenueCat. An answer
//    without recorded_code (an older server) changes nothing.
//  - After sign-in, with nothing pending, restoreAccountAttribution asks GET ?op=attribution (the JWT)
//    once and brings the account's code to the phone and RevenueCat; any failure does nothing (never a
//    creator_code null).
//  - Decision 96 A (AP3, admin-panel api/creator.js e2a9a67a): the last code before the account's first
//    purchase counts; after it the code is locked. The POST and GET answers carry locked, kept with the
//    local record (true / false / absent = unknown, an older server). A locked record refuses Aplicar on
//    the phone; Remover asks the server first (POST op attribution_remove) when signed in, and only a
//    server that took it out (or an older server without that op) clears the phone and RevenueCat.
//  - Gate B (b019bb42): a creator-API outage never blocks a sale. A code typed but not applied whose check
//    failed at purchase (offline / save) is kept UNCHECKED (deferReferralCode, its own key; never the
//    applied record, never RevenueCat). flushPendingAttribution checks it first (the same GET as Aplicar):
//    valid → applied like Aplicar (RevenueCat + pending record, then the POST below); unknown / ended /
//    locked → dropped; offline → kept for the next open. A record the server takes after the purchase is
//    kept as late (admin-panel api/creator.js, creators.md section 6), never commissioned.

const CREATOR_API = 'https://dosetrace.io/api/creator';
const REFERRAL_KEY = 'dosetrace_referral_code';
const PENDING_KEY = 'dosetrace_referral_attribution_pending';
const UNCHECKED_KEY = 'dosetrace_referral_unchecked'; // typed at purchase, the check failed: asked again later
const SOURCES = ['typed', 'link', 'play_referrer'];
const TIMEOUT_MS = 10000;
const RESTORE_TIMEOUT_MS = 5000; // the sign-in GET is best effort: short
// The server's code shape (admin-panel api/_creators.js parseCode): a 3-12 letter/digit base and
// an optional platform suffix of 1-4 letters ("ANA", "ANA10", "ANA-IG").
const CODE_RE = /^[A-Z0-9]{3,12}(?:-[A-Z]{1,4})?$/;

function normalizeReferralCode(raw) {
  return String(raw == null ? '' : raw).toUpperCase().replace(/\s+/g, '');
}

function isReferralCodeShape(code) {
  return CODE_RE.test(String(code || ''));
}

const sourceOf = (s) => (SOURCES.includes(s) ? s : 'typed');
const lockOf = (v) => (v === true || v === false ? v : undefined); // undefined = the server did not say

function referralAttributes(rec) {
  if (!rec || !rec.code) return { creator_code: null, creator_source: null }; // null deletes the attribute
  return { creator_code: rec.code, creator_source: sourceOf(rec.source) };
}

// fetch with a time limit: a request that never answers is "offline", not a spinner forever.
async function request(fetchImpl, url, opts, timeoutMs) {
  let timer = null;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); });
  try {
    const res = await Promise.race([fetchImpl(url, opts), late]);
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, ok: !!res.ok, body };
  } finally {
    clearTimeout(timer);
  }
}

// { status: 'valid', code, benefitText } | { status: 'unknown' | 'ended' | 'offline' | 'shape' }.
// The platform the server returns is not used: the app never shows creator data.
async function checkReferralCode(raw, { fetch: fetchImpl, timeoutMs = TIMEOUT_MS }) {
  const code = normalizeReferralCode(raw);
  if (!isReferralCodeShape(code)) return { status: 'shape' };
  let r;
  try {
    r = await request(fetchImpl, `${CREATOR_API}?op=code&c=${encodeURIComponent(code)}`, { method: 'GET', headers: { Accept: 'application/json' } }, timeoutMs);
  } catch {
    return { status: 'offline' };
  }
  const b = r.body;
  if (!r.ok || !b || typeof b !== 'object') return { status: 'offline' };
  if (b.valid === true) {
    const canon = normalizeReferralCode(b.code || code);
    if (!isReferralCodeShape(canon)) return { status: 'offline' };
    const benefit = typeof b.benefit_text === 'string' && b.benefit_text.trim() ? b.benefit_text.trim() : null;
    return { status: 'valid', code: canon, benefitText: benefit };
  }
  if (b.valid === false) return { status: b.reason === 'ended' ? 'ended' : 'unknown' };
  return { status: 'offline' };
}

async function readJSON(storage, key) {
  try {
    const raw = await storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// The applied code, or null. Only a code the server said is valid is ever stored as applied.
async function loadReferralCode(storage) {
  const rec = await readJSON(storage, REFERRAL_KEY);
  if (!rec || rec.valid !== true || !isReferralCodeShape(rec.code)) return null;
  return rec;
}

async function tryAttr(setAttributes, attrs) {
  try { return (await setAttributes(attrs)) !== false; } catch { return false; }
}

async function tokenOf(getAccessToken) {
  try { return (await getAccessToken()) || null; } catch { return null; }
}

// The account's code as the server holds it → the phone (applied) and RevenueCat. The same code keeps
// its benefit text; another code gets none (the benefit read was for the other code). locked (true /
// false) is stored with it; undefined keeps what the record had. Never throws.
async function adoptServerCode({ storage, setAttributes, code, source, now, locked }) {
  const item = { code, source: sourceOf(source) };
  const lk = lockOf(locked);
  const cur = await loadReferralCode(storage);
  const same = !!cur && cur.code === item.code;
  const identical = same && cur.source === item.source;
  if (!identical || (lk !== undefined && cur.locked !== lk)) {
    const rec = identical ? { ...cur } : { code: item.code, source: item.source, savedAt: now(), valid: true, benefitText: same ? cur.benefitText || null : null };
    if (lk !== undefined) rec.locked = lk;
    try { await storage.setItem(REFERRAL_KEY, JSON.stringify(rec)); } catch { /* RevenueCat still gets it */ }
  }
  if (setAttributes) await tryAttr(setAttributes, referralAttributes(item));
}

// The locked flag of the stored record: true | false | null (no code, or the server never said). Never throws.
async function isReferralLocked(storage) {
  const rec = await loadReferralCode(storage);
  const lk = rec ? lockOf(rec.locked) : undefined;
  return lk === undefined ? null : lk;
}

// Only the flag, on the record of this code (the code itself is already the server's). Never throws.
async function markLocked(storage, code, locked) {
  const lk = lockOf(locked);
  if (lk === undefined) return;
  const cur = await loadReferralCode(storage);
  if (!cur || cur.code !== code || cur.locked === lk) return;
  try { await storage.setItem(REFERRAL_KEY, JSON.stringify({ ...cur, locked: lk })); } catch { /* asked again next time */ }
}

// The recorded_code of the POST answer when it is a code ({ code, source }), else null (an older server).
function serverRecord(b) {
  if (!b || typeof b.recorded_code !== 'string') return null;
  const code = normalizeReferralCode(b.recorded_code);
  return isReferralCodeShape(code) ? { code, source: sourceOf(b.creator_source) } : null;
}

// Aplicar: { ok: true, code, benefitText } | { ok: false, reason: 'locked' | 'shape' | 'unknown' | 'ended' | 'offline' | 'save' }.
// 'locked': the stored code is locked (the account bought with it, AP3): nothing is asked or sent.
// The server record is NOT sent here: it is left pending for flushPendingAttribution (needs the token).
async function applyReferralCode(raw, { storage, setAttributes, fetch: fetchImpl, now = Date.now, source = 'typed', timeoutMs }) {
  const cur = await loadReferralCode(storage);
  if (cur && cur.locked === true) return { ok: false, reason: 'locked' };
  const chk = await checkReferralCode(raw, { fetch: fetchImpl, timeoutMs });
  // The server said this code is bad: an unchecked copy of it is dropped too.
  if (chk.status === 'unknown' || chk.status === 'ended') await dropUnchecked(storage, normalizeReferralCode(raw));
  if (chk.status !== 'valid') return { ok: false, reason: chk.status };
  const rec = { code: chk.code, source: sourceOf(source), savedAt: now(), valid: true, benefitText: chk.benefitText };
  let stored = false;
  try {
    await storage.setItem(REFERRAL_KEY, JSON.stringify(rec));
    await storage.setItem(PENDING_KEY, JSON.stringify({ code: rec.code, source: rec.source }));
    stored = true;
  } catch { stored = false; }
  if (stored) await dropUnchecked(storage); // a valid code applied: an older unchecked one is not what she means now
  const sent = await tryAttr(setAttributes, referralAttributes(rec));
  return stored || sent ? { ok: true, code: rec.code, benefitText: rec.benefitText } : { ok: false, reason: 'save' };
}

// The unchecked record goes (any code, or only this one). Never throws.
async function dropUnchecked(storage, onlyCode) {
  try {
    if (onlyCode) {
      const u = await readJSON(storage, UNCHECKED_KEY);
      if (!u || u.code !== onlyCode) return;
    }
    await storage.removeItem(UNCHECKED_KEY);
  } catch { /* asked again next open */ }
}

// At purchase, the check of a typed code failed (offline / save): the code is kept unchecked, to be checked
// and recorded by the next flushPendingAttribution. Nothing is applied and nothing goes to RevenueCat.
// true = kept. A code of the wrong shape is never kept. Never throws.
async function deferReferralCode(raw, { storage, source = 'typed', now = Date.now }) {
  const code = normalizeReferralCode(raw);
  if (!isReferralCodeShape(code)) return false;
  try {
    await storage.setItem(UNCHECKED_KEY, JSON.stringify({ code, source: sourceOf(source), savedAt: now() }));
    return true;
  } catch {
    return false;
  }
}

// The unchecked code, checked as Aplicar does (applyReferralCode). Resolves 'none' | 'applied' (it is now the
// applied code with its pending record) | 'dropped' (unknown, ended, locked, bad shape) | 'pending' (could not
// check: kept). Never throws.
async function checkUncheckedCode({ storage, setAttributes, fetch: fetchImpl, timeoutMs, now = Date.now }) {
  const u = await readJSON(storage, UNCHECKED_KEY);
  if (!u) return 'none';
  if (!isReferralCodeShape(u.code)) { await dropUnchecked(storage); return 'dropped'; }
  let r;
  try {
    r = await applyReferralCode(u.code, { storage, setAttributes, fetch: fetchImpl, now, source: sourceOf(u.source), timeoutMs });
  } catch {
    return 'pending';
  }
  if (r.ok) return 'applied';
  if (r.reason === 'offline' || r.reason === 'save') return 'pending';
  await dropUnchecked(storage);
  return 'dropped';
}

// The phone and RevenueCat without the code (creator_code null). { ok: true } | { ok: false, reason: 'save' }.
async function clearLocalCode(storage, setAttributes) {
  let removed = false;
  try { await storage.removeItem(REFERRAL_KEY); await storage.removeItem(PENDING_KEY); removed = true; } catch { removed = false; }
  const sent = await tryAttr(setAttributes, referralAttributes(null));
  return removed || sent ? { ok: true } : { ok: false, reason: 'save' };
}

// Remover. Signed in: the server first (POST op attribution_remove, Bearer JWT). Resolves
//  { ok: true } - taken out (removed:true, or the account had no code, or an older server without the op:
//    403 origin / 404 / 400), the phone and RevenueCat cleared as before;
//  { ok: false, reason: 'locked', code } - after the first purchase: the account's code stays (or comes
//    back) on the phone and RevenueCat, locked;
//  { ok: false, reason: 'offline' } - 401, 503, another error, network, timeout, an odd answer or the
//    session changed meanwhile: nothing cleared, nothing sent (never a creator_code null from a failed call);
//  { ok: false, reason: 'save' } - nothing could be cleared.
// Not signed in (the code only on the phone, pending): cleared on the phone as before. Never throws.
async function removeReferralCode({ storage, setAttributes, getAccessToken, fetch: fetchImpl, timeoutMs = TIMEOUT_MS, now = Date.now }) {
  const token = getAccessToken && fetchImpl ? await tokenOf(getAccessToken) : null;
  if (!token) return clearLocalCode(storage, setAttributes);
  const offline = { ok: false, reason: 'offline' };
  let r;
  try {
    r = await request(fetchImpl, CREATOR_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ op: 'attribution_remove' }),
    }, timeoutMs);
  } catch {
    return offline;
  }
  const b = r.body;
  // The production server before e2a9a67a does not know the op: 403 { error: 'origin' } (or 404 / 400).
  const oldServer = r.status === 404 || r.status === 400 || (r.status === 403 && !!b && b.error === 'origin');
  if (oldServer) return clearLocalCode(storage, setAttributes);
  if (r.status !== 200 || !b || typeof b !== 'object' || Array.isArray(b) || b.ok !== true || typeof b.removed !== 'boolean') return offline;
  let keep = null;
  if (b.removed === false && b.recorded_code != null) {
    const code = normalizeReferralCode(typeof b.recorded_code === 'string' ? b.recorded_code : '');
    if (!isReferralCodeShape(code)) return offline;
    keep = code;
  }
  if ((await tokenOf(getAccessToken)) !== token) return offline;
  if (!keep) return clearLocalCode(storage, setAttributes);
  // Locked: the code the account bought with. Its source: the answer's when it has one, else the phone's
  // for the same code, else typed (the remove answer carries no creator_source today).
  const cur = await loadReferralCode(storage);
  const source = b.creator_source != null ? b.creator_source : cur && cur.code === keep ? cur.source : 'typed';
  try { await storage.removeItem(PENDING_KEY); } catch { /* its POST answer brings the same code back */ }
  await adoptServerCode({ storage, setAttributes, code: keep, source, now, locked: lockOf(b.locked) === false ? false : true });
  return { ok: false, reason: 'locked', code: keep };
}

// Right before a purchase: the stored code goes to RevenueCat again. true = sent.
async function syncReferralAttributes({ storage, setAttributes }) {
  const rec = await loadReferralCode(storage);
  if (!rec) return false;
  return tryAttr(setAttributes, referralAttributes(rec));
}

// The pending record → RevenueCat (attributes) and the server (POST op attribution, Bearer JWT).
// Returns 'none' (nothing pending) | 'recorded' | 'already' (the account had a code: the first one
// counts) | 'refused' (the server will never take it: cleared) | 'pending' (offline, no session,
// 401, server error: kept for the next open). Never throws.
async function flushPendingAttribution({ storage, setAttributes, getAccessToken, fetch: fetchImpl, timeoutMs = TIMEOUT_MS, now = Date.now }) {
  // A code kept unchecked at purchase is checked first; only a valid one becomes the pending record below.
  await checkUncheckedCode({ storage, setAttributes, fetch: fetchImpl, timeoutMs, now }).catch(() => 'pending');
  const pend = await readJSON(storage, PENDING_KEY);
  if (!pend || !isReferralCodeShape(pend.code)) return 'none';
  const item = { code: pend.code, source: sourceOf(pend.source) };
  if (setAttributes) await tryAttr(setAttributes, referralAttributes(item));
  let token = null;
  try { token = await getAccessToken(); } catch { token = null; }
  if (!token) return 'pending';
  let r;
  try {
    r = await request(fetchImpl, CREATOR_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ op: 'attribution', code: item.code, source: item.source }),
    }, timeoutMs);
  } catch {
    return 'pending';
  }
  const b = r.body;
  const clear = async () => { try { await storage.removeItem(PENDING_KEY); } catch { /* retried next open */ } };
  if (r.ok && b && b.ok === true) {
    await clear();
    // The server keeps the account's first code: when it is another one, it replaces the phone's
    // (and RevenueCat's). Only while the same session is signed in.
    // The answer's locked (AP3) is kept with the record; an older server does not send it.
    const srv = serverRecord(b);
    const local = (await loadReferralCode(storage)) || item;
    if (srv && (await tokenOf(getAccessToken)) === token) {
      if (srv.code !== local.code || srv.source !== sourceOf(local.source)) {
        await adoptServerCode({ storage, setAttributes, code: srv.code, source: srv.source, now, locked: b.locked });
      } else {
        await markLocked(storage, srv.code, b.locked);
      }
    }
    return b.recorded === false ? 'already' : 'recorded';
  }
  if ((r.ok && b && b.ok === false) || r.status === 400) { await clear(); return 'refused'; }
  return 'pending';
}

// A pending record on the phone, read strictly: a store that cannot be read throws (= skip the GET).
async function hasPending(storage) {
  const raw = await storage.getItem(PENDING_KEY);
  if (!raw) return false;
  try { const p = JSON.parse(raw); return !!p && isReferralCodeShape(p.code); } catch { return false; }
}

// After sign-in, when nothing is pending: GET ?op=attribution with the user's JWT, once. Resolves
// 'restored' (the account's code is on the phone and sent to RevenueCat) | 'none' (the account has no
// code: nothing changes) | 'pending_local' (a local record waits for its POST: that goes first) |
// 'skipped' (no session, 401, 503, 404 from an older server, network, timeout, an odd answer, an
// unreadable store, or the session changed meanwhile: nothing written, nothing sent). Never throws.
async function restoreAccountAttribution({ storage, setAttributes, getAccessToken, fetch: fetchImpl, timeoutMs = RESTORE_TIMEOUT_MS, now = Date.now }) {
  try {
    if (await hasPending(storage)) return 'pending_local';
    const token = await tokenOf(getAccessToken);
    if (!token) return 'skipped';
    let r;
    try {
      r = await request(fetchImpl, `${CREATOR_API}?op=attribution`, { method: 'GET', headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } }, timeoutMs);
    } catch {
      return 'skipped';
    }
    const b = r.body;
    if (r.status !== 200 || !b || typeof b !== 'object' || Array.isArray(b) || !('code' in b) || !('source' in b)) return 'skipped';
    if (b.code === null) return 'none';
    const code = normalizeReferralCode(typeof b.code === 'string' ? b.code : '');
    if (!isReferralCodeShape(code)) return 'skipped';
    if ((await tokenOf(getAccessToken)) !== token) return 'skipped';
    if (await hasPending(storage)) return 'pending_local'; // applied while the GET was out: hers goes first
    await adoptServerCode({ storage, setAttributes, code, source: b.source, now, locked: b.locked });
    return 'restored';
  } catch {
    return 'skipped';
  }
}

module.exports = {
  CREATOR_API, REFERRAL_KEY, PENDING_KEY, UNCHECKED_KEY, normalizeReferralCode, isReferralCodeShape, referralAttributes,
  checkReferralCode, loadReferralCode, applyReferralCode, removeReferralCode, syncReferralAttributes, flushPendingAttribution,
  restoreAccountAttribution, isReferralLocked, deferReferralCode, checkUncheckedCode,
};
