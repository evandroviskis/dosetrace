// The widget's JS face (docs/specs/widget-snapshot.md, section "Native module API"). The native module
// (Android: modules/dt-widget/android, iPhone: modules/dt-widget/ios) is OPTIONAL: Expo Go, the tests and an
// older build have none, and then every call is a no-op that says so (false / [] / null), never a throw.
// This file holds no rule about doses: the app builds the snapshot (lib/widgetData.js), this only hands it over.
import { requireOptionalNativeModule } from 'expo-modules-core';

export const NATIVE_NAME = 'DtWidget';
// The Android headless task the native worker starts to drain the action queue (registered in index.js).
export const HEADLESS_TASK = 'DoseTraceWidgetAction';

let Native = null;
try { Native = requireOptionalNativeModule(NATIVE_NAME); } catch { Native = null; }

export function isAvailable() {
  return !!Native;
}

// Stores the snapshot (a JSON string) where the widget reads it and asks every widget to redraw.
// iPhone: file in the App Group container (protection: until first unlock). Android: private SharedPreferences.
// → true when handed over.
export function writeSnapshot(json) {
  if (!Native || !Native.writeSnapshot) return false;
  try { return Native.writeSnapshot(String(json)) !== false; } catch { return false; }
}

// Sign-out / delete / account switch / replaced phone: removes the snapshot, the widget's own settings and the
// Android action queue, redraws the widgets as the neutral state. → true when done.
export function clear() {
  if (!Native || !Native.clear) return false;
  try { return Native.clear() !== false; } catch { return false; }
}

// Android: marks the widget as "working" until untilMs (a Concluir tap waiting for the app to write the dose);
// at untilMs the widget shows the "not concluded yet, open the app" text. key = the queue item's id.
export function setBusy(untilMs, key) {
  if (!Native || !Native.setBusy) return false;
  try { return Native.setBusy(Number(untilMs) || 0, key == null ? '' : String(key)) !== false; } catch { return false; }
}

// Android: the queued widget taps, oldest first, as an array of objects (see "Android action queue").
// Items stay in the queue until done(id).
export function readQueue() {
  if (!Native || !Native.readQueue) return [];
  try {
    const raw = Native.readQueue();
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

// Android: the queue item is finished (written, or refused for good): removes it and clears its busy flag, and
// redraws. outcome: 'done' | 'refused' | 'open' (Android also starts the app at the tap's link). → true when handed over.
export function done(id, outcome = 'done') {
  if (!Native || !Native.done) return false;
  try { return Native.done(String(id), String(outcome)) !== false; } catch { return false; }
}
