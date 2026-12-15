'use strict';
// dosetrace://widget/<name>?... : the widget's taps (docs/specs/widget-snapshot.md). Pure parsing and the screen each
// name opens. A widget link is never an auth link (App.js handleUrl ignores it) and never trusted by itself:
// lib/widgetActions checks the secret, the owner and the guards before it writes anything.
const PREFIX = 'dosetrace://widget/';
const NAMES = ['conclude', 'undo', 'today', 'vial', 'food', 'glucose', 'premium'];

function parseWidgetUrl(url) {
  const s = String(url || '');
  if (!s.startsWith(PREFIX)) return null;
  const rest = s.slice(PREFIX.length);
  const q = rest.indexOf('?');
  const name = (q < 0 ? rest : rest.slice(0, q)).replace(/\/+$/, '');
  if (!NAMES.includes(name)) return null;
  const params = {};
  if (q >= 0) {
    for (const part of rest.slice(q + 1).split('&')) {
      if (!part) continue;
      const i = part.indexOf('=');
      const k = i < 0 ? part : part.slice(0, i);
      let v = i < 0 ? '' : part.slice(i + 1);
      try { v = decodeURIComponent(v); } catch { /* keep the raw value */ }
      params[k] = v;
    }
  }
  return { name, params };
}

const tab = (screen, params) => (params ? { screen: 'MainTabs', params: { screen, params } } : { screen: 'MainTabs', params: { screen } });
// Where each link opens the app (the same navigation target shape as a notification tap: lib/notificationPlan).
function targetFor(name, { protocolId = null, insulin = false, take = false, day = null, ti = null, slot = null, nonce = Date.now(), tapMs = null } = {}) {
  switch (name) {
    case 'conclude':
      if (insulin) return tab('Today', { insulinSheet: { protocolId, nonce } });
      return protocolId == null ? tab('Today') : tab('Today', { focusDose: { protocolId, dayKey: day, ti, slotMs: slot, nonce, ...(take ? { take: true } : {}), ...(take && Number.isFinite(tapMs) ? { tapMs } : {}) } });
    case 'vial': return protocolId != null ? tab('Protocols', { openProtocolId: protocolId }) : tab('Protocols');
    case 'food': return { screen: 'FoodChat', params: { nonce } };
    case 'glucose': return tab('Today', { glucoseSheet: { nonce } });
    case 'premium': return { screen: 'Paywall', params: { nonce } };
    default: return tab('Today');
  }
}

module.exports = { PREFIX, NAMES, parseWidgetUrl, targetFor };
