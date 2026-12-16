'use strict';
// D-1 (device pass 2026-12-03, docs/review/full-pass.md; __tests__/d1DeviceSheetSignOut.test.js): the root's
// one DoseTrace sheet (App.js ThemedRoot) shows the A-119 device sheets first, then the link sheets
// ("E-mail confirmado", the reset switch, a failed link). A DTSheet button hides the sheet and its action runs
// only once the sheet is gone (screens/components/ProtocolParts useAfterDismiss: when the config turns null).
// So while a device sheet's button is being answered (deviceHeld), no other sheet may take the slot: it did —
// "E-mail confirmado" replaced screen 4 the moment "Sair deste celular" was tapped, the sign-out never ran,
// the phone stayed signed in without sync and screen 4 stayed hidden until a cold start.

// The config of the root sheet: a device sheet first; any other sheet only while no device sheet's action is
// pending or running.
// linkFirst: the "Couldn't sign out" sheet after screen 2's "Continue" failed is said before the locked
// verdict sheet comes back (otherwise the same sheet reappears with no word).
function rootSheetConfig({ deviceSheet, linkSheet, deviceHeld, linkFirst }) {
  if (linkFirst && linkSheet) return linkSheet;
  if (deviceSheet) return deviceSheet;
  return deviceHeld ? null : (linkSheet || null);
}

// Is a root sheet pending (config set, held for its action, or the takeover notice waiting for Main)?
// A feature-discovery sheet never presents while this is true (lib/sheetPresence mayShowDiscovery).
// noticeHold: "Usar aqui" was pressed and the takeover's notice is not known yet (see useHereNoticeHold).
function rootSheetPendingNow({ rootSheet, accountSheet, deviceHeld, noticePending, noticeHold } = {}) {
  return !!(rootSheet || accountSheet || deviceHeld || noticePending || noticeHold);
}

// Late takeover notice: after "Usar aqui" the rebuild is queued for the next sync pass (deviceFlow
// settleTakeover, reason rebuild_queued) and the notice is written only after it — up to 30-35 s later. While
// that is open the discovery sheets wait; any other answer already wrote (or will never write) the notice.
// Review fix 2: the hold is derived from the saved takeover marker too (a sign-in's takeover queues the same
// rebuild), and the cap is only a backstop: the queued pass can wait for the background or a slow network.
const NOTICE_HOLD_CAP_MS = 3 * 60 * 1000;
function useHereNoticeHold(result) { return !!(result && result.reason === 'rebuild_queued'); }
// Should discovery sheets wait for the takeover notice now? explicitHold: "Usar aqui" is in flight / queued;
// takeover: the persisted marker (deviceFlow KEYS.takeover, { userId, seq }), written at every claim and cleared
// once the rebuild ran; noticeSeen: the notice was already known this session (a marker left behind never
// holds again).
function takeoverHoldWanted({ explicitHold, takeover, userId, noticeKnown, noticeSeen } = {}) {
  if (!userId || noticeKnown || noticeSeen) return false;
  return !!explicitHold || !!(takeover && takeover.userId === userId);
}

// Closing a device sheet (a button, or a tap outside the one sign-out sheet): the slot is held until the
// action has ended — for the sign-out sheet too (its "Sign out anyway" was swallowed by screen 4 coming back
// under it). dropSwitch: the sign-out sheet itself goes (screen 2 / account deleted keeps its own state).
function deviceSheetClose({ switchSignOut, verdict }) {
  return { hold: true, dropSwitch: !!switchSignOut && !verdict };
}

// Gate B (0897a895): the forced sign-out ("Sign out anyway") holds the slot until it ends, and it may never end
// (forceSync / removePushToken hanging, lib/signOutCore). After FORCED_SIGNOUT_CEILING_MS the slot is released and
// "Couldn't sign out" is said (onTimeout); an answer that still comes is passed to onLate (a late success takes
// that message back). App.js runs the timer; this is the once-only bookkeeping: { timeout(), done(result) }.
const FORCED_SIGNOUT_CEILING_MS = 15 * 1000;
function forcedSignOutCeiling({ release, onTimeout, onLate }) {
  let state = 'running'; // running | done | late | over
  return {
    timeout() {
      if (state !== 'running') return;
      state = 'late';
      release();
      if (onTimeout) onTimeout();
    },
    done(result) {
      if (state === 'running') { state = 'done'; release(); return; }
      if (state === 'late') { state = 'over'; if (onLate) onLate(result); }
    },
  };
}

// "E-mail confirmado… você já entrou" only for a sign-in the device check let in (never over screen 4 / 2,
// never after its sign-out). A confirm link opened with no session marks it; the sign-in's device step
// answers (held = screen 4 / 2); a sign-out or a failed link forgets it. Order-free: the device step may
// answer before or after the link's exchange returns.
function createConfirmNotice() {
  let pending = false;
  return {
    opened() { pending = true; },
    failed() { pending = false; },
    signedOut() { pending = false; },
    // → true when "E-mail confirmado" may show now (once).
    checked({ held } = {}) {
      const show = pending && !held;
      pending = false;
      return show;
    },
  };
}

// A device sheet's action ended: the slot is freed only once the device state was read again, so the next render
// never shows the old notice / screen 4 (it would ask for the turn, appear and close at once).
function releaseAfterReload({ read, setDevice, setHeld }) {
  read().then((d) => { setDevice(d); setHeld(false); }).catch(() => setHeld(false));
}

module.exports = { releaseAfterReload, rootSheetConfig, rootSheetPendingNow, useHereNoticeHold, takeoverHoldWanted, NOTICE_HOLD_CAP_MS, deviceSheetClose, createConfirmNotice, forcedSignOutCeiling, FORCED_SIGNOUT_CEILING_MS };
