'use strict';
// DI-2 (docs/specs/diario-insulina.md; picture screen 2): the fixed notice of the insulin diary, shown ONCE on
// the creation path with one button "Entendi", then never again for that account — durable and per account:
// one key in the account (Supabase merges user_metadata's top-level keys) and, for that account, on this
// phone, so a failed write still hides it here and is sent again at the next check (the lib/curveNotice
// pattern). It survives an update; another account on the same phone sees it once too. The same text sits
// at the foot of the diary, of the sheet for the consultation and of the PDF (DI-3, ins_notice_body).
// Pure CommonJS (node --test: __tests__/insulinNotice.test.js); the wiring is lib/insulinNoticeRuntime.
const META_KEY = 'insulin_notice_seen';
const LOCAL_KEY = 'dt_insulin_notice_seen';

function noticeSeen({ meta, local, userId }) {
  if (meta && meta[META_KEY] === true) return true;
  return !!(local && userId && local.userId === userId);
}

function createInsulinNotice({ storage, writeMeta }) {
  const get = async () => { try { return JSON.parse(await storage.getItem(LOCAL_KEY)); } catch { return null; } };
  const set = async (v) => { try { await storage.setItem(LOCAL_KEY, JSON.stringify(v)); return true; } catch { return false; } };
  async function send() {
    try { const r = await writeMeta({ [META_KEY]: true }); return !(r && r.error); } catch { return false; }
  }
  return {
    async seen({ userId, meta }) { return noticeSeen({ meta, local: await get(), userId }); },
    // "Entendi": the account key and this phone's note (the note first: offline still hides it here).
    async dismiss(userId) {
      if (!userId) return;
      await set({ userId, sent: false });
      const ok = await send();
      if (ok) await set({ userId, sent: true });
    },
    // An "Entendi" whose account write failed is sent again.
    async flush(userId, meta) {
      if (!userId || (meta && meta[META_KEY] === true)) return;
      const local = await get();
      if (!local || local.userId !== userId || local.sent) return;
      if (await send()) await set({ userId, sent: true });
    },
  };
}

module.exports = { META_KEY, LOCAL_KEY, noticeSeen, createInsulinNotice };
