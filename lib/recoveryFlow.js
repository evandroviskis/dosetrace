'use strict';
// Password-reset link rules (docs/specs/premium-and-auth.md PA-75, PA-76; decided 2026-10-03
// by logic). Pure (node --test); lib/recoveryLink.js does the network and storage.
//
//  - The link's session is opened in an ISOLATED client, so the account the app is signed in
//    to is untouched until the new password is saved ("nothing half-written").
//  - The link's session is kept as a pending recovery for up to an hour, so killing the app
//    on Reset password brings the same screen back on the next launch (the link "reopens").
//  - A link for a different account than the one signed in asks first, naming both: continue
//    (sign out of the current account, then set the password) or cancel.

const RECOVERY_TTL_MS = 60 * 60 * 1000;

function buildPending({ session, user }, nowMs) {
  if (!session || !session.access_token || !session.refresh_token) return null;
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    userId: (user && user.id) || (session.user && session.user.id) || null,
    email: (user && user.email) || (session.user && session.user.email) || '',
    at: nowMs,
  };
}

function pendingRecoveryUsable(p, nowMs) {
  if (!p || !p.access_token || !p.refresh_token) return false;
  const at = Number(p.at);
  return Number.isFinite(at) && nowMs - at >= 0 && nowMs - at < RECOVERY_TTL_MS;
}

// 'proceed' — nobody signed in, or the link is for the account already signed in.
// 'ask'     — another account is signed in: name both, continue or cancel.
function recoveryDecision({ currentUserId, linkUserId }) {
  if (!currentUserId) return 'proceed';
  if (linkUserId && currentUserId === linkUserId) return 'proceed';
  return 'ask';
}

function parseAuthLink(url) {
  try {
    // Split by hand (React Native's URL does not implement every getter).
    const s = String(url || '');
    const hashAt = s.indexOf('#');
    const beforeHash = hashAt >= 0 ? s.slice(0, hashAt) : s;
    const hash = hashAt >= 0 ? s.slice(hashAt + 1) : '';
    const qAt = beforeHash.indexOf('?');
    const query = qAt >= 0 ? beforeHash.slice(qAt + 1) : '';
    const params = (str) => {
      const out = {};
      for (const part of str.split('&')) {
        if (!part) continue;
        const eq = part.indexOf('=');
        const k = decodeURIComponent((eq >= 0 ? part.slice(0, eq) : part).replace(/\+/g, ' '));
        const v = decodeURIComponent((eq >= 0 ? part.slice(eq + 1) : '').replace(/\+/g, ' '));
        if (!(k in out)) out[k] = v;
      }
      return out;
    };
    const qs = params(query);
    const hs = params(hash);
    const pick = (k) => qs[k] || hs[k] || null;
    const err = pick('error_description') || pick('error');
    if (err) return { error: String(err).replace(/\+/g, ' ') };
    if (pick('code')) return { code: pick('code') };
    // A link that carries the email's token hash (?token_hash=…&type=…) is verified with verifyOtp: it
    // needs no code verifier (any device with the app) and no 5-minute PKCE flow state (live user
    // 2026-12-03, __tests__/emailLinkTokenHash.test.js).
    if (pick('token_hash')) return { tokenHash: pick('token_hash'), type: pick('type') || null };
    if (pick('access_token') && pick('refresh_token')) return { tokens: { access_token: pick('access_token'), refresh_token: pick('refresh_token') } };
    return { error: 'no code in link' };
  } catch {
    return { error: 'bad link' };
  }
}

const errText = (e) => String((e && (e.code || '')) + ' ' + ((e && (e.message || e.error_description || e.error)) || e || '')).toLowerCase();

// The link's session can never work again (used / expired refresh token, session or user
// gone): the reset ends and the pending recovery is dropped — never a trap (Gate B re-review).
function isTerminalRecoveryError(e) {
  return /refresh_token_not_found|refresh token not found|already used|invalid refresh token|session_not_found|session not found|user_not_found|user not found|session missing|auth session missing/.test(errText(e));
}

