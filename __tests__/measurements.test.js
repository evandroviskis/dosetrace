'use strict';
// Measurements diary, the pure rules (docs/specs/diario-medicoes.md DM-5..DM-12, DM-16..DM-19, DM-20).
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../lib/measurements');
const D = require('../lib/insulinDiary');

const NOW = new Date(2026, 11, 16, 9, 30, 0).getTime(); // Wed 16/12/2026 09:30

test('DM-7 pressure: máxima and mínima are required, pulse is optional, numbers are kept as typed', () => {
  const ok = M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '82', pulseText: '68', nowMs: NOW, language: 'en' });
  assert.equal(ok.ok, true);
  assert.deepEqual([ok.entry.kind, ok.entry.systolic, ok.entry.diastolic, ok.entry.pulse], ['pressure', 128, 82, 68]);
  assert.equal(M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '82', nowMs: NOW }).entry.pulse, null);
  assert.equal(M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '', nowMs: NOW }).ok, false);
  assert.equal(M.planMeasurement({ kind: 'pressure', sysText: '', diaText: '82', nowMs: NOW }).ok, false);
  assert.equal(M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '82', pulseText: 'x', nowMs: NOW }).ok, false); // a typed pulse must be a number
});

test('DM-7 pressure with a comma decimal in pt; a swapped or huge number only shows the neutral check, never blocks', () => {
  assert.equal(M.planMeasurement({ kind: 'pressure', sysText: '12,5', diaText: '8', nowMs: NOW, language: 'pt' }).entry.systolic, 12.5);
  const swapped = M.planMeasurement({ kind: 'pressure', sysText: '82', diaText: '128', nowMs: NOW });
  assert.equal(swapped.ok, true);
  assert.equal(swapped.check, true);
  assert.deepEqual([swapped.entry.systolic, swapped.entry.diastolic], [82, 128]); // never swapped or rewritten
  const huge = M.planMeasurement({ kind: 'pressure', sysText: '1280', diaText: '82', nowMs: NOW });
  assert.equal(huge.ok, true); assert.equal(huge.check, true);
  assert.equal(M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '82', pulseText: '68', nowMs: NOW }).check, false);
});

test('DM-8 other measure: a name and a value are needed, the value is stored exactly as typed, no list', () => {
  const ok = M.planMeasurement({ kind: 'other', name: ' Temperatura ', valueText: '36,8', unitText: '°C', nowMs: NOW, language: 'pt' });
  assert.equal(ok.ok, true);
  assert.deepEqual([ok.entry.kind, ok.entry.other_name, ok.entry.other_value, ok.entry.other_unit], ['other', 'Temperatura', '36,8', '°C']);
  assert.equal(M.planMeasurement({ kind: 'other', name: 'Temperatura', valueText: '', nowMs: NOW }).ok, false);
  assert.equal(M.planMeasurement({ kind: 'other', name: '', valueText: '36,8', nowMs: NOW }).ok, false);
  assert.equal(M.planMeasurement({ kind: 'other', name: 'Peso', valueText: '70', unitText: '', nowMs: NOW }).entry.other_unit, null);
  assert.equal(M.planMeasurement({ kind: 'other', name: 'x', valueText: '=1+1', nowMs: NOW }).entry.other_value, '=1+1'); // typed text is kept; the CSV escapes it
});

test('DM-6 glucose: a value and a chosen unit; no unit chosen saves nothing; kind stays empty (rows before this build are the same)', () => {
  const ok = M.planMeasurement({ kind: 'glucose', glucoseText: '112', glucoseUnit: 'mg/dL', nowMs: NOW });
  assert.equal(ok.ok, true);
  assert.equal(ok.entry.kind, null);
  assert.deepEqual([ok.entry.glucose_value, ok.entry.glucose_unit], [112, 'mg/dL']);
  assert.equal(M.planMeasurement({ kind: 'glucose', glucoseText: '112', glucoseUnit: null, nowMs: NOW }).ok, false);
  assert.equal(M.planMeasurement({ kind: 'glucose', glucoseText: '', glucoseUnit: 'mg/dL', nowMs: NOW }).ok, false);
});

test('DM-9 / DM-10 the remedy link and the note travel with every type; the time is never in the future', () => {
  for (const kind of ['glucose', 'pressure', 'other']) {
    const p = M.planMeasurement({ kind, glucoseText: '90', glucoseUnit: 'mg/dL', sysText: '120', diaText: '80', name: 'Peso', valueText: '70', protocolRef: 'abc', note: ' depois do café ', whenMs: NOW + 3600000, nowMs: NOW });
    assert.equal(p.ok, true, kind);
    assert.equal(p.entry.protocol_ref, 'abc', kind);
    assert.equal(p.entry.note, 'depois do café', kind);
    assert.equal(p.entry.logged_at, new Date(NOW).toISOString(), kind);
  }
  assert.equal(M.planMeasurement({ kind: 'other', name: 'x', valueText: '1', nowMs: NOW }).entry.protocol_ref, null); // "Nenhum"
});

