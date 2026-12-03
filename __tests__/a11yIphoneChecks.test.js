'use strict';
// Found on the iPhone simulator 2026-12-03 while proving RS-11 and FR-9 from the iOS accessibility tree
// (+qa, pt, local Release build):
// 1. RS-11, largest Dynamic Type (accessibility-extra-extra-extra-large): the reminder conversation's top
//    bar let "Fechar" and "1 de 1" grow to about 3x, so the title between them had ~25 points and
//    "Lembretes" broke inside the word ("Le / mb / ret / es"). The bar's three texts now stop at 1.4x,
//    the nav-bar ceiling every other bar of the app uses (Settings, legal sheets, food chat); the bubbles
//    and chips keep growing in full.
// 2. FR-9: the person's own message in the food chat, once logged, was a disabled button, so VoiceOver
//    read it as "1 pote de iogurte natural, banana, esmaecido" (TalkBack: "desativado"). A logged message
//    is plain text now; it still opens the remove question while it is pending or failed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('RS-11 largest text: the conversation bar (Fechar, title, step count) stops at 1.4x like every bar', () => {
  const src = read('components/ReminderConversation.js');
  assert.match(src, /const BAR_MAX_SCALE = 1\.4;/);
  const head = src.slice(src.indexOf('<View style={s.head}>'), src.indexOf('<View style={s.bar}>'));
  assert.ok(head.length > 0, 'the bar is found');
  const texts = head.match(/<WholeWordText[^>]*>/g) || [];
  assert.equal(texts.length, 3, 'Fechar, the title and the step count');
  for (const tag of texts) assert.match(tag, /maxScale=\{BAR_MAX_SCALE\}/, tag);
  // the conversation itself still grows in full
  const body = src.slice(src.indexOf('<ScrollView'));
  assert.doesNotMatch(body, /maxScale=\{BAR_MAX_SCALE\}/, 'bubbles and chips are never capped');
});

test('FR-9: a logged message is never read as a dimmed control', () => {
  const src = read('screens/FoodChatScreen.js');
  const user = src.slice(src.indexOf("case 'user':"), src.indexOf("case 'quota_wait':"));
  assert.ok(user.length > 0);
  assert.doesNotMatch(user, /disabled=\{/, 'no disabled state on the person\'s own words');
  // pending or failed rows still open the remove question; a logged one does nothing
  assert.match(user, /onPress=\{fixed \? undefined : \(\) => confirmRemove\(x\.rowId, x\.status\)\}/);
  assert.match(user, /const fixed = x\.status === 'done' \|\| x\.status === 'too_old';/);
});
