'use strict';
// Where to scroll a page so a focused field sits just above the keyboard (A-136 (9), Fold 7
// 2026-10-17: the note on Today's right page stayed under the keyboard — the app draws edge to
// edge on Android, so the window is not resized and nothing moved the page). The field's top /
// bottom and the page's top come from measureInWindow; the keyboard's top is keyboardDidShow's
// endCoordinates.screenY; scrollY is the page's current scroll offset.
// windowShift: how far measureInWindow's origin sits below screenY's (see windowShift below). On
// Android edge to edge (RN 0.81, new architecture) a page's measureInWindow is measured from the
// bottom of the status bar while screenY is measured from the top of the window, so the keyboard
// is moved up by the status bar before comparing (A-152, Fold 7 cover 2026-10-21: without it the
// Waist field stopped 42.3 dp short, 26 dp under the keyboard). 0 on iPhone and inside a Modal.
// null = leave the page where it is (no keyboard, or the field is already visible). A field
// taller than the room above the keyboard shows its top, never scrolled past the page's top.
function liftScrollY({ fieldTop, fieldBottom, kbTop, viewTop = 0, scrollY = 0, margin = 16, windowShift: shift = 0 }) {
  if (kbTop == null || !Number.isFinite(kbTop)) return null;
  const top = kbTop - (Number.isFinite(shift) ? shift : 0);
  const over = fieldBottom + margin - top;
  if (!(over > 0)) return null;
  const maxUp = Math.max(0, fieldTop - viewTop - margin);
  return scrollY + Math.min(over, maxUp);
}

// The gap between the two coordinate spaces, measured on one view: its measure() pageY (from the
// React root's top = the window's top, screenY's space) minus its measureInWindow y (React Native
// 0.81 Android adds the root's viewport offset, locationOnScreen - visible display frame top =
// minus the status bar on an edge-to-edge page; 0 for a view inside a Modal, its own root, and on
// iPhone). Unmeasured / not a number / implausible (more than any status bar, e.g. a view measured
// while unmounted): 0, the old behaviour.
function windowShift(pageY, windowY) {
  const s = pageY - windowY;
  return Number.isFinite(s) && Math.abs(s) <= 200 ? s : 0;
}

// A-204: a tap that ends away from the field being typed (above or below its row) leaves it, so the
// page closes the keyboard. Its own row (the password eye, a unit beside it) keeps it; a finger that
// moved more than slop is scrolling, never a tap. All values in the same root coordinates (touch
// pageY, measure() pageY). Anything unknown: false (nothing changes).
function tapLeavesField({ startX, startY, endX, endY, fieldTop, fieldBottom, slop = 10 }) {
  if (![startX, startY, endX, endY, fieldTop, fieldBottom].every(Number.isFinite)) return false;
  if (Math.abs(endX - startX) > slop || Math.abs(endY - startY) > slop) return false;
  return endY < fieldTop || endY > fieldBottom;
}

// How far a pinned footer (sign-in, Edit profile) rises above the open keyboard: the gap between where it
// rests, windowHeight - bottomInset (the page keeps the inset under it), and the keyboard's top. Android
// 2026-12-13 (fold7c, dt1, Gboard with its strip): React Native reports the height WITHOUT the navigation bar
// ({ screenY 623.6, height 312.4 } on a 960 dp window with a 24 inset), so height - inset left the button 24 dp
// under the keyboard; the top is what is exact. No usable top: the height, minus the inset off Android (iPhone
// reports it with the home indicator). 0 = the keyboard is down or does not reach the footer.
const FLOAT_TOLERANCE = 48;
function footerLift({ kbTop, kbHeight, windowHeight, bottomInset = 0, android = false, floating = false } = {}) {
  if (floating) return 0; // the keyboard was switched to floating (lib/keyboardFrame reportsFloating)
  if (!(Number.isFinite(kbHeight) && kbHeight > 0)) return 0;
  const inset = Number.isFinite(bottomInset) && bottomInset > 0 ? bottomInset : 0;
  // A floating (undocked) keyboard hovers in the window, its bottom (screenY + height) clearly above the window's
  // bottom (Fold 7 open, floating Gboard, 2026-12-13: the footer rose and covered the Senha field): lift nothing.
  // A docked one ends at the window bottom or just above it (the navigation bar), within FLOAT_TOLERANCE.
  if (Number.isFinite(kbTop) && Number.isFinite(windowHeight) && windowHeight > 0 && windowHeight - (kbTop + kbHeight) > inset + FLOAT_TOLERANCE) return 0;
  if (Number.isFinite(kbTop) && Number.isFinite(windowHeight) && windowHeight > 0) return Math.max(0, windowHeight - inset - kbTop);
  return Math.max(0, kbHeight - (android ? 0 : inset));
}

module.exports = { liftScrollY, windowShift, tapLeavesField, footerLift };
