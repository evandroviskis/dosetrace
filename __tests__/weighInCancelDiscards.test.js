'use strict';
// DM-27 (2026-12-18, Android): the "Cancelar" of a Progress sheet is an explicit close, so it discards what the sheet held (the weigh-in of
// today, the past weigh-in, the start of the reality check, the typed calories); the Android back button is an accidental close and keeps it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'CalculatorSection.js'), 'utf8');
const body = (name) => { const i = src.indexOf(`function ${name}(`); const j = i < 0 ? src.indexOf(`const ${name} =`) : i; assert.ok(j >= 0, name); return src.slice(j, j + 400); };
const sheetBlock = (visible) => { const i = src.indexOf(`<SheetModal visible={${visible}}`); assert.ok(i >= 0, visible); return src.slice(i, i + 700); };

test('today weigh-in: Cancelar empties the fields; the back button (onClose) only closes', () => {
  const b = body('cancelWeighIn');
  for (const f of ["setWiOpen(false)", "setWiWeight('')", "setWiBf('')", "setWiWaist('')", "clearDraft('progress:todayWeigh')"]) assert.ok(b.includes(f), f);
  const blk = sheetBlock('wiOpen');
  assert.match(blk, /onClose=\{closeWeighIn\}/);
  assert.match(blk, /onPress=\{cancelWeighIn\}/);
});

test('past weigh-in: Cancelar empties the fields (Done after a save does not)', () => {
  const b = body('cancelBackfill');
  for (const f of ["setBfOpen(false)", "setBfWeight('')", "setBfBodyFat('')", "setBfDate(todayISO())", "clearDraft('progress:pastWeighIn')"]) assert.ok(b.includes(f), f);
  const blk = sheetBlock('bfOpen');
  assert.match(blk, /onClose=\{closeBackfill\}/);
  assert.match(blk, /onPress=\{bfMsg \? closeBackfill : cancelBackfill\}/);
});

test('reality check start and typed calories: Cancelar empties, back keeps', () => {
  const r = body('cancelRcStart');
  for (const f of ["setRcStartOpen(false)", "setRcThen('')", "setRcStartDate(null)", "clearDraft('progress:rcWeigh')"]) assert.ok(r.includes(f), f);
  assert.match(sheetBlock('rcStartOpen'), /onPress=\{cancelRcStart\}/);
  const k = body('cancelTypedKcal');
  for (const f of ["setKcalOpen(false)", "setKcalText('')"]) assert.ok(k.includes(f), f);
  assert.match(sheetBlock('kcalOpen'), /onPress=\{cancelTypedKcal\}/);
});

test('the parked progress:staleWeighIn list is never touched by a Cancelar', () => {
  for (const n of ['cancelWeighIn', 'cancelBackfill', 'cancelRcStart', 'cancelTypedKcal']) assert.ok(!body(n).includes('staleWeighIn'), n);
});
