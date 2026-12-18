'use strict';
// Council 1.3.3 finding 2: the discreet-mode guard no longer trusts a level row's total flag or ignores nameShort.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWidgetSnapshot, ownerTag } = require('../lib/widgetData');
const { levelSelection, makeLevelCalc } = require('../lib/widgetLevel');
const { validateSnapshot, hasName } = require('../lib/widgetSchema');
const { tFor } = require('./helpers/translations');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const tc = (id, o = {}) => ({ id, user_id: 'u', remote_id: `r${id}`, name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', color: '#2F6FED', created_at: iso(new Date(2026, 10, 1, 7).getTime()), ...o });
const history = [tc(1), tc(2, { name: 'Testosterone Enanthate', dose: '60' })];
const logs = [1, 2, 3, 4].flatMap((i) => [1, 2].map((pid) => ({ id: pid * 100 + i, protocol_id: pid, outcome: 'Taken', logged_at: iso(NOW - (i * 3.5 + pid) * 86400000) })));

function build(language, showName) {
  const protocols = levelSelection({ saved: { selectedIds: [1, 2], showCombined: true }, historyProtocols: history, now: NOW });
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language, t: tFor(language) });
  return buildWidgetSnapshot({
    now: NOW, tz: 'America/Sao_Paulo', protocols: history, logs, vials: [], premium: true, showName, widgetKind: 'level', theme: 'system',
    language, timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor(language),
    level: { protocols, showCombined: true, calc },
  });
}

test('the real discreet builder output is accepted in every language when the neutral label is passed', () => {
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    const s = build(l, false);
    const neutral = tFor(l)('curve_combined');
    assert.equal(s.discreet, true);
    assert.equal(s.entries[0].view.levels[0].name, neutral);
    assert.deepEqual(validateSnapshot(s, neutral), [], l);
    assert.equal(hasName(s, neutral), false, l);
  }
});

test('a compound name inside a total row is rejected in discreet mode', () => {
  const s = build('pt', false);
  const neutral = tFor('pt')('curve_combined');
  const bad = JSON.parse(JSON.stringify(s));
  bad.entries[0].view.levels[0].name = 'Testosterona';
  assert.ok(validateSnapshot(bad, neutral).length > 0);
  assert.equal(hasName(bad, neutral), true);
});

test('a nameShort in discreet mode is rejected, total row or not', () => {
  const s = build('pt', false);
  const neutral = tFor('pt')('curve_combined');
  const bad = JSON.parse(JSON.stringify(s));
  bad.entries[0].view.levels[0].nameShort = 'Testosterona · total';
  assert.ok(validateSnapshot(bad, neutral).some((p) => /nameShort/.test(p)));
  assert.equal(hasName(bad, neutral), true);
});

test('the named (not discreet) snapshot with nameShort still validates', () => {
  const s = build('pt', true);
  assert.equal(s.discreet, false);
  assert.deepEqual(validateSnapshot(s, tFor('pt')('curve_combined')), []);
});
