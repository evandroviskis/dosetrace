'use strict';
// Founder 2026-12-13: welcome screen, the logo's centre at about 45% of the screen height, never over "Começar".
const test = require('node:test');
const assert = require('node:assert/strict');
const { welcomeHeadTop, WELCOME_LOGO_SIZE, WELCOME_CLEARANCE, WELCOME_MIN_TOP } = require('../lib/welcomeLayout');
const { read } = require('./helpers/extractFn');

const centreFraction = (top, originY, H) => (originY + top + WELCOME_LOGO_SIZE / 2) / H;

test('tall screens (iPhone, closed Fold, regular Android): the logo centre lands on 45% of the height', () => {
  for (const [H, originY, availableHeight] of [[956, 100, 700], [960, 70, 740], [915, 66, 690], [1000, 60, 800]]) {
    const top = welcomeHeadTop({ windowHeight: H, originY, availableHeight, blockHeight: 380 });
    assert.ok(Math.abs(centreFraction(top, originY, H) - 0.45) < 0.01, `H ${H}: ${top}`);
    assert.ok(top + 380 + WELCOME_CLEARANCE <= availableHeight, 'clear of the footer');
  }
});

test('short screens (Duo, open Fold landscape-like heights): the block is held back and never reaches Começar', () => {
  for (const [H, originY, availableHeight] of [[720, 60, 470], [600, 40, 400], [700, 50, 420]]) {
    const top = welcomeHeadTop({ windowHeight: H, originY, availableHeight, blockHeight: 380 });
    assert.ok(top >= WELCOME_MIN_TOP);
    assert.ok(top + 380 <= availableHeight - WELCOME_CLEARANCE || top === WELCOME_MIN_TOP, `H ${H}: ${top}`);
  }
});

test('it is lower than the old fixed 114 on a tall screen, and unmeasured input falls back to the old value', () => {
  assert.ok(welcomeHeadTop({ windowHeight: 956, originY: 100, availableHeight: 700, blockHeight: 380 }) > 114);
  assert.equal(welcomeHeadTop({ windowHeight: NaN, originY: 0, availableHeight: 0, blockHeight: 0 }), 114);
  assert.equal(welcomeHeadTop({}), 114);
});

test('the welcome screen uses the layout function and measures its own block', () => {
  const src = read('screens/OnboardingFlowScreen.js');
  assert.match(src, /from '\.\.\/lib\/welcomeLayout'/);
  assert.match(src, /welcomeHeadTop\(/);
  assert.match(src, /paddingTop: welcomeTop/);
});
