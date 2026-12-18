'use strict';
// Ajustes > Widget: saving one of its two choices (widgetKind, widgetShowName) to the account. A failed save (offline,
// a refused write) must not LOOK saved: the control goes back and the person is told; only a saved choice refreshes
// the widget. updateUser: the account's metadata write (supabase.auth.updateUser). Pure CommonJS.
async function saveWidgetSetting({ updateUser, key, val, revert, onError, refresh }) {
  let err = null;
  try { ({ error: err } = (await updateUser({ data: { [key]: val } })) || {}); } catch (e) { err = e; }
  if (err) { revert(); onError(err); return false; }
  refresh();
  return true;
}

// Ajustes > Widget: which options the list shows (founder 2026-12-18: an option with nothing to show is not offered).
// available: the ids lib/widgetData availableKinds returned, or null when the data could not be read (then every option
// is listed, as before). 'shortcuts' is never hidden.
const ALL_KINDS = ['next', 'today', 'vial', 'level', 'shortcuts'];
function shownKinds(available) {
  if (!Array.isArray(available)) return ALL_KINDS.slice();
  return ALL_KINDS.filter((k) => k === 'shortcuts' || available.includes(k));
}
// The radio that LOOKS selected: the saved choice, or, when it is hidden, the one the widget falls back to (the next
// dose; Atalhos when that is hidden too). Display only: the saved choice is never rewritten.
function selectedKind(saved, shown) {
  return effectiveKind(saved, (k) => shown.includes(k));
}
// The ONE rule the screen and the widget share: the saved kind when it has content, else the next dose when that has
// content, else Atalhos (always has content). has(kind) -> boolean.
function effectiveKind(saved, has) {
  if (has(saved)) return saved;
  return has('next') ? 'next' : 'shortcuts';
}
// The caption under the preview follows the kind actually shown (lib/widgetData: discreet hides the compound name; Atalhos
// has no names, so no caption applies there). null = no caption.
function previewCaptionKey(showName, shownKind) {
  if (shownKind === 'shortcuts') return null;
  if (showName) return 'widget_preview_named';
  return shownKind === 'level' ? 'widget_preview_discreet_level' : 'widget_preview_discreet';
}
// The translation keys of the one note under the list: only the hidden options, grouped as the note reads (Próxima dose
// and Doses de hoje share a condition). [] when nothing is hidden.
function hiddenNoteKeys(shown) {
  const out = [];
  if (!shown.includes('next') || !shown.includes('today')) out.push('widget_hidden_active');
  if (!shown.includes('vial')) out.push('widget_hidden_vial');
  if (!shown.includes('level')) out.push('widget_hidden_level');
  return out;
}
function hiddenNote(shown, t) {
  const keys = hiddenNoteKeys(shown);
  if (!keys.length) return null;
  return String(t('widget_hidden_lead')).split('{list}').join(keys.map((k) => t(k)).join('; '));
}

module.exports = { previewCaptionKey, effectiveKind, saveWidgetSetting, shownKinds, selectedKind, hiddenNoteKeys, hiddenNote };
