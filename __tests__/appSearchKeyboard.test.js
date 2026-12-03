'use strict';
// B2 / AS-20 (Fold emulator fold7 folded, 2026-12-02, release APK 8f50be9b with Expo 58): the search's
// result list was not shortened for the keyboard, so the last results and "Mostrar mais" sat behind it
// (docs/evidence/app-search/fold-fechado-fim-da-lista-atras-do-teclado-escuro.png). Under Expo 58 the
// app is edge to edge on Android, and adjustResize no longer shrinks the window for the keyboard; the
// S25 check of 2026-11-26 (older SDK) still had the window resized. The food chat composer, which
// stays above the keyboard on this branch, uses a KeyboardAvoidingView with behavior "padding" on both
// platforms; the search list does the same. Padding only covers the part of the view the keyboard
// really overlaps, so where a window is still resized it adds nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('AS-20 (B2): the search result list sits in a KeyboardAvoidingView that pads on Android too', () => {
  const s = code('screens/AppSearchScreen.js');
  assert.match(s, /import \{[^}]*\bKeyboardAvoidingView\b[^}]*\} from 'react-native';/);
  const kav = s.match(/<KeyboardAvoidingView style=\{s\.(\w+)\} behavior="padding">\s*<ScrollView\b[\s\S]*?<\/ScrollView>\s*<\/KeyboardAvoidingView>/);
  assert.ok(kav, 'the ScrollView is the child of a KeyboardAvoidingView with behavior "padding" on every platform');
  assert.equal((s.match(/<KeyboardAvoidingView\b/g) || []).length, 1, 'one keyboard mechanism');
  // React Native writes the keyboard height into that view's paddingBottom: its own style carries no
  // bottom padding to be overwritten (sheetInset lesson), and it fills the space under the field.
  const style = s.match(new RegExp(`\\n\\s*${kav[1]}: (\\{[^}]*\\})`));
  assert.ok(style, `style ${kav[1]}`);
  assert.match(style[1], /flex: 1/);
  assert.doesNotMatch(style[1], /padding/);
});

test('AS-20 (B2): the same mechanism as the food chat composer, which stays above the keyboard on Android', () => {
  assert.match(code('screens/FoodChatScreen.js'), /<KeyboardAvoidingView style=\{s\.flex\} behavior="padding"/);
});
