'use strict';
// WG-26 / WG-27 / R3-R4: when the widget may show anything, the generation counter that makes a wipe win over a
// refresh already in flight, and the phone's widget keys. Pure CommonJS; every read is injected.
const SECRET_KEY = 'dosetrace_widget_secret';   // the per-account secret in every action link (R5)
const STATE_KEY = 'dosetrace_widget_state';     // undo records, "already undone" marks and undoGen counters

// The widget shows data only for a real, signed-in, unreplaced account whose data is on this phone and that is not
// being wiped. `user`: the stored session user (or null); localOwner: getLocalDataUserId() (null = no data yet);
// ownerUnread: the owner could not be read (never show on a maybe); verdict: the stored device verdict (or null).
function widgetMayShowFrom({ user, localOwner = null, ownerUnread = false, verdict = null, wipePending = null }) {
  if (wipePending) return false;
  if (!user || !user.id) return false;
  if (ownerUnread) return false;
  if (verdict && (!verdict.userId || verdict.userId === user.id)) return false; // this phone lost the account
  if (localOwner && localOwner !== user.id) return false; // another account's data is on the phone (DV-242 sheet)
  return true;
}

let generation = 0;
// A wipe point calls this first (synchronously). A refresh that started before checks the counter before it writes.
function bumpWidgetGeneration() { generation += 1; return generation; }
function widgetGeneration() { return generation; }

module.exports = { SECRET_KEY, STATE_KEY, widgetMayShowFrom, bumpWidgetGeneration, widgetGeneration };
