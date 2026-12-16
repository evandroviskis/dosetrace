'use strict';
// DI-37 (docs/specs/diario-insulina.md; picture docs/design/diario-insulina-unidade-glicemia.html): the glucose
// unit of the insulin diary is ASKED once, with nothing preselected (never guessed from the country or the
// phone language: the phone may be in one country and the meter in another), and changed later in Ajustes.
// The choice is durable and per account, the lib/insulinNotice pattern: one account key (Supabase merges
// user_metadata's top-level keys) plus this phone's note, so an offline choice still holds here and is sent
// again at the next read; it survives an update and a sign-out/sign-in. "Ainda não vou registrar glicemia"
// stores a second key that only closes the question at the diary; the first glucose entry asks again.
// Nothing here converts a number: each diary entry keeps the unit it was saved with.
// Pure CommonJS (node --test: __tests__/insulinGlucoseUnit.test.js); the wiring is lib/glucoseUnitRuntime.
const META_UNIT = 'glucose_unit';
const META_SKIP = 'glucose_unit_skipped';
const LOCAL_KEY = 'dt_glucose_unit';
const UNITS = ['mg/dL', 'mmol/L'];
const valid = (u) => (UNITS.includes(u) ? u : null);

// The unit in force: this phone's note for the account (the newest word; the cached session can lag behind a
// write, and one device at a time is the rule), then the account key. null = never chosen.
function unitFrom({ meta, local, userId }) {
  const mine = local && userId && local.userId === userId ? valid(local.unit) : null;
  return mine || valid(meta && meta[META_UNIT]);
}
function skippedFrom({ meta, local, userId }) {
  if (meta && meta[META_SKIP] === true) return true;
  return !!(local && userId && local.userId === userId && local.skipped === true);
}

// The question at the diary: only while nothing is chosen and it was not skipped. At a glucose entry: while
// nothing is chosen, skipped or not.
const askAtDiary = (state) => !state.unit && !state.skipped;
const askAtGlucose = (state) => !state.unit;

function createGlucoseUnitStore({ storage, writeMeta }) {
  const get = async () => { try { return JSON.parse(await storage.getItem(LOCAL_KEY)); } catch { return null; } };
  const set = async (v) => { try { await storage.setItem(LOCAL_KEY, JSON.stringify(v)); return true; } catch { return false; } };
  async function send(data) {
    try { const r = await writeMeta(data); return !(r && r.error); } catch { return false; }
  }
  const mineOf = async (userId) => { const l = await get(); return l && l.userId === userId ? l : { userId, unit: null, skipped: false, sent: true }; };
  // One operation at a time (read, choose, skip, flush): a flush that was waiting for the account must never
  // write back an older copy of this phone's note over a choice made meanwhile.
  let chain = Promise.resolve();
  const queued = (fn) => { const run = chain.then(fn, fn); chain = run.then(() => {}, () => {}); return run; };
  const readOp = async ({ userId, meta }) => {
    const local = await get();
    return { unit: unitFrom({ meta, local, userId }), skipped: skippedFrom({ meta, local, userId }) };
  };
  const flushOp = async (userId, meta) => {
    if (!userId) return;
    const l = await get();
    if (!l || l.userId !== userId) return;
    if (l.unit && !l.sent && (!meta || meta[META_UNIT] !== l.unit)) {
      if (await send({ [META_UNIT]: l.unit })) {
        const cur = await get();
        if (cur && cur.userId === userId && cur.unit === l.unit) await set({ ...cur, sent: true });
      }
    }
    if (l.skipped && l.skipSent === false && !(meta && meta[META_SKIP] === true)) {
      if (await send({ [META_SKIP]: true })) {
        const cur = await get();
        if (cur && cur.userId === userId && cur.skipped === true) await set({ ...cur, skipSent: true });
      }
    }
  };
  return {
    read: (arg) => queued(() => readOp(arg)),
    // A choice (the question or Ajustes): this phone first, then the account. → true when the choice holds on
    // this phone (the account write is retried by flush when it failed).
    choose: (userId, unit) => queued(async () => {
      if (!userId || !valid(unit)) return false;
      const cur = await mineOf(userId);
      if (!(await set({ ...cur, unit, sent: false }))) return false;
      if (await send({ [META_UNIT]: unit })) await set({ ...cur, unit, sent: true });
      return true;
    }),
    // "Ainda não vou registrar glicemia".
    skip: (userId) => queued(async () => {
      if (!userId) return false;
      const cur = await mineOf(userId);
      if (!(await set({ ...cur, skipped: true, skipSent: false }))) return false;
      if (await send({ [META_SKIP]: true })) await set({ ...cur, skipped: true, skipSent: true });
      return true;
    }),
    // The state now, from this phone and the session; the retry of an unsent write runs on the side and is never
    // waited for (a cold start has no answer from the account for a while: the widget shortcut waited for it).
    async readNow({ userId, meta }) {
      const state = await this.read({ userId, meta });
      queued(() => flushOp(userId, meta)).catch(() => {});
      return state;
    },
    // A write that failed is sent again (called when the state is read).
    flush: (userId, meta) => queued(() => flushOp(userId, meta)),
  };
}

module.exports = { META_UNIT, META_SKIP, LOCAL_KEY, UNITS, unitFrom, skippedFrom, askAtDiary, askAtGlucose, createGlucoseUnitStore };
