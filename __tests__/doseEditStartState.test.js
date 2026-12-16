'use strict';
// "Alterar horario" opened on a dose of Dec 13 turned into "now" after many folds: the sheet started with at = Date.now()
// and only the next render reset it to the dose's own time; the first render already looked "changed", so it wrote a draft
// with the time of NOW, and a remount in that instant took it back. The start state must be the dose's own, never "now".
const test = require('node:test');
const assert = require('node:assert/strict');
const { initialEditState, editChanged } = require('../lib/doseEdit');

const log = { id: 15, logged_at: '2026-12-13T06:09:18.302Z', dose_amount: 1 };
const NOW = Date.parse('2026-12-16T23:29:09.600Z');

test('time edit: with nothing kept the start is the dose time, not now', () => {
  const s = initialEditState({ mode: 'time', log }, null, '1', NOW);
  assert.equal(s.at, Date.parse(log.logged_at));
  assert.equal(s.text, '1');
});

test('the first render is not a change: nothing is written to the draft', () => {
  for (const mode of ['time', 'dose']) {
    const edit = { mode, log };
    const s = initialEditState(edit, null, '1', NOW);
    assert.equal(editChanged(edit, s.at, s.text, '1'), false, mode);
  }
});

test('a kept state wins over the start state', () => {
  const k0 = { at: Date.parse('2026-12-12T10:00:00Z'), text: '2' };
  const s = initialEditState({ mode: 'time', log }, k0, '1', NOW);
  assert.equal(s.at, k0.at);
  assert.equal(s.text, '2');
  assert.equal(editChanged({ mode: 'time', log }, s.at, s.text, '1'), true);
});

test('an unreadable logged_at falls back to now; a picked time or a typed dose is a change', () => {
  assert.equal(initialEditState({ mode: 'time', log: { id: 1, logged_at: 'x' } }, null, '', NOW).at, NOW);
  assert.equal(editChanged({ mode: 'time', log }, Date.parse(log.logged_at) + 60000, '1', '1'), true);
  assert.equal(editChanged({ mode: 'dose', log }, Date.parse(log.logged_at), '3', '1'), true);
});
