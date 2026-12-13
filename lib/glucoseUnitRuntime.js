// DI-37: lib/glucoseUnit wired to this app (AsyncStorage, the session's metadata, a merge write of one
// user_metadata key). Never called inside onAuthStateChange.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, getCachedUser } from './supabase';
import { createGlucoseUnitStore } from './glucoseUnit';

const store = createGlucoseUnitStore({ storage: AsyncStorage, writeMeta: (data) => supabase.auth.updateUser({ data }) });

// → { unit: 'mg/dL' | 'mmol/L' | null, skipped, userId } (null unit = never chosen).
export async function readGlucoseUnit() {
  try {
    const user = await getCachedUser();
    if (!user || !user.id) return { unit: null, skipped: false, userId: null };
    const meta = user.user_metadata || {};
    await store.flush(user.id, meta);
    return { ...(await store.read({ userId: user.id, meta })), userId: user.id };
  } catch { return { unit: null, skipped: false, userId: null }; }
}
export async function chooseGlucoseUnit(unit) {
  try {
    const user = await getCachedUser();
    return user && user.id ? await store.choose(user.id, unit) : false;
  } catch { return false; }
}
export async function skipGlucoseQuestion() {
  try {
    const user = await getCachedUser();
    return user && user.id ? await store.skip(user.id) : false;
  } catch { return false; }
}
