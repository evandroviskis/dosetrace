'use strict';
// One-hand layout, blocks 5 and 6 (founder 2026-12-12): Edit profile sheet has Cancel on top and a
// full-width Save at the bottom; Settings has Sair and Excluir conta in separate cards with a clear gap.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

const SRC = read('screens/SettingsScreen.js');
const sheet = SRC.slice(SRC.indexOf('{/* EDIT PROFILE MODAL */}'), SRC.indexOf('COUNTRY PICKER'));
const nav = sheet.slice(sheet.indexOf('<View style={s.modalNav}>'), sheet.indexOf('<ScrollView {...profileLift.scrollProps}'));

test('ERG-13: Edit profile keeps Cancel on top and no Save in the top bar', () => {
  assert.match(nav, /t\('cancel'\)/);
  assert.doesNotMatch(nav, /t\('save'\)/);
  assert.doesNotMatch(nav, /onPress=\{saveProfile\}/);
});

test('ERG-14: a full-width Save at the bottom of the sheet runs the same saveProfile, after the scroll', () => {
  const i = sheet.indexOf('testID="profile-save-footer"');
  assert.ok(i > sheet.indexOf('</ScrollView>'));
  const blk = sheet.slice(i, i + 500);
  assert.match(blk, /onPress=\{saveProfile\}/);
  assert.match(blk, /t\('save'\)/);
  assert.equal((sheet.match(/saveProfile/g) || []).length, 1);
});

test('ERG-15: the bottom Save lifts above the keyboard on both platforms', () => {
  assert.match(sheet, /marginBottom: profileKbHeight > 0/);
  assert.match(SRC, /const profileKbIos = useKeyboardLift\(null, Platform\.OS !== 'android' && showEditProfile\)/);
  assert.match(SRC, /const profileKbHeight = Platform\.OS === 'android' \? profileLift\.kbHeight : profileKbIos\.kbHeight/);
});

test('ERG-16: Sair and Excluir conta are separate cards, a gap between them; delete in the risk token; handlers unchanged', () => {
  const a = SRC.indexOf('testID="settings-signout-card"');
  const b = SRC.indexOf('testID="settings-delete-card"');
  assert.ok(a > 0 && b > a);
  const signout = SRC.slice(a, b);
  const del = SRC.slice(b, b + 900);
  assert.match(signout, /onPress=\{handleSignOut\}/);
  assert.doesNotMatch(signout, /handleDeleteAccount/);
  assert.match(del, /onPress=\{handleDeleteAccount\}/);
  assert.match(del, /colors\.risk/);
  assert.match(SRC, /deleteCard: \{ marginTop: 44 \}/);
});

test('ERG-17: new styles use theme tokens only', () => {
  for (const k of ['modalFoot', 'modalSaveBtn', 'modalSaveText', 'deleteCard']) {
    const m = SRC.match(new RegExp(`  ${k}: \\{[^\\n]*\\}`))[0];
    assert.ok(!/#[0-9a-fA-F]{3,6}|'white'|'black'|rgba?\(/.test(m), k);
  }
});
