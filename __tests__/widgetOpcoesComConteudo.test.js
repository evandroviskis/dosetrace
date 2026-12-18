'use strict';
// Ajustes > Widget: an option with nothing to show is not offered (founder 2026-12-18, decision c2b63d90 = A; picture
// docs/design/widget-opcao-quantidade-escondida.html). The list and the widget use the same predicates (lib/widgetData
// availableKinds / kindHasContent); a saved choice that lost its content makes the widget show the next dose, and the
// saved choice itself is never rewritten.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { availableKinds, buildWidgetSnapshot, ownerTag } = require('../lib/widgetData');
const { shownKinds, selectedKind, hiddenNote } = require('../lib/widgetSettings');
const { tFor, load } = require('./helpers/translations');

const at = (d, h) => new Date(2026, 11, d, h, 0, 0, 0).getTime();
const NOW = at(15, 14);
const oral = { id: 2, user_id: 'u1', remote_id: 'r2', name: 'Vitamin D3', type: 'oral', active: 1, start_date: '2026-11-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '2000', dose_unit: 'IU', color: '#2F6FED', created_at: new Date(2026, 10, 1, 7).toISOString() };
const inject = { ...oral, id: 1, remote_id: 'r1', name: 'Testosterone Cypionate', type: 'rtu', dose: '80', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg' };
const vial = { protocol_id: 1, doses_taken: 4, total_doses: 10, active: 1 };
const calcOk = () => ({ value: '≈ 62', unit: 'mg', curve: [1, 2, 3], nowX: 0.5 });
const input = (o = {}) => ({
  now: NOW, tz: 'America/Sao_Paulo', protocols: [oral], logs: [], vials: [], premium: true, showName: false, widgetKind: 'next', theme: 'system',
  language: 'pt', timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc', rev: 1, gen: 1, t: tFor('pt'), ...o,
});
const withLevel = (protocols, calc) => ({ level: { protocols, calc: calc || calcOk } });

test('an oral protocol only: next, today and shortcuts; no vial, no estimate', () => {
  assert.deepEqual(availableKinds(input()), ['next', 'today', 'shortcuts']);
  assert.deepEqual(availableKinds(input(withLevel([], null))), ['next', 'today', 'shortcuts']);
});

test('no protocol at all: only shortcuts', () => {
  assert.deepEqual(availableKinds(input({ protocols: [] })), ['shortcuts']);
});

test('a vial protocol adds Frasco; a compound with an estimate adds Quantidade estimada, also for a free person', () => {
  assert.deepEqual(availableKinds(input({ protocols: [inject], vials: [vial] })), ['next', 'today', 'vial', 'shortcuts']);
  assert.deepEqual(availableKinds(input({ protocols: [inject], vials: [vial], ...withLevel([inject]) })), ['next', 'today', 'vial', 'level', 'shortcuts']);
  assert.ok(availableKinds(input({ premium: false, protocols: [inject], ...withLevel([inject]) })).includes('level'), 'the Premium row stays');
  assert.equal(availableKinds(input({ protocols: [inject], ...withLevel([inject], () => null) })).includes('level'), false);
});

test('shownKinds lists every option when the data could not be read, never hides Atalhos', () => {
  assert.deepEqual(shownKinds(null), ['next', 'today', 'vial', 'level', 'shortcuts']);
  assert.deepEqual(shownKinds(['next', 'today', 'shortcuts']), ['next', 'today', 'shortcuts']);
  assert.deepEqual(shownKinds([]), ['shortcuts']);
});

test('the radio looks on the next dose when the saved choice is hidden (Atalhos when that is hidden too); a shown choice stays', () => {
  assert.equal(selectedKind('level', ['next', 'today', 'shortcuts']), 'next');
  assert.equal(selectedKind('vial', ['shortcuts']), 'shortcuts');
  assert.equal(selectedKind('today', ['next', 'today', 'shortcuts']), 'today');
  assert.equal(selectedKind('shortcuts', ['next', 'today', 'shortcuts']), 'shortcuts');
});

test('the one note names only the hidden options (pt, as the approved picture)', () => {
  const t = tFor('pt');
  assert.equal(hiddenNote(['next', 'today', 'shortcuts'], t), 'Outras opções aparecem quando houver o que mostrar: Frasco, com um protocolo de frasco; Quantidade estimada, com um composto que tenha curva estimada.');
  assert.equal(hiddenNote(['shortcuts'], t), 'Outras opções aparecem quando houver o que mostrar: Próxima dose e Doses de hoje, com um protocolo ativo; Frasco, com um protocolo de frasco; Quantidade estimada, com um composto que tenha curva estimada.');
  assert.equal(hiddenNote(['next', 'today', 'vial', 'shortcuts'], t), 'Outras opções aparecem quando houver o que mostrar: Quantidade estimada, com um composto que tenha curva estimada.');
  assert.equal(hiddenNote(['next', 'today', 'vial', 'level', 'shortcuts'], t), null);
});

test('the note exists in the 6 languages with the list placeholder', () => {
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    const t = tFor(l);
    for (const k of ['widget_hidden_lead', 'widget_hidden_active', 'widget_hidden_vial', 'widget_hidden_level']) assert.notEqual(t(k), k, `${l} ${k}`);
    assert.ok(t('widget_hidden_lead').includes('{list}'), l);
    assert.equal(hiddenNote(['shortcuts'], t).includes('{'), false, l);
  }
});

test('the saved choice lost its content: the widget shows the next dose by itself', () => {
  for (const kind of ['vial', 'level']) {
    const s = buildWidgetSnapshot(input({ widgetKind: kind, ...withLevel([oral], () => null) }));
    assert.equal(s.kind, 'next', kind);
    assert.equal(s.entries[0].view.kind, 'next');
    assert.equal(s.entries[0].view.state, 'ok');
  }
});

test('a choice that still has content is untouched; Atalhos always stays; a free Quantidade estimada keeps its Premium card', () => {
  assert.equal(buildWidgetSnapshot(input({ widgetKind: 'vial', protocols: [inject], vials: [vial] })).entries[0].view.kind, 'vial');
  assert.equal(buildWidgetSnapshot(input({ widgetKind: 'shortcuts', protocols: [] })).entries[0].view.kind, 'shortcuts');
  const free = buildWidgetSnapshot(input({ widgetKind: 'level', premium: false, protocols: [inject], ...withLevel([inject]) }));
  assert.equal(free.entries[0].view.kind, 'level');
  assert.equal(free.entries[0].view.state, 'premium');
});

test('no protocol at all: a saved choice without content falls back to Atalhos, the same the screen shows', () => {
  for (const k of ['vial', 'level', 'today', 'next']) {
    const snap = buildWidgetSnapshot(input({ widgetKind: k, protocols: [] }));
    assert.equal(snap.kind, 'shortcuts', k);
    assert.equal(snap.entries[0].view.kind, 'shortcuts', k);
  }
  const { effectiveKind } = require('../lib/widgetSettings');
  const shown = shownKinds(availableKinds(input({ protocols: [] })));
  assert.equal(selectedKind('vial', shown), 'shortcuts');
  assert.equal(effectiveKind('vial', (k) => shown.includes(k)), 'shortcuts');
});

test('the screen lists only what has content, never writes the saved choice for a hidden one, and the runtime reads the same predicate', () => {
  const screen = fs.readFileSync(path.join(__dirname, '../screens/WidgetSettingsScreen.js'), 'utf8');
  assert.match(screen, /shown\.includes\(k\.id\)/);
  assert.match(screen, /availableWidgetKinds/);
  assert.match(screen, /selectedKind\(kind, shown\)/);
  const rt = fs.readFileSync(path.join(__dirname, '../lib/widgetRuntime.js'), 'utf8');
  assert.match(rt, /availableKinds\(/);
});
