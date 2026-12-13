'use strict';
// Protocol sheet: when the name block is scrolled into view. Only for a new protocol, while the compound
// suggestions or the insulin question show; an Edit opens at the top (iPhone 2026-12-12: the saved name made
// the suggestions show on open and the sheet came up scrolled past "Qual e o composto?").
function nameBlockScrollWanted({ showModal, insQShown, suggShown, editingId }) {
  return !!showModal && !editingId && !!(insQShown || suggShown);
}
module.exports = { nameBlockScrollWanted };
