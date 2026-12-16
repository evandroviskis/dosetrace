'use strict';
// The widget's data reads for a tap (lib/widgetActions deps), over the phone's database. io carries the real functions
// (lib/widgetRuntime) or fakes (node --test). Pure CommonJS.
const { cardPlan } = require('./dosePageState');

const LOOKBACK_MS = 2 * 24 * 3600 * 1000;

function makeActionDeps(io) {
  const logsFor = (uid, atMs) => io.getLogsSince(uid, new Date(atMs - LOOKBACK_MS).toISOString()) || [];
  // The card's plan for a protocol at a moment: the same cardPlan Today draws its dose card from (local days).
  const planOf = (p, atMs) => cardPlan({ protocol: p, logs: logsFor(p.user_id, atMs), nowMs: atMs });
  const sharesSlot = (p, day, slot, atMs) => {
    const at = Number.isFinite(atMs) ? atMs : io.now();
    return io.getActiveProtocols(p.user_id).some((q) => {
      if (q.id === p.id) return false;
      try { const cp = planOf(q, at); return !!(cp && cp.next && cp.next.slotMs === slot); } catch { return false; }
    });
  };
  return {
    now: io.now,
    localOwner: () => { try { io.ensureDb(); return io.getLocalDataUserId(); } catch { return null; } },
    findProtocol: (pid) => { try { io.ensureDb(); const u = io.getLocalDataUserId(); return io.getActiveProtocols(u).find((p) => p.remote_id === pid || p.client_id === pid) || null; } catch { return null; } },
    sharesSlot,
    // WG-12: this exact slot (same slot time and same position) is still the card's open slot at the tap time. Rows are
    // matched to the slot the way Today does (local day of logged_at, never a UTC date slice).
    slotOpen: (p, day, slot, ti, atMs) => {
      try { const cp = planOf(p, Number.isFinite(atMs) ? atMs : io.now()); return !!(cp && cp.dayKey === day && cp.next && cp.next.slotMs === slot && cp.next.ti === ti); } catch { return false; }
    },
  };
}

// WG-42: the widget's Desfazer gives the reminders back like Today's own Undo (the take had cancelled its reminder, a
// Skipped row goes back silent). In the foreground: re-plan and sync now. In the background (the headless task, a link
// while the app is not in front): a flag kept on the phone, run when the app next comes to the front.
const { REPLAN_KEY } = require('./widgetGuard');
function makeUndoFollowUp({ storage, isActive, replan, replanLocal, notifyDataChanged }) {
  const mark = async () => { try { await storage.setItem(REPLAN_KEY, '1'); } catch { /* the next undo marks again */ } };
  return {
    afterUndo: async () => {
      try { notifyDataChanged(); } catch { /* ignore */ }
      if (isActive()) { try { await replan(); return; } catch { /* kept for the next time in front */ } }
      // the headless path: the reminders are local only (no network), so they are re-planned right here
      if (replanLocal) { try { await replanLocal(); return; } catch { /* kept for the next time in front */ } }
      await mark();
    },
    onActive: async () => {
      let flagged = null;
      try { flagged = await storage.getItem(REPLAN_KEY); } catch { flagged = null; }
      if (!flagged) return false;
      try { await storage.removeItem(REPLAN_KEY); } catch { /* ignore */ }
      try { await replan(); } catch { await mark(); return false; }
      return true;
    },
  };
}

module.exports = { makeActionDeps, makeUndoFollowUp, REPLAN_KEY };
