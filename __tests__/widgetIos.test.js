'use strict';
// Widget package B (iPhone, docs/specs/widget-plano.md section 1 and 7; WG-29, WG-30, WG-31, WG-38): the WidgetKit
// extension's repeatable setup, its colours (one source with lib/theme.js), its generated strings, the EAS Update
// fingerprint and the native bridge's contract.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('app.json: apple-targets plugin, team id and the App Group on the app (WG-38)', () => {
  const a = require('../app.json').expo;
  assert.ok(a.plugins.includes('@bacons/apple-targets'));
  assert.match(a.ios.appleTeamId, /^[A-Z0-9]{10}$/);
  assert.deepEqual(a.ios.entitlements['com.apple.security.application-groups'], ['group.io.outcom.dosetrace']);
  assert.equal(a.ios.bundleIdentifier, 'io.outcom.dosetrace');
  assert.equal(a.ios.deploymentTarget, undefined);
});

test('the apple-targets version is pinned exactly', () => {
  const v = require('../package.json').dependencies['@bacons/apple-targets'];
  assert.match(v, /^\d+\.\d+\.\d+$/);
});

test('the extension config: one widget target on the same App Group, iOS 16.4', () => {
  const cfg = require('../targets/widget/expo-target.config.js')({ ios: { entitlements: require('../app.json').expo.ios.entitlements } });
  assert.equal(cfg.type, 'widget');
  assert.equal(cfg.deploymentTarget, '16.4');
  assert.deepEqual(cfg.entitlements['com.apple.security.application-groups'], ['group.io.outcom.dosetrace']);
  assert.equal(cfg.bundleIdentifier, '.widget');
});

test('the EAS Update fingerprint watches targets/ (a Swift change must change the runtime)', () => {
  const f = require('../fingerprint.config.js');
  assert.ok(f.extraSources.some((s) => s.type === 'dir' && s.filePath === 'targets'));
});

function hexes(block) {
  const out = {};
  for (const m of block.matchAll(/\b(raised|well|line|ink|ink2|ink3|onInk|data|ok|attention):\s*'(#[0-9A-Fa-f]{6})'/g)) if (!out[m[1]]) out[m[1]] = m[2].toUpperCase();
  return out;
}

test('Palette.swift has the same colours as lib/theme.js, light and dark (WG-29)', () => {
  const theme = read('lib/theme.js');
  const light = hexes(theme.slice(theme.indexOf('export const LIGHT'), theme.indexOf('export const DARK')));
  const dark = hexes(theme.slice(theme.indexOf('export const DARK'), theme.indexOf('export const DARK') + 6000));
  const swift = read('targets/widget/Palette.swift');
  const parse = (name) => {
    const block = swift.slice(swift.indexOf(`static let ${name} = Palette(`), swift.indexOf('))', swift.indexOf(`static let ${name} = Palette(`)) + 2);
    const o = {};
    for (const m of block.matchAll(/(\w+): rgb\(0x([0-9A-Fa-f]{6})(?:, ([0-9.]+))?\)/g)) o[m[1]] = '#' + m[2].toUpperCase();
    return o;
  };
  for (const [name, tokens] of [['light', light], ['dark', dark]]) {
    const sw = parse(name);
    for (const k of ['raised', 'well', 'line', 'ink', 'ink2', 'ink3', 'onInk', 'data', 'ok', 'attention']) assert.equal(sw[k], tokens[k], `${name}.${k}`);
  }
});

test('NeutralStrings.swift is generated from translations.js and up to date (WG-30)', () => {
  const { render, target } = require('../scripts/widget-ios-strings.cjs');
  assert.equal(fs.readFileSync(target, 'utf8'), render());
  const { translations } = require('./helpers/translations').load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(translations[l].widget_neutral_body && translations[l].widget_gallery_desc, l);
  }
});

test('no emoji and no user-facing string literal in the Swift views (WG-31; texts come from the snapshot)', () => {
  for (const f of ['Views.swift', 'Snapshot.swift', 'DoseTraceWidget.swift', 'Icons.swift', 'Palette.swift']) {
    const src = read(`targets/widget/${f}`);
    assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, f);
  }
  // Text(...) only ever shows snapshot fields, never a quoted literal of ours (the string interpolation of values is fine).
  const views = read('targets/widget/Views.swift');
  const literals = [...views.matchAll(/Text\("([^"\\]*)"\)/g)].map((m) => m[1]);
  assert.deepEqual(literals.filter((s) => /[A-Za-z]{3,}/.test(s.replace(/\\\([^)]*\)/g, ''))), []);
});

