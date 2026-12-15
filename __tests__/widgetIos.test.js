'use strict';
// Widget package B (iPhone, docs/specs/widget-plano.md section 1 and 7; WG-29, WG-30, WG-31, WG-38): the WidgetKit
// extension's repeatable setup, its colours (one source with lib/theme.js), its generated strings, the EAS Update
// fingerprint and the native bridge's contract.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('app.json: apple-targets plugin, team id and the App Group on the app (WG-38)', () => {
  const a = require('../app.json').expo;
  assert.ok(a.plugins.includes('@bacons/apple-targets'));
  assert.match(a.ios.appleTeamId, /^[A-Z0-9]{10}$/);
  assert.deepEqual(a.ios.entitlements['com.apple.security.application-groups'], ['group.io.outcom.dosetrace']);
  assert.equal(a.ios.bundleIdentifier, 'io.outcom.dosetrace');
  assert.equal(a.ios.deploymentTarget, undefined);
});

test('the apple-targets version is pinned exactly', () => {
  const v = require('../package.json').dependencies['@bacons/apple-targets'];
  assert.match(v, /^\d+\.\d+\.\d+$/);
});

test('the extension config: one widget target on the same App Group, iOS 16.4', () => {
  const cfg = require('../targets/widget/expo-target.config.js')({ ios: { entitlements: require('../app.json').expo.ios.entitlements } });
  assert.equal(cfg.type, 'widget');
  assert.equal(cfg.deploymentTarget, '16.4');
  assert.deepEqual(cfg.entitlements['com.apple.security.application-groups'], ['group.io.outcom.dosetrace']);
  assert.equal(cfg.bundleIdentifier, '.widget');
});

test('the EAS Update fingerprint watches targets/ (a Swift change must change the runtime)', () => {
  const f = require('../fingerprint.config.js');
  assert.ok(f.extraSources.some((s) => s.type === 'dir' && s.filePath === 'targets'));
});

function hexes(block) {
  const out = {};
  for (const m of block.matchAll(/\b(raised|well|line|ink|ink2|ink3|onInk|data|ok|attention):\s*'(#[0-9A-Fa-f]{6})'/g)) if (!out[m[1]]) out[m[1]] = m[2].toUpperCase();
  return out;
}

test('Palette.swift has the same colours as lib/theme.js, light and dark (WG-29)', () => {
  const theme = read('lib/theme.js');
  const light = hexes(theme.slice(theme.indexOf('export const LIGHT'), theme.indexOf('export const DARK')));
  const dark = hexes(theme.slice(theme.indexOf('export const DARK'), theme.indexOf('export const DARK') + 6000));
  const swift = read('targets/widget/Palette.swift');
  const parse = (name) => {
    const block = swift.slice(swift.indexOf(`static let ${name} = Palette(`), swift.indexOf('))', swift.indexOf(`static let ${name} = Palette(`)) + 2);
    const o = {};
    for (const m of block.matchAll(/(\w+): rgb\(0x([0-9A-Fa-f]{6})(?:, ([0-9.]+))?\)/g)) o[m[1]] = '#' + m[2].toUpperCase();
    return o;
  };
  for (const [name, tokens] of [['light', light], ['dark', dark]]) {
    const sw = parse(name);
    for (const k of ['raised', 'well', 'line', 'ink', 'ink2', 'ink3', 'onInk', 'data', 'ok', 'attention']) assert.equal(sw[k], tokens[k], `${name}.${k}`);
  }
});

test('NeutralStrings.swift is generated from translations.js and up to date (WG-30)', () => {
  const { render, target } = require('../scripts/widget-ios-strings.cjs');
  assert.equal(fs.readFileSync(target, 'utf8'), render());
  const { translations } = require('./helpers/translations').load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(translations[l].widget_neutral_body && translations[l].widget_gallery_desc, l);
  }
});

test('no emoji and no user-facing string literal in the Swift views (WG-31; texts come from the snapshot)', () => {
  for (const f of ['Views.swift', 'Snapshot.swift', 'DoseTraceWidget.swift', 'Icons.swift', 'Palette.swift']) {
    const src = read(`targets/widget/${f}`);
    assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, f);
  }
  // Text(...) only ever shows snapshot fields, never a quoted literal of ours (the string interpolation of values is fine).
  const views = read('targets/widget/Views.swift');
  const literals = [...views.matchAll(/Text\("([^"\\]*)"\)/g)].map((m) => m[1]);
  assert.deepEqual(literals.filter((s) => /[A-Za-z]{3,}/.test(s.replace(/\\\([^)]*\)/g, ''))), []);
});

test('the native module (iPhone): writeSnapshot, clear, the App Group file, the reload', () => {
  const swift = read('modules/dt-widget/ios/DtWidgetModule.swift');
  assert.match(swift, /Name\("DtWidget"\)/);
  assert.match(swift, /Function\("writeSnapshot"\)/);
  assert.match(swift, /Function\("clear"\)/);
  assert.match(swift, /group\.io\.outcom\.dosetrace/);
  assert.match(swift, /reloadAllTimelines/);
  assert.match(swift, /completeFileProtectionUntilFirstUserAuthentication/);
  assert.match(fs.readFileSync(path.join(root, 'targets/widget/Snapshot.swift'), 'utf8'), /group\.io\.outcom\.dosetrace/);
  assert.deepEqual(require('../modules/dt-widget/expo-module.config.json').apple.modules, ['DtWidgetModule']);
});

test('the extension reads exactly the fields of the frozen contract (nothing outside lib/widgetSchema.js ALLOW)', () => {
  const { ALLOW } = require('../lib/widgetSchema');
  const swift = read('targets/widget/Snapshot.swift');
  const view = swift.slice(swift.indexOf('struct SnapView'), swift.indexOf('// What one timeline entry'));
  const fields = [...view.matchAll(/^\s+var (\w+):/gm)].map((m) => m[1]);
  for (const f of fields) assert.ok(f in ALLOW.view, `SnapView.${f} is not in the contract`);
  for (const f of ['kind', 'state', 'icon', 'title', 'body', 'time', 'button', 'undo', 'rows', 'levels', 'buttons']) assert.ok(fields.includes(f), f);
});
