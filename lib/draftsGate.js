'use strict';
// The app's gate for the phone's sheet drafts (DM-27), derived in the render, never set from an effect: a sign-in must not render the signed-in
// tree for one frame, then the boot screen, then the tree again (that lost the link result, the update invite and the widget-sync restart).
// Open when the app is not loading and either nobody is signed in, or the effect already opened it for
// this user (read finished or the 1.5 s timer), or the phone's drafts for this user are already read (same user / token refresh).
function draftsGateOpen({ loading, userId, openFor, ready }) {
  if (loading) return false;
  return !userId || openFor === userId || !!ready;
}
module.exports = { draftsGateOpen };
