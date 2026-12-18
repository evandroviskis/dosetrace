'use strict';
// Ajustes > Widget (WG-2..5, WG-30): synced profile keys, the row and the screen, theme tokens only, every string in six languages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load } = require('./helpers/translations');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const profileStore = require('../lib/profileStore');

test('widgetKind and widgetShowName are profile keys that sync (not excluded)', () => {
  assert.equal(profileStore.isProfileKey('widgetKind'), true);
  assert.equal(profileStore.isProfileKey('widgetShowName'), true);
  const ex = profileStore.EXCLUDED_KEYS;
  const has = (k) => (ex instanceof Set ? ex.has(k) : Array.isArray(ex) ? ex.includes(k) : false);
  assert.equal(has('widgetKind'), false);
  assert.equal(has('widgetShowName'), false);
});

test('a saved choice goes to the account and refreshes the widget; a failed save reverts the control, says so and refreshes nothing', async () => {
  const { saveWidgetSetting } = require('../lib/widgetSettings');
  const run = async (updateUser) => {
    const log = [];
    const ok = await saveWidgetSetting({ updateUser, key: 'widgetKind', val: 'today', revert: () => log.push('revert'), onError: (e) => log.push(['error', e && e.message]), refresh: () => log.push('refresh') });
    return { ok, log };
  };
  const sent = [];
  const good = await run(async (u) => { sent.push(u); return { error: null }; });
  assert.deepEqual(sent, [{ data: { widgetKind: 'today' } }], 'only the one key, merged by the account (never an array rebuilt from a stale read)');
  assert.deepEqual(good, { ok: true, log: ['refresh'] });
  assert.deepEqual(await run(async () => ({ error: new Error('offline') })), { ok: false, log: ['revert', ['error', 'offline']] });
  assert.deepEqual(await run(async () => { throw new Error('network'); }), { ok: false, log: ['revert', ['error', 'network']] });
  assert.deepEqual(await run(async () => undefined), { ok: true, log: ['refresh'] });
});

test('the screen saves both choices through that one function', () => {
  const src = read('screens/WidgetSettingsScreen.js');
  assert.match(src, /saveWidgetSetting\(/);
  assert.match(src, /save\('widgetKind'/);
  assert.match(src, /save\('widgetShowName'/);
});

test('the name switch is off by default and Nivel estimado carries the Premium mark and the notice slot', () => {
  const src = read('screens/WidgetSettingsScreen.js');
  assert.match(src, /useState\(false\);\n  const \[preview/);
  assert.match(src, /premium: true/);
  assert.match(src, /shownKind === 'level' && shown\.includes\('level'\) \? <WholeWordText style=\{s\.notice\}>\{t\('widget_level_notice'\)\}/);
});

test('the Settings row opens WidgetSettings and the screen is registered', () => {
  assert.match(read('screens/SettingsScreen.js'), /navigation\.navigate\('WidgetSettings'\)/);
  assert.match(read('App.js'), /<Stack\.Screen name="WidgetSettings" component=\{WidgetSettingsScreen\} \/>/);
});

test('both-theme sweep: the screen and the preview use theme tokens only (no raw colour)', () => {
  for (const f of ['screens/WidgetSettingsScreen.js', 'components/WidgetPreview.js']) {
    const src = read(f).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, `${f}: raw hex`);
    assert.doesNotMatch(src, /rgba?\(/, `${f}: raw rgb`);
    assert.doesNotMatch(src, /['"](white|black)['"]/, `${f}: white/black`);
    assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, `${f}: emoji`);
  }
});

test('every widget_ / settings_widget string the screen and the builder use exists in all six languages', () => {
  const { translations } = load();
  const used = new Set();
  for (const f of ['screens/WidgetSettingsScreen.js', 'components/WidgetPreview.js', 'lib/widgetData.js']) {
    for (const m of read(f).matchAll(/['"`]((?:widget_|settings_widget)[a-z0-9_]*)['"`]/g)) used.add(m[1]);
  }
  for (const k of ['widget_units', 'widget_vial_left', 'widget_vial_days']) { used.delete(k); used.add(`${k}_one`); used.add(`${k}_other`); }
  assert.ok(used.size > 30);
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) for (const k of used) assert.ok(translations[l][k], `${l}.${k}`);
});

test('the Nivel notice carries the approved wording (founder 2026-12-15, panel 8fdcd5b7): no placeholder tag, names the curve, says 1 small and up to 3 medium', () => {
  const { translations } = load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    const v = translations[l].widget_level_notice;
    assert.doesNotMatch(v, /^\[[^\]]+\]/, l);
    assert.ok(v.includes(translations[l].body_card_dosing_title), l + ' names the curve');
    assert.match(v, /\b1\b/, l);
    assert.match(v, /\b3\b/, l);
  }
  assert.strictEqual(translations.pt.widget_level_notice, 'O widget mostra os compostos que você escolheu por último em “Quantidade estimada no corpo”. O tamanho pequeno mostra 1 composto; o médio, até 3. Se o total combinado estiver ligado nessa curva, o widget mostra o total em uma só linha. Para mudar, escolha os compostos nessa curva.');
});

test('the preview tile title may take two lines so Estimated level is not clipped to an ellipsis (iPhone pass 2026-12-16)', () => {
  assert.match(read('components/WidgetPreview.js'), /<Text maxFontSizeMultiplier=\{1\} allowFontScaling=\{false\} style=\{s\.lblText\} numberOfLines=\{2\}>\{useShort \? v\.titleShort : v\.title\}<\/Text>/);
});