test('the native module (iPhone): writeSnapshot, clear, the App Group file, the reload', () => {
  const swift = read('modules/dt-widget/ios/DtWidgetModule.swift');
  assert.match(swift, /Name\("DtWidget"\)/);
  assert.match(swift, /Function\("writeSnapshot"\)/);
  assert.match(swift, /Function\("clear"\)/);
  assert.match(swift, /group\.io\.outcom\.dosetrace/);
  assert.match(swift, /reloadAllTimelines/);
  assert.match(swift, /completeFileProtectionUntilFirstUserAuthentication/);
  assert.match(fs.readFileSync(path.join(root, 'targets/widget/Snapshot.swift'), 'utf8'), /group\.io\.outcom\.dosetrace/);
  assert.deepEqual(require('../modules/dt-widget/expo-module.config.json').apple.modules, ['DtWidgetModule']);
});

test('the extension reads exactly the fields of the frozen contract (nothing outside lib/widgetSchema.js ALLOW)', () => {
  const { ALLOW } = require('../lib/widgetSchema');
  const swift = read('targets/widget/Snapshot.swift');
  const view = swift.slice(swift.indexOf('struct SnapView'), swift.indexOf('// What one timeline entry'));
  const fields = [...view.matchAll(/^\s+var (\w+):/gm)].map((m) => m[1]);
  for (const f of fields) assert.ok(f in ALLOW.view, `SnapView.${f} is not in the contract`);
  for (const f of ['kind', 'state', 'icon', 'title', 'body', 'time', 'button', 'undo', 'rows', 'levels', 'buttons']) assert.ok(fields.includes(f), f);
});

// ---- drawing match (docs/design/widget-dosetrace.html), same fixes as Android (7a2c3700, 24d86318, bcc270b0) -----------

test('Doses de hoje rows: a skipped row has a muted ring and a dimmed row with a regular status; a pending status is bold; row height is fixed', () => {
  const views = read('targets/widget/Views.swift');
  const todayRow = views.slice(views.indexOf('func row(_ r: SnapRow)'), views.indexOf('// MARK: vial'));
  assert.match(todayRow, /skipped\s*=\s*r\.status == "skipped"/);
  assert.match(todayRow, /pending\s*=\s*!done && !skipped/);
  assert.match(todayRow, /pal\.ink3/, 'the skipped mark is muted');
  assert.match(todayRow, /dim\s*=\s*!pending/);
  assert.match(todayRow, /weight:\s*pending \? \.semibold : \.regular/, 'only a pending status is bold');
  assert.match(views, /row\(r\)\.frame\(height: 31\)/);
});

test('discreet Doses de hoje rows read the word Dose (rowLabel) plus the units, as drawn (WG-5)', () => {
  const views = read('targets/widget/Views.swift');
  const swift = read('targets/widget/Snapshot.swift');
  assert.match(swift, /var rowLabel: String\?/);
  assert.match(views, /r\.name \?\? rowLabel \?\? r\.detail/);
  assert.match(views, /\(r\.name != nil \|\| rowLabel != nil\)/);
});

test('Nivel estimado keeps its footnote on one line: the short text of the drawing on the small size and with many rows', () => {
  const swift = read('targets/widget/Snapshot.swift');
  assert.match(swift, /var footnoteShort: String\?/);
  const views = read('targets/widget/Views.swift');
  const level = views.slice(views.indexOf('struct LevelView'), views.indexOf('// MARK: shortcuts'));
  assert.match(level, /footnoteShort/);
  assert.doesNotMatch(level, /footnote[^\n]*lineLimit\(2\)/);
});

test('the lock screen caption comes from the snapshot (lock.title), never cut at a separator', () => {
  const swift = read('targets/widget/Snapshot.swift');
  assert.match(swift, /struct SnapLock: Decodable \{[^}]*var title: String\?/);
  const views = read('targets/widget/Views.swift');
  const lock = views.slice(views.indexOf('struct LockRectangular'));
  assert.match(lock, /l\.title/);
  assert.doesNotMatch(lock, /replacingOccurrences/);
});

