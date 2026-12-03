'use strict';
// MR-11 (docs/specs/meal-reminders.md), found on the Fold emulator 2026-12-02
// (docs/evidence/meal-reminders/fold-aberto-pergunta-jantar-claro.png): "Registrar" on a meal reminder
// opened the meal question AND the 20:00 three-button question. Cause: foodTapParams gives a meal tap a
// nonce (so a repeat tap still acts) and the food chat opened the 20:00 question on ANY nonce. The same
// nonce made the 20:00 reminder's own "Log it" button show the three-button question again, without
// logging onto the question's day (DV-197 / FL-40). The chat now reads its route params through one pure
// rule, foodChatIntent.
process.env.TZ = 'America/New_York';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const plan = require('../lib/notificationPlan');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const at = (dayKey, hm) => { const [y, mo, d] = dayKey.split('-').map(Number); const [h, mi] = hm.split(':').map(Number); return new Date(y, mo - 1, d, h, mi).getTime(); };
const mealResp = (action, day = '2026-12-02', hm = '1930', meal = { at: '19:30', kind: 'dinner' }) => ({ actionIdentifier: action, notification: { request: { identifier: `food-log-${day}-${hm}`, content: { data: { type: 'food_log', dayKey: day, meal } } } } });
const eveningResp = (action, day = '2026-12-02') => ({ actionIdentifier: action, notification: { request: { identifier: `food-log-${day}`, content: { data: { type: 'food_log', dayKey: day } } } } });
const BODY = 'expo.modules.notifications.actions.DEFAULT';

test('MR-11 Fold 2026-12-02: a meal reminder (Log or body) opens only the meal question, never the 20:00 question', () => {
  const now = at('2026-12-02', '20:31');
  for (const a of ['FOOD_LOG_IT', BODY]) {
    const intent = plan.foodChatIntent(plan.foodTapParams(mealResp(a), now), '2026-12-02');
    assert.equal(intent.evening, null, `${a}: no 20:00 question`);
    assert.deepEqual(intent.meal, { at: '19:30', kind: 'dinner' });
    assert.equal(intent.day, '2026-12-02');
    assert.equal(intent.logDay, null, 'today: no "logging for" chip');
    assert.equal(intent.focus, true);
  }
  // Last night's dinner reminder tapped after midnight logs onto last night, still without the 20:00 question.
  const late = plan.foodChatIntent(plan.foodTapParams(mealResp('FOOD_LOG_IT', '2026-12-01'), at('2026-12-02', '00:40')), '2026-12-02');
  assert.equal(late.evening, null);
  assert.equal(late.day, '2026-12-01');
  assert.equal(late.logDay, '2026-12-01');
});

test('MR-11: the 20:00 reminder body still opens the three-button question about its day', () => {
  const now = at('2026-12-02', '20:05');
  assert.deepEqual(plan.foodChatIntent(plan.foodTapParams(eveningResp(BODY), now), '2026-12-02'), { evening: '2026-12-02', meal: null, day: null, logDay: null, focus: false });
  // Next morning, last night's question asks about yesterday (FL-40).
  assert.equal(plan.foodChatIntent(plan.foodTapParams(eveningResp(BODY, '2026-12-01'), at('2026-12-02', '08:00')), '2026-12-02').evening, '2026-12-01');
  // A bare nonce (no day) asks about today.
  assert.equal(plan.foodChatIntent({ nonce: 5 }, '2026-12-02').evening, '2026-12-02');
});

test('DV-197 / FL-40: the 20:00 reminder "Log it" opens the composer on the question\'s day, not the three-button question again', () => {
  const tonight = plan.foodChatIntent(plan.foodTapParams(eveningResp('FOOD_LOG_IT'), at('2026-12-02', '20:05')), '2026-12-02');
  assert.deepEqual(tonight, { evening: null, meal: null, day: null, logDay: null, focus: true });
  const afterMidnight = plan.foodChatIntent(plan.foodTapParams(eveningResp('FOOD_LOG_IT', '2026-12-01'), at('2026-12-02', '00:30')), '2026-12-02');
  assert.equal(afterMidnight.evening, null);
  assert.equal(afterMidnight.logDay, '2026-12-01', 'the meal lands on last night, as the in-chat Log it does');
});

test('foodChatIntent: no params / plain opens (heroes, book page) do nothing', () => {
  assert.equal(plan.foodChatIntent(null, '2026-12-02'), null);
  assert.equal(plan.foodChatIntent({}, '2026-12-02'), null);
  assert.equal(plan.foodChatIntent({ source: 'food_hero' }, '2026-12-02'), null);
});

test('MR-11: the food chat reads its route params only through foodChatIntent (no 20:00 question on any nonce)', () => {
  const src = read('screens/FoodChatScreen.js');
  assert.match(src, /foodChatIntent\(routeParams, localISO\(\)\)/);
  assert.doesNotMatch(src, /if \(eveningNonce == null && eveningParam == null\) return;/, 'the old rule opened the 20:00 question on a meal tap');
  assert.doesNotMatch(src, /if \(!logItNonce \|\| !mealParam/, 'one effect decides, from foodChatIntent');
});
