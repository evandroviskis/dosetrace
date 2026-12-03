import { createClient } from '@supabase/supabase-js';
import { signInName, validBirthYear, validBirthMonth } from './profileName';
import { metadataWrite } from './profileWrite';

// Profile synced (docs/specs/profile-synced.md): the profile lives in the synced table account_profile
// (lib/profile, lib/profileStore). Required lazily: this module loads on every Android headless start,
// and lib/profile opens the local database. Any failure gives the user exactly as auth-js has it.
function withProfileView(user) {
  if (!user) return user;
  try { return require('./profile').withProfile(user); } catch { return user; }
}
// Gate B 2026-11-24 (PS-24): the sign-in name fill asks "is the name empty?" on this view, so an Edit profile
// name kept on this phone (not in user_metadata yet) is never replaced by the Apple / Google name.
function profileMetaOf(user) {
  const u = user ? withProfileView(user) : null;
  return (u && u.user_metadata) || {};
}
// Gate B F2: with the user App.js last saw (knownUser_, below; null after SIGNED_OUT), so an answer that
// lands after the intended sign-out never writes the profile back to the phone.
function noteProfileWriteLazy(user, data) {
  require('./profile').noteProfileWrite(user, data, knownUser_ ? knownUser_.id : null);
}

// Gate B review B1: the onboarding stash and whether it is this person's (read lazily: a static import pulls
// the onboarding store into every importer of this client, headless tasks included).
async function onboardingNameStash() {
  try {
    const o = require('./onboardingStore');
    return { stash: await o.loadOnboarding(), stashFresh: o.isStashFresh() };
  } catch { return { stash: null, stashFresh: false }; }
}
import { Platform, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { SecureStoreAdapter } from './secureStore';
import { createAuthFetch, recoveryCall, netInfoOffline, probeAccount } from './authFetch';
import { setSessionSignedIn } from './signInWork';
import { withDeviceHeaders } from './deviceFetch';
import { deviceHeaders } from './deviceId';
import { rememberLinkEmail } from './authDraft';

WebBrowser.maybeCompleteAuthSession();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// A-137 + A-140 (lib/authFetch, __tests__/clockSkewSession): every request of this client goes
// through one fetch that measures token expiry on the device's own clock, caps refreshes (3 per
// 60 s, none for 60 s after a 429), keeps the stored session when a refresh fails on the network,
// a 429 or a 5xx (offline cold start: no sign-in screen), and asks for one foreground refresh when
// the database says "JWT expired" or the network comes back. A revoked token still signs out.
const authFetch = createAuthFetch({
  // A-119: every data / function request carries this phone's device id and app version (lib/deviceFetch).
  fetch: withDeviceHeaders((...a) => fetch(...a), deviceHeaders, supabaseUrl),
  readStoredSession: () => SecureStoreAdapter.getItem(supabase.auth.storageKey),
  // Gate B 1: online, a failed refresh goes back to auth-js's quick retries (a lost answer after
  // the token rotated); offline, the stored session at once (A-140). Reachability not measured
  // yet counts as online (netInfoOffline); NetInfo.fetch failing counts as offline (authFetch).
  isOffline: async () => netInfoOffline(await NetInfo.fetch()),
});

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: authFetch.fetch },
  auth: {
    // Session tokens live in the device Keychain/Keystore (encrypted at rest),
    // chunked to dodge SecureStore's ~2KB limit, with a one-time migration from
    // the old AsyncStorage location so existing installs are NOT logged out.
    storage: SecureStoreAdapter,
    // Never refresh on its own (council 3, 2026-10-07): Android starts the app HEADLESS for the
    // background reminder refresh, the daily wake-up and Mark-as-taken, and auth-js would refresh an
    // expired token at creation — a refresh cut off mid-rotation removes the session (surprise
    // sign-out). App.js runs startAutoRefresh() while the app is in the foreground and stops it in the
    // background; getSession() still refreshes when code asks for it — the background reminder refresh
    // reads the stored session instead (readStoredUser); a notification button handled headless may
    // still refresh through getSession (smaller risk than before) (__tests__/headlessAuthRefresh).
    autoRefreshToken: false,
    persistSession: true,
    detectSessionInUrl: false,
    // PKCE returns an authorization code we exchange for a full session
    // (access + refresh token), so auto-refresh actually works after ~1h.
    flowType: 'pkce',
  },
});

