'use strict';
// The diary screens (structure): DI-24 (card on the hub, book page), DI-25 (list), DI-26 (row sheets, writes),
// DI-27 / DI-28 (the sheet for the consultation, CSV free, PDF Premium, fixed file names), health privacy (no analytics).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const SECTION = read('screens/components/InsulinDiarySection.js');
const CONSULT = read('screens/components/InsulinConsultSheet.js');
const SHEETS = read('screens/components/InsulinSheets.js');
const HOOK = read('screens/components/useInsulinDiary.js');
const BODY = read('screens/BodyScreen.js');

test('DI-25: the list draws days from listDays, the time in mono, the insulins line, meal and note under it, glucose with its unit, the notice at the foot', () => {
  assert.match(SECTION, /listDays\(/);
  assert.match(SECTION, /insulinLineOf\(/);
  assert.match(SECTION, /subLineOf\(/);
  assert.match(SECTION, /glucoseOf\(/);
  assert.match(SECTION, /fontFamily: MONO/);
  assert.match(SECTION, /t\(footerKey\(diary\.hasInsulin\)\)/);
  assert.match(SECTION, /t\('meas_diary_empty'\)/);
  assert.ok(SECTION.lastIndexOf('footerKey(diary.hasInsulin)') > SECTION.indexOf('days.map('), 'the notice comes after the days');
});

test('DI-25: no colour, mark or reading on any number: one ink for the glucose, no conditional style on a value', () => {
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(SECTION), 'no raw hex in the list');
  assert.ok(!/rgba?\(/.test(SECTION));
  const gl = SECTION.slice(SECTION.indexOf('gluNum:'), SECTION.indexOf('gluNum:') + 140);
  assert.match(gl, /color: c\.ink[,\s]/);
  assert.ok(!/r\.glucose\s*[<>]|g\.value\s*[<>]|glucose\s*[<>]=?\s*\d/.test(SECTION), 'no comparison of a glucose value');
});

test('DI-26: a row tap opens Editar / Apagar; Apagar asks first with the listed lines; cancel deletes nothing', () => {
  assert.match(SECTION, /t\('ins_row_edit'\)/);
  assert.match(SECTION, /t\('ins_row_delete'\)/);
  assert.match(SECTION, /t\('ins_del_title'\)/);
  assert.match(SECTION, /deleteLines\(row, t, language, siteText\)/);
  assert.match(SECTION, /t\('ins_del_confirm'\)/);
  const ask = SECTION.slice(SECTION.indexOf('function askDelete'), SECTION.indexOf('function doDelete'));
  const cancel = ask.slice(ask.indexOf("t('cancel')"), ask.indexOf("t('ins_del_confirm')"));
  assert.ok(!/deleteInsulinDiaryRow|onPress/.test(cancel), 'the cancel button does nothing');
  assert.match(SECTION, /deleteInsulinDiaryRow\(rowDeletePlan\(row\)\)/);
  assert.ok(ask.indexOf('doDelete') > ask.indexOf("t('ins_del_confirm')"), 'only the confirm button deletes');
  assert.match(SECTION, /t\('ins_deleted'\)/);
});

test('DI-26: after any write: notifyDataChanged(dose_logs) and requestSync', () => {
  const w = SECTION.slice(SECTION.indexOf('function afterWrite'), SECTION.indexOf('function askDelete'));
  assert.match(w, /notifyDataChanged\('dose_logs'\)/);
  assert.match(w, /requestSync\(\)/);
  assert.match(SECTION, /editInsulinDiaryRow\(user\.id, row, edits\)/);
  assert.ok(SECTION.indexOf('afterWrite();', SECTION.indexOf('editInsulinDiaryRow(')) > 0, 'edit writes, then refreshes');
});

test('DI-26: the edit sheet types the units of each dose, glucose, meal and note, never suggests or limits', () => {
  const ed = SHEETS.slice(SHEETS.indexOf('export function InsulinEditSheet'), SHEETS.indexOf('const styles = '));
  assert.match(ed, /t\('ins_edit_title'\)/);
  assert.match(ed, /planEdit\(row, draft, language\)/);
  assert.match(ed, /<Keypad/);
  assert.match(ed, /t\('ins_note_opt'\)/);
  assert.match(ed, /checkLineUnits/);
  assert.ok(!/Math\.(min|max)|clamp|maxLength/.test(ed), 'no limit on the typed amount');
  assert.match(ed, /disabled=\{!plan\.ok \|\| saving\}/);
});

test('DI-27 / DM-20: the consultation sheet: the period question (7, 14, 30, 90, Tudo), the white paper, the table from sheetRows, the notice', () => {
  assert.match(CONSULT, /EXPORT_DAYS\.map/);
  assert.match(CONSULT, /t\('meas_days_title'\)/);
  assert.match(CONSULT, /t\('ins_cs_intro'\)/);
  assert.match(CONSULT, /sheetRows\(/);
  assert.match(CONSULT, /columns\(sheet, t\)/);
  assert.match(CONSULT, /periodLine\(/);
  assert.match(CONSULT, /t\('ins_cs_by_user'\)/);
  assert.match(CONSULT, /t\(footerKey\(diary\.hasInsulin\)\)/);
  assert.match(CONSULT, /t\('ins_cs_empty'\)/);
  assert.match(CONSULT, /PAPER = \{ page: '#FFFFFF'/, 'the paper is white in both themes');
});

test('DI-28: CSV is free and PDF checks Premium fresh; the files use the fixed names and go through the share sheet', () => {
  const sh = CONSULT.slice(CONSULT.indexOf('async function share'), CONSULT.indexOf('return (\n    <Modal'));
  assert.match(sh, /kind === 'pdf'[\s\S]*withTimeout\(hasPremium\(\), 6000, null\)/);
  assert.ok(sh.indexOf('hasPremium') < sh.indexOf('writeAsStringAsync'), 'the Premium check comes before any file');
  assert.ok(!/hasPremium/.test(sh.slice(sh.indexOf("kind === 'csv'"), sh.indexOf('} else {'))), 'the CSV has no gate');
  assert.match(sh, /removeExportFiles\(FileSystem\)/);
  assert.match(sh, /sharedFilePath\(FileSystem, INSULIN_CSV_NAME\)/);
  assert.match(sh, /moveIntoSharedFile\(FileSystem, res\.uri, INSULIN_PDF_NAME\)/);
  assert.match(sh, /hasNativeModule\('ExpoPrint'\)/);
  assert.match(sh, /printToFileAsync\(\{ html: a4Html\(/);
  assert.match(sh, /width: 595, height: 842/);
  assert.match(sh, /Sharing\.shareAsync\(uri/);
  assert.match(CONSULT, /t\('ins_cs_csv'\)/);
  assert.match(CONSULT, /t\('ins_cs_pdf'\)/);
  assert.match(CONSULT, /t\('paywall_premium'\)/);
  assert.match(CONSULT, /t\('ins_cs_share_failed'\)/);
});

test('DI-28: a free account asking for the PDF gets the existing PDF preview, then the paywall', () => {
  assert.match(BODY, /onPremium=\{\(\) => setPreviewKey\('insulinpdf'\)\}/);
  assert.match(BODY, /<InsulinConsultSheet visible=\{consultOpen\}/);
});

test('DI-24: the card opens the diary on the phone and on the book right page; the fold and unfold plans know it', () => {
  assert.match(BODY, /setSection\('insulin'\)/);
  assert.match(BODY, /select\('insulin'\)/);
  assert.match(BODY, /if \(sel === 'insulin'\) return \{ type: 'insulin'/);
  assert.match(BODY, /if \(sel === 'insulin'\) return \{ section: 'insulin', detail: null \}/);
  assert.match(BODY, /if \(section === 'insulin'\) return 'insulin'/);
  assert.match(BODY, /rightPage\.group === 'insulin'/);
  assert.match(BODY, /section === 'insulin' \? \(\s*<InsulinDiarySection/);
});

test('the phone diary screen has the sheet button in its top row (picture 10)', () => {
  const nav = BODY.slice(BODY.indexOf("{section === 'insulin' && ("), BODY.indexOf("{section === 'insulin' && (") + 500);
  assert.match(nav, /t\('ins_sheet_btn'\)/);
  assert.match(nav, /setConsultOpen\(true\)/);
});

test('health privacy: no analytics event and no console logging in any insulin diary screen or hook', () => {
  const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const [name, src] of [['section', SECTION], ['consult', CONSULT], ['hook', HOOK]]) {
    assert.ok(!/Analytics|analytics|console\./.test(code(src)), name + ' has analytics or logging');
  }
  const ed = SHEETS.slice(SHEETS.indexOf('export function InsulinEditSheet'));
  assert.ok(!/Analytics|console\./.test(ed));
  const card = BODY.slice(BODY.indexOf('function renderInsulinCard'), BODY.indexOf('function renderDoseCard'));
  assert.ok(!/Analytics/.test(card));
});

test('theme tokens only in the list, the hook and the edit sheet (the consultation paper is the one fixed surface)', () => {
  for (const [name, src] of [['section', SECTION], ['hook', HOOK]]) {
    assert.ok(!/#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba?\(/.test(src), name + ' has a raw colour');
  }
  const ed = SHEETS.slice(SHEETS.indexOf('export function InsulinEditSheet'), SHEETS.indexOf('const styles = '));
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(ed));
  const nonPaper = CONSULT.split('\n').filter((l) => !/PAPER/.test(l) && !l.trim().startsWith('//')).join('\n');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|'white'|'black'/.test(nonPaper.replace(/const PAPER = .*\n/, '')), 'only the PAPER constant holds fixed colours');
});

test('no emoji in the diary files', () => {
  for (const src of [SECTION, CONSULT, HOOK]) assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(src));
});

test('iOS walk 1: every time on the diary screens goes through formatTime (the row action sheet, the consultation table)', () => {
  const sec = fs.readFileSync(path.join(__dirname, '..', 'screens/components/InsulinDiarySection.js'), 'utf8');
  assert.match(sec, /title: \[formatTime\(hhmmOf\(row\.atMs\), language, timeFormat\), insulinLineOf\(row, t, language\)\]/);
  const cs = fs.readFileSync(path.join(__dirname, '..', 'screens/components/InsulinConsultSheet.js'), 'utf8');
  assert.equal((cs.match(/sheetRows\(\{[^}]*timeFormat[^}]*\}\)/g) || []).length, 2, 'the screen table and the shared file');
});
