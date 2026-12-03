'use strict';
// My Body — the Graduated redesign (docs/specs/my-body.md, founder 2026-10-03: "siga as
// recomendações no My Body"). The rules are pure functions in lib/bodyHub.js, lib/bodyScan.js
// and lib/bodyDates.js; the screens are checked on their parsed source.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const BODY = read('screens', 'BodyScreen.js');
const VAX = read('screens', 'components', 'VaccinesSection.js');
const SHEETS = read('screens', 'components', 'BodySheets.js');
const { translations } = require('../i18n/translations');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const EN = translations.en;
const t = (k) => (k in EN ? EN[k] : k);
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    const v = node[key];
    if (Array.isArray(v)) v.forEach((c) => walk(c, visit));
    else if (v && typeof v.type === 'string') walk(v, visit);
  }
}
function fnCode(src, name) {
  let hit = null;
  walk(parse(src, { sourceType: 'module', plugins: ['jsx'] }), (n) => {
    if (!hit && n.type === 'FunctionDeclaration' && n.id && n.id.name === name) hit = src.slice(n.start, n.end);
  });
  assert.ok(hit, `function ${name} exists`);
  return hit;
}
const styleOf = (src, name) => {
  const m = src.match(new RegExp(`\\n\\s+${name}: \\{([^}]*)\\}`));
  assert.ok(m, `style ${name}`);
  return m[1];
};

// ── Part 1: the hub ─────────────────────────────────────────────────────────────────────────

// MB-1 … MB-3 (the three open hero cards) were replaced on 2026-10-15 by A-125 (docs/specs/
// my-body-tiles.md, founder-signed): two of Evolução's tiles side by side and Dose accumulation
// full width below. The tiles' rules are tested in myBodyTiles.test.js (MB2-1 … MB2-6); here
// only what MB-1 still promises: the order and the left-aligned footnote.
test('MB-1 (A-125): the hub is Lab test journal, Vaccine journal, Dose accumulation — then a left-aligned footnote', () => {
  const hub = fnCode(BODY, 'renderHubItems');
  const order = ['{renderLabTile()}', '{renderVaxTile()}', '{renderDoseCard('].map((x) => hub.indexOf(x));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], 'Lab, Vaccine, Dose in order');
  assert.ok(hub.indexOf('<WholeWordText style={s.hubFootnote}>') > order[2], 'the footnote last');
  const foot = styleOf(BODY, 'hubFootnote');
  assert.doesNotMatch(foot, /textAlign: 'center'/, 'left-aligned (prototype B6)');
  assert.match(foot, /color: c\.ink2/);
  assert.doesNotMatch(BODY, /hubBadge|hubCardStat|LabsGlyph|VaccinesGlyph|AccumGlyph/, 'the old row cards and glyphs are gone');
  // Rebuild = replace: the hero cards' helpers left lib/bodyHub with them.
  const hubLib = require('../lib/bodyHub');
  assert.equal(hubLib.labHubSummary, undefined);
  assert.equal(hubLib.nextDueVaccine, undefined);
});

