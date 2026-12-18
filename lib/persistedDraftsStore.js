// lib/persistedDrafts bound to the phone's AsyncStorage and the signed-in user (spec DM-27). Imported once by App.js.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { configure, hydrate, prefetch, isReadyFor } from './persistedDrafts';
import { sessionUserId } from './supabase';

configure({ storage: AsyncStorage, getUserId: sessionUserId, now: () => Date.now() });
prefetch(); // the phone's record is read now, while the session and the fonts load, so the first sheet finds it ready

// False while the phone's drafts for this user are not read yet (App closes its gate again for a later sign-in).
export function sheetDraftsReady(userId) { return isReadyFor(userId); }
// Reads the phone's drafts for the signed-in user (once per user per start). Resolves when done; never throws, never rejects.
export function hydrateSheetDrafts(userId) { return hydrate(userId).catch(() => {}); }