test('DM-19 back-dating: 7 days at most (on 16/12 from 09/12), never the future, any path', () => {
  assert.equal(M.earliestMs(NOW), new Date(2026, 11, 9, 0, 0, 0, 0).getTime());
  const ten = new Date(2026, 11, 6, 12, 0).getTime();
  assert.equal(D.clampWhen(ten, NOW), M.earliestMs(NOW));
  assert.equal(D.clampWhen(NOW + 5000, NOW), NOW);
  assert.equal(M.planMeasurement({ kind: 'other', name: 'x', valueText: '1', whenMs: ten, nowMs: NOW }).entry.logged_at, new Date(M.earliestMs(NOW)).toISOString());
  const dose = D.planInsulinSave({ picks: [{ protocol: { id: 1 }, unitsText: '6', on: true }], whenMs: ten, nowMs: NOW, language: 'en' });
  assert.equal(dose.doses[0].logged_at, new Date(M.earliestMs(NOW)).toISOString());
  const g = D.planGlucoseSave({ glucoseText: '100', glucoseUnit: 'mg/dL', whenMs: ten, nowMs: NOW, language: 'en' });
  assert.equal(g.entry.logged_at, new Date(M.earliestMs(NOW)).toISOString());
});

test('DM-19 the Dia row: Hoje, Ontem and the 6 days before, 8 choices from 09/12 to today; a time later than now is now', () => {
  const days = M.dayChoices(NOW, 'pt');
  assert.equal(days.length, 8);
  assert.deepEqual(days.map((d) => d.key), ['2026-12-16', '2026-12-15', '2026-12-14', '2026-12-13', '2026-12-12', '2026-12-11', '2026-12-10', '2026-12-09']);
  assert.deepEqual(days.slice(0, 2).map((d) => d.kind), ['today', 'yesterday']);
  assert.equal(days[2].date, '14/12');
  assert.equal(days[2].weekday, 'Seg');
  assert.equal(M.whenFromDayTime(1, '21:30', NOW), new Date(2026, 11, 15, 21, 30).getTime());
  assert.equal(M.whenFromDayTime(0, '23:00', NOW), NOW); // later today: not the future
  assert.equal(M.whenFromDayTime(7, '00:10', NOW), new Date(2026, 11, 9, 0, 10).getTime());
  assert.equal(M.whenFromDayTime(30, '10:00', NOW), new Date(2026, 11, 9, 10, 0).getTime()); // no older day is accepted
  assert.equal(M.offsetOf(new Date(2026, 11, 14, 8).getTime(), NOW), 2);
});

test('DM-20 export range: 7, 14, 30, 90 days end today; Tudo starts at the oldest record', () => {
  assert.equal(M.exportRange(14, [], NOW).n, 14);
  assert.equal(M.exportRange(14, [], NOW).fromMs, new Date(2026, 11, 3).getTime());
  assert.equal(M.exportRange(90, [], NOW).fromMs, new Date(2026, 8, 18).getTime());
  assert.deepEqual(M.EXPORT_DAYS, [7, 14, 30, 90, 'all']);
  assert.equal(M.DEFAULT_EXPORT_DAYS, 30);
  const rows = [{ atMs: new Date(2026, 5, 1, 8).getTime() }, { atMs: new Date(2026, 11, 1, 8).getTime() }];
  const all = M.exportRange('all', rows, NOW);
  assert.equal(all.fromMs, new Date(2026, 5, 1).getTime());
  assert.equal(all.n, 199);
  assert.equal(M.exportRange('all', [], NOW).n, 1);
});

test('DM-16 / DM-17 / DM-18 "Usar no diário" only for a protocol that looks like an insulin and is not in the diary', () => {
  assert.equal(M.offersUseInDiary({ name: 'Insulina glargina', active: 1 }), true);
  assert.equal(M.offersUseInDiary({ name: 'Lantus', active: 1 }), true);
  assert.equal(M.offersUseInDiary({ name: 'Lantus', is_insulin: 1, active: 1 }), false); // already in the diary
  assert.equal(M.offersUseInDiary({ name: 'Semaglutide', active: 1 }), false);
  assert.equal(M.offersUseInDiary({ name: 'Lantus', active: 0 }), false); // an ended protocol
  assert.equal(M.offersUseInDiary({ name: 'Lantus', active: 1, deleted_at: '2026-01-01' }), false);
  assert.equal(M.offersUseInDiary(null), false);
  const f = M.useInDiaryFields({ name: 'Lantus' });
  assert.equal(f.is_insulin, 1);
  assert.equal(f.insulin_kind, 'basal');
  assert.equal(M.useInDiaryFields({ name: 'Insulina estranha' }).insulin_kind, 'other');
  assert.deepEqual(Object.keys(f).sort(), ['insulin_kind', 'is_insulin']); // nothing else is touched
});

