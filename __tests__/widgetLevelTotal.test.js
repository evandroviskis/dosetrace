'use strict';
// Nivel estimado with the curve's Combined total on (founder 2026-12-17, b0a83b3a = A): ONE row per active substance
// with the summed value and curve (the Curve screen's sum of the members' levels), "Total combinado" when the name is
// hidden, "<substance> · total combinado" when it is shown; Combined off keeps one row per compound.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWidgetSnapshot, ownerTag } = require('../lib/widgetData');
const { levelSelection, makeLevelCalc, levelCombined } = require('../lib/widgetLevel');
const S = require('../lib/serumModel');
const D = require('../lib/doseInBody');
const { load, tFor } = require('./helpers/translations');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const tc = (id, o = {}) => ({ id, user_id: 'u', remote_id: `r${id}`, name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', color: '#2F6FED', created_at: iso(new Date(2026, 10, 1, 7).getTime()), ...o });
const cyp = tc(1);
const enan = tc(2, { name: 'Testosterone Enanthate', dose: '60', color: '#D8502F' });
const sema = tc(3, { name: 'Semaglutide', dose: '0.5', concentration: '2.5', interval_days: 7, color: '#2FD850' });
const logs = [1, 2, 3, 4].flatMap((i) => [1, 2].map((pid) => ({ id: pid * 100 + i, protocol_id: pid, outcome: 'Taken', logged_at: iso(NOW - (i * 3.5 + pid) * 86400000) })));
const history = [cyp, enan, sema];

function snap({ saved, showName = false, language = 'pt' }) {
  const protocols = levelSelection({ saved, historyProtocols: history, now: NOW });
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language, t: tFor(language) });
  return buildWidgetSnapshot({
    now: NOW, tz: 'America/Sao_Paulo', protocols: history, logs, vials: [], premium: true, showName, widgetKind: 'level', theme: 'system',
    language, timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor(language),
    level: { protocols, showCombined: levelCombined(saved), calc },
  }).entries[0].view;
}

test('Combined on: two protocols of one substance are ONE row with the summed value (the Curve screen number)', () => {
  const v = snap({ saved: { selectedIds: [1, 2], showCombined: true } });
  assert.equal(v.levels.length, 1);
  const data = { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols(history, NOW)).active };
  const a = S.estimatedLevelNow(cyp, NOW, data); const b = S.estimatedLevelNow(enan, NOW, data);
  const bp = D.bodyLevelParts(D.addBodyLevels([a.body, b.body]), { t: tFor('pt'), language: 'pt', unit: a.unit, parent: a.parent, doses: [100, 60] });
  assert.equal(v.levels[0].value, bp.num);
  assert.equal(v.levels[0].unit, 'mg');
  assert.equal(v.levels[0].curve.length, 40);
  assert.equal(v.chip, 'Estimativa');
  assert.equal(v.footnoteShort, 'Não é um exame');
});

test('the summed curve is the sum of the members curves, at the same moments', () => {
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language: 'en', t: tFor('en') });
  const t = calc.total([cyp, enan], NOW);
  const data = { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols(history, NOW)).active };
  const a = S.estimatedLevelNow(cyp, NOW, data); const b = S.estimatedLevelNow(enan, NOW, data);
  const x = t.nowX * 39; const i = Math.min(38, Math.floor(x));
  const dot = t.curve[i] + (t.curve[i + 1] - t.curve[i]) * (x - i);
  const top = D.addBodyLevels([a.body, b.body]).hi; // the curve screen's line: the upper edge of the amount in the body
  assert.ok(Math.abs(dot - top) <= top * 0.06, `dot ${dot} vs ${top}`);
  const one = calc(cyp, NOW);
  assert.ok(Math.max(...t.curve) > Math.max(...one.curve), 'the total is taller than one member');
});

test('labels: discreet = "Total combinado" (no compound name); name on = "<substance> · total combinado"', () => {
  const d = snap({ saved: { selectedIds: [1, 2], showCombined: true } });
  assert.equal(d.levels[0].name, 'Total combinado');
  assert.equal(JSON.stringify(d).includes('Testosterone'), false);
  const n = snap({ saved: { selectedIds: [1, 2], showCombined: true }, showName: true });
  assert.equal(n.levels[0].name, 'Testosterona · total combinado');
});

test('Combined off: unchanged, one row per compound', () => {
  const v = snap({ saved: { selectedIds: [1, 2], showCombined: false } });
  assert.equal(v.levels.length, 2);
  const n = snap({ saved: { selectedIds: [1, 2], showCombined: false }, showName: true });
  assert.deepEqual(n.levels.map((l) => l.name), ['Testosterone Cypionate', 'Testosterone Enanthate']);
});

test('a different substance stays its own row, in the saved order, beside the total', () => {
  const v = snap({ saved: { selectedIds: [3, 1, 2], showCombined: true }, showName: true });
  assert.deepEqual(v.levels.map((l) => l.name), ['Semaglutide', 'Testosterona · total combinado']);
  const one = snap({ saved: { selectedIds: [1], showCombined: true }, showName: true });
  assert.equal(one.levels[0].name, 'de testosterona', 'a single protocol is never a "total"; its line says what the amount is of (cbb3157a)');
});

test('nothing saved: Combined is on, as the Curve screen opens', () => {
  assert.equal(levelCombined(null), true);
  assert.equal(levelCombined({ selectedIds: [1] }), true);
  assert.equal(levelCombined({ showCombined: false }), false);
});

