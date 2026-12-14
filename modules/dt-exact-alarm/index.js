// A-106: whether Android lets DoseTrace schedule EXACT alarms ("Alarms & reminders").
// Returns true / false on Android, null where it cannot be read (iPhone, Expo Go, module missing).
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const Native = Platform.OS === 'android' ? requireOptionalNativeModule('DtExactAlarm') : null;

// A-110: exempt from "Pause app activity if unused"; null where it cannot be read.
export function isExemptFromHibernation() {
  if (!Native || !Native.isExemptFromHibernation) return null;
  try { return !!Native.isExemptFromHibernation(); } catch { return null; }
}

export function canScheduleExactAlarms() {
  if (!Native) return null;
  try { return !!Native.canScheduleExactAlarms(); } catch { return null; }
}

// A-197 fix 2: start the reminder refresh in the background (Android).
export function scheduleHeadlessRefresh(minutes) {
  if (!Native || !Native.scheduleRefresh) return false;
  try { return !!Native.scheduleRefresh(minutes); } catch { return false; }
}

// The headless refresh task ended: tells our worker (React Native's own finish call does not reach it).
export function headlessRefreshDone() {
  if (!Native || !Native.headlessRefreshDone) return;
  try { Native.headlessRefreshDone(); } catch { /* the worker still ends at its cap */ }
}

// A-194: the window background (the Fold's taskbar area under the tab bar) follows the theme.
export function setWindowBackground(color) {
  if (!Native || !Native.setWindowBackground) return false;
  try { return !!Native.setWindowBackground(color); } catch { return false; }
}

// S25 2026-11-07: the Android date and time pickers speak the app language (a BCP-47 tag, "pt-BR").
// The native side changes nothing when the phone already speaks that language.
export function setAppLocale(tag) {
  if (!Native || !Native.setAppLocale) return false;
  try { return !!Native.setAppLocale(tag == null ? null : String(tag)); } catch { return false; }
}

export function hasHeadlessRefresh() {
  return !!(Native && Native.scheduleRefresh);
}

// Navigation-bar icons follow the app's resolved theme on every window (Android; the phone's night mode would pick them
// otherwise). isLightIcons true = pale icons (dark theme). The last style is remembered so a sheet that has just been
// shown can get it again (reapplyNavigationIcons): React Native sets up each Modal window after the theme was applied.
let lastNavIconsLight = null;
export function setNavigationIconsLight(isLightIcons) {
  lastNavIconsLight = !!isLightIcons;
  if (!Native || !Native.setNavigationIconsLight) return false;
  try { return !!Native.setNavigationIconsLight(!!isLightIcons); } catch { return false; }
}

export function reapplyNavigationIcons() {
  if (lastNavIconsLight === null) return false;
  return setNavigationIconsLight(lastNavIconsLight);
}

// A full-screen sheet on its own fixed surface (the video player: black in both themes) pins ITS window's icon style
// (isLightIcons true = pale). The native side marks that window so no later re-apply (foreground, configuration
// change, theme change) overwrites it. Call it from the sheet's onShow, when its window exists. Does not touch the
// remembered theme style.
export function pinNavigationIconsLight(isLightIcons) {
  if (!Native || !Native.pinNavigationIconsLight) return false;
  try { return !!Native.pinNavigationIconsLight(!!isLightIcons); } catch { return false; }
}
