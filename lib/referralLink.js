'use strict';
// A creator's code that arrives with the install, so nobody types it (founder 2026-11-30; admin-panel
// docs/specs/creators-app-side.md AP7, and the iPhone download page). Pure CommonJS with storage, the
// referrer read and the apply passed in, so it runs under node --test (__tests__/referralLink.test.js);
// lib/referralSync.js passes the app's own (AsyncStorage, expo-application, lib/referralCode apply).
//  - Android: the Play Install Referrer is the utm query string the creator link put there
//    (admin-panel api/_creators.js playUrl): utm_source=<platform>&utm_medium=creator&utm_campaign=<slug>
//    &utm_content=<CODE-SUF>. Only when utm_medium=creator the code comes from utm_content; nothing else
//    of the referrer is read. Checked once per install (a phone flag, not an account key), never over a
//    code she already has; offline = retried on a later open.
//  - iPhone: the dosetrace.io/download page copies "DTCODE:<CODE>". The app never reads the clipboard on
//    its own: the system Paste button (expo-clipboard ClipboardPasteButton = UIPasteControl, iOS 16+)
//    hands the pasted text to applyPastedCode. The server takes source typed | link | play_referrer only
//    (admin-panel api/creator.js), so a pasted code is recorded as 'link' (another value is refused, 400,
//    and the record would be dropped).
const { normalizeReferralCode, isReferralCodeShape } = require('./referralCode');

const REFERRER_CHECKED_KEY = 'dosetrace_play_referrer_checked';
const REFERRER_MAX_TRIES = 5; // the referrer service failing this many opens = stop asking
const PASTE_SOURCE = 'link';

function safeDecode(s) {
  try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch { return null; }
}

// The query string → { key: value } (first value of a key wins). null when it cannot be read.
function parseQuery(qs) {
  const out = {};
  for (const part of qs.split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const k = safeDecode(part.slice(0, i));
    const v = safeDecode(part.slice(i + 1));
    if (k == null || v == null) continue;
    if (!(k in out)) out[k] = v;
  }
  return out;
}

// The creator code in a Play Install Referrer, or null.
function parsePlayReferrer(referrer) {
  if (typeof referrer !== 'string') return null;
  let qs = referrer.trim();
  if (!qs) return null;
  // Encoded once more than expected (the whole string arrives as "utm_source%3D...%26..."): decode once.
  if (qs.indexOf('=') < 0 && /%3d/i.test(qs)) {
    qs = safeDecode(qs);
    if (!qs) return null;
  }
  const q = parseQuery(qs);
  if (String(q.utm_medium || '').trim().toLowerCase() !== 'creator') return null;
  const code = normalizeReferralCode(q.utm_content);
  return isReferralCodeShape(code) ? code : null;
}

// The text the download page copies: "DTCODE:<CODE>" (spaces and case tolerated), or null.
function parseClipboardCode(text) {
  if (typeof text !== 'string') return null;
  const m = text.trim().match(/^DTCODE\s*:\s*([A-Za-z0-9-]+)$/i);
  if (!m) return null;
  const code = normalizeReferralCode(m[1]);
  return isReferralCodeShape(code) ? code : null;
}

async function readFlag(storage) {
  const raw = await storage.getItem(REFERRER_CHECKED_KEY);
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

// Once per install, on Android. Resolves 'not_android' | 'done' (checked before) | 'has_code' (she
// already has one: kept) | 'applied' | 'no_code' (no creator code in the referrer) | 'refused' (the
// server says unknown / ended) | 'retry' (offline or the referrer service failed: next open) |
// 'gave_up' (the service failed REFERRER_MAX_TRIES opens). Never throws.
async function checkPlayReferrerOnce(d = {}) {
  const { platform, storage, getInstallReferrer, apply, loadCode, flush, now = Date.now } = d;
  if (platform !== 'android' || !storage) return 'not_android';
  let flag;
  try { flag = await readFlag(storage); } catch { return 'retry'; }
  if (flag.done) return 'done';
  const close = async (result) => {
    try { await storage.setItem(REFERRER_CHECKED_KEY, JSON.stringify({ done: true, result, at: now() })); } catch { /* checked again next open */ }
    return result;
  };
  try {
    if (await loadCode()) return close('has_code');
    let referrer;
    try {
      referrer = await getInstallReferrer();
    } catch {
      const tries = (Number(flag.tries) || 0) + 1;
      if (tries >= REFERRER_MAX_TRIES) return close('gave_up');
      try { await storage.setItem(REFERRER_CHECKED_KEY, JSON.stringify({ tries })); } catch { /* counted next time */ }
      return 'retry';
    }
    const code = parsePlayReferrer(referrer);
    if (!code) return close('no_code');
    if (await loadCode()) return close('has_code'); // typed while the referrer was read: hers wins
    const r = await apply(code, { source: 'play_referrer' });
    if (r && r.ok) {
      if (flush) { try { await flush(); } catch { /* pending: the next open sends it */ } }
      return close('applied');
    }
    if (r && (r.reason === 'unknown' || r.reason === 'ended' || r.reason === 'shape')) return close('refused');
    return 'retry'; // offline / could not save
  } catch {
    return 'retry';
  }
}

// The system Paste button's payload ({ type: 'text', text } from ClipboardPasteButton, or the text) →
// { ok: true, code, benefitText } | { ok: false, reason: 'not_code' | 'shape' | 'unknown' | 'ended' |
// 'offline' | 'save' }. A text that is not a DTCODE is refused without any request. Never throws.
async function applyPastedCode(payload, { apply, flush } = {}) {
  const text = typeof payload === 'string' ? payload : payload && payload.type === 'text' ? payload.text : null;
  const code = parseClipboardCode(text);
  if (!code) return { ok: false, reason: 'not_code' };
  let r;
  try { r = await apply(code, { source: PASTE_SOURCE }); } catch { return { ok: false, reason: 'offline' }; }
  if (!r || !r.ok) return { ok: false, reason: (r && r.reason) || 'offline' };
  if (flush) { try { await flush(); } catch { /* pending: the next open sends it */ } }
  return { ok: true, code: r.code, benefitText: r.benefitText || null };
}

// Whether to show the Paste button: iPhone with UIPasteControl (iOS 16+), some text on the clipboard
// (Clipboard.hasStringAsync = UIPasteboard.hasStrings, which does not show the paste prompt) and no code yet.
function shouldOfferPaste({ platform, pasteButtonAvailable, hasString, hasCode } = {}) {
  return platform === 'ios' && pasteButtonAvailable === true && hasString === true && !hasCode;
}

module.exports = {
  REFERRER_CHECKED_KEY, REFERRER_MAX_TRIES, PASTE_SOURCE,
  parsePlayReferrer, parseClipboardCode, checkPlayReferrerOnce, applyPastedCode, shouldOfferPaste,
};