// DV-184 / INV-06 (review 2026-10-26, __tests__/a169NoHeadlessRefresh.test.js): createClient itself
// registers supabase-js's own auth listener (it moves the realtime token on TOKEN_REFRESHED /
// SIGNED_IN / SIGNED_OUT), and auth-js answers every registration with INITIAL_SESSION through
// __loadSession — which REFRESHES an expired stored token even with autoRefreshToken off. This
// module loads on every Android headless start (index.js → lib/backgroundTasks,
// lib/notificationActions), so that one emission rotated the refresh token headless. That listener
// ignores INITIAL_SESSION, so its emission is skipped: only App.js's listener (the open app) gets
// one. Its later events are untouched. auth-js is pinned (2.101.1); the test runs the real library.
// The internals are checked first (second review 2026-10-26): an auth-js that renamed them leaves the
// client as it is and headlessInitialSkip false, which the test asserts — CI fails, launches never crash.
export const headlessInitialSkip = (() => {
  const auth = supabase.auth;
  if (typeof auth._emitInitialSession !== 'function' || !(auth.stateChangeEmitters instanceof Map)) return false;
  const ownIds = new Set(auth.stateChangeEmitters.keys());
  const emitInitialSession = auth._emitInitialSession.bind(auth);
  auth._emitInitialSession = (id) => (ownIds.has(id) ? Promise.resolve() : emitInitialSession(id));
  return true;
})();

// A-119 OD-7: the database cannot refuse a profile / user_metadata write from a phone that is no
// longer the account's, so the phone checks first (lib/deviceRuntime registers the check: the stored
// verdict, the screen-4 question, a fresh device status). A refused write answers like the server's
// refusal (code DT001) and changes nothing; a password change is never held back.
let metadataGuard = null;
export function setMetadataGuard(fn) { metadataGuard = typeof fn === 'function' ? fn : null; }
const rawUpdateUser = supabase.auth.updateUser.bind(supabase.auth);
// lib/profileWrite metadataWrite (tested there): the A-119 guard; then user_metadata; then, only for a write
// the auth server accepted, the table (PS-6: mirror first, so 1.3.0 / 1.3.1 and the server functions keep
// reading every value in user_metadata) and the clear of an older Edit profile edit kept on this phone for
// the same keys (Gate B 2026-11-24, PS-24: every writer, not only Edit profile).
supabase.auth.updateUser = (attributes, options) => metadataWrite(attributes, options, {
  guard: metadataGuard,
  raw: rawUpdateUser,
  note: noteProfileWriteLazy,
  keptBefore: (keys) => require('./profile').keptEditsBefore(keys),
  clearAccepted: (user, keys, before) => require('./profile').clearAcceptedEdits(user, keys, before),
});

// Recovery runs deferred (never in the auth lock or onAuthStateChange), only in the foreground and
// never during the background reminder refresh (council 3: no headless refresh). An expired local
// session is refreshed by getSession() (one request); a locally valid one the server refused, by
// refreshSession(); nothing stored → nothing.
authFetch.setRecovery({
  canRecover: () => AppState.currentState === 'active' && !storedSessionOnly(),
  recover: async () => {
    const how = recoveryCall(await SecureStoreAdapter.getItem(supabase.auth.storageKey), Date.now());
    if (how === 'get') return supabase.auth.getSession();
    if (how === 'refresh') return supabase.auth.refreshSession();
    return null;
  },
});
// lib/sync: the network is back (one refresh if the session in use is the stored stand-in) and
// "after a recovered session, sync" (the pushes that failed with JWT expired go again).
export function sessionNetworkBack() { return authFetch.networkBack(); }
export function onSessionRecovered(fn) { return authFetch.onRecovered(fn); }

// DV-009 (DL-85): the auth server's "this account / session no longer exists" (lib/authFetch).
// takeAccountGone: in-memory, safe inline in onAuthStateChange. probeAccountGone: deferred only — one
// GET /auth/v1/user with its own timeout, outside auth-js's lock; a network failure is kind null.
export function takeAccountGone() { return authFetch.takeGone(); }
export async function probeAccountGone() {
  let s = null;
  try { const { data } = await supabase.auth.getSession(); s = data && data.session; } catch { s = null; }
  if (!s || !s.access_token || !s.user) return { kind: null, userId: null };
  const r = await probeAccount({ fetch: (...a) => fetch(...a), url: supabaseUrl, anonKey: supabaseAnonKey, token: s.access_token });
  return { kind: r === 'deleted' || r === 'revoked' ? r : null, userId: s.user.id };
}

