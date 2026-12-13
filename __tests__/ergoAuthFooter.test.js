'use strict';
// One-hand layout, block 1 (founder 2026-12-12, docs/design/ergonomia-polegar.html): on the sign-in /
// create-account screen the form scrolls above and the main button, "or", Google and Apple sit in a fixed
// block at the bottom. Store buttons keep their look; only their place changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

const SRC = read('screens/AuthScreen.js');
const main = SRC.slice(SRC.indexOf('  return (\n    <SafeAreaView style={s.container}>\n      <ScrollView\n        {...kb.scrollProps}'));
const scrollEnd = main.indexOf('</ScrollView>');
const scroll = main.slice(0, scrollEnd);
const footer = main.slice(scrollEnd, main.indexOf('{sheets}'));

test('ERG-1: the main button, Google and Apple are in the fixed footer, outside the ScrollView', () => {
  assert.match(footer, /testID="auth-footer"/);
  for (const frag of ['onPress={handleAuth}', 'signInWithGoogle', '<AppleSignInButton', "t('onboarding_or')"]) {
    assert.ok(footer.includes(frag), `footer has ${frag}`);
    assert.ok(!scroll.includes(frag), `scroll lacks ${frag}`);
  }
});

test('ERG-2: footer order is main button, "or", Google, Apple', () => {
  const i = (x) => footer.indexOf(x);
  assert.ok(i('onPress={handleAuth}') < i("t('onboarding_or')"));
  assert.ok(i("t('onboarding_or')") < i('signInWithGoogle'));
  assert.ok(i('signInWithGoogle') < i('<AppleSignInButton'));
});

test('ERG-3: Apple stays offered with Google (guideline 4.8) and the form fields stay in the scroll', () => {
  assert.match(footer, /<AppleSignInButton/);
  assert.match(footer, /signInWithGoogle/);
  assert.match(scroll, /<AuthField/);
  assert.match(scroll, /switchMode\(isSignIn \? 'create' : 'signin'\)/);
});

test('ERG-4: the footer lifts above the open keyboard through the existing hook (main button stays reachable)', () => {
  assert.match(footer, /kb\.kbHeight/);
  assert.match(footer, /marginBottom/);
  assert.match(read('components/useKeyboardLift.js'), /kbHeight: enabled \? kbHeight : 0/);
});

test('ERG-5: footer uses theme tokens only', () => {
  const m = SRC.match(/  footer: \{[^\n]*\}/)[0];
  assert.ok(!/#[0-9a-fA-F]{3,6}|'white'|'black'|rgba?\(/.test(m));
  assert.match(m, /c\.ground/);
});

test('ERG-6: nothing of the form hides behind the pinned footer at rest (iPhone Duo 2026-12-13: "Criar conta" half cut)', () => {
  // A fixed 32 spacer under the last link made the content taller than the viewport by more than the link's own
  // height on the Duo, so at rest the link sat half under the footer. The scroll ends at the link (a small
  // content padding only) and the keyboard spacer stays the only extra room.
  assert.ok(!/<View style=\{\{ height: 32 \}\} \/>/.test(scroll), 'no fixed 32 spacer in the form scroll');
  assert.match(scroll, /\{kb\.spacer\}/);
  assert.match(SRC, /  body: \{[^\n]*paddingBottom: 8[^\n]*\}/);
});