// A link that failed only because the phone was offline can be retried with the same link.
function isTransientLinkError(e) {
  return /network|fetch failed|failed to fetch|timeout|timed out|connection|offline|internet|econn|enotfound|socket/.test(errText(e));
}

// The longest an isolated link verify waits (Gate B, c7cde9db): a network that is up but carries nothing
// never holds a link forever. After it the answer is { error: { message: 'timeout' } }, which
// isTransientLinkError reads as "tap the link again".
const LINK_CEILING_MS = 10 * 1000;
function withLinkCeiling(promise, ms = LINK_CEILING_MS) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ error: { message: 'timeout' } }), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Changes on this phone not yet in the cloud (pending or deleted rows), for the signed-in
// account. getPending(db, table, uid) is syncCore's. No account owning local data → 0. If the
// database or a table cannot be read this THROWS (Gate B 2026-10-03 F6): "could not count" must
// never read as "nothing to lose" — the caller decides (sign-out blocks unless forced).
function unsyncedCount(db, userId, tables, getPending) {
  if (!userId) return 0;
  if (!db) throw new Error('unsyncedCount: no database');
  let n = 0;
  for (const t of tables || []) n += (getPending(db, t, userId) || []).length;
  return n;
}

// Gate B round 2 R3: what the deliberate sign-out must not lose — the pending rows of the local
// data owner AND of the signed-in user (the owner is null when the tables cannot be read, which
// used to count 0). An unreadable table throws (unsyncedCount); no owner known at all is unknown
// and throws too: the caller blocks unless the user forces it.
function pendingForSignOut({ db, localOwnerId, sessionUserId, tables, getPending }) {
  const ids = [...new Set([localOwnerId, sessionUserId].filter(Boolean))];
  if (!ids.length) throw new Error('pendingForSignOut: no owner known');
  return ids.reduce((n, id) => n + unsyncedCount(db, id, tables, getPending), 0);
}

// One key per emailed link (its code or token hash, else the whole URL) — App.js handles each once.
function linkKey(url) {
  const l = parseAuthLink(url);
  if (l.code) return 'code:' + l.code;
  if (l.tokenHash) return 'th:' + l.tokenHash;
  return 'url:' + String(url || '');
}

// Which emailed link opened the app → 'reset' | 'confirm' | 'apple' | null (App.js handleUrl).
//  - dosetrace://reset-password, dosetrace://confirm-email, dosetrace://auth-callback (the app's scheme);
//  - https://dosetrace.io/auth/reset and https://dosetrace.io/auth/confirm (universal link / verified
//    Android app link, panel nº 216): routed exactly like the scheme ones. One confirm page may serve
//    every email type (Supabase's template), so a recovery link there is a reset.
// Any other page of the site, another host or another scheme is not an auth link.
const SITE_HOSTS = ['dosetrace.io'];
function authLinkKind(url) {
  const s = String(url || '');
  if (!s) return null;
  const m = /^https:\/\/([^/?#]+)(\/[^?#]*)?/i.exec(s);
  if (m) {
    if (!SITE_HOSTS.includes(m[1].toLowerCase())) return null;
    const p = (m[2] || '/').toLowerCase();
    const isReset = /^\/auth\/reset\/?$/.test(p);
    const isConfirm = /^\/auth\/confirm\/?$/.test(p);
    if (!isReset && !isConfirm) return null;
    if (isReset) return 'reset';
    const l = parseAuthLink(s);
    return l.tokenHash && l.type === 'recovery' ? 'reset' : 'confirm';
  }
  // The app's scheme (and a development client's): the same order and rule App.js used before.
  if (s.includes('reset-password')) return 'reset';
  if (s.includes('auth-callback')) return 'apple';
  if (s.includes('confirm-email')) return 'confirm';
  return null;
}

module.exports = { LINK_CEILING_MS, withLinkCeiling, pendingForSignOut, isTerminalRecoveryError, isTransientLinkError, unsyncedCount, linkKey, RECOVERY_TTL_MS, buildPending, pendingRecoveryUsable, recoveryDecision, parseAuthLink, authLinkKind };
