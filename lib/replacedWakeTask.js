// One active device, OD-16 iPhone part (founder 2026-12-12): the iOS background-notification task that
// turns the server's silent "device_replaced" push into the replaced-device path (lib/replacedWake).
// Defined at module scope from index.js, before the app mounts, so iOS can start the app just for it.
// iOS only (Android has the wake-refresh task). No UI, no sign-out, no data pull, no supabase call here.
// The device check runs as a background run (lib/backgroundMode: stored session, no token refresh) on the
// XHR-based fetch (lib/bgSafeFetch, installed for iOS too), so its answer and its 20 s native timeout need
// no JS timer; App.js stays unmounted while iOS launched the app in the background (lib/foregroundGate).
import { Platform, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { runReplacedWake, backgroundEnterer } from './replacedWake';
import { initDatabase } from './database';
import { WIPE_PENDING_KEY } from './signedOut';
import { KEYS as DEVICE_KEYS } from './deviceFlow';

export const REPLACED_WAKE_TASK = 'dosetrace-device-replaced-wake';

let dbReady = false;
function ensureDb() {
  if (dbReady) return true;
  try { initDatabase(); dbReady = true; } catch { /* not ready: the run does nothing */ }
  return dbReady;
}

export function defineReplacedWakeTask() {
  if (Platform.OS !== 'ios') return;
  try {
    const TaskManager = require('expo-task-manager');
    const N = require('expo-notifications');
    if (!TaskManager.isTaskDefined(REPLACED_WAKE_TASK)) {
      TaskManager.defineTask(REPLACED_WAKE_TASK, async ({ data }) => {
        try {
          await runReplacedWake(data, {
            isWipePending: () => AsyncStorage.getItem(WIPE_PENDING_KEY),
            ensureDb,
            enterBackground: backgroundEnterer(AppState, () => require('./notifications').enterBackgroundRun()),
            leaveBackground: (token) => require('./notifications').leaveBackgroundRun(token),
            deviceCheck: () => require('./deviceRuntime').backgroundDeviceCheck(),
            cancelAll: () => N.cancelAllScheduledNotificationsAsync(),
            settle: () => require('./notifications').waitForNotificationSync(),
            verdictAt: async () => { try { const v = JSON.parse(await AsyncStorage.getItem(DEVICE_KEYS.verdict)); return v ? String(v.userId) + '|' + String(v.at) : null; } catch { return null; } },
          });
        } catch { /* a failed run changes nothing: the next open shows the notice */ }
      });
    }
    N.registerTaskAsync(REPLACED_WAKE_TASK).catch(() => {});
  } catch { /* modules unavailable (Expo Go): behaviour as before */ }
}
