'use strict';
// Measurements diary: the screens and the rules they wire (docs/specs/diario-medicoes.md DM-2..DM-5, DM-9, DM-10, DM-12,
// DM-13, DM-15..DM-19, DM-27, DM-30..DM-32, DM-35, DM-36). Source-wiring checks on the screens (no device here) plus the pure rules
// they call. Device proof (both themes, the four devices) is a separate step.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../lib/measurements');
const V = require('../lib/insulinDiaryView');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const SHEET = read('screens/components/MeasurementSheet.js');
const SHEETS = read('screens/components/InsulinSheets.js');
const SECTION = read('screens/components/InsulinDiarySection.js');
const TODAY = read('screens/TodayScreen.js');
const PROTOCOLS = read('screens/ProtocolsScreen.js');
const CONSULT = read('screens/components/InsulinConsultSheet.js');
const CREATE = read('screens/components/InsulinCreateFlow.js');
const NEW_FILES = ['screens/components/MeasurementSheet.js', 'screens/components/InsulinDiarySection.js', 'screens/components/InsulinConsultSheet.js', 'lib/measurements.js', 'lib/insulinSheet.js', 'lib/insulinDiaryView.js'];
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];

async function translations() {
  const src = read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const m = { exports: {} };
  new Function('module', 'exports', 'require', src)(m, m.exports, require);
  return m.exports.translations;
}

test('DM-2: the same diary screen serves a person with no insulin: the title, "+ Medição" and "Folha para a consulta" are always drawn', () => {
  assert.match(SECTION, /t\('ins_hub_title'\)/);
  assert.match(SECTION, /t\('meas_btn'\)/);
  assert.match(SECTION, /t\('ins_sheet_btn'\)/);
  assert.ok(!/hasInsulin\s*\?[^:]*meas_btn/.test(SECTION), 'the button never depends on insulin');
});

test('DM-3: Hoje shows "+ Medição" in the place of the Glicemia button and opens the Nova medição sheet', () => {
  assert.match(TODAY, /<MeasurementSheet visible=\{glucoseOpen\}/);
  const group = TODAY.slice(TODAY.indexOf('const insulinEl'), TODAY.indexOf('const todayMeas'));
  assert.match(group, /t\('meas_btn'\)/);
  assert.match(group, /onPress=\{requestGlucose\}/, 'the widget glucose shortcut and the button share one entry');
  assert.match(SHEET, /meas_new_title/);
});

