'use strict';
// iPhone 2026-12-12: the Protocols hub said "2 ativos" (insulins count as one, DI-8) but listed three names
// (Lantus, Humalog, Cipionato). The names now follow the list: every active insulin is ONE entry "Insulinas".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { hubEntries } = require('../lib/insulinGroup');
const { freeLimitCount } = require('../lib/insulinDiary');

const lantus = { id: 1, name: 'Lantus', is_insulin: 1, insulin_kind: 'basal', type: 'rtu', color: 'a' };
const humalog = { id: 2, name: 'Humalog', is_insulin: 1, insulin_kind: 'rapid', type: 'rtu', color: 'b' };
const cyp = { id: 3, compound_id: 'c_cyp', name: 'Testosterone Cypionate', type: 'recon', color: 'c' };
const nameOf = (p) => p.compound_id ? 'Cipionato de testosterona' : p.name;

test('hub entries: insulins collapse into one "Insulinas" entry, so the count equals the names shown', () => {
  const list = [lantus, humalog, cyp];
  const e = hubEntries(list, nameOf, 'Insulinas');
  assert.deepEqual(e.map((x) => x.name), ['Insulinas', 'Cipionato de testosterona']);
  assert.equal(e.length, freeLimitCount(list));
});

test('hub entries: no insulin keeps every protocol; the group sits where the first insulin was', () => {
  assert.deepEqual(hubEntries([cyp], nameOf, 'Insulinas').map((x) => x.name), ['Cipionato de testosterona']);
  assert.deepEqual(hubEntries([cyp, humalog, lantus], nameOf, 'Insulinas').map((x) => x.name), ['Cipionato de testosterona', 'Insulinas']);
  assert.deepEqual(hubEntries([], nameOf, 'Insulinas'), []);
});

test('the hub card renders hubEntries, not one row per protocol', () => {
  const PS = fs.readFileSync(path.join(__dirname, '..', 'screens', 'ProtocolsScreen.js'), 'utf8');
  assert.match(PS, /hubEntries\(protocols, protocolName, t\('ins_group_title'\)\)/);
  assert.match(PS, /hubList\.map/);
});

// Android 2026-12-13 (qa2): the hub said "3 ativos" and listed 4 names. The count and the names must come from the
// SAME rows: hubEntries leaves out the rows the free-plan count leaves out (deleted_at set, sync deleted), and the
// number shown is the number of entries.
test('hub entries and the number shown come from the same rows, so "N ativos" lists N names', () => {
  const ghost = { id: 9, name: 'Composto 2', type: 'recon', color: 'd', active: 1, deleted_at: '2026-12-01T00:00:00Z' };
  const list = [lantus, humalog, cyp, ghost];
  const e = hubEntries(list, nameOf, 'Insulinas');
  assert.deepEqual(e.map((x) => x.name), ['Insulinas', 'Cipionato de testosterona']);
  assert.equal(e.length, freeLimitCount(list));
  const PS = fs.readFileSync(path.join(__dirname, '..', 'screens', 'ProtocolsScreen.js'), 'utf8');
  assert.match(PS, /const hubList = hubEntries\(protocols, protocolName, t\('ins_group_title'\)\)/);
  assert.match(PS, /\{hubList\.length\}/);
  assert.doesNotMatch(PS, /\{freeLimitCount\(protocols\)\}/);
});
