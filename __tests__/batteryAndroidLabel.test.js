'use strict';
// Ads session 2026-12-01, video 10 (reminders, Android): the Reminders conversation told Italian users
// to pick "Senza restrizioni", but Android 15 in it-IT names the option "Senza limitazioni". The name
// the app asks the user to choose must be the one the Android battery screen shows, in every language
// (labels read on the virtual Android 15 screens during the video 10 takes).
const test = require('node:test');
const assert = require('node:assert/strict');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const ANDROID = { en: 'Unrestricted', pt: 'Sem restrições', es: 'Sin restricciones', fr: 'Sans restriction', de: 'Uneingeschränkt', it: 'Senza limitazioni' };

for (const [l, name] of Object.entries(ANDROID)) {
  test(l + ': the battery option named by the app is the one Android shows', () => {
    assert.equal(T[l].rc_battery_ok, name);
    assert.ok(T[l].today_alert_battery_body.includes(name), T[l].today_alert_battery_body);
  });
}

test('it: no screen still says "restrizioni" for the battery (except the Samsung name, RS-14)', () => {
  // Samsung One UI in it-IT does say "Senza restrizioni" (S25 2026-12-03): only the Samsung keys may.
  const SAMSUNG_KEYS = new Set(['it.rc_battery_ok_samsung', 'it.today_alert_battery_body_samsung']);
  const hits = [];
  const walk = (v, k) => { if (typeof v === 'string') { if (/restrizion/i.test(v) && !SAMSUNG_KEYS.has(k)) hits.push(k); } else if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) walk(vv, k + '.' + kk); };
  walk(T.it, 'it');
  assert.deepEqual(hits, []);
});
