// The referral code with the app's own pieces plugged in (lib/referralCode.js holds the rules and is
// tested with mocks): AsyncStorage, lib/purchases setCreatorAttributes (RevenueCat), the signed-in
// user's Supabase access token, and the global fetch (read at call time, so lib/bgSafeFetch's
// install is used). Every function here never throws.
//
// flushPendingAttribution({ getAccessToken?, fetch? }) is for App.js: call it after sign-in (once
// RevenueCat is configured with the user, i.e. after initPurchases) and on every app open. It sends
// a referral code still pending to RevenueCat and to the server; resolves 'none' | 'recorded' |
// 'already' | 'refused' | 'pending'.
//
// checkPlayReferrerOnce() (Android, App.js on open and before the sign-in record) and
// applyPastedReferralCode / shouldOfferPaste (iPhone Paste button): lib/referralLink.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { setCreatorAttributes } from './purchases';
import { supabase } from './supabase';
import * as R from './referralCode';
import * as L from './referralLink';

const netFetch = (url, opts) => globalThis.fetch(url, opts);

export async function sessionAccessToken() {
  try {
    const { data } = await supabase.auth.getSession();
    return (data && data.session && data.session.access_token) || null;
  } catch {
    return null;
  }
}

export function flushPendingAttribution({ getAccessToken = sessionAccessToken, fetch = netFetch, timeoutMs } = {}) {
  return R.flushPendingAttribution({ storage: AsyncStorage, setAttributes: setCreatorAttributes, getAccessToken, fetch, timeoutMs }).catch(() => 'pending');
}

// source: 'typed' (the field, default) | 'link' | 'play_referrer' (the three the server takes).
export function applyReferralCode(raw, { source } = {}) {
  return R.applyReferralCode(raw, { storage: AsyncStorage, setAttributes: setCreatorAttributes, fetch: netFetch, source }).catch(() => ({ ok: false, reason: 'offline' }));
}

export function removeReferralCode() {
  return R.removeReferralCode({ storage: AsyncStorage, setAttributes: setCreatorAttributes }).catch(() => false);
}

export function loadReferralCode() {
  return R.loadReferralCode(AsyncStorage).catch(() => null);
}

export function syncReferralAttributes() {
  return R.syncReferralAttributes({ storage: AsyncStorage, setAttributes: setCreatorAttributes }).catch(() => false);
}

// Android: the Play Install Referrer, once per install (lib/referralLink checkPlayReferrerOnce, AP7).
// One run at a time: the app open and the sign-in can ask together; the second joins the first.
let referrerRun = null;
export function checkPlayReferrerOnce() {
  if (!referrerRun) {
    referrerRun = L.checkPlayReferrerOnce({
      platform: Platform.OS,
      storage: AsyncStorage,
      getInstallReferrer: () => Application.getInstallReferrerAsync(),
      apply: (code, o) => applyReferralCode(code, o),
      loadCode: loadReferralCode,
      flush: () => flushPendingAttribution(),
    }).catch(() => 'retry').finally(() => { referrerRun = null; });
  }
  return referrerRun;
}

// iPhone: the system Paste button (expo-clipboard ClipboardPasteButton, UIPasteControl) hands over
// what she copied on the download page ("DTCODE:<CODE>"); the app never reads the clipboard itself.
export function applyPastedReferralCode(payload) {
  return L.applyPastedCode(payload, { apply: (code, o) => applyReferralCode(code, o), flush: () => flushPendingAttribution() })
    .catch(() => ({ ok: false, reason: 'offline' }));
}

// Whether to show the Paste button. Clipboard.hasStringAsync is UIPasteboard.hasStrings, which does not
// show the iOS paste prompt (only reading the content does).
export async function shouldOfferPaste({ hasCode } = {}) {
  if (Platform.OS !== 'ios' || !Clipboard.isPasteButtonAvailable) return false;
  let hasString = false;
  try { hasString = await Clipboard.hasStringAsync(); } catch { hasString = false; }
  return L.shouldOfferPaste({ platform: Platform.OS, pasteButtonAvailable: Clipboard.isPasteButtonAvailable, hasString, hasCode });
}