test('DM-11 / DM-12 the row text: pressure reads 128/82 mmHg, remedy and pulse on the support line, no judgement anywhere', () => {
  const rows = D.diaryRows({
    entries: [
      { id: 1, client_id: 'a', logged_at: new Date(NOW).toISOString(), kind: 'pressure', systolic: 128, diastolic: 82, pulse: 68, protocol_ref: 'p1', note: null },
      { id: 2, client_id: 'b', logged_at: new Date(NOW - 1000).toISOString(), kind: 'other', other_name: 'Temperatura', other_value: '36,8', other_unit: '°C', protocol_ref: null },
      { id: 3, client_id: 'c', logged_at: new Date(NOW - 2000).toISOString(), glucose_value: 112, glucose_unit: 'mg/dL', protocol_ref: 'gone' },
    ],
    remedyOf: (ref) => (ref === 'p1' ? 'Losartana' : ''),
  });
  const [p, o, g] = rows;
  assert.equal(M.rowKind(p), 'pressure'); assert.equal(M.rowKind(o), 'other'); assert.equal(M.rowKind(g), 'glucose');
  assert.deepEqual(M.valueOf(p, 'pt'), { value: '128/82', unit: 'mmHg' });
  assert.deepEqual(M.valueOf(o, 'pt'), { value: '36,8', unit: '°C' });
  assert.deepEqual(M.valueOf(g, 'pt'), { value: '112', unit: 'mg/dL' });
  assert.deepEqual(M.supportParts(p, 'pt', 'pulso {n} bpm'), ['Losartana', 'pulso 68 bpm']);
  assert.deepEqual(M.supportParts(g, 'pt', 'pulso {n} bpm'), []); // the remedy is gone: no remedy, no error
  assert.equal(M.valueOf({ kind: null, glucose: null, doses: [] }, 'pt'), null);
});

test('DM-12 / DM-36 no judgement in the new modules: no range, colour, word of grade, average or arrow', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['lib/measurements.js', 'lib/backDate.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|rgba?\(|\b(alto|baixo|normal|média|media|average|high|low|elevated)\b|[↑↓▲▼]/i, f);
  }
});

test('DM-13 / DM-15 the footer and the notice follow whether the person has insulin', () => {
  assert.equal(M.footerKey(true), 'meas_footer');
  assert.equal(M.footerKey(false), 'meas_footer_plain');
  assert.deepEqual(M.noticeBodyKeys(true), ['ins_notice_body', 'meas_notice_account']);
  assert.deepEqual(M.noticeBodyKeys(false), ['meas_footer_plain', 'meas_notice_account']);
});

test('DM-3..DM-5 typed input is detected so closing asks before discarding', () => {
  assert.equal(M.hasTypedMeasurement({}), false);
  assert.equal(M.hasTypedMeasurement({ sysText: '1' }), true);
  assert.equal(M.hasTypedMeasurement({ note: ' ' }), false);
});

test('DM-3..DM-5 the discard prompt asks only for what the open type shows: blank forms never ask, a value left in a hidden type does not count', () => {
  for (const kind of ['glucose', 'pressure', 'other']) {
    assert.equal(M.hasTypedMeasurement({ kind, glucoseText: '', sysText: '', diaText: '', pulseText: '', name: '', valueText: '', unitText: '', note: '' }), false, `${kind} blank`);
    assert.equal(M.hasTypedMeasurement({ kind, note: '  ' }), false, `${kind} blank note`);
  }
  assert.equal(M.hasTypedMeasurement({ kind: 'glucose', glucoseText: '95' }), true);
  assert.equal(M.hasTypedMeasurement({ kind: 'pressure', sysText: '120' }), true);
  assert.equal(M.hasTypedMeasurement({ kind: 'other', name: 'Peso' }), true);
  assert.equal(M.hasTypedMeasurement({ kind: 'other', note: 'x' }), true, 'the note is shared by every type');
  // typed in Pressão, then moved to a blank Outra medida: nothing visible is typed
  assert.equal(M.hasTypedMeasurement({ kind: 'other', sysText: '120', diaText: '80', glucoseText: '95' }), false);
  assert.equal(M.hasTypedMeasurement({ kind: 'pressure', glucoseText: '95', name: 'Peso' }), false);
});

test('DM-3..DM-5 the sheet hands its open type to the typed check', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'screens/components/MeasurementSheet.js'), 'utf8');
  assert.match(src, /hasTypedMeasurement\(\{ kind: f\.kind,/);
});
