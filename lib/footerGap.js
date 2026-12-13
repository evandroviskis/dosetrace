'use strict';
// The pinned bottom footers (sign-in, entry offer, paywall, Edit profile, the protocol form's Back / Next / Save)
// keep their buttons in the thumb's reach but not glued to the screen's edge (founder 2026-12-13): the page already
// keeps the system bar's inset under the footer (SafeAreaView: the gesture bar, or the 3-button navigation bar,
// 24 and 48 dp on the Android phones tried), and the footer adds this gap above it, the same on iPhone above the
// home indicator. Before: 8 (sign-in, paywall, Edit profile), 4 (entry offer), 6 (protocol form).
const FOOTER_GAP = 24;
// The distance from the screen's bottom edge to the footer's last button: the real inset plus the gap.
function footerBottomPad(bottomInset) {
  const inset = Number.isFinite(bottomInset) && bottomInset > 0 ? bottomInset : 0;
  return inset + FOOTER_GAP;
}
module.exports = { FOOTER_GAP, footerBottomPad };
