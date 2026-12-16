'use strict';
// The state machine of ONE window (components/PresenceModal), pure so its order of events is tested under node
// (__tests__/presenceMachine.test.js). Events in: setShown (the window may be on screen), nativeShown (RN onShow),
// nativeDismissed (RN onDismiss, iOS), dispose. Effects out (ui): mount(bool), open(motion, fresh),
// close(motion, cb(finished)), release() (the queue's turn is free), dismissing() (the native window was taken away),
// consumerDismiss() (the consumer's own onDismiss).
// Rules (senior review of be36d919):
//  - a close never starts before the native onShow (or its safety timer): a visible that blinks while the window is
//    being presented would otherwise dismiss it mid-presentation (the iOS freeze);
//  - the safety timer is armed when the close STARTS (closeMs + margin), so an animation that ends unfinished and is
//    not reopened still frees the turn;
//  - a page sheet closed by the finger sends the native dismissal before the close: remembered, and the turn is
//    freed as soon as the close starts.
const IOS_DISMISS_SAFETY_MS = 1500;
const SHOW_SAFETY_MS = 1500;
const CLOSE_SAFETY_MARGIN_MS = 1500;
const ANDROID_FRAME_MS = 16;

function createPresenceMachine({ isIOS, setTimer = setTimeout, clearTimer = clearTimeout, ui }) {
  let mounted = false; let closing = false; let shownSeen = false; let pendingClose = false; let nativeGone = false;
  let timer = null; let motion = null;
  const clear = () => { if (timer != null) { clearTimer(timer); timer = null; } };
  const arm = (fn, ms) => { clear(); timer = setTimer(() => { timer = null; fn(); }, ms); };
  function finish() {
    clear();
    if (!closing) return;
    closing = false; pendingClose = false; nativeGone = false;
    ui.release();
    ui.consumerDismiss();
  }
  function done() {
    if (!closing) return;
    mounted = false; shownSeen = false;
    ui.mount(false);
    ui.dismissing();
    if (nativeGone) { finish(); return; }
    // iOS reports the end through the native onDismiss (the timer is only a safety net); Android has none: one frame.
    arm(finish, isIOS ? IOS_DISMISS_SAFETY_MS : ANDROID_FRAME_MS);
  }
  function beginClose(m) {
    closing = true; pendingClose = false;
    if (nativeGone) { done(); return; }
    arm(finish, ((m && m.closeMs) || 0) + CLOSE_SAFETY_MARGIN_MS);
    if (!m || m.closeMs === 0) { done(); return; }
    ui.close(m, (finished) => { if (finished) done(); });
  }
  return {
    setShown(shown, m) {
      motion = m;
      if (shown) {
        closing = false; pendingClose = false; nativeGone = false; clear();
        const fresh = !mounted;
        mounted = true;
        ui.mount(true);
        ui.open(m, fresh);
        return;
      }
      if (!closing && !mounted) { ui.release(); return; } // never on screen: the turn is free at once
      if (closing || pendingClose) return;
      if (!shownSeen && !nativeGone) {
        pendingClose = true;
        arm(() => { if (pendingClose) beginClose(motion); }, SHOW_SAFETY_MS);
        return;
      }
      beginClose(m);
    },
    nativeShown() { shownSeen = true; if (pendingClose) beginClose(motion); },
    nativeDismissed() {
      if (closing) { finish(); return; }
      if (mounted && shownSeen) nativeGone = true; // closed by the finger before the consumer closed it
    },
    dispose() { clear(); },
  };
}

module.exports = { createPresenceMachine, IOS_DISMISS_SAFETY_MS, SHOW_SAFETY_MS };
