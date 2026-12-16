'use strict';
// Senior review of 22871e31, fix 3: the root slot has ONE owner. Two root sheets wanted in the same render used
// to get the slot together (both timers fired with no Modal open yet) — two Modals at once, the freeze again.
const test = require('node:test');
const assert = require('node:assert/strict');
const { installFakeReact, mount } = require('./helpers/hookRuntime');
const { read } = require('./helpers/extractFn');
installFakeReact({ os: 'ios' });
const sp = require('../lib/sheetPresence');

test('3 two hooks wanted in the same render: exactly one gets the slot; the other when the owner is no longer wanted', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = mount(() => sp.useRootSheetSlot({ title: 'a' }));
  const b = mount(() => sp.useRootSheetSlot({ title: 'b' }));
  t.mock.timers.tick(700);
  const shown = [a.value, b.value].filter(Boolean);
  assert.equal(shown.length, 1, 'one slot, one owner');
  assert.equal(shown[0].title, 'a', 'the first asked keeps it');
  t.mock.timers.tick(5000);
  assert.equal(b.value, null, 'the other keeps waiting while the owner holds it');
  a.unmount(); // the owner is no longer wanted
  t.mock.timers.tick(699);
  assert.equal(b.value, null);
  t.mock.timers.tick(1);
  assert.equal(b.value && b.value.title, 'b', 'then it gets its turn, after the settle time');
  b.unmount();
});

test('3 an owner that stops being wanted frees the slot for a later request', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = mount((p) => sp.useRootSheetSlot(p), { title: 'a' });
  t.mock.timers.tick(700);
  assert.equal(a.value.title, 'a');
  a.rerender(null); // no longer wanted
  assert.equal(a.value, null);
  const c = mount(() => sp.useRootSheetSlot({ title: 'c' }));
  t.mock.timers.tick(700);
  assert.equal(c.value.title, 'c');
  c.unmount(); a.unmount();
});

test('3 App: the dropped-edit sheet also waits for the onboarding sheet (never two at once)', () => {
  const app = read('App.js');
  const i = app.indexOf('const droppedSheet =');
  assert.match(app.slice(i, i + 200), /!obSheet/);
});