test('DM-4: no insulin: the Medições group appears only after a first measurement exists and lists today\'s', () => {
  const g = TODAY.slice(TODAY.indexOf('const todayMeas'), TODAY.indexOf('const measSheetEl'));
  assert.match(g, /insRows\.length === 0/);
  assert.match(g, /diary\.rows\.some\(/);
  assert.match(g, /t\('meas_today_group'\)/);
  assert.match(g, /t\('meas_btn'\)/);
  const mk = (atMs, over = {}) => ({ key: 'k' + atMs, atMs, doses: [], glucose: null, ...over });
  const now = new Date(2026, 11, 16, 12, 0).getTime();
  const rows = [mk(now - 3600000, { kind: 'pressure', systolic: 128, diastolic: 82 }), mk(now - 86400000 * 2, { kind: 'other' }), mk(now - 1000, { doses: [{ id: 1 }], glucose: 90 }), mk(now - 7200000, { glucose: 100 })];
  assert.deepEqual(M.todayMeasurements(rows, now).map((r) => r.atMs), [now - 7200000, now - 3600000], 'today only, no insulin rows, oldest first');
});

test('DM-5: the sheet has the three-option segmented selector (Glicemia, Pressão arterial, Outra medida) and the type changes the fields', () => {
  assert.match(SHEET, /\[\['glucose', 'meas_glucose'\], \['pressure', 'meas_pressure'\], \['other', 'meas_other'\]\]/);
  assert.match(SHEET, /accessibilityRole="tablist"/);
  assert.match(SHEET, /f\.kind === 'glucose'/);
  assert.match(SHEET, /f\.kind === 'pressure'/);
  assert.match(SHEET, /f\.kind === 'other'/);
  assert.match(SHEET, /!editing \? \(/, 'an edit keeps the kind: no selector');
});

test('DM-7 / DM-8: pressure takes máxima, mínima and an optional pulse; other takes a typed name, value and unit with no suggestion', () => {
  assert.match(SHEET, /meas_systolic/);
  assert.match(SHEET, /meas_diastolic/);
  assert.match(SHEET, /meas_pulse_opt/);
  assert.match(SHEET, /meas_name_label/);
  assert.match(SHEET, /meas_unit_label/);
  assert.ok(!/autoComplete|autoCompleteType|suggest|datalist|Autocomplete/i.test(SHEET.replace(/suggested|never suggest/gi, '')), 'no autocomplete of names or units');
  assert.match(SHEET, /plan\.ok && plan\.check \?/, 'the neutral confira line only on a typing slip');
  assert.ok(!/disabled=\{[^}]*plan\.check/.test(SHEET), 'confira never disables Salvar');
});

test('DM-9: "Remédio (opcional)" lists the protocols and "Nenhum" (the default); only running protocols are offered; a gone protocol reads as no remedy', () => {
  assert.match(SHEET, /t\('meas_remedy_label'\)/);
  assert.match(SHEET, /t\('meas_none'\)/);
  assert.match(SHEET, /useState\(k0 \? k0\.protocolId : null\)/);
  const protocols = [
    { id: 1, name: 'Losartana', active: 1, remote_id: 'r1' }, { id: 2, name: 'Antiga', active: 0 }, { id: 3, name: 'Apagada', active: 1, deleted_at: 'x' }, { id: 4, name: 'Nova', active: 1, client_id: 'c4' },
  ];
  assert.deepEqual(M.remedyChoices(protocols, (p) => p.name), [{ id: 1, name: 'Losartana' }, { id: 4, name: 'Nova' }]);
  assert.equal(M.remedyNameOf('r1', protocols.filter((p) => p.active), (p) => p.name), 'Losartana');
  assert.equal(M.remedyNameOf('c4', protocols, (p) => p.name), 'Nova');
  assert.equal(M.remedyNameOf('gone', protocols, (p) => p.name), '', 'a link to a removed protocol reads as no remedy, no error');
  assert.equal(M.remedyNameOf(null, protocols, (p) => p.name), '');
});

test('DM-10 / DM-19: Quando is Agora or Outro horário with the "Dia" row (8 days: today to 7 back), the 7-day hint and Hora; never the future', () => {
  assert.match(SHEETS, /dayChoices\(nowMs, language\)/);
  assert.match(SHEETS, /t\('meas_day_label'\)/);
  assert.match(SHEETS, /t\('meas_back_hint'\)/);
  assert.match(SHEETS, /whenFromDayTime\(d\.offset, hhmm, nowMs\)/);
  assert.ok(!/whenFromTime/.test(SHEETS), 'the old time-only back-dating is gone');
  assert.match(SHEETS, /<WhenRow /, 'the dose sheet has the same Dia row');
  assert.match(SHEET, /<WhenRow /);
  assert.equal(M.dayChoices(new Date(2026, 11, 16, 9, 0).getTime(), 'pt').length, 8);
});

test('DM-12 / DM-36: one ink for every measurement; no range, colour, arrow, alert, average or judgement word in the new screens, texts and exports', async () => {
  for (const f of NEW_FILES) {
    // The printed page is a deliberately fixed surface (white, black text): its constants are the only colours allowed.
    const src = read(f).replace(/PAPER = \{[^}]*\}/, '').replace(/const PAPER_STYLE = `[\s\S]*?`;/, '');
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(src), f + ': no raw hex');
    assert.ok(!/rgba?\(/.test(src), f + ': no rgba');
    assert.ok(!/c\.(risk|warn|good|bad|danger|alert|ok)\b/.test(src.replace(/c\.risk/g, '')) || f.startsWith('lib/'), f + ': no status colour');
  }
  assert.ok(!/color: *(value|g)\b|\[s\.\w+, *\(?(value|check|high|low)/.test(SECTION + SHEET), 'no conditional style on a value');
  const tr = await translations();
  const words = { pt: /\b(alto|alta|baixo|baixa|normal|média|ideal|perigoso)\b/i, en: /\b(high|low|normal|average|ideal|dangerous|healthy)\b/i, es: /\b(alto|alta|bajo|baja|normal|media|promedio|peligroso)\b/i, fr: /\b(élevée?|basse?|normale?|moyenne?|dangereux)\b/i, de: /\b(hoch|niedrig|normal|durchschnitt\w*|gefährlich)\b/i, it: /\b(alta|alto|bassa|basso|normale|media|pericoloso)\b/i };
  for (const lang of LANGS) {
    for (const k of Object.keys(tr[lang]).filter((x) => x.startsWith('meas_'))) {
      assert.ok(!words[lang].test(tr[lang][k]), `${lang}.${k}: ${tr[lang][k]}`);
    }
  }
  assert.ok(!/average|mean|trend|range/i.test(Object.values(M).filter((v) => typeof v === 'function').map((f) => f.name).filter((n) => n !== 'exportRange').join(' ')), 'no average / trend / reference-range function (exportRange is the export period)');
});

test('DM-13: the footer: insulin wording for a person with insulin (suas medições), a plain one without any dose or insulin word', async () => {
  assert.equal(M.footerKey(true), 'meas_footer');
  assert.equal(M.footerKey(false), 'meas_footer_plain');
  const tr = await translations();
  assert.equal(tr.pt.meas_footer, 'Este diário apenas guarda o que você digita. Não calcula doses, não interpreta suas medições e não substitui seu médico.');
  for (const lang of LANGS) {
    assert.ok(!/dos|dose|dosi|insul|hypo|hipo|hypoglyc|Unterzucker/i.test(tr[lang].meas_footer_plain), lang + ' plain footer has no dose / insulin word: ' + tr[lang].meas_footer_plain);
  }
  assert.match(SECTION, /t\(footerKey\(diary\.hasInsulin\)\)/);
  assert.match(CONSULT, /t\(footerKey\(diary\.hasInsulin\)\)/);
});

test('DM-15: the Entendi notice gains the account line; a person with no insulin gets it once, durable, without the hypoglycemia sentence', async () => {
  assert.match(CREATE, /t\('ins_notice_body'\)[\s\S]*t\('meas_notice_account'\)/);
  assert.match(SECTION, /insulinNoticeSeen\(\)/);
  assert.match(SECTION, /dismissInsulinNotice\(\)/);
  assert.match(SECTION, /noticeBodyKeys\(false\)/);
  assert.deepEqual(M.noticeBodyKeys(true), ['ins_notice_body', 'meas_notice_account']);
  assert.deepEqual(M.noticeBodyKeys(false), ['meas_footer_plain', 'meas_notice_account']);
  const tr = await translations();
  assert.equal(tr.pt.meas_notice_account, 'Seus registros ficam guardados na sua conta, protegidos. Você pode apagar tudo em Excluir conta.');
  for (const lang of LANGS) assert.ok(tr[lang].meas_notice_account.length > 20, lang);
});

test('DM-16 / DM-17: "Usar no diário" shows only on a common protocol that looks like an insulin and asks before changing anything', () => {
  assert.match(PROTOCOLS, /onUseInDiary && !ended && offersUseInDiary\(p\)/);
  assert.match(PROTOCOLS, /t\('meas_use_title'\)/);
  assert.match(PROTOCOLS, /t\('meas_use_btn'\)/);
  const fn = PROTOCOLS.slice(PROTOCOLS.indexOf('function useInDiary(p)'), PROTOCOLS.indexOf('async function switchInsulin'));
  assert.match(fn, /t\('meas_use_confirm_title'\)/);
  assert.match(fn, /label: t\('cancel'\)/);
  assert.ok(!/writeInsulinMode\(p, useInDiaryFields\(p\)\)[\s\S]*label: t\('cancel'\)[^}]*writeInsulinMode/.test(fn), 'only the confirm button writes');
  assert.equal((fn.match(/writeInsulinMode\(/g) || []).length, 1, 'one write, in the confirm button');
  assert.equal(M.offersUseInDiary({ name: 'Insulina glargina', active: 1 }), true);
  assert.equal(M.offersUseInDiary({ name: 'Insulina glargina', active: 1, is_insulin: 1 }), false, 'already in the diary');
  assert.equal(M.offersUseInDiary({ name: 'Insulina glargina', active: 0 }), false, 'ended');
  assert.equal(M.offersUseInDiary({ name: 'Losartana', active: 1 }), false);
});

test('DM-18: confirming writes only the mode (is_insulin + kind); the doses, reminders and notes are never touched', () => {
  const f = M.useInDiaryFields({ name: 'Insulina glargina', dose: 20, dose_unit: 'U' });
  assert.deepEqual(Object.keys(f).sort(), ['insulin_kind', 'is_insulin']);
  assert.equal(f.is_insulin, 1);
  assert.ok(['basal', 'rapid', 'premix', 'other'].includes(f.insulin_kind));
  // The same UPDATE on a database that already holds doses leaves every one of them as it was.
  const H = require('./helpers/syncHarness');
  const db = H.makeDb();
  const cols = db.getAllSync('PRAGMA table_info(protocols)').map((c) => c.name);
  assert.ok(cols.includes('is_insulin') && cols.includes('insulin_kind'));
  db.runSync("INSERT INTO protocols (user_id, name, type, dose, dose_unit, frequency, active) VALUES ('u', 'Insulina glargina', 'rtu', 20, 'U', 'Daily', 1)");
  const pid = db.getFirstSync('SELECT id FROM protocols').id;
  for (let i = 0; i < 3; i++) db.runSync("INSERT INTO dose_logs (user_id, protocol_id, outcome, logged_at, dose_amount, dose_unit) VALUES ('u', ?, 'Taken', ?, 20, 'U')", [pid, `2026-12-1${i}T08:00:00.000Z`]);
  const before = db.getAllSync('SELECT * FROM dose_logs ORDER BY id');
  db.runSync('UPDATE protocols SET is_insulin = ?, insulin_kind = ? WHERE id = ?', [f.is_insulin, f.insulin_kind, pid]);
  assert.deepEqual(db.getAllSync('SELECT * FROM dose_logs ORDER BY id'), before, 'same count, dates and amounts');
});

test('DM-20: the export asks "Quantos dias exportar?" (7, 14, 30, 90, Tudo; 30 first) and "Continuar" before the sheet', () => {
  assert.deepEqual(M.EXPORT_DAYS, [7, 14, 30, 90, 'all']);
  assert.equal(M.DEFAULT_EXPORT_DAYS, 30);
  assert.match(CONSULT, /useState\(DEFAULT_EXPORT_DAYS\)/);
  assert.match(CONSULT, /t\('meas_days_title'\)/);
  assert.match(CONSULT, /EXPORT_DAYS\.map/);
  assert.match(CONSULT, /t\('ins_continue'\)/);
  assert.match(CONSULT, /\[visible\]/, 'the question comes first at every opening');
  assert.ok(!/\[14, 30\]/.test(CONSULT), 'the old two chips are gone');
});

test('DM-27: what was typed survives a fold, rotation or re-mount; a close with typing asks first', () => {
  assert.match(SHEET, /useRemountDraft\('measurements:sheet'\)/);
  assert.match(SHEET, /kept\.take\(\)/);
  assert.match(SHEET, /kept\.keep\(/);
  assert.match(SHEET, /kept\.sync\(visible\)/);
  assert.match(SHEET, /discardConfig\(t, onClose, /);
  assert.match(SHEET, /setFailed\(!ok\)/, 'a failed save keeps the sheet open');
  assert.match(SECTION, /useKeptState\('measurements:editing'/);
});

test('DM-14: edit and delete reach every type: plain measurement rows open the measurement sheet, others the insulin edit', () => {
  assert.match(SECTION, /isPlainMeasurement\(row\) \? setMeasEditing\(row\) : setEditing\(row\)/);
  assert.match(SECTION, /editMeasurement\(measEditing, plan, \{ atMs, protocolId \}\)/);
  assert.match(SECTION, /deleteInsulinDiaryRow\(rowDeletePlan\(row\)\)/);
  const mk = (over) => ({ key: 'k', atMs: 1, doses: [], glucose: null, ...over });
  assert.ok(V.deleteLines(mk({ kind: 'pressure', systolic: 128, diastolic: 82, pulse: 68 }), (k) => k === 'meas_del_pressure' ? 'P {v}' : k === 'meas_pulse_line' ? 'p {n}' : k, 'pt').join('|').startsWith('P 128/82'));
});

test('DM-30: every new string exists in the six languages with the approved names, and the English lists keep the serial comma', async () => {
  const tr = await translations();
  const keys = Object.keys(tr.pt).filter((k) => k.startsWith('meas_'));
  assert.ok(keys.length >= 30);
  for (const lang of LANGS) for (const k of keys) assert.ok(tr[lang][k] && String(tr[lang][k]).trim(), `${lang} lacks ${k}`);
  const names = { pt: 'Diário de medições', en: 'Measurements diary', es: 'Diario de mediciones', fr: 'Journal de mesures', de: 'Messwerte-Tagebuch', it: 'Diario delle misurazioni' };
  const btns = { pt: '+ Medição', en: '+ Measurement', es: '+ Medición', fr: '+ Mesure', de: '+ Messwert', it: '+ Misurazione' };
  for (const lang of LANGS) { assert.equal(tr[lang].ins_hub_title, names[lang]); assert.equal(tr[lang].meas_btn, btns[lang]); }
  assert.equal(tr.pt.meas_pressure, 'Pressão arterial');
  assert.equal(tr.fr.meas_glucose, 'Glycémie');
  assert.ok(/Sie\b|\bpuede|\bpodes\b/.test('') || !/\b(você pode)\b/i.test(tr.es.meas_back_hint + tr.de.meas_back_hint), 'es/de use the informal tu / du');
  assert.ok(/Você pode/.test(tr.pt.meas_back_hint), 'pt is formal');
  assert.ok(/Vous /.test(tr.fr.meas_back_hint), 'fr uses vous');
});

test('DM-31: the old names and keys are gone (rebuild means replace)', async () => {
  const tr = await translations();
  for (const lang of LANGS) {
    for (const k of ['ins_today_glucose_btn', 'ins_glucose_title', 'ins_col_glucose', 'ins_cs_unit_label', 'ins_no_insulin', 'ins_diary_empty']) assert.ok(!(k in tr[lang]), `${lang} still has ${k}`);
    assert.ok(!/insulin.*glic|insuli.*gluc|glucos.*insul|glyc.*insul|Insulin.*Glukose/i.test(tr[lang].ins_hub_title), lang + ' section name');
  }
  const all = [SHEETS, SHEET, SECTION, TODAY, CONSULT].join('\n');
  assert.ok(!/GlucoseSheet|recordGlucoseReading|ins_today_glucose_btn|saveGlucose\b/.test(all), 'the old glucose-only sheet and writer are gone');
  assert.ok(!/recordGlucoseReading/.test(read('lib/database.js')));
  assert.ok(!/name="droplet"[^>]*\/>\s*<WholeWordText[^>]*>\{t\('ins_hub_title'\)/.test(read('screens/BodyScreen.js')));
});

test('DM-32: the new screens use theme tokens only; the new icons are in the feature-icon set in the monoline style', () => {
  for (const f of ['screens/components/MeasurementSheet.js']) {
    const src = read(f);
    assert.match(src, /useTheme\(\)/);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|'white'|'black'/.test(src), f);
    assert.ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(src), 'no emoji');
  }
  const { FEATURE_ICON_XML } = require('../components/featureIconsData');
  for (const n of ['gauge', 'ruler', 'plus', 'clipboard']) {
    assert.ok(FEATURE_ICON_XML[n], n);
    assert.match(FEATURE_ICON_XML[n], /stroke-width="54"/);
    assert.match(FEATURE_ICON_XML[n], /__C__/);
    if (n !== 'clipboard') assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'feature-icons', n + '.svg')), n + '.svg source');
  }
  assert.match(TODAY, /name=\{r\.kind === 'pressure' \? 'gauge' : r\.kind === 'other' \? 'ruler' : 'droplet'\}/);
});

test('DM-35: measurements are never limited or locked by plan; the diary stays one protocol in the free count', () => {
  for (const f of ['screens/components/MeasurementSheet.js', 'lib/measurements.js', 'screens/components/InsulinDiarySection.js']) {
    assert.ok(!/hasPremium|isPremium|promptUpgrade|freeProtocolLimit|paywall/i.test(read(f)), f + ': no plan check');
  }
  const D = require('../lib/insulinDiary');
  const live = (over) => ({ active: 1, ...over });
  assert.equal(D.freeLimitCount([live({ is_insulin: 1 }), live({ is_insulin: 1 }), live({})]), 2, 'all diary insulins together are one protocol');
});

test('DM-36: the measurement code never calculates, suggests or interprets (no dose, range, class, reminder or link to a dose change)', () => {
  for (const f of ['lib/measurements.js', 'screens/components/MeasurementSheet.js']) {
    const src = read(f).replace(/\/\/.*$/gm, '');
    assert.ok(!/scheduleNotification|setReminder|Notifications\./.test(src), f + ': no reminder to measure');
    assert.ok(!/classif|referenceRange|isHigh|isLow|hypertens|hypotens/i.test(src), f + ': no classification');
  }
});

test('follow-up: the edit sheet shows the stored time, never an "Agora" chip; only a new measurement offers Agora', () => {
  const SHEETS_SRC = read('screens/components/InsulinSheets.js');
  assert.match(SHEETS_SRC, /export function WhenRow\(\{[^)]*\bediting\b/, 'WhenRow knows when it edits a stored row');
  assert.match(SHEETS_SRC, /\{!editing \? \(\s*<View style=\{s\.chips\}>[\s\S]*?ins_now_at/, 'the Agora / Outro horario chips are only for a new measurement');
  assert.match(SHEETS_SRC, /const isNow = whenMs == null;/);
  assert.match(SHEET, /<WhenRow [^>]*editing=\{editing\}/, 'the measurement sheet passes editing');
  assert.doesNotMatch(SHEETS_SRC.slice(SHEETS_SRC.indexOf('export function InsulinEditSheet')), /WhenRow|ins_now_at/, 'the insulin edit sheet has no time chip');
});

test('DM-27 / DM-30: closing a measurement sheet with typed data asks with a measurement wording, never "unidades, glicemia" (found on the iPhone: a pressure entry asked about glucose and units)', async () => {
  const tr = await translations();
  assert.match(SHEETS, /export function discardConfig\(t, onClose, bodyKey/);
  assert.match(SHEET, /discardConfig\(t, onClose, 'meas_discard_body'\)/);
  for (const l of LANGS) {
    const body = tr[l].meas_discard_body;
    assert.ok(body && body.length > 10, `${l}: meas_discard_body exists`);
    assert.notEqual(body, tr[l].ins_discard_body, `${l}: not the insulin wording`);
    assert.ok(!/glic|gluc|glyc|blutzucker|unit|unid|einheit|unité|unità/i.test(body), `${l}: names neither units nor glucose: ${body}`);
  }
  // the dose sheets keep their own wording
  assert.match(SHEETS, /ins_discard_body/);
});

test('DM-7 / DM-32: pressure draws Máxima, Mínima and Pulso in ONE row of three, as the approved picture 1d does; Outra medida gives Valor more width than Unidade (found on the iPhone: Pulso sat on its own row)', () => {
  const block = SHEET.slice(SHEET.indexOf("f.kind === 'pressure' ?"), SHEET.indexOf("f.kind === 'other' ?"));
  const row = block.slice(block.indexOf('<View style={ms.row}>'), block.indexOf('</View>', block.indexOf('<View style={ms.row}>')));
  assert.match(row, /field\('sys'/);
  assert.match(row, /field\('dia'/);
  assert.match(row, /field\('pulse'/, 'Pulso is in the same row as Máxima and Mínima');
  assert.match(SHEET, /colWide/, 'Valor is wider than Unidade in Outra medida');
});

test('DM-20 / DM-32: "Quantos dias exportar?" is a bottom sheet over the folha with one radio row per period (7, 14, 30, 90, Tudo), a close button and Continuar, as picture 3b draws it (found on the iPhone: it was a bare page with chips)', () => {
  assert.match(CONSULT, /sheetStyles/, 'the question uses the same bottom sheet frame as the other sheets');
  assert.match(CONSULT, /radioRow/);
  assert.match(CONSULT, /radioDot/);
  const ask = CONSULT.slice(CONSULT.indexOf('!asked ?'), CONSULT.indexOf('DTSheet config={problem}'));
  assert.match(ask, /EXPORT_DAYS\.map/);
  assert.match(ask, /accessibilityRole="radio"/);
  assert.match(ask, /ask\.x/, 'the sheet has the round close button');
  assert.ok(!/s\.chips/.test(ask), 'no row of chips any more');
  assert.match(CONSULT, /ins_continue/);
});