test('Nivel notice says the combined total shows on one line, in all six languages; one term per concept', () => {
  const { translations } = load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(translations[l].widget_level_notice.length > 150, l);
  }
  assert.ok(translations.pt.widget_level_notice.includes('Se o total combinado estiver ligado nessa curva, o widget mostra o total em uma só linha.'));
});

test('the small size gets the short label "<substance> · total" (approved picture); discreet has none; the one-row medium name may take two lines', () => {
  const n = snap({ saved: { selectedIds: [1, 2], showCombined: true }, showName: true });
  assert.equal(n.levels[0].nameShort, 'Testosterona · total');
  const d = snap({ saved: { selectedIds: [1, 2], showCombined: true } });
  assert.equal(d.levels[0].nameShort, undefined);
  const { translations } = load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) assert.ok(translations[l].widget_level_total_short, l);
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..', 'modules', 'dt-widget', 'android', 'src', 'main');
  assert.match(fs.readFileSync(path.join(root, 'java', 'expo', 'modules', 'dtwidget', 'WidgetRenderer.kt'), 'utf8'), /first\.str\("nameShort"\) \?: first\.str\("name"\)/);
  const m1 = fs.readFileSync(path.join(root, 'res', 'layout', 'dt_w_level_m1.xml'), 'utf8');
  assert.match(m1.match(/<TextView android:id="@\+id\/name"[^>]*>/)[0], /android:maxLines="2"/);
});

test('discreet total: the neutral "Total combinado" label is not a compound name, so the snapshot passes the discreet gates (Android dt1: the widget fell to "Abrir o DoseTrace")', () => {
  const { validateSnapshot, hasName } = require('../lib/widgetSchema');
  const protocols = levelSelection({ saved: { selectedIds: [1, 2], showCombined: true }, historyProtocols: history, now: NOW });
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language: 'pt', t: tFor('pt') });
  const s = buildWidgetSnapshot({
    now: NOW, tz: 'America/Sao_Paulo', protocols: history, logs, vials: [], premium: true, showName: false, widgetKind: 'level', theme: 'system',
    language: 'pt', timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor('pt'),
    level: { protocols, showCombined: true, calc },
  });
  assert.equal(s.discreet, true);
  assert.equal(s.entries[0].view.levels[0].name, 'Total combinado');
  assert.deepEqual(validateSnapshot(s, 'Total combinado'), []);
  assert.equal(hasName(s, 'Total combinado'), false);
  // a compound name in a discreet snapshot is still refused
  const bad = JSON.parse(JSON.stringify(s)); bad.entries[0].view.levels[0].total = undefined; delete bad.entries[0].view.levels[0].total;
  assert.ok(validateSnapshot(bad, 'Total combinado').length > 0 && hasName(bad, 'Total combinado'));
});

test('Android medium many-rows: the row name is never cut with an ellipsis (two lines when the row has room, the short name when it does not)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..', 'modules', 'dt-widget', 'android', 'src', 'main');
  const xml = fs.readFileSync(path.join(root, 'res', 'layout', 'dt_w_level_m.xml'), 'utf8');
  for (const i of [0, 1, 2]) {
    const tag = xml.match(new RegExp(`<TextView android:id="@\\+id/lrow${i}_name"[^>]*>`))[0];
    assert.match(tag, /android:maxLines="2"/, `lrow${i}_name allows two lines`);
    assert.match(tag, /android:autoSizeTextType="uniform"/, `lrow${i}_name shrinks before it is cut`);
  }
  const kt = fs.readFileSync(path.join(root, 'java', 'expo', 'modules', 'dtwidget', 'WidgetRenderer.kt'), 'utf8');
  assert.match(kt, /l\.str\("nameShort"\)/, 'many-rows medium falls back to nameShort');
  assert.match(kt, /twoLineName/, 'two-line names only when the rows have the height');
  assert.match(kt, /setViewLayoutWidth\(cvs\[i\], 50f/, 'a named row shrinks the curve frame so the name keeps its room');
  assert.match(xml.match(/<TextView android:id="@\+id\/lbl"[^>]*>/)[0], /android:maxLines="2"/, 'the title may take two lines instead of an ellipsis');
});

test('Android medium one-row (m1): value, caption, name, title and footnote shrink or wrap instead of ending in an ellipsis on a 4-column widget (curve 112 dp leaves the text column room)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..', 'modules', 'dt-widget', 'android', 'src', 'main');
  const xml = fs.readFileSync(path.join(root, 'res', 'layout', 'dt_w_level_m1.xml'), 'utf8');
  for (const id of ['lbl', 'value', 'caption', 'name', 'footnote']) {
    const tag = xml.match(new RegExp(`<TextView android:id="@\\+id/${id}"[^>]*>`))[0];
    assert.match(tag, /android:autoSizeTextType="uniform"/, `${id} autosizes`);
    assert.doesNotMatch(tag, /android:layout_width="wrap_content"/, `${id} has a bounded width (autoSize rule)`);
  }
  assert.match(xml, /<FrameLayout android:id="@\+id\/cv" android:layout_width="112dp"/);
  const kt = fs.readFileSync(path.join(root, 'java', 'expo', 'modules', 'dtwidget', 'WidgetRenderer.kt'), 'utf8');
  assert.match(kt, /first, 112f, 78f, true/);
});