test('review fix 1: both lock screen families adopt containerBackground on iOS 17+ (16.4 path unchanged)', () => {
  const views = read('targets/widget/Views.swift');
  const inline = views.slice(views.indexOf('struct LockInline'), views.indexOf('struct LockRectangular'));
  const rect = views.slice(views.indexOf('struct LockRectangular'));
  assert.match(inline, /#available\(iOS 17\.0, \*\)/);
  assert.match(inline, /\.containerBackground\(\.clear, for: \.widget\)/);
  assert.match(rect, /#available\(iOS 17\.0, \*\)/);
  assert.match(rect, /\.containerBackground\(for: \.widget\)\s*\{\s*AccessoryWidgetBackground\(\)\s*\}/);
  // the home families already adopt it through widgetBackground
  assert.match(views, /self\.containerBackground\(color, for: \.widget\)/);
});

test('review fix 2: the Swift entry cap equals MAX_ENTRIES of lib/widgetData.js', () => {
  const js = Number(/const MAX_ENTRIES = (\d+);/.exec(read('lib/widgetData.js'))[1]);
  const m = /static let maxEntries = (\d+)/.exec(read('targets/widget/Snapshot.swift'));
  assert.ok(m, 'Snapshot.swift declares maxEntries');
  assert.equal(Number(m[1]), js);
  assert.match(read('targets/widget/Snapshot.swift'), /current \+ maxEntries/);
  assert.doesNotMatch(read('targets/widget/Snapshot.swift'), /current \+ 60/);
});

test('review fix 3 (R12): the zone is checked again when the view renders, not only when the timeline is built', () => {
  const snap = read('targets/widget/Snapshot.swift');
  const views = read('targets/widget/Views.swift');
  assert.match(snap, /var tz: String\? = nil\s*\/\/ zone of the snapshot/);
  assert.match(snap, /static func effective\(_ c: WidgetContent/);
  assert.match(snap, /TimeZone\.current\.identifier/);
  assert.match(views, /SnapshotStore\.effective\(entry\.content\)/);
  assert.doesNotMatch(views, /entry\.content\.entry\?/);
});

// Found on the iPhone simulator (2026-12-15): the Nivel estimado widget never drew the snapshot's caption, and a
// discreet Doses de hoje row with long units ("40 unidades") cut the word "Dose" down to "D".
test('WG-18 the level widget draws the snapshot caption (no corpo, segundo o modelo) in small and in medium', () => {
  const v = read('targets/widget/Views.swift');
  const level = v.slice(v.indexOf('struct LevelView'), v.indexOf('// MARK: shortcuts'));
  const small = level.slice(level.indexOf('var small'), level.indexOf('var medium'));
  const medium = level.slice(level.indexOf('var medium'));
  assert.match(small, /view\.caption/, 'small shows the caption');
  assert.match(medium, /view\.caption/, 'medium shows the caption');
});

test('WG-36 a discreet Doses de hoje row keeps the word Dose whole next to long units', () => {
  const v = read('targets/widget/Views.swift');
  const row = v.slice(v.indexOf('func row(_ r: SnapRow)'), v.indexOf('// MARK: vial'));
  assert.match(row, /r\.name == nil[^\n]*fixedSize|fixedSize[^\n]*r\.name == nil|\.layoutPriority\(1\)/, 'the unnamed label cannot be squeezed');
});

// Senior review 2026-12-15 (Swift): small phones and 12 h time with long units.
test('Nivel estimado: the compound name scales down to one line in the small and the medium single level (small phones)', () => {
  const v = read('targets/widget/Views.swift');
  const level = v.slice(v.indexOf('struct LevelView'), v.indexOf('// MARK: shortcuts'));
  const small = level.slice(level.indexOf('var small'), level.indexOf('var medium'));
  const medium = level.slice(level.indexOf('var medium'));
  const nameLine = (s) => s.split('\n').find((l) => /if let n = l\.name/.test(l) && /size: 11/.test(l));
  for (const s of [small, medium]) {
    const l = nameLine(s);
    assert.ok(l, 'name line found');
    assert.match(l, /\.lineLimit\(1\)\.minimumScaleFactor\(0\.8\)/);
  }
});

test('Doses de hoje: the time keeps one line in 12 h (lineLimit(1) + fixedSize)', () => {
  const v = read('targets/widget/Views.swift');
  const row = v.slice(v.indexOf('func row(_ r: SnapRow)'), v.indexOf('// MARK: vial'));
  const t = row.split('\n').find((l) => /Text\(r\.time/.test(l));
  assert.match(t, /\.lineLimit\(1\)\.fixedSize\(\)/);
});

test('Doses de hoje: only the short unnamed label ("Dose") is fixed; a row whose first text is the detail can shrink', () => {
  const v = read('targets/widget/Views.swift');
  const row = v.slice(v.indexOf('func row(_ r: SnapRow)'), v.indexOf('// MARK: vial'));
  assert.match(row, /fixedSize\(horizontal: r\.name == nil && rowLabel != nil, vertical: false\)\.layoutPriority\(r\.name == nil && rowLabel != nil \? 1 : 0\)/);
});

// iPhone SE (3rd gen) render, 12 h German: the small Doses de hoje clipped "8:00 PM" to "8:00..." and the title to "Heuti...".
test('small Doses de hoje: the big next time scales down instead of clipping in 12 h, and the title may shrink to 0.7', () => {
  const v = read('targets/widget/Views.swift');
  const today = v.slice(v.indexOf('struct TodayView'), v.indexOf('func row(_ r: SnapRow)'));
  const small = today.slice(today.indexOf('var small'), today.indexOf('var medium'));
  const t = small.split('\n').find((l) => /Text\(t\)/.test(l));
  assert.match(t, /\.lineLimit\(1\)\.minimumScaleFactor\(0\.6\)/);
  const label = v.slice(v.indexOf('struct LabelRow'), v.indexOf('struct MonoText'));
  assert.match(label, /\.lineLimit\(lines\)\.minimumScaleFactor\(0\.7\)/);
});

// iPhone SE (3rd gen), German: "Heutige Dosen" showed "Heuti..." because the count "2 von 4" won the width.
test('widget headers: the title keeps its width first, the trailing count or chip shrinks first (Doses de hoje small and medium, Nivel estimado medium)', () => {
  const v = read('targets/widget/Views.swift');
  const today = v.slice(v.indexOf('struct TodayView'), v.indexOf('func row(_ r: SnapRow)'));
  for (const part of [today.slice(today.indexOf('var small'), today.indexOf('var medium')), today.slice(today.indexOf('var medium'))]) {
    const head = part.slice(0, part.indexOf('VStack(spacing: 0)') > 0 ? part.length : part.length).split('\n');
    const label = head.find((l) => /LabelRow\(icon: view\.icon \?\? "list"/.test(l));
    const count = head.find((l) => /MonoText\(text: view\.count/.test(l));
    assert.match(label, /\.layoutPriority\(1\)/);
    // The small header drops the count when it does not fit (own test below); the medium one shrinks it.
    if (part.includes('var medium') || part.includes('VStack(spacing: 0)')) assert.match(count, /\.lineLimit\(1\)\.minimumScaleFactor\(0\.6\)/);
  }
  const level = v.slice(v.indexOf('var medium', v.indexOf('var chip')));
  const lab = level.split('\n').find((l) => /LabelRow\(icon: view\.icon \?\? "curve"/.test(l));
  assert.match(lab, /\.layoutPriority\(1\)/);
  const chip = v.slice(v.indexOf('var chip'), v.indexOf('// WG-19'));
  assert.match(chip, /\.lineLimit\(1\)\.minimumScaleFactor\(0\.6\)/);
});

// iPhone SE (3rd gen) render in the six languages: the small Doses de hoje showed the count as a clipped sliver ("2...")
// beside the title; the small Nivel estimado title clipped ("Nivel estimado ago..."), as did its English caption; the small
// Proxima dose clipped the volume line ("0,4 mL · 40 un...").
test('small Doses de hoje: the count sits right of the dots (14, 12, 10 pt on one line, then under them at 14), never hidden or clipped (decision 20a7d211, option A)', () => {
  const v = read('targets/widget/Views.swift');
  const today = v.slice(v.indexOf('struct TodayView'), v.indexOf('func row(_ r: SnapRow)'));
  const small = today.slice(today.indexOf('var small'), today.indexOf('var medium'));
  // The header is the title alone, with priority.
  const head = small.slice(0, small.indexOf('ViewThatFits'));
  assert.match(head, /LabelRow\(icon: view\.icon \?\? "list", text: view\.title \?\? "", pal: pal\)\.layoutPriority\(1\)/);
  assert.doesNotMatch(head, /view\.count/);
  // The dots row: ViewThatFits with the 14, 12, 10 variants on one line, then the column variant.
  const fits = small.slice(small.indexOf('ViewThatFits'));
  assert.match(fits, /ViewThatFits\(in: \.horizontal\)/);
  const hs = fits.match(/HStack[^\n]*\{[^]*?dots\((\d+)\)/g) || [];
  const sizes = [...fits.matchAll(/dots\((\d+)\)/g)].map((m) => Number(m[1]));
  assert.deepStrictEqual(sizes, [14, 12, 10, 14]);
  assert.ok(hs.length >= 3);
  assert.match(fits, /VStack\(alignment: \.leading, spacing: \d+\) \{\s*dots\(14\)/);
  // The count is in every variant, in mono ink2, one line, never scaled away or truncated.
  assert.strictEqual((fits.match(/countText/g) || []).length >= 4, true);
  const count = today.split('\n').find((l) => /var countText/.test(l));
  assert.match(count, /pal\.ink2/);
  assert.match(count, /\.lineLimit\(1\)\.fixedSize\(\)/);
  assert.doesNotMatch(count, /minimumScaleFactor/);
});

test('small Nivel estimado: the title may take a second line, the curve gives the height back', () => {
  const v = read('targets/widget/Views.swift');
  const level = v.slice(v.indexOf('struct LevelView'));
  const small = level.slice(level.indexOf('var small'), level.indexOf('var medium'));
  assert.match(small.split('\n').find((l) => /LabelRow\(icon: view\.icon \?\? "curve"/.test(l)), /lines: 2/);
  assert.match(small.split('\n').find((l) => /\.frame\(.*maxHeight: 34/.test(l)) || '', /minHeight: \d+, maxHeight: 34/);
  const label = v.slice(v.indexOf('struct LabelRow'), v.indexOf('struct MonoText'));
  assert.match(label, /var lines: Int = 1/);
  assert.match(label, /\.lineLimit\(lines\)\.minimumScaleFactor\(0\.7\)/);
});

test('Proxima dose: the volume line scales down on one line instead of clipping (small and medium)', () => {
  const v = read('targets/widget/Views.swift');
  const next = v.slice(v.indexOf('struct NextView'), v.indexOf('var done: some View'));
  const lines = next.split('\n').filter((l) => /MonoText\(text: (view\.(volume|detail)|vol)\b/.test(l));
  assert.ok(lines.length >= 3);
  for (const l of lines) assert.match(l, /\.lineLimit\(1\)\.minimumScaleFactor\(0\.7\)/);
});

test('the small Nivel estimado caption fits the iPhone SE in every language: en is no longer than pt (26 characters)', () => {
  const { translations } = require('./helpers/translations').load();
  assert.ok(translations.en.widget_level_caption.length <= translations.pt.widget_level_caption.length);
  assert.ok(translations.en.widget_level_caption.length <= 26);
});

// WG-21 (docs/specs/widget.md, signed): Atalhos small has the same two buttons as the medium. iOS 17+ lets a small widget hold
// several Link targets, so the small shows each button as its own Link (food log / glucose sheet, the same dosetrace://widget
// URLs the Concluir pill uses); iOS 16.x keeps its single widgetURL tap (the food log) and one tile, nothing invented.
test('WG-21 Atalhos small: both buttons as Links on iOS 17+; no iOS 16 branch (the small size is not offered there, decision b4b0955b)', () => {
  const v = read('targets/widget/Views.swift');
  const sc = v.slice(v.indexOf('struct ShortcutsView'), v.indexOf('// MARK: lock screen'));
  assert.match(sc, /if #available\(iOS 17\.0, \*\)/);
  assert.doesNotMatch(sc, /family != \.systemSmall, let u = actionURL/, 'the small tile is a Link too');
  assert.match(sc, /ForEach\(Array\(buttons\.enumerated\(\)\)/);
  const small = sc.slice(sc.indexOf('if family == .systemSmall'));
  assert.match(small, /#available\(iOS 17\.0, \*\)/);
  assert.doesNotMatch(small, /buttons\.first|tile\(first\)/, 'the iOS 16 branch of the small size is dead code and is gone');
  assert.match(v, /case "shortcuts": s = u\("food"\)/, 'the body tap stays the food log (iOS 16 and the gaps between tiles)');
});

// Founder decision (panel b4b0955b, option C): on iOS 16.x the Atalhos widget is NOT offered in the small size. The widget is
// one kind chosen in Ajustes > Widget, so on iOS 16.x a small Atalhos shows the existing neutral state with the text
// "Atalhos no tamanho medio" (6 languages) and the tap opens the app; no shortcut button in the small. iOS 17+ unchanged.
test('Atalhos small on iOS 16.x: the neutral state with the medium-size text, the tap opens the app', () => {
  const v = read('targets/widget/Views.swift');
  assert.match(v, /shortcutsSmallUnsupported\(content, family: family\)/, 'the body decides by iOS version and family');
  assert.match(v, /NeutralView\(title: content\.neutralTitle, body: NeutralStrings\.forPreferredLanguages\(\)\.shortcutsMedium/);
  assert.match(v, /shortcutsSmallUnsupported/);
  assert.match(v, /static func tapURL\(_ c: WidgetContent, family: WidgetFamily/);
  const sc = v.slice(v.indexOf('struct ShortcutsView'), v.indexOf('// MARK: lock screen'));
  assert.match(sc, /#available\(iOS 17\.0, \*\)[\s\S]*ForEach/, 'iOS 17+: both buttons, unchanged (WG-21)');
});

test('widget_shortcuts_medium_only exists in all 6 languages and reaches NeutralStrings.swift', () => {
  const { load } = require('./helpers/translations');
  const { translations } = load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(translations[l].widget_shortcuts_medium_only && translations[l].widget_shortcuts_medium_note, l);
  }
  assert.equal(translations.pt.widget_shortcuts_medium_only, 'Atalhos no tamanho médio');
  assert.equal(translations.pt.widget_shortcuts_medium_note, 'Só no tamanho médio');
  const swift = read('targets/widget/NeutralStrings.swift');
  assert.match(swift, /shortcutsMedium/);
  assert.match(swift, /Atalhos no tamanho médio/);
});

test('Ajustes > Widget: Atalhos gets the note "Só no tamanho médio" only on iOS 16.x, with the existing description style', () => {
  const s = read('screens/WidgetSettingsScreen.js');
  assert.match(s, /Platform\.OS === 'ios' && parseInt\(String\(Platform\.Version\), 10\) < 17/);
  assert.match(s, /k\.id === 'shortcuts' && ios16[\s\S]{0,200}style=\{s\.ds\}>\{t\('widget_shortcuts_medium_note'\)/);
});

// Found 2026-12-17 (iPhone Duo, home screen): the small Nivel widget with the name on drew "Testosterona · total comb..." (the
// whole words do not fit); the approved picture (docs/design/widget-nivel-total.png) has "Testosterona · total". The snapshot
// carries nameShort for it (lib/widgetData); the small size reads it, the medium keeps the whole name.
test('the small level widget draws nameShort when the snapshot has it; the medium draws the whole name', () => {
  const snap = read('targets/widget/Snapshot.swift');
  const v = read('targets/widget/Views.swift');
  const levelStruct = snap.slice(snap.indexOf('struct SnapLevel'));
  assert.match(levelStruct.slice(0, 400), /var nameShort: String\?/);
  const level = v.slice(v.indexOf('struct LevelView'), v.indexOf('// MARK: shortcuts'));
  const small = level.slice(level.indexOf('var small'), level.indexOf('var medium'));
  const medium = level.slice(level.indexOf('var medium'));
  assert.match(small, /l\.nameShort \?\? l\.name/);
  assert.doesNotMatch(medium, /nameShort/);
});
