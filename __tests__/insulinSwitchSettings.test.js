'use strict';
// DI-11 (protocol-page switch), DI-12 (no dose line on an insulin page), DI-26 (an insulin leaves by End, never
// Delete) and DI-17 (the glucose unit chosen once in Ajustes, one account key, stamped on new readings).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const PS = read('screens/ProtocolsScreen.js');
const ST = read('screens/components/GlucoseUnitRow.js');

test('DI-11: the switch changes only the mode (flag and kind), deletes nothing, asks nothing destructive', () => {
  const fn = PS.slice(PS.indexOf('function writeInsulinMode(p, fields) {'), PS.indexOf('// Drawn inside the new-protocol window'));
  assert.match(fn, /writeInsulinMode\(p, \{ is_insulin: null, insulin_kind: null, insulin_no_reminder: null \}\)/, 'off: NULL (clearable columns reach the cloud)');
  assert.match(fn, /writeInsulinMode\(p, \{ is_insulin: 1, insulin_kind: k \}\)/, 'on: the kind is asked');
  assert.ok(!/delete|Delete|purge|deleteDoseLog|deleteProtocol/.test(fn), 'nothing deleted');
  assert.match(PS, /<GradSwitch value=\{isInsulinProtocol\(p\)\} onValueChange=\{\(v\) => onInsulinSwitch\(p, v\)\}/);
  assert.match(PS, /onInsulinSwitch=\{switchInsulin\}/);
});

test('DI-12 / DI-26: an insulin page shows its kind, no dose block, and no Delete (End keeps its history)', () => {
  assert.match(PS, /\{isInsulinProtocol\(p\) \? t\('ins_kind_' \+ \(p\.insulin_kind \|\| 'other'\)\) :/);
  assert.match(PS, /\{!isInsulinProtocol\(p\) && doseRows\.filter\(Boolean\)\.length \?/);
  assert.match(PS, /deleteProtocol=\{isInsulinProtocol\(p\) \? null : deleteProtocol/);
});

test('DI-17: Ajustes holds the glucose unit (mg/dL or mmol/L), one key, reverted on a failed save', () => {
  const fn = ST.slice(ST.indexOf('async function save(next) {'), ST.indexOf('if (!shown) return null;'));
  assert.match(fn, /supabase\.auth\.updateUser\(\{ data: \{ glucose_unit: next \} \}\)/);
  assert.match(fn, /setUnit\(before\)/);
  assert.match(read('screens/SettingsScreen.js'), /<GlucoseUnitRow s=\{s\} colors=\{colors\} t=\{t\}/);
  assert.match(ST, /items=\{\[\{ key: 'mg\/dL', label: 'mg\/dL' \}, \{ key: 'mmol\/L', label: 'mmol\/L' \}\]\}/);
  const today = read('screens/TodayScreen.js');
  assert.match(today, /setGlucoseUnit\(glucoseUnitOf\(user\.user_metadata && user\.user_metadata\.glucose_unit\)\)/, 'Today stamps the chosen unit on new readings');
});
