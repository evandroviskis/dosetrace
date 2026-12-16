'use strict';
// A-119 DL-102 / AD-77: the emailed confirmation / magic link, as plain logic (App.js passes the real
// functions; behaviour-tested in __tests__/a119LinkSignIn.test.js).
//   - the phone has a session: App.js never gets here (the link is verified in an isolated client and the flag
//     stays off; shouldArmLinkSignIn is false for it too);
//   - no session AND the session read finished without error: the link sign-in is the person's own,
//     so the flag is armed around the exchange (the phone becomes the active one) and always ended;
//   - the session read FAILED: a read error counts as a session (lib/recoveryLink.js mainHasSession,
//     "never a takeover on a maybe"), so the flag is not armed.
// sessionResult = { session, error } as read from getSession (error truthy when the read failed).
const { beginExplicitSignIn, endExplicitSignIn } = require('./explicitSignIn');

function hasLinkSession(sessionResult) {
  return !!(sessionResult && sessionResult.session && sessionResult.session.user);
}
function shouldArmLinkSignIn(sessionResult) {
  return !hasLinkSession(sessionResult) && !(sessionResult && sessionResult.error);
}

// d: { url, sessionResult, exchange(url) } → what exchange returned ({ ok } or { error })
async function confirmLinkSignIn(d) {
  const arm = shouldArmLinkSignIn(d.sessionResult);
  if (arm) beginExplicitSignIn();
  try {
    return await d.exchange(d.url);
  } finally {
    if (arm) endExplicitSignIn(); // the flag also expires by itself
  }
}

module.exports = { confirmLinkSignIn, hasLinkSession, shouldArmLinkSignIn };
