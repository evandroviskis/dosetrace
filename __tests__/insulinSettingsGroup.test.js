'use strict';
// DI-37 / DI-17, picture docs/design/diario-insulina-unidade-glicemia.html screen 3 (founder 2026-12-12): Ajustes
// has a "Diário de insulina" group, for an account with insulin in the diary, holding "Unidade da glicemia" and
// beside it "Lembretes" with its state ("Ativados"). Lembretes is the existing dose-reminders setting (one switch,
// never duplicated): the row shows it and opens it in Notificações.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ST = read('screens/SettingsScreen.js');

test('Ajustes: the Diário de insulina group exists only for an account with the diary; the four others never change', () => {
  assert.match(ST, /const INSULIN_GROUP = \{ key: 'insulin', labelKey: 'ins_set_group', sumKey: 'ins_set_group_sum' \};/);
  assert.match(ST, /const SETTINGS_GROUPS = \[\n  \{ key: 'account'/, 'the four stay as they were');
  assert.match(ST, /hasActiveInsulin\(getActiveProtocols\(/, 'the same rule the diary uses');
  assert.match(ST, /const groups = hasInsulin \? settingsGroupsWithInsulin\(\) : SETTINGS_GROUPS;/);
  assert.match(ST, /groups\.map\(g => renderGroupCard\(g\)\)/);
  assert.match(ST, /groups\.map\(g => \{/, 'the Fold list too');
  assert.match(ST, /insulin: renderInsulinBody,/);
  assert.match(ST, /insulin: true, privacy: true/, 'closed at first like the others');
});

test('Ajustes: the group holds the glucose unit and Lembretes, which is the existing dose-reminders switch (no second setting)', () => {
  const body = ST.slice(ST.indexOf('function renderInsulinBody()'), ST.indexOf('const GROUP_BODIES'));
  assert.match(body, /<GlucoseUnitRow s=\{s\} colors=\{colors\} t=\{t\}/);
  assert.match(body, /t\('ins_reminders_label'\)/);
  assert.match(body, /doseReminders \? t\('ins_set_rem_on'\) : t\('ins_set_rem_off'\)/);
  assert.match(body, /openGroupFor\('notifications', 'doseReminders'\)/);
  assert.doesNotMatch(body, /GradSwitch|toggleNotificationPref/, 'no second switch');
  assert.match(ST, /<View style=\{s\.row\} onLayout=\{onRowLayout\('doseReminders'\)\}>/, 'the switch it opens');
  // the old place is gone (rebuild = replace)
  const prefs = ST.slice(ST.indexOf('function renderAccountBody()'), ST.indexOf('function renderInsulinBody()'));
  assert.doesNotMatch(prefs, /GlucoseUnitRow/);
  assert.doesNotMatch(read('screens/components/GlucoseUnitRow.js'), /hasActiveInsulin|setShown/, 'the group decides, not the row');
});

test('Ajustes: the new texts exist in the six languages; pt is formal and as drawn', () => {
  const src = read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  const tr = mod.exports.translations;
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) for (const k of ['ins_set_group', 'ins_set_group_sum', 'ins_set_rem_on', 'ins_set_rem_off']) assert.ok(tr[l][k] && tr[l][k].length > 1, `${l}.${k}`);
  assert.equal(tr.pt.ins_set_group, 'Diário de medições');
  assert.equal(tr.pt.ins_set_rem_on, 'Ativados');
  assert.equal(tr.pt.ins_set_rem_off, 'Desativados');
  assert.equal(tr.pt.ins_reminders_label, 'Lembretes');
});
