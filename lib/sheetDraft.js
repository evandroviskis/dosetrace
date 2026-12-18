'use strict';
// A sheet that empties its fields every time it is opened (visible false -> true) but must keep what was typed when the
// layout changes under it (fold / unfold on Android remounts the sheet while it is still open): the draft is kept in
// lib/draftStore (memory, app lifetime; also kept on the phone for 24 h by lib/persistedDrafts for a killed app), taken back by the instance that mounts already open, and cleared when the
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
    // Keeps the state when something was typed; a blank state is no draft.
    keep(state, typed) { if (typed) { setDraft(key, state); persisted.persist(key, state); } else { clearDraft(key); persisted.remove(key); } },
    clear() { clearDraft(key); persisted.remove(key); },
    // What the phone kept for this sheet when the app was killed or started cold (lib/persistedDrafts), once, or null. A sheet
    // calls it where it opens fresh and applies the state only when it is for the same row / title.
    takeCold() { return persisted.takeCold(key); },
    // Called at the top of the open effect with the current `visible`: true when the sheet is open (go on and keep the
    // state). Open -> closed clears the draft; an instance that mounts closed never touches another instance's draft.
    sync(visible) {
      if (visible && !open) { open = true; life.hold(key); }
      else if (!visible && open) { open = false; clearDraft(key); persisted.remove(key); life.release(key, nowMs(), mount.size); }
      return !!visible;
    },
    // The instance goes away: an open sheet leaves its draft for the one that mounts next.
    unmounted(now, size) { if (open) { open = false; life.release(key, now, size); } },
  };
}

module.exports = { createSheetDraft };
