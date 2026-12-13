// One active device, OD-16 iPhone part (founder 2026-12-12): the iOS background-notification task that
// turns the server's silent "device_replaced" push into the replaced-device path (lib/replacedWake).
// Defined at module scope from index.js, before the app mounts, so iOS can start the app just for it.
// iOS only (Android has the wake-refresh task). No UI, no sign-out, no data pull, no supabase call here.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { runReplacedWake } from './replacedWake';
import { initDatabase } from './database';
import { WIPE_PENDING_KEY } from './signedOut';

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
            deviceCheck: () => require('./deviceRuntime').backgroundDeviceCheck(),
            cancelAll: () => N.cancelAllScheduledNotificationsAsync(),
          });
        } catch { /* a failed run changes nothing: the next open shows the notice */ }
      });
    }
    N.registerTaskAsync(REPLACED_WAKE_TASK).catch(() => {});
  } catch { /* modules unavailable (Expo Go): behaviour as before */ }
}
