'use strict';
// "Quantidade estimada no corpo" (founder 2026-12-17, cbb3157a = A and 1babd2dc = A; docs/design/nome-quantidade-estimada.md):
// the curve feature and the widget are renamed; with ONE compound the widget names the substance ("mg de testosterona"),
// and at the narrowest small widget the title drops "agora/now" (the gallery name).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildWidgetSnapshot, ownerTag } = require('../lib/widgetData');
const { levelSelection, makeLevelCalc, levelCombined } = require('../lib/widgetLevel');
const { load, tFor } = require('./helpers/translations');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const cyp = { id: 1, user_id: 'u', remote_id: 'r1', name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', color: '#2F6FED', created_at: iso(new Date(2026, 10, 1, 7).getTime()) };
const logs = [1, 2, 3, 4].map((i) => ({ id: 100 + i, protocol_id: 1, outcome: 'Taken', logged_at: iso(NOW - (i * 3.5 + 1) * 86400000) }));
const history = [cyp];

function snap({ showName, language }) {
  const saved = { selectedIds: [1], showCombined: true };
  const protocols = levelSelection({ saved, historyProtocols: history, now: NOW });
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language, t: tFor(language) });
  return buildWidgetSnapshot({
    now: NOW, tz: 'America/Sao_Paulo', protocols: history, logs, vials: [], premium: true, showName, widgetKind: 'level', theme: 'system',
    language, timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor(language),
    level: { protocols, showCombined: levelCombined(saved), calc },
  }).entries[0].view;
}

const OF = { pt: 'de testosterona', en: 'of testosterone', es: 'de testosterona', fr: 'de testostérone', de: 'Testosteron', it: 'di testosterone' };

test('one compound with the name on: the line under the value names the substance like the curve unit ("mg de testosterona")', () => {
  for (const lang of Object.keys(OF)) {
    const v = snap({ showName: true, language: lang });
    assert.equal(v.levels.length, 1);
    assert.equal(v.levels[0].unit, 'mg', lang);
    assert.ok(v.levels[0].name.includes(OF[lang].split(' ').pop()), `${lang}: ${v.levels[0].name}`);
    assert.equal(v.levels[0].name.toLowerCase().includes('cypionate'), false, lang);
  }
  assert.equal(snap({ showName: true, language: 'pt' }).levels[0].name, 'de testosterona');
});

test('discreet (default): only the bare unit, no substance and no name', () => {
  const v = snap({ showName: false, language: 'pt' });
  assert.equal(v.levels[0].unit, 'mg');
  assert.equal(v.levels[0].name, undefined);
  assert.equal(JSON.stringify(v).toLowerCase().includes('testosterona'), false);
});

test('the title and the short title (the narrow small widget drops now)', () => {
  const T = { pt: ['Quantidade estimada agora', 'Quantidade estimada'], en: ['Estimated amount now', 'Estimated amount'], es: ['Cantidad estimada ahora', 'Cantidad estimada'], fr: ['Quantité estimée maintenant', 'Quantité estimée'], de: ['Geschätzte Menge jetzt', 'Geschätzte Menge'], it: ['Quantità stimata adesso', 'Quantità stimata'] };
  for (const [lang, [full, short]] of Object.entries(T)) {
    const v = snap({ showName: false, language: lang });
    assert.equal(v.title, full, lang);
    assert.equal(v.titleShort, short, lang);
  }
});

test('the native renderers read titleShort at the narrowest small widget (iOS and Android)', () => {
  const swift = fs.readFileSync(path.join(__dirname, '../targets/widget/Views.swift'), 'utf8');
  const snapSwift = fs.readFileSync(path.join(__dirname, '../targets/widget/Snapshot.swift'), 'utf8');
  const kt = fs.readFileSync(path.join(__dirname, '../modules/dt-widget/android/src/main/java/expo/modules/dtwidget/WidgetRenderer.kt'), 'utf8');
  assert.match(snapSwift, /var titleShort: String\?/);
  assert.match(swift, /titleShort/);
  assert.match(kt, /titleShort/);
  const layout = fs.readFileSync(path.join(__dirname, '../modules/dt-widget/android/src/main/res/layout/dt_w_level_s.xml'), 'utf8');
  assert.match(layout, /id\/lbl"[^>]*maxLines="2"/);
});

test('iOS small widget on a short phone (iPhone SE, 113 pt of content): short title, caption dropped, so the title never clips', () => {
  const swift = fs.readFileSync(path.join(__dirname, '../targets/widget/Views.swift'), 'utf8');
  assert.match(swift, /let tight = geo\.size\.width < 112 \|\| geo\.size\.height < 125/);
  assert.match(swift, /tight \? \(view\.titleShort/);
  assert.match(swift, /if !tight, let c = view\.caption/);
});

test('every language names the feature and the widget with the new term', () => {
  const E = { pt: 'Quantidade estimada no corpo', en: 'Estimated amount in the body', es: 'Cantidad estimada en el cuerpo', fr: 'Quantité estimée dans le corps', de: 'Geschätzte Menge im Körper', it: 'Quantità stimata nel corpo' };
  for (const [lang, name] of Object.entries(E)) {
    const t = tFor(lang);
    for (const k of ['body_card_dosing_title', 'ob_feat2_t', 'blood_upgrade_feat_2', 'eo_ben_body', 'eo_cmp_body']) assert.equal(t(k), name, `${lang} ${k}`);
    for (const k of ['curve_current_level', 'curve_level_now', 'curve_doses_in_level', 'widget_title_level_pick', 'widget_level_premium_body']) assert.ok(t(k).length > 0);
  }
  assert.equal(tFor('pt')('curve_current_level'), 'Qtd. estimada');
  assert.equal(tFor('pt')('curve_doses_in_level'), 'Doses contadas');
  assert.equal(tFor('pt')('curve_disclaimer').includes('Confirme com exames'), false);
  assert.ok(tFor('pt')('curve_disclaimer').includes('Não substitui um exame de sangue.'));
});

// Found on the iPhone Duo 2026-12-17 (medium Quantidade estimada, names on, total combined on): the total row label
// was cut to "Testosterona · total combi…" in one line. The medium has the room for the whole words on two lines:
// the label may wrap to two lines (never cut to an ellipsis), the value keeps its width first, and the row grows
// with the label (minHeight, not a fixed height).
test('iOS medium multi-row: the compound label wraps to two lines instead of being cut', () => {
  const swift = fs.readFileSync(path.join(__dirname, '../targets/widget/Views.swift'), 'utf8');
  const lvl = swift.slice(swift.indexOf('struct LevelView'));
  const med = lvl.slice(lvl.indexOf('var medium: some View'));
  assert.match(med, /Text\(n\)\.font\(\.system\(size: 12, weight: \.semibold\)\)\.lineLimit\(2\)/);
  assert.match(med, /\.frame\(minHeight: levels\.count == 1 \? 40 : 27\)/);
  assert.doesNotMatch(med, /\.frame\(height: levels\.count == 1 \? 40 : 27\)/);
  assert.match(med, /\.layoutPriority\(2\)/);
});
