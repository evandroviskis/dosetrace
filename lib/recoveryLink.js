// The password-reset link, opened WITHOUT touching the account the app is signed in to
// (docs/specs/premium-and-auth.md PA-75, PA-76; rules in lib/recoveryFlow.js).
//
// The link carries a PKCE code. It is exchanged in an isolated auth client (its own memory
// storage, seeded with the code verifier this phone saved when it asked for the link), so the
// main client's session is untouched. The link's session is kept as a pending recovery in the
// Keychain for up to an hour: killing the app on Reset password brings the screen back. Only
// when the new password is saved does the main client take the link's session (one step —
// nothing half-written).
import { createClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { SecureStoreAdapter } from './secureStore';
import { createAuthFetch } from './authFetch';
import { signOutIntended } from './accountActions';
import { setSessionSignedIn } from './signInWork';
import { beginExplicitSignIn, endExplicitSignIn } from './explicitSignIn';
import { buildPending, pendingRecoveryUsable, parseAuthLink, isTerminalRecoveryError, withLinkCeiling } from './recoveryFlow';

const PENDING_KEY = 'dosetrace_pending_recovery';
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function memoryStorage(seed) {
  const m = new Map(Object.entries(seed || {}).filter(([, v]) => v != null));
  return {
    getItem: async (k) => (m.has(k) ? m.get(k) : null),
    setItem: async (k, v) => { m.set(k, v); },
    removeItem: async (k) => { m.delete(k); },
  };
}

function isolatedClient(seed) {
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { fetch: createAuthFetch().fetch }, // same expiry rule as the main client (A-137)
    auth: {
      storage: memoryStorage(seed),
      storageKey: supabase.auth.storageKey,
      persistSession: true, // into the memory storage above, never the Keychain
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

// → { pending } or { error }. The main session is not touched.
export async function openRecoveryLink(url) {
  const link = parseAuthLink(url);
  if (link.error) return { error: { message: link.error } };
  try {
    const verifierKey = `${supabase.auth.storageKey}-code-verifier`;
    let data;
    if (link.code) {
      const verifier = await SecureStoreAdapter.getItem(verifierKey);
      const temp = isolatedClient({ [verifierKey]: verifier });
      const res = await temp.auth.exchangeCodeForSession(link.code);
      if (res.error) return { error: res.error };
      data = res.data;
      SecureStoreAdapter.removeItem(verifierKey).catch(() => {}); // used once, like the main client does
    } else if (link.tokenHash) {
      // No code verifier and no 5-minute flow state: works on any device, for the email's whole life.
      const temp = isolatedClient({});
      const res = await temp.auth.verifyOtp({ token_hash: link.tokenHash, type: 'recovery' });
      if (res.error) return { error: res.error };
      data = res.data;
    } else {
      const temp = isolatedClient({});
      const res = await temp.auth.setSession(link.tokens);
      if (res.error) return { error: res.error };
      data = res.data;
    }
    const pending = buildPending({ session: data && data.session, user: data && data.user }, Date.now());
    if (!pending) return { error: { message: 'no session in link' } };
    await writePending(pending);
    return { pending };
  } catch (e) {
    return { error: { message: (e && e.message) || 'link failed' } };
  }
}

// A confirm link opened while an account is signed in (council 1.3.2, 2026-12-03). A token hash
// confirms nothing until it is verified, so it is verified here, in an isolated client: the address
// gets confirmed and the account the app is signed in to is untouched (the app never switches
// accounts on a confirm link). A PKCE link was already confirmed by the server: nothing to do.
// The verify waits at most LINK_CEILING_MS (Gate B): then { error: { message: 'timeout' } }, transient,
// so the link can be tapped again.
// → { ok: true } | { ok: true, skipped: true } | { error }
export async function confirmLinkIsolated(url) {
  const link = parseAuthLink(url);
  if (link.error) return { error: { message: link.error } };
  if (!link.tokenHash) return { ok: true, skipped: true };
  try {
    const type = ['signup', 'email', 'invite', 'magiclink', 'email_change'].includes(link.type) ? link.type : 'email';
    const temp = isolatedClient({});
    const res = await withLinkCeiling(temp.auth.verifyOtp({ token_hash: link.tokenHash, type }));
    if (res.error) return { error: res.error };
    // The verify made a throwaway session: revoked on the temp client only, best effort, not awaited
    // (Gate B). The main client is never touched.
    try { Promise.resolve(temp.auth.signOut({ scope: 'local' })).catch(() => {}); } catch { /* best effort */ }
    return { ok: true };
  } catch (e) {
    return { error: { message: (e && e.message) || 'link failed' } };
  }
}

async function writePending(p) {
  try { await SecureStoreAdapter.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* best effort */ }
}
// Continue on the other-account question keeps the link pending (the sheet's close drops it).
export async function savePendingRecovery(p) { if (p) await writePending(p); }

export async function loadPendingRecovery() {
  try {
    const raw = await SecureStoreAdapter.getItem(PENDING_KEY);
    const p = raw ? JSON.parse(raw) : null;
    if (pendingRecoveryUsable(p, Date.now())) return p;
    if (raw) SecureStoreAdapter.removeItem(PENDING_KEY).catch(() => {});
    return null;
  } catch {
    return null;
  }
}

export async function discardPendingRecovery() {
  try { await SecureStoreAdapter.removeItem(PENDING_KEY); } catch { /* best effort */ }
}

// Save the new password for the link's account, then — only then — sign the app in with
// that session. → { ok: true, signedIn } | { error, terminal }. On error nothing changed
// anywhere; a terminal error (the link's session is gone) drops the pending recovery.
export async function saveRecoveryPassword(pending, password) {
  const fail = async (error) => {
    const terminal = isTerminalRecoveryError(error);
    if (terminal) await discardPendingRecovery();
    return { error, terminal };
  };
  try {
    const temp = isolatedClient({});
    const set = await temp.auth.setSession({ access_token: pending.access_token, refresh_token: pending.refresh_token });
    if (set.error) return fail(set.error);
    // setSession may have refreshed (rotating the refresh token): keep the live tokens, so a
    // retry after a refused password still works (Gate B re-review).
    const cur = (await temp.auth.getSession()).data?.session;
    if (cur && cur.refresh_token && cur.refresh_token !== pending.refresh_token) {
      Object.assign(pending, { access_token: cur.access_token, refresh_token: cur.refresh_token });
      await writePending(pending);
    }
    const upd = await temp.auth.updateUser({ password });
    if (upd.error) return fail(upd.error);
    const { data } = await temp.auth.getSession();
    const s = data && data.session;
    if (!s) return { error: { message: 'session missing' } };
    if (!(await mainHasSession())) beginExplicitSignIn(); // A-119 DL-102 (a re-auth never takes over)
    await discardPendingRecovery();
    // The password is changed; now the app takes the link's session (SIGNED_IN, deferred
    // work in App.js). If this last step failed the user simply signs in with the new password.
    // A-144: through the helper, so a phone ahead (TOKEN_REFRESHED, no SIGNED_IN) still runs it.
    let main;
    try {
      main = await setSessionSignedIn(supabase.auth, { access_token: s.access_token, refresh_token: s.refresh_token });
    } finally {
      endExplicitSignIn();
    }
    if (main.error) return { ok: true, signedIn: false };
    return { ok: true, signedIn: true };
  } catch (e) {
    return fail({ message: (e && e.message) || 'save failed' });
  }
}

// Is the main client signed in? (A read error counts as signed in: never a takeover on a maybe.)
async function mainHasSession() {
  try { const { data, error } = await supabase.auth.getSession(); return !!(data && data.session) || !!error; } catch { return true; }
}

// "Continue" on the other-account question: the deliberate sign-out the Settings button
// does (push what is not backed up, mark it intended so the wipe is right, clear Google),
// so the reset can then sign the link's account in. If anything is still not in the cloud
// after the push, nothing is signed out yet: { blocked: true } and App shows the one sign-out
// sheet (A-119 OD-9) — "Sign out anyway" calls this again with force.
export async function signOutCurrentForRecovery(opts) {
  return signOutIntended(opts);
}
