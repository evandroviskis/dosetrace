'use strict';
// A sheet that empties its fields every time it is opened (visible false -> true) but must keep what was typed when the
// layout changes under it (fold / unfold on Android remounts the sheet while it is still open): the draft is kept in
// lib/draftStore (memory, app lifetime; also kept on the phone for 24 h by lib/persistedDrafts for a killed app, one copy per row), taken back by the instance that mounts already open, and cleared when the
// sheet closes or saves. Several instances may share a key (35 DTSheets, one New vial window per screen): a draft is
// cleared only by the instance that SAW the sheet open and then closed, never by one that mounts closed. A draft is taken
// back only right after the old instance went away, or at another window size (lib/draftLife). Pure (node --test:
// __tests__/insulinSheetDraft.test.js); the hook is components/useRemountDraft.js.
const { getDraft, setDraft, clearDraft } = require('./draftStore');
const life = require('./draftLife');
const persisted = require('./persistedDrafts');
const { nowMs } = require('./monoClock');

// mount: { now, size } of this instance's mount (the hook passes it; tests may omit it).
function createSheetDraft(key, mount = {}) {
  let taken = false; // take() was called by this instance
  let open = false; // this instance has seen the sheet open and not yet closed
  let typedSinceOpen = false; // keep() got something typed since the sheet opened
  let lastId; // the row / identity of the phone's copy this instance works on (see takeCold / keep)
  let lastV; // its shape version
  let ticket = 0; // a late restore belongs to the ask that made it: a new ask or a close of the sheet (sync open -> closed) takes the ticket, whatever the order of takeCold and sync in the screen's effect
  let restoredPending = false; // a restore was just handed out: the stale blank keep of that very render must not delete the phone's copy
  // Drops the phone's copy of this sheet / row. While the phone's read is still running and nothing was typed here, the sheet only
  // just opened: that is not the user discarding the draft the read is about to bring (finding 9), so nothing is removed.
  const dropStored = () => { if (typedSinceOpen || persisted.isReady()) persisted.remove(key, lastId); };
  return {
    // The kept state (a remount while open), or null (a fresh open starts empty, or the old one is long gone).
    take() {
      taken = true;
      const d = getDraft(key);
      if (d === undefined) return null;
      const now = mount.now == null ? nowMs() : mount.now;
      if (!life.fresh(key, now, mount.size)) { clearDraft(key); return null; }
      return d;
    },
    // For a sheet that mounted closed (the whole screen was rebuilt before the rows were ready): the first time it opens it
    // takes the kept state once; after a take() at mount, or a first look, it gives null.
    // Freshness is measured when the sheet opens (now, at the window size of that moment), not from the mount.
    takeIfNotTaken() {
      if (taken) return null;
      taken = true;
      const d = getDraft(key);
      if (d === undefined) return null;
      const size = mount.getSize ? mount.getSize() : mount.size;
      if (!life.fresh(key, nowMs(), size)) { clearDraft(key); return null; }
      return d;
    },
    // Keeps the state when something was typed; a blank state is no draft. meta: { id, v, persist } -- id: the row this state is for
    // (the phone keeps one copy per row), v: the sheet's shape version, persist: what counts as typed for the phone's copy when it
    // differs from the in-memory rule (a sheet that is not mounted while closed).
    keep(state, typed, meta = {}) {
      if (meta.id !== undefined) lastId = meta.id;
      if (meta.v !== undefined) lastV = meta.v;
      const toPhone = meta.persist === undefined ? typed : meta.persist;
      if (typed) { typedSinceOpen = true; restoredPending = false; setDraft(key, state); } else clearDraft(key);
      if (toPhone) persisted.persist(key, state, { id: lastId, v: lastV });
      else if (!restoredPending) dropStored();
    },
    // Forgets the in-memory draft only (a screen that starts its window empty at each opening); the phone's copy stays for a restore.
    clearMemory() { clearDraft(key); },
    // id: the row whose copy goes (a screen closing the window of one entry); without one, this instance's own row, else every copy.
    clear(id) {
      clearDraft(key);
      const which = id !== undefined ? id : lastId;
      if (which === undefined) persisted.removeKey(key); else persisted.remove(key, which);
    },
    // What the phone kept for this sheet when the app was killed or started cold (lib/persistedDrafts): { state, at } once, or null.
    // o: { id, v, match, apply } -- id: the row the sheet is on, v: its shape version, match(state): true when the state is for this
    // very row (an entry that does not match is left for its own row), apply({ state, at }): called later, when the read of the
    // phone finishes after the sheet opened and nothing was typed meanwhile (never blocks the sheet).
    takeCold(o = {}) {
      if (o.id !== undefined) lastId = o.id;
      if (o.v !== undefined) lastV = o.v;
      const hit = persisted.takeCold(key, o);
      if (hit) { restoredPending = true; return hit; }
      if (typeof o.apply === 'function' && !persisted.isReady()) {
        const mine = ++ticket;
        persisted.whenReady(() => {
          if (!open || typedSinceOpen || ticket !== mine) return; // closed, or another row asked, meanwhile
          const late = persisted.takeCold(key, o);
          if (late) { restoredPending = true; o.apply(late); }
        });
      }
      return null;
    },
    // Called at the top of the open effect with the current `visible`: true when the sheet is open (go on and keep the
    // state). Open -> closed clears the draft; an instance that mounts closed never touches another instance's draft.
    sync(visible) {
      if (visible && !open) { open = true; typedSinceOpen = false; life.hold(key); }
      else if (!visible && open) { open = false; ticket += 1; clearDraft(key); dropStored(); typedSinceOpen = false; life.release(key, nowMs(), mount.size); }
      return !!visible;
    },
    // The instance goes away: an open sheet leaves its draft for the one that mounts next.
    unmounted(now, size) { if (open) { open = false; life.release(key, now, size); } },
  };
}

module.exports = { createSheetDraft };
