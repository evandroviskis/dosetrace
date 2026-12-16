'use strict';
// "Couldn't create the report" (Settings > Adherence report) on an account with an insulin: adherenceStats leaves the
// insulins out (DI-22) but the screen built one row per listed protocol and read row.due of an undefined row. The list
// the report is built from must hold no insulin, so every row has its figures.
const test = require('node:test');
const assert = require('node:assert/strict');
const { adherenceStats, reportableProtocols } = require('../lib/adherenceReport');

const NOW = Date.parse('2026-12-16T20:00:00Z');
const SINCE = NOW - 30 * 86400000;
const oral = { id: 'p1', name: 'Vitamin D', type: 'Oral', created_at: '2026-11-01T10:00:00Z', frequency: 'Daily', ended_at: null };
const insulin = { id: 'p2', name: 'Lantus', type: 'Peptide', is_insulin: 1, insulin_kind: 'basal', created_at: '2026-11-01T10:00:00Z', ended_at: null };
const logs = [
  { id: 1, protocol_id: 'p1', outcome: 'Taken', logged_at: '2026-12-15T10:00:00Z' },
  { id: 2, protocol_id: 'p2', outcome: 'Taken', logged_at: '2026-12-15T11:00:00Z' },
];

test('the insulin never reaches the report list, in or out of the window', () => {
  const list = reportableProtocols([oral, insulin], logs, SINCE, NOW, {});
  assert.deepEqual(list.map((p) => p.id), ['p1']);
});

test('every protocol of the list has its row in adherenceStats (the screen reads row.due)', () => {
  const list = reportableProtocols([oral, insulin], logs, SINCE, NOW, {});
  const stats = adherenceStats({ protocols: list, logs, sinceMs: SINCE, nowMs: NOW });
  for (const p of list) assert.ok(stats.perProtocol.find((r) => r.id === p.id), p.id);
});

test('an account with only insulins gives an empty list (the screen says nothing to report)', () => {
  assert.deepEqual(reportableProtocols([insulin], logs, SINCE, NOW, {}), []);
});
