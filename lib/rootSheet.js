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
function rootSheetConfig({ deviceSheet, linkSheet, deviceHeld }) {
  if (deviceSheet) return deviceSheet;
  return deviceHeld ? null : (linkSheet || null);
}

// Closing a device sheet (a button, or a tap outside the one sign-out sheet): the slot is held until the
// action has ended — for the sign-out sheet too (its "Sign out anyway" was swallowed by screen 4 coming back
// under it). dropSwitch: the sign-out sheet itself goes (screen 2 / account deleted keeps its own state).
function deviceSheetClose({ switchSignOut, verdict }) {
  return { hold: true, dropSwitch: !!switchSignOut && !verdict };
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

module.exports = { rootSheetConfig, deviceSheetClose, createConfirmNotice };
