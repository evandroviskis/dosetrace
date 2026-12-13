'use strict';
// Protocol sheet: when the name block is scrolled into view. Only for a new protocol, while the compound
// suggestions or the insulin question show; an Edit opens at the top (iPhone 2026-12-12: the saved name made
// the suggestions show on open and the sheet came up scrolled past "Qual e o composto?").
function nameBlockScrollWanted({ showModal, insQShown, suggShown, editingId }) {
  return !!showModal && !editingId && !!(insQShown || suggShown);
}
// Where the sheet scrolls to for the name block: its top (8 under the edge) when the block and the insulin question
// fit the visible part, else just far enough for the question's bottom (with 8 of room) to show. questionBottom and
// viewHeight are in the content's and the scroll view's own units; 0 = not measured (the name block to the top).
function nameBlockScrollY({ nameTop = 0, questionBottom = 0, viewHeight = 0 } = {}) {
  const top = Math.max(0, nameTop - 8);
  if (!(questionBottom > 0) || !(viewHeight > 0)) return top;
  return Math.max(top, questionBottom - viewHeight + 8);
}
// The keyboard opened while the insulin question or the suggestions were already showing (the effect on those
// two only ran when they appeared): scroll the name block into view again. Name step only (the dose field's
// keyboard must not pull the sheet back to the name), new protocol only.
function nameBlockScrollOnKeyboard({ showModal, insQShown, suggShown, editingId, step, kbOpen }) {
  return !!kbOpen && step === 1 && nameBlockScrollWanted({ showModal, insQShown, suggShown, editingId });
}
module.exports = { nameBlockScrollWanted, nameBlockScrollY, nameBlockScrollOnKeyboard };
