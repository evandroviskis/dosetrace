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

module.exports = { saveWidgetSetting };