// A-169: the session user as the app last saw it, in memory, so a screen's FIRST frame can show it
// (Settings' profile card) before getSession() answers. App.js writes it from its own synchronous
// onAuthStateChange (every event, SIGNED_OUT → null, so another account never shows) and after the
// cold-start read. Never an auth listener here: this module loads on every Android headless start
// (index.js → lib/backgroundTasks, lib/notificationActions), and every auth-js registration emits
// INITIAL_SESSION through __loadSession, which refreshes an expired token even with
// autoRefreshToken off — a headless token rotation (DV-184 / INV-06,
// __tests__/a169NoHeadlessRefresh.test.js). A plain variable write: safe inline in the callback.
let knownUser_ = null;
export function noteSessionUser(u) { knownUser_ = u || null; }
export function peekCachedUser() { return withProfileView(knownUser_); }
// Offline profile edit (lib/profile): the account an edit may be kept for and sent as (null after SIGNED_OUT).
export function sessionUserId() { return knownUser_ ? knownUser_.id : null; }

/**
 * Get the current user from the locally cached session.
 * Unlike supabase.auth.getUser(), this does NOT make a network call,
 * so it works offline. Returns null if not signed in.
 */
export async function getCachedUser() {
  if (storedSessionOnly()) return withProfileView(await readStoredUser()); // A-107: the background refresh
  const { data: { session } } = await supabase.auth.getSession();
  // Profile synced (PS-4): the account_profile table merged with user_metadata (mirror period:
  // user_metadata wins, the table fills keys it lacks — lib/profileStore MIRROR_PERIOD).
  return withProfileView(session?.user || null);
}

// A-107 (journey review AC1/AC9): the daily background refresh reads the user AS STORED on this
// phone. getSession() would try to refresh the expired access token over the network — at 03:00
// often offline (session null → reminders dropped) or, if killed mid-rotation, a sign-out.
let storedOnly_ = false;
export function setStoredSessionOnly(v) { storedOnly_ = !!v; }
export function storedSessionOnly() { return storedOnly_; }
export async function readStoredUser() {
  try {
    const raw = await SecureStoreAdapter.getItem(supabase.auth.storageKey);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return (s && (s.user || (s.currentSession && s.currentSession.user))) || null;
  } catch { return null; }
}

/**
 * Where the password-reset email should send the user BACK TO. Without an
 * explicit redirectTo, Supabase falls back to the project's Site URL
 * (dosetrace.io) — a marketing page with no reset form, so the user dead-ends.
 * This deep-links into the app instead.
 *
 * NOTE: this exact URL must be allow-listed in the Supabase dashboard under
 * Authentication → URL Configuration → Redirect URLs, or Supabase ignores it
 * and silently falls back to the Site URL again.
 */
export function passwordResetRedirectUrl() {
  return AuthSession.makeRedirectUri({ scheme: 'dosetrace', path: 'reset-password' });
}

/**
 * Where the signup confirmation email should send the user back to. Same
 * problem as the reset link: without this, Supabase falls back to the Site URL
 * and the user lands on dosetrace.io with no "confirmed" feedback.
 * Must also be allow-listed in Supabase → Redirect URLs.
 */
export function emailConfirmRedirectUrl() {
  return AuthSession.makeRedirectUri({ scheme: 'dosetrace', path: 'confirm-email' });
}

// The address of the request is kept in memory (lib/authDraft) once the server took it, so a link
// that expired offers "Enviar novo link" to it (Panel 219).
export async function sendPasswordReset(email) {
  const res = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: passwordResetRedirectUrl(),
  });
  if (!res.error) rememberLinkEmail('reset', email);
  return res;
}

// The signup confirmation email again ("Reenviar link"; "Enviar novo link" on an expired confirm link).
export async function sendSignupConfirmation(email) {
  const res = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: emailConfirmRedirectUrl() } });
  if (!res.error) rememberLinkEmail('confirm', email);
  return res;
}

