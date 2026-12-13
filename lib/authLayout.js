'use strict';
// Sign-in / create-account page with a pinned footer (docs/review/ergonomia-polegar.md block 1): when the form
// does not fit above the pinned block (iPhone Duo 2026-12-13: "Criar conta" half under the Entrar button at
// rest), the page tightens its vertical gaps so everything shows without scrolling. The comparison is between the
// form's natural height (measured while not tightened, keyboard closed) and the room above the footer (keyboard
// closed), so it never flips back and forth and the keyboard never decides it.
function authCompact({ naturalHeight = 0, viewHeight = 0 } = {}) {
  return naturalHeight > 0 && viewHeight > 0 && naturalHeight > viewHeight + 0.5;
}
module.exports = { authCompact };
