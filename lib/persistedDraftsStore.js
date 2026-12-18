// lib/persistedDrafts bound to the phone's AsyncStorage and the signed-in user (spec DM-27). Imported once by App.js.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { configure, hydrate } from './persistedDrafts';
import { sessionUserId } from './supabase';

configure({ storage: AsyncStorage, getUserId: sessionUserId, now: () => Date.now() });

// Reads the phone's drafts for the signed-in user (once per user per start); never throws, never waits for a screen.
export function hydrateSheetDrafts(userId) { hydrate(userId).catch(() => {}); }