/**
 * Finish an auth action opened from an emailed link (password reset OR signup
 * confirmation). The client is PKCE, so the URL carries a `code` that must be
 * exchanged for a session. Returns { ok } or { error }.
 */
export async function exchangeAuthCodeFromUrl(url) {
  try {
    const parsed = new URL(url);
    const qs = new URLSearchParams((parsed.search || '').replace(/^\?/, ''));
    const hs = new URLSearchParams((parsed.hash || '').replace(/^#/, ''));
    const pick = (k) => qs.get(k) || hs.get(k);

    // Supabase surfaces a dead link (expired / already used) this way. Report it
    // rather than looking like nothing happened.
    const errDesc = pick('error_description') || pick('error');
    if (errDesc) return { error: { message: String(errDesc).replace(/\+/g, ' ') } };

    // Shape 1 — PKCE: an authorization code we exchange for a session.
    const code = pick('code');
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return { error };
      return { ok: true };
    }

    // Shape 3 — the email's token hash (?token_hash=…&type=…): verifyOtp needs no code verifier, so
    // the link works on a device other than the one that signed up, and has no 5-minute PKCE flow state
    // (live user 2026-12-03, __tests__/emailLinkTokenHash.test.js).
    const tokenHash = pick('token_hash');
    if (tokenHash) {
      const t = pick('type');
      const type = ['signup', 'email', 'invite', 'magiclink', 'email_change'].includes(t) ? t : 'email';
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (error) return { error };
      return { ok: true };
    }

    // Shape 2 — some Supabase email links hand back tokens directly in the
    // fragment instead of a code. Accept that too, otherwise the app opens and
    // silently does nothing (indistinguishable from the original bug).
    const access_token = pick('access_token');
    const refresh_token = pick('refresh_token');
    if (access_token && refresh_token) {
      // A-154: through the helper, so a phone ahead (TOKEN_REFRESHED, no SIGNED_IN) still runs the
      // app's sign-in work (lib/signInWork, A-144).
      const { error } = await setSessionSignedIn(supabase.auth, { access_token, refresh_token });
      if (error) return { error };
      return { ok: true };
    }

    return { error: { message: 'This link is missing its sign-in code.' } };
  } catch (e) {
    return { error: { message: e?.message || 'This link could not be read.' } };
  }
}

/**
 * Sign in with Google — NATIVE flow (no browser, no redirect, no PKCE).
 *
 * The Google account picker returns an ID token which Supabase verifies via
 * signInWithIdToken. This is the same native pattern as Apple sign-in and
 * deliberately avoids the browser-redirect flow, which was unreliable on both
 * platforms (Android: redirect never returned → "cancelled"; iOS: PKCE
 * exchange failed → "invalid flow state").
 *
 * Requires: the Google OAuth client IDs (web/iOS/Android) configured in Google
 * Cloud and added to Supabase → Auth → Providers → Google; the OAuth consent
 * screen published (or the tester added as a test user); and on Android the app
 * installed from Google Play so the Play App Signing SHA-1 matches.
 */
export async function signInWithGoogle() {
  try {
    const { GoogleSignin, statusCodes } = require('@react-native-google-signin/google-signin');
    GoogleSignin.configure({
      // Web client ID is REQUIRED — it's the audience of the idToken Supabase verifies.
      webClientId: '488196840448-uon53ecberft8mn6lckn3rj094ta7nvs.apps.googleusercontent.com',
      iosClientId: '488196840448-giqjcpns2k4ccal6lhdhqq0356niqb2t.apps.googleusercontent.com',
    });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

    // Force the Google account chooser every time. Without this the native SDK
    // silently returns the previously-used account (no picker), so a user who
    // signed out — or deleted their account — gets re-authenticated into the
    // same Google identity with no choice.
    try { await GoogleSignin.signOut(); } catch { /* nothing cached to clear */ }

    const result = await GoogleSignin.signIn();
    // v13+ returns { type, data: { idToken, ... } }; older returns the user directly.
    // Mirror signInWithApple: a user backing out is a cancel, not an error.
    if (result?.type === 'cancelled') {
      return { canceled: true };
    }
    const idToken = result?.data?.idToken ?? result?.idToken;
    if (!idToken) {
      return { error: { message: 'Google did not return an ID token.' } };
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
    });
    // DV-084 (DL-57): the Google profile name fills an empty display_name (never over one). Best-effort.
    if (!error && data && data.user) {
      const m = data.user.user_metadata || {};
      // Gate B review B1: the name typed in onboarding (fresh stash) wins over the Google profile name.
      const ob = await onboardingNameStash();
      const gName = signInName({ meta: profileMetaOf(data && data.user), providerName: m.full_name || m.name, stash: ob.stash, stashFresh: ob.stashFresh });
      if (gName) await supabase.auth.updateUser({ data: { display_name: gName } }).catch(() => {});
    }
    return { data, error };
  } catch (e) {
    try {
      const { statusCodes } = require('@react-native-google-signin/google-signin');
      // Older SDKs throw on cancel. IN_PROGRESS (a double-tap) is NOT a cancel —
      // let it fall through to a real error so the condition is visible.
      if (e?.code === statusCodes.SIGN_IN_CANCELLED) {
        return { canceled: true };
      }
    } catch { /* status codes unavailable */ }
    return { error: { message: e?.message || String(e) } };
  }
}

