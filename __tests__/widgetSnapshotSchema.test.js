'use strict';
// Widget step 0 (docs/specs/widget-plano.md 6.2, docs/specs/widget-snapshot.md): the frozen snapshot contract.
// WG-23: the snapshot is a closed list of fields; nothing outside it can be written, and the compound name only
// when the name switch is on. The fixtures are what the iPhone and Android sides build against.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { WIDGET_VERSION, KINDS, validateSnapshot, hasName } = require('../lib/widgetSchema');

const FIX = path.join(__dirname, 'fixtures', 'widget');
const load = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n), 'utf8'));

test('the three fixtures follow the contract', () => {
  const files = fs.readdirSync(FIX).filter((n) => n.endsWith('.json'));
  for (const kind of KINDS) assert.ok(files.some((n) => load(n).kind === kind), `a fixture for ${kind}`);
  for (const n of files) {
    const s = load(n);
    assert.deepEqual(validateSnapshot(s), [], n);
    assert.equal(s.v, WIDGET_VERSION);
  }
});

test('the fixtures: discreet carries no name, named carries it, empty is the neutral state', () => {
  assert.equal(hasName(load('discreto.json')), false);
  assert.equal(hasName(load('nomeado.json')), true);
  const e = load('vazio.json');
  assert.equal(e.entries.length, 0);
  assert.ok(e.neutral && e.neutral.title && e.neutral.body);
});

test('an unknown field is refused anywhere in the snapshot (closed list, WG-23)', () => {
  const s = load('discreto.json');
  for (const bad of ['email', 'token', 'userId', 'weight', 'glucose', 'note', 'lab']) {
    const top = { ...s, [bad]: 'x' };
    assert.ok(validateSnapshot(top).some((p) => p.includes(bad)), `top ${bad}`);
    const deep = JSON.parse(JSON.stringify(s));
    deep.entries[0].view[bad] = 'x';
    assert.ok(validateSnapshot(deep).some((p) => p.includes(bad)), `view ${bad}`);
    const act = JSON.parse(JSON.stringify(s));
    const first = Object.keys(act.entries[0].actions)[0];
    act.entries[0].actions[first].q = { ...(act.entries[0].actions[first].q || {}), [bad]: 'x' };
    assert.ok(validateSnapshot(act).some((p) => p.includes(bad)), `q ${bad}`);
  }
});

test('discreet mode never carries a compound name or a volume, in any view part (WG-5)', () => {
  const s = load('discreto.json');
  s.entries[0].view.name = 'Cipionato de testosterona';
  assert.ok(validateSnapshot(s).some((p) => /name/.test(p)));
  const r = load('discreto.json');
  r.entries[0].view.volume = '0,4 mL';
  assert.ok(validateSnapshot(r).some((p) => /volume/.test(p)));
});

test('wrong types, an unknown version, kind or theme are refused', () => {
  const s = load('discreto.json');
  assert.ok(validateSnapshot({ ...s, v: 2 }).length);
  assert.ok(validateSnapshot({ ...s, kind: 'weight' }).length);
  assert.ok(validateSnapshot({ ...s, theme: 'sepia' }).length);
  assert.ok(validateSnapshot({ ...s, premium: 'yes' }).length);
  assert.ok(validateSnapshot(null).length);
  assert.deepEqual(KINDS, ['next', 'today', 'vial', 'level', 'shortcuts']);
});

test('the level view never carries advice words as fields (WG-20)', () => {
  const s = load('discreto.json');
  s.entries[0].view.target = '10';
  s.entries[0].view.range = '5-10';
  s.entries[0].view.band = 'high';
  const p = validateSnapshot(s).join(' ');
  for (const k of ['target', 'range', 'band']) assert.ok(p.includes(k), k);
});
