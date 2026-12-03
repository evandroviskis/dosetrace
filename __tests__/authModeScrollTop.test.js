'use strict';
// Found on the iPhone Duo simulator 2026-12-03 (OB-25 dark walk): on "Tudo pronto!" scrolled down to
// "Já tem uma conta? Entrar", the sign-in form opened at the same scroll offset, its "Entrar" title cut
// off at the top of the screen. Switching between Criar conta and Entrar is a new page: it opens at the top.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read, sliceBlock } = require('./helpers/extractFn');

const SRC = read('screens/AuthScreen.js');

test('AMS-1: switching between Criar conta and Entrar scrolls the page back to the top', () => {
  assert.match(SRC, /const scrollRef = useRef\(null\);/);
  assert.match(SRC, /const kb = useKeyboardLift\(scrollRef\);/);
  const sw = SRC.slice(SRC.indexOf('const switchMode = '), SRC.indexOf('\n', SRC.indexOf('const switchMode = ')));
  assert.match(sw, /scrollRef\.current\.scrollTo\(\{ y: 0, animated: false \}\)/);
});