/**
 * The full required profile. Every field is mandatory — each one is data the
 * founder uses (BMR math + demographics/segmentation for a future product):
 *   name, age (birth month+year — NOT the day), sex (male/female), country,
 *   primary goal, activity level, what-you-track (tracking_types), has-provider.
 *
 * `missingProfileFields(user)` returns the ordered list of field keys still
 * missing, so the onboarding flow can route a returning user to ONLY the screens
 * they still need (a new user sees the whole flow). `isProfileComplete` is just
 * "nothing missing". Field keys are stable and shared with OnboardingFlowScreen.
 */
export const REQUIRED_PROFILE_FIELDS = ['name', 'age', 'sex', 'country', 'goal', 'activity', 'tracking', 'provider'];

function fieldPresent(m, key) {
  switch (key) {
    case 'name': return !!(m.display_name && String(m.display_name).trim());
    case 'age': return validBirthYear(m.birth_year) && validBirthMonth(m.birth_month); // DV-162: a real month + year
    case 'sex': return m.gender === 'male' || m.gender === 'female';
    case 'country': return !!(m.country && String(m.country).trim());
    case 'goal': return !!m.primary_goal;
    case 'activity': return !!m.activity_level;
    case 'tracking': return Array.isArray(m.tracking_types) && m.tracking_types.length > 0;
    case 'provider': return m.has_provider != null && String(m.has_provider).trim() !== '';
    default: return true;
  }
}

export function missingProfileFields(user) {
  const m = (user && user.user_metadata) || {};
  return REQUIRED_PROFILE_FIELDS.filter((k) => !fieldPresent(m, k));
}

// Grandfather switch. Accounts created BEFORE this date are treated as complete
// (never walled); everyone from this date on is routed through the missing-field
// completion flow. Founder decision (2026-09-09): gate EVERYONE with an incomplete
// profile — so this is set before any account existed (DoseTrace launched 2026),
// leaving nobody grandfathered. Rollback lever: bump this back to a far-future
// date to instantly disable the gate for existing users without other changes.
const PROFILE_GATE_SINCE = Date.parse('2020-01-01T00:00:00Z');

export function isProfileComplete(user) {
  const created = user && user.created_at ? Date.parse(user.created_at) : NaN;
  if (isFinite(created) && created < PROFILE_GATE_SINCE) return true; // grandfathered
  return missingProfileFields(user).length === 0;
}

/**
 * Clear the native Google Sign-In session so the account chooser shows on the
 * next sign-in. Call on app sign-out and after account deletion — the Supabase
 * session and the native Google session are separate, and leaving the Google
 * one behind is what caused silent re-login (no picker) and a deleted account
 * appearing to "log back in right away".
 *
 * `revoke: true` also revokes the OAuth grant (forces the consent screen again)
 * — use it on deletion so the Google account is fully detached from the app.
 * Safe to call when the native module is absent (Expo Go / web) or when there
 * is no Google session to clear.
 */