// MB-4 amended 2026-10-15 by the founder (A-125 picture A, docs/design/a125-telas/A-resumo-curto.jpg):
// the card is icon, title, description and the chevron (Premium) or the Premium tag + lock (free).
// The line with the protocol dot, the compound name and "Est. level" + level is gone, and My Body
// no longer computes a level at all (rebuild = replace). The Curve and Journey's card are unchanged.
test('MB-4 (amended 2026-10-15): Dose accumulation is icon, title, description and chevron — no level line, no level computed; free shows Premium + lock', () => {
  const card = fnCode(BODY, 'renderDoseCard');
  assert.match(card, /<FeatureIcon name="curve_loose" size=\{22\} color=\{colors\.data\} \/>/);
  assert.match(card, /t\('body_card_dosing_title'\)/);
  assert.match(card, /t\('body_card_dosing_desc'\)/);
  assert.match(card, /\{premium \? \(\s*<Chevron color=\{colors\.tick\} \/>/);
  assert.match(card, /<View style=\{s\.otag\}><(?:Text|WholeWordText) style=\{s\.otagText\}>\{t\('paywall_premium'\)\}<\/(?:Text|WholeWordText)><\/View>\s*<FeatureIcon name="lock" size=\{18\} color=\{colors\.ink3\} \/>/);
  assert.doesNotMatch(card, /level|curve_current_level|displayColor|levelLabel/i, 'no level line on the card');
  // No level computation runs for My Body.
  const code = strip(BODY);
  assert.doesNotMatch(code, /\bdefaultCurveLevel\b|\bloadCurveView\b|\blevelLabel\b|\bsetLevel\b|\blevelName\b/, 'no level state or computation');
  assert.doesNotMatch(code, /\n\s+(levelRow|levelName|levelNum|level|dot|secInk): \{/, 'the level-line styles are gone');
  assert.doesNotMatch(fnCode(BODY, 'fetchReports'), /getActiveProtocols|curveView/);
  // Journey's card and the Curve keep their level (unchanged).
  assert.match(read('screens', 'JourneyScreen.js'), /defaultCurveLevel\(curveHistoryProtocols\(getHistoryProtocols\(user\.id\)\), Date\.now\(\), undefined, savedView, curveLevelData\(user\.id\)\)/);
  assert.match(read('screens', 'JourneyScreen.js'), /t\('curve_current_level'\)/);
  assert.match(read('screens', 'SerumCurveScreen.js'), /t\('curve_current_level'\)/);
});

test('MB-5: the prototype icons — lab frame with a drop, the syringe tilted −45°, the loose curve in data blue — from the monoline set', () => {
  const data = read('components', 'featureIconsData.js');
  for (const n of ['lab_frame', 'syringe_tilt']) {
    assert.match(data, new RegExp(`\\n  ${n}: \``), `${n} glyph`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'feature-icons', `${n}.svg`)), `${n}.svg in the set`);
  }
  assert.match(data.match(/syringe_tilt: `([\s\S]*?)`/)[1], /rotate\(-45 512 512\)/);
  // A-125: on Evolução's tile (22 pt, drawn by screens/components/DashTile).
  assert.match(fnCode(BODY, 'renderLabTile'), /icon="lab_frame"/);
  assert.match(fnCode(BODY, 'renderVaxTile'), /icon="syringe_tilt"/);
  assert.match(fnCode(BODY, 'renderDoseCard'), /<FeatureIcon name="curve_loose" size=\{22\} color=\{colors\.data\} \/>/);
  assert.match(VAX, /<FeatureIcon name="syringe_tilt" size=\{44\} color=\{colors\.ink3\} \/>/, 'the empty Vaccine journal');
  assert.match(VAX, /<FeatureIcon name="lab_frame" size=\{18\} color=\{colors\.ink\} \/>/, 'Scan / upload');
  for (const src of [BODY, VAX]) assert.doesNotMatch(strip(src), /\p{Extended_Pictographic}/u, 'no emoji');
});

test('MB-6: the free Dose accumulation preview is the shared bottom sheet (Example curve, Unlock with Premium → Paywall)', () => {
  // A-208: one preview sheet, keyed by the feature (serum here); Unlock → Paywall with the feature as source.
  assert.match(BODY, /<FeaturePreviewSheet\s+featureKey=\{previewKey\}/);
  assert.match(fnCode(BODY, 'openDoseAccumulation'), /setPreviewKey\('serum'\);/);
  assert.match(BODY, /navigation\.navigate\('Paywall', \{ source: `\$\{k\}_preview_sheet` \}\)/);
  assert.doesNotMatch(BODY, /AccumulationHero|paywall_hero_example|serum_preview_title/, 'the old full-height page is gone');
  assert.match(read('components', 'FeaturePreviews.js'), /\{ key: 'serum', icon: 'curve', titleKey: 'serum_preview_title', bodyKey: 'serum_preview_body', hero: true \}/);
});

// ── Parts 3–9: the Lab test journal and its popups ─────────────────────────────────────────

test('MB-7: one "Reading your lab report..." card with one indicator while a report is read', () => {
  const journal = fnCode(BODY, 'renderJournalBody');
  assert.equal((journal.match(/<ActivityIndicator/g) || []).length, 1);
  assert.match(journal, /\{uploading && \(\s*<View style=\{\[s\.card, s\.rowCard\]\}>\s*<ActivityIndicator/);
  assert.match(BODY, /<SegmentedBar\s+items=\{\[\{ key: 'date', label: t\('blood_view_by_date'\) \}, \{ key: 'marker', label: t\('blood_view_by_marker'\) \}\]\}/);
});

test('MB-9: Export shows only when there is something to export', () => {
  const { exportVisible } = require('../lib/bodyHub');
  assert.equal(exportVisible('labs', { tests: 0, vaccines: 0 }), false, 'empty: hidden');
  assert.equal(exportVisible('labs', { tests: 0, vaccines: 2 }), true, 'labs: vaccines can be exported');
  assert.equal(exportVisible('labs', { tests: 3, vaccines: 0 }), true);
  assert.equal(exportVisible('vaccines', { tests: 3, vaccines: 0 }), false, 'Vaccine journal: only with vaccines (prototype)');
  assert.equal(exportVisible('vaccines', { tests: 0, vaccines: 1 }), true);
  assert.match(BODY, /\{!detail && \(\(section === 'labs' && canExportLabs\) \|\| \(section === 'vaccines' && canExportVax\)\) && renderExportButton\(\)\}/);
  assert.match(fnCode(BODY, 'renderBookJournal'), /\{canExportLabs && renderExportButton\(\)\}/, 'A-125: the lab journal is the right page');
});

test('MB-10 / MB-11: the S-24 copy — the free budget is 3 a month, the Premium lines carry no number', () => {
  for (const l of LANGS) {
    const tr = translations[l];
    assert.match(tr.blood_empty_sub, /3/, `${l} blood_empty_sub names the 3 free scans`);
    assert.match(tr.blood_first_free, /3/, `${l} blood_first_free`);
    for (const k of ['blood_premium_markers', 'blood_upgrade_title', 'blood_upgrade_sub', 'blood_upgrade_feat_1']) {
      assert.doesNotMatch(tr[k].replace('{n}', ''), /\d/, `${l} ${k}: no number in a Premium line`);
      assert.doesNotMatch(tr[k], /unlimited|ilimitad|illimit|unbegrenzt/i, `${l} ${k}`);
    }
  }
  // A-208: the text-only upgrade sheet is replaced by the animated labs preview.
  assert.match(BODY, /onPress=\{\(\) => setPreviewKey\('labs'\)\}/);
});

test('MB-12: permission, source and result are DoseTrace sheets (one shared consent key)', () => {
  const choose = fnCode(BODY, 'chooseSource');
  assert.match(choose, /if \(!\(await hasAIConsent\(\)\)\)/);
  assert.match(choose, /icon: 'ai_spark'/);
  assert.match(choose, /link: \{ label: t\('ai_consent_privacy'\), onPress: \(\) => Linking\.openURL\(AI_PRIVACY_URL\)/);
  assert.match(choose, /\{ label: t\('cancel'\), kind: 'secondary' \},\s*\{ label: t\('ai_consent_agree'\), kind: 'primary', onPress: async \(\) => \{ await grantAIConsent\(\); openSourceChoice\(\); \} \}/);
  const src = fnCode(BODY, 'openSourceChoice');
  assert.match(src, /heading: t\('blood_upload_choose_title'\)/);
  assert.match(src, /title: t\('blood_upload_choose_sub'\)/);
  assert.match(BODY, /<DTActionSheet config=\{sourceChoice\} onClose=\{\(\) => setSourceChoice\(null\)\} \/>/);
  assert.match(fnCode(BODY, 'extractWithClaude'), /notice\(\{ icon: null, title: t\('blood_imported_title'\), body: lines\.join\('\\n\\n'\) \}\);/);
  // the bold first line of the action sheet (shared component, optional)
  assert.match(read('screens', 'components', 'ProtocolParts.js'), /\{shown\.heading \? \(/);
});

test('MB-13: every scan error is a DoseTrace sheet; the service error never says "enter values manually"; the limit is the server\'s', () => {
  const { scanErrorKind, scanErrorSheet } = require('../lib/bodyScan');
  assert.equal(scanErrorKind({ code: 'quota_exceeded', status: 429 }), 'quota');
  assert.equal(scanErrorKind({ status: 429 }), 'quota');
  assert.equal(scanErrorKind({ status: 401 }), 'signin');
  assert.equal(scanErrorKind({ status: 413 }), 'big');
  assert.equal(scanErrorKind({ code: 'provider_error', status: 500 }), 'service');
  assert.equal(scanErrorKind({ code: null, status: 503 }), 'service');
  assert.equal(scanErrorKind({ code: 'no_markers', status: 422 }), 'unread', 'a real unreadable file');
  assert.deepEqual(scanErrorSheet('service', t), {
    title: 'Scan service unavailable',
    body: 'The lab-reading service is temporarily unavailable. Your file is fine — please try again in a little while.',
  });
  assert.equal(scanErrorSheet('quota', t, { errBody: { limit: 20 } }).body, "You've used your 20 scans for this month (labs, vaccine cards, and vials combined). You can still enter everything by hand.");
  assert.equal(scanErrorSheet('unread', t).title, 'Extraction failed');
  assert.equal(scanErrorSheet('unread', t, { what: 'vaccine' }).title, "Couldn't read that");
  for (const l of LANGS) {
    assert.doesNotMatch(translations[l].blood_error_service_sub, /manual|manualmente|manuellement|von Hand|à la main|a mano/i, `${l}: no "enter values manually"`);
  }
  const notice = fnCode(BODY, 'notice');
  assert.match(notice, /buttons: \[\{ label: t\('ok'\), kind: 'primary' \}\]/);
});

test('MB-25: no native alert is left in My Body — DoseTrace sheets only', () => {
  for (const [name, src] of [['BodyScreen', BODY], ['VaccinesSection', VAX]]) {
    const code = strip(src);
    assert.doesNotMatch(code, /\bAlert\b/, `${name}: no Alert`);
    assert.doesNotMatch(code, /requestAIConsent/, `${name}: the consent is asked in a DoseTrace sheet`);
  }
});

// ── Parts 10–15: test, marker, edit value, export ─────────────────────────────────────────

test('MB-15: deleting a blood test asks first in a DoseTrace sheet, and only Delete removes that upload', () => {
  const code = fnCode(BODY, 'deleteReport');
  assert.match(code, /setSheet\(\{\s*title: t\('blood_report_delete'\),/);
  assert.match(code, /\{ label: t\('cancel'\), kind: 'secondary' \},/);
  assert.match(code, /label: t\('blood_report_delete_confirm'\),\s*kind: 'danger',/);
  assert.ok(code.indexOf('deleteBiomarkerReport(') > code.indexOf("kind: 'danger'"), 'the delete runs only from the Delete button');
});

test('MB-16: the marker card reads "Latest · {date}" over a light 56-pt number with the unit attached', () => {
  const code = fnCode(BODY, 'renderMarkerDetail');
  assert.match(code, /t\('blood_latest_on'\)\.replace\('\{date\}', formatDate\(markerDetail\.latest\.date\)\)/);
  // A-203 (founder 2026-10-31): the big number keeps s.display; a latest reading in words uses the
  // same light face at a phrase size (s.displayWords), so the style is chosen by the reading.
  assert.match(code, /<(?:Text|WholeWordText) style=\{latestWords \? s\.displayWords : s\.display\}>/);
  assert.match(code, /<(?:Text|WholeWordText) style=\{s\.unitAfter\}>\{markerDetail\.unit\}<\/(?:Text|WholeWordText)>/);
  const d = styleOf(BODY, 'display');
  assert.match(d, /fontSize: 56/);
  assert.match(d, /fontWeight: '300'/);
  assert.match(styleOf(BODY, 'unitAfter'), /fontFamily: MONO\['400'\], fontSize: 13, color: c\.ink3, marginLeft: 3/);
  assert.equal(t('blood_latest_on').replace('{date}', 'August 20, 2026'), 'Latest · August 20, 2026');
});

test('MB-17: Edit value is a bottom sheet; Test date opens its own wheel sheet that never reaches a future day', () => {
  assert.match(BODY, /<BottomSheet visible=\{!!mEdit\} onClose=\{closeMarkerEdit\}>\s*<SheetBar title=\{mAdding \? t\('blood_add_value_title'\) : t\('blood_edit_title'\)\} cancelLabel=\{t\('cancel'\)\} onCancel=\{closeMarkerEdit\} actionLabel=\{t\('save'\)\} onAction=\{saveMarkerEdit\} \/>/);
  assert.match(BODY, /<DTPickerSheet visible=\{!!mEdit && mDateWheel\} title=\{t\('blood_edit_date'\)\} doneLabel=\{t\('done'\)\}/);
  assert.match(BODY, /wheelAfter\(mDate \|\| today, new Date\(\), col, i, \{ \.\.\.TEST_DATE_RANGE, max: today \}\)/);
  assert.doesNotMatch(BODY, /DateTimePicker/, 'no inline iOS spinner');
  const save = fnCode(BODY, 'saveMarkerEdit');
  // A-203 (NN-4): the field is read by lib/labValue parseLabInput (parseMeasure in the app language,
  // plus a leading sign or words); the empty check and its notice are unchanged.
  assert.match(save, /const parsed = parseLabInput\(mValue, language\);/);
  assert.match(save, /setValueSheet\(errorSheet\(t, 'save', t\('blood_edit_invalid'\)\)\)/); // DV-233
  const { wheelAfter, wheelColumns } = require('../lib/bodyDates');
  const now = new Date(2026, 9, 3, 12);
  assert.equal(wheelAfter('2026-10-01', now, 1, 29, { back: 30, ahead: 0, max: '2026-10-03' }), '2026-10-03', 'Oct 30 → today');
  assert.equal(wheelAfter('2026-03-31', now, 0, 1, { back: 30, ahead: 0 }), '2026-02-28', 'Mar 31 → Feb 28');
  const years = wheelColumns('2026-08-20', now, Array(12).fill('m'), { back: 30, ahead: 0 })[2].values;
  assert.equal(years[0], '1996');
  assert.equal(years[years.length - 1], '2026', 'no future year on a lab test');
  const due = wheelColumns('2026-10-03', now, Array(12).fill('m'), { back: 10, ahead: 15 })[2].values;
  assert.equal(due[due.length - 1], '2041', 'a ten-year booster can be set');
});

// A-208: PDF on the free plan opens the animated PDF preview (was a Cancel / Go Premium question).
test('MB-19: the export sheet hugs its content, rows say only "N readings", and PDF on the free plan shows its preview', () => {
  assert.match(BODY, /<BottomSheet\s+visible=\{exportModalOpen\}/);
  assert.doesNotMatch(BODY, /m\.unit \? ` · \$\{m\.unit\}`/, 'no " · unit" on the export rows');
  const exp = fnCode(BODY, 'doExport');
  assert.match(exp, /setTimeout\(\(\) => setPreviewKey\('pdf'\), 300\);/);
  assert.match(BODY, /<DTSheet config=\{exportModalOpen \? exportSheet : null\} onClose=\{\(\) => setExportSheet\(null\)\} \/>/);
  // AR-20 (2026-11-24): doExport asks for the full name first; the file is made in runExport.
  assert.match(fnCode(BODY, 'runExport'), /notice\(\{ title: errorTitle\(t, 'file'\), body: t\('export_error'\) \}, true\)/); // DV-233
});

// ── Parts 16–20: the Vaccine journal ──────────────────────────────────────────────────────

test('MB-20 / MB-23: one "Reading your record…" card while a record is read; the button shows no spinner', () => {
  assert.equal((VAX.match(/<ActivityIndicator/g) || []).length, 1);
  assert.match(VAX, /\{uploading && \(\s*<View style=\{\[s\.card, s\.rowCard\]\}>\s*<ActivityIndicator size="small" color=\{colors\.ink\} \/>\s*<(?:Text|WholeWordText) style=\{\[s\.body, s\.grow\]\}>\{t\('vax_scanning'\)\}<\/(?:Text|WholeWordText)>/);
  const choice = fnCode(VAX, 'openScanChoice');
  assert.match(choice, /heading: t\('vax_scan_choose_title'\)/);
  assert.match(choice, /\{ label: t\('blood_source_pdf'\), onPress: \(\) => pickPdfAndExtract\(\) \}/);
  const scan = fnCode(VAX, 'handleScanPress');
  assert.match(scan, /if \(!\(await hasAIConsent\(\)\)\)/);
  assert.match(scan, /await grantAIConsent\(\); openScanChoice\(\);/);
  assert.match(fnCode(VAX, 'extractVaccines'), /notice\(\{ icon: null, title: t\('vax_imported_title'\), body: lines\.join\('\\n\\n'\) \}\);/);
});

test('MB-21: Save without a name shows the toast "Enter the vaccine name first." and saves nothing', async () => {
  const { vaccineNameMissing } = require('../lib/bodyHub');
  assert.equal(vaccineNameMissing(''), true);
  assert.equal(vaccineNameMissing('   '), true);
  assert.equal(vaccineNameMissing('Influenza'), false);
  const calls = [];
  const save = new Function(
    'vaccineNameMissing', 'name', 'showToast', 't', 'getCachedUser', 'insertVaccine', 'updateVaccine', 'requestSync', 'closeForm', 'fetchList',
    'doseNumber', 'dateGiven', 'nextDue', 'notes', 'manufacturer', 'batchLot', 'provider', 'location', 'editingId',
    `${fnCode(VAX, 'save')}\nreturn save;`,
  )(
    vaccineNameMissing, '  ', (x) => calls.push(['toast', x]), t, async () => ({ id: 'u' }), () => calls.push(['insert']), () => calls.push(['update']),
    () => calls.push(['sync']), () => calls.push(['close']), () => calls.push(['fetch']),
    '', '2026-10-02', '', '', '', '', '', '', null,
  );
  await save();
  assert.deepEqual(calls, [['toast', 'Enter the vaccine name first.']], 'only the toast — nothing saved, the sheet stays open');
  assert.match(VAX, /<BottomSheet visible=\{modalOpen\} onClose=\{closeForm\} overlay=\{<SheetToast text=\{toast\} \/>\}>/);
  assert.match(VAX, /<DTPickerSheet visible=\{pickerFor === 'given'\} title=\{t\('vax_date_given'\)\}/);
  assert.match(VAX, /wheelAfter\(dateGiven \|\| today, new Date\(\), col, i, \{ \.\.\.GIVEN_RANGE, max: today \}\)/);
  assert.match(VAX, /<DTPickerSheet visible=\{pickerFor === 'due'\} title=\{t\('vax_next_due_opt'\)\}/);
  assert.doesNotMatch(VAX, /DateTimePicker/, 'no inline iOS spinner');
  assert.match(SHEETS, /toast: \{[^}]*backgroundColor: c\.toast/);
});

test('MB-24 (founder decision A, 2026-10-03): a free vaccine-card scan uses the shared monthly budget — no "A Premium feature" sheet', () => {
  // Part 20's Premium sheet was approved on 2026-10-03 and replaced the same day by decision A:
  // free users get 3 scans a month for labs, vaccine cards and vials combined (freeScans.test.js).
  assert.doesNotMatch(VAX, /premiumSheet|vax_scan_premium_title|hasPremium/);
  assert.match(fnCode(VAX, 'handleScanPress'), /if \(!\(await hasAIConsent\(\)\)\)/);
});

// ── Rebuild = replace, data, strings, colours ─────────────────────────────────────────────

test('MB-26: the retired review sheets, inline spinners and old preview page are deleted', () => {
  for (const [name, src] of [['BodyScreen', BODY], ['VaccinesSection', VAX]]) {
    const code = strip(src);
    assert.doesNotMatch(code, /blood_review_title|vax_review_title|showConfirmModal|reviewOpen|saveExtracted|saveMarkers\b|extractedMarkers/, `${name}: review sheets gone`);
    assert.doesNotMatch(code, /<Modal\b/, `${name}: every sheet is a DoseTrace / bottom sheet`);
    assert.doesNotMatch(code, /presentationStyle="pageSheet"/, `${name}: no full-height page sheet`);
  }
});

test('MB-28: every delete in My Body is the synced tombstone; nothing stored is dropped or migrated', () => {
  const db = read('lib', 'database.js');
  for (const fn of ['deleteBiomarker', 'deleteBiomarkerReport', 'deleteVaccine']) {
    const i = db.indexOf(`export function ${fn}(`);
    assert.ok(i > 0, fn);
    assert.match(db.slice(i, i + 600), /SET sync_status = 'deleted'/, `${fn} writes a tombstone`);
  }
  assert.doesNotMatch(strip(BODY + VAX), /DELETE FROM|hardDelete|clearLocalDatabase|AsyncStorage\.removeItem/);
  // the stored shapes are still read: DV-006 (founder 2026-10-20, 1.3.2) moves favourites and labels
  // to the synced table lab_prefs through lib/labPrefs; the user_metadata values are read as the
  // fallback and the source of a merge-only copy, never dropped (__tests__/dv006LabPrefsTable).
  assert.match(BODY, /await loadLabPrefs\(\)/);
  const store = read('lib', 'labPrefsStore.js');
  assert.match(store, /m\.favorite_markers/);
  assert.match(store, /m\.report_tags/);
});

test('MB-29: the new strings exist in all 6 languages with their placeholders', () => {
  const keys = {
    body_tile_lab_latest: ['{date}'], body_tile_vax_latest: [], blood_latest_on: ['{date}'],
    blood_value_delete_title: [], blood_value_delete_body: ['{marker}', '{date}'],
    vax_delete_title: [], vax_delete_body: ['{name}'], vax_name_first: [], blood_error_service_sub: [],
  };
  for (const [k, ph] of Object.entries(keys)) {
    for (const l of LANGS) {
      const v = translations[l][k];
      assert.ok(typeof v === 'string' && v.length > 0, `${l}.${k}`);
      for (const p of ph) assert.ok(v.includes(p), `${l}.${k} keeps ${p}`);
    }
  }
  for (const l of LANGS.slice(1)) assert.notEqual(translations[l].vax_name_first, EN.vax_name_first, `${l} is translated`);
});

test('MB-30: theme tokens only in the changed My Body files', () => {
  for (const [name, src] of [['BodyScreen', BODY], ['VaccinesSection', VAX], ['BodySheets', SHEETS], ['bodyHub', read('lib', 'bodyHub.js')]]) {
    assert.doesNotMatch(strip(src), /#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba?\(/, `${name}: theme tokens only`);
  }
});
