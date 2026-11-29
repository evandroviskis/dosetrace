// Expo's default Metro config, plus one flag (Expo SDK 54 -> 58 upgrade, 2026-11-28).
//
// Since SDK 56 Expo swaps the global fetch for expo/fetch unless EXPO_PUBLIC_USE_RN_FETCH is set when
// the bundle is built. DoseTrace keeps React Native's fetch: sign-in, the session refresh, the sync and
// the Android background refresh (lib/bgSafeFetch) were built and device-tested on it. Set here, the
// flag reaches every bundle: EAS builds, EAS updates (expo export) and the dev server.
// Guarded by __tests__/rnFetchKept.test.js.
process.env.EXPO_PUBLIC_USE_RN_FETCH = '1';

const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