export async function signOutGoogleNative({ revoke = false } = {}) {
  try {
    const { GoogleSignin } = require('@react-native-google-signin/google-signin');
    try {
      GoogleSignin.configure({
        webClientId: '488196840448-uon53ecberft8mn6lckn3rj094ta7nvs.apps.googleusercontent.com',
        iosClientId: '488196840448-giqjcpns2k4ccal6lhdhqq0356niqb2t.apps.googleusercontent.com',
      });
    } catch { /* already configured */ }
    try { await GoogleSignin.signOut(); } catch { /* not signed in with Google */ }
    if (revoke) {
      try { await GoogleSignin.revokeAccess(); } catch { /* no grant / offline */ }
    }
  } catch { /* native Google module unavailable (Expo Go / web) — nothing to clear */ }
}

/**
 * Sign in with Apple (iOS only).
 *
 * Apple Guideline 4.8 requires this wherever a third-party login (our Google
 * sign-in) is offered. Unlike Google this is a NATIVE flow — no browser, no
 * redirect URL — so it needs nothing in Supabase's Redirect URLs list. It does
 * require the Apple provider to be configured in Supabase (Authentication →
 * Providers → Apple) with the Service ID / Team ID / Key ID / private key.
 *
 * Apple only returns name/email on the FIRST authorization for an Apple ID, so
 * we stash the full name in user metadata when we get it.
 */
// Fire-and-forget: send the Apple authorization code to the apple-link edge
// function so it can store a refresh_token for later revoke-on-delete. Never
// awaited by the sign-in path; swallows every error (offline, secrets not yet
// configured, etc.) — a failure here is invisible to the user and retried on the
// next Apple sign-in.
function linkAppleToken(authorizationCode, accessToken) {
  try {
    fetch(`${supabaseUrl}/functions/v1/apple-link`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ authorizationCode }),
    }).catch(() => {});
  } catch { /* never let this affect sign-in */ }
}

// Android has no native Sign in with Apple: Supabase's web OAuth flow (lib/appleWeb.js), shown
// only when the server side is configured for it. Required lazily (appleWeb imports this file).
function signInWithAppleWeb() {
  return require('./appleWeb').signInWithAppleWeb();
}

export async function signInWithApple() {
  if (Platform.OS === 'android') return signInWithAppleWeb();
  if (Platform.OS !== 'ios') {
    return { error: { message: 'Sign in with Apple is only available on iOS.' } };
  }
  try {
    const AppleAuthentication = require('expo-apple-authentication');

    const available = await AppleAuthentication.isAvailableAsync();
    if (!available) {
      return { error: { message: 'Sign in with Apple is not available on this device.' } };
    }

    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      return { error: { message: 'Apple did not return an identity token.' } };
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
    });
    if (error) return { error };

    // Apple sends the name only once, on first authorization — persist it now
    // or it is gone forever. Never overwrite an existing name with null.
    const given = credential.fullName?.givenName;
    const family = credential.fullName?.familyName;
    const full = [given, family].filter(Boolean).join(' ').trim();
    // DV-084 (DL-57): only into an empty display_name — never over a name already there.
    // Gate B review B1: the name typed in onboarding (fresh stash) wins over Apple's.
    const ob = await onboardingNameStash();
    const fill = signInName({ meta: profileMetaOf(data && data.user), providerName: full, stash: ob.stash, stashFresh: ob.stashFresh });
    if (fill) {
      await supabase.auth.updateUser({ data: { display_name: fill } }).catch(() => {});
    }

    // Hand the one-time authorization code to the backend so it can store a
    // refresh_token and later REVOKE the Apple credential on account deletion
    // (Apple Guideline 5.1.1(v) / TN3194). Best-effort and fire-and-forget: this
    // is a NON-BLOCKING call and its failure must never affect sign-in. This also
    // backfills the token for pre-existing Apple accounts on their next sign-in.
    if (credential.authorizationCode && data?.session?.access_token) {
      linkAppleToken(credential.authorizationCode, data.session.access_token);
    }

    return { data };
  } catch (e) {
    // The user tapping Cancel surfaces as ERR_REQUEST_CANCELED — not an error
    // worth showing them.
    if (e?.code === 'ERR_REQUEST_CANCELED' || e?.code === 'ERR_CANCELED') {
      return { canceled: true };
    }
    return { error: { message: e?.message || 'Sign in with Apple failed.' } };
  }
}