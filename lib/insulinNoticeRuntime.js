// DI-2: lib/insulinNotice wired to this app (AsyncStorage, the session's metadata, a merge write of one
// user_metadata key). Never called inside onAuthStateChange.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, getCachedUser } from './supabase';
import { createInsulinNotice } from './insulinNotice';

const notice = createInsulinNotice({ storage: AsyncStorage, writeMeta: (data) => supabase.auth.updateUser({ data }) });

export async function insulinNoticeSeen() {
  try {
    const user = await getCachedUser();
    if (!user?.id) return false;
    const meta = user.user_metadata || {};
    await notice.flush(user.id, meta);
    return await notice.seen({ userId: user.id, meta });
  } catch { return false; }
}
export async function dismissInsulinNotice() {
  try {
    const user = await getCachedUser();
    if (user?.id) await notice.dismiss(user.id);
  } catch { /* shown again next time: never a lost "Entendi" that blocks the flow */ }
}
