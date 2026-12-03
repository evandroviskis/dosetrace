'use strict';
// Found on the iPhone simulator 2026-12-03 at the largest text size (+qa, de and pt), after the search
// fix (largestTextWholeWords): words still broke inside themselves across the app — Settings group
// titles "Benachricht / igungen", "Preferência / s", rows "Lembrete / s de dose", the Verlauf card
// "KI-Essensprot / okoll", the week strip, the profile card, sheets — and the tab bar cut its labels
// ("Pr…", "Ev…", "Aju…"). A word never breaks inside itself (coordinator 2026-11-04): every text with
// words on these screens is a WholeWordText (it stops growing where its longest word fits its box,
// never under the default size), unless it already has its own ceiling (maxFontSizeMultiplier) or
// shrinks to fit on one line (adjustsFontSizeToFit with numberOfLines 1).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const parser = require('@babel/parser');

const ROOT = path.join(__dirname, '..');

// The screens of the sweep (tab roots, their cards and sheets), then the food log chat, meal times and
// onboarding (second pass, iPhone simulator 2026-12-03). Not here: the app search (its own fit, AS-22 d25cbab5)
// and the text machinery itself (DecoratedText, SearchCorner measures).
const FILES = [
  'screens/SettingsScreen.js', 'screens/TodayScreen.js', 'screens/JourneyScreen.js', 'screens/BodyScreen.js',
  'screens/ProtocolsScreen.js', 'screens/SerumCurveScreen.js',
  'components/CurveCards.js', 'components/AccumulationHero.js', 'components/ReferralCodeCard.js',
  'components/UpdateNotice.js', 'components/CollapsibleSection.js', 'components/CompoundPills.js',
  'screens/components/DashTile.js', 'screens/components/BodySheets.js', 'screens/components/TodayTracker.js',
  'screens/components/DoseEditSheet.js', 'screens/components/DoseFixSheet.js', 'screens/components/DoseObservation.js',
  'screens/components/UnrecordedSheet.js', 'screens/components/UnrecordedHost.js', 'screens/components/NewVialPrompt.js',
  'screens/components/ProtocolParts.js', 'screens/components/ProtocolAssistant.js', 'screens/components/BodyMapModal.js',
  'screens/components/CopperSheets.js', 'screens/components/VaccinePage.js', 'screens/components/VaccinesSection.js',
  'screens/components/LearnBlock.js', 'screens/components/FitExplainer.js', 'screens/components/ProgressChart.js',
  'screens/components/MarkerChart.js', 'screens/components/SyringePicker.js', 'screens/components/CalculatorSection.js',
  // The food log's cards on Verlauf / Today ("KI-Essensprot / okoll") and in the reality check.
  'screens/components/FoodLogHero.js', 'screens/components/PlanBars.js', 'screens/components/PlanActualCard.js',
  // The rest of the app reached from the tabs: dose history, help, team messages, referral, progress,
  // paywall and entry offer, the reminder conversation, explainers, previews, how-to, sign-in screens.
  'screens/LogScreen.js', 'screens/FAQScreen.js', 'screens/TeamMessagesScreen.js', 'screens/ReferralCodeScreen.js',
  'screens/ProgressScreen.js', 'screens/PaywallScreen.js', 'screens/EntryOfferScreen.js', 'components/ReminderConversation.js',
  'components/FeatureExplainers.js', 'components/FeaturePreviews.js', 'components/HowtoPlayer.js',
  'screens/AgeConfirmScreen.js', 'screens/AuthScreen.js', 'screens/ResetPasswordScreen.js',
  // Second pass (sim 2026-12-03): the food chat with its receipt, day panel and recent row, the entry editor,
  // the grace note, the demo, the meal-times sheet, onboarding and its tiles, the legal pages. Today's opening
// skeleton keeps Today's own header (the swap moves nothing).
  'screens/FoodChatScreen.js', 'screens/components/FoodEntryEditor.js', 'screens/components/FoodGraceNote.js',
  'screens/components/NutritionLogger.js', 'screens/components/MealTimesSheet.js', 'screens/ReminderCheckScreen.js',
  'screens/OnboardingFlowScreen.js', 'screens/components/OnboardingProtocolSteps.js', 'components/OnboardingIntro.js',
  'components/CheckMark.js', 'components/GoalTiles.js', 'components/PurposeTiles.js', 'components/SexAtBirthWhy.js',
  'components/AuthField.js', 'components/LegalModal.js',
];

// A piece returned into a parent text elsewhere (the parent is the WholeWordText).
const PIECES = new Set([
  'screens/components/LearnBlock.js <Text key={i} style={s.mark}>{p.text}</Text>', // inside the item body
  'screens/FAQScreen.js <Text key={i} style={s.mark}>{p.text}</Text>', // inside the answer
  'components/LegalModal.js <Text key={k} style={s.mark}>{p.text}</Text>', // inside the paragraph
]);

const TEXTLIKE = new Set(['Text', 'WholeWordText', 'DecoratedText', 'Animated.Text']);
const nameOf = (n) => (!n ? '' : n.type === 'JSXIdentifier' ? n.name : n.type === 'JSXMemberExpression' ? `${nameOf(n.object)}.${n.property.name}` : '?');

// Every <Text> (react-native) with words that is not inside another text and has no ceiling of its own.
function bareTexts(rel) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx', 'flow', 'classProperties'] });
  const out = [];
  const walk = (node, inText) => {
    if (!node || typeof node.type !== 'string') return;
    let inside = inText;
    if (node.type === 'JSXElement') {
      const name = nameOf(node.openingElement.name);
      if (name === 'Text' && !inText) {
        const attrs = node.openingElement.attributes;
        // Shrinking to fit keeps a word whole only on ONE line: on two lines iOS splits the word first
        // ("Erledi / gt" on the Today button, sim 2026-12-03).
        const lines = attrs.find((a) => a.type === 'JSXAttribute' && a.name.name === 'numberOfLines');
        const oneLine = lines && src.slice(lines.value.start, lines.value.end) === '{1}';
        const capped = attrs.some((a) => a.type === 'JSXAttribute' && (a.name.name === 'maxFontSizeMultiplier' || (a.name.name === 'adjustsFontSizeToFit' && oneLine)));
        const noScale = attrs.some((a) => a.type === 'JSXAttribute' && a.name.name === 'allowFontScaling');
        const wordy = node.children.some((k) => (k.type === 'JSXText' && /\p{L}{2,}/u.test(k.value)) || (k.type === 'JSXExpressionContainer' && k.expression.type !== 'JSXEmptyExpression') || k.type === 'JSXElement');
        const piece = PIECES.has(`${rel} ${src.slice(node.start, node.end)}`);
        // A tab title has its own fit (SearchCorner useTitleFit / titleCapStyle: under the corner, then capped).
        const styleAttr = attrs.find((a) => a.type === 'JSXAttribute' && a.name.name === 'style');
        const ownFit = styleAttr && /^\{(titleFit\.cap\(|titleCap\}|s\.headerTitle\})/.test(src.slice(styleAttr.value.start, styleAttr.value.end));
        if (!capped && !noScale && wordy && !piece && !ownFit) out.push(`${rel}:${node.loc.start.line}`);
      }
      if (TEXTLIKE.has(name)) inside = true;
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((c) => walk(c, inside));
      else if (v && typeof v.type === 'string') walk(v, inside);
    }
  };
  walk(ast.program, false);
  return out;
}

test('largest text sweep: on the tab screens, their cards and sheets every text with words keeps its words whole (WholeWordText)', () => {
  const bare = FILES.flatMap(bareTexts);
  assert.deepEqual(bare, [], `texts that can still break a word in the middle:\n${bare.join('\n')}`);
});

test('WholeWordText measures the words of a text made of pieces (a marked number inside a sentence)', () => {
  const { plainWords } = require('../lib/searchCorner');
  assert.equal(plainWords('Benachrichtigungen'), 'Benachrichtigungen');
  assert.equal(plainWords(['DoseTrace v', '1.3.2', '\n', 'Keine medizinische Beratung']), 'DoseTrace v1.3.2\nKeine medizinische Beratung');
  const piece = { props: { children: '3' } };
  assert.equal(plainWords([piece, ' ', 'Scans übrig']), '3 Scans übrig');
  assert.equal(plainWords([null, false, 'Dosiserinnerungen', undefined]), 'Dosiserinnerungen');
  assert.equal(plainWords(42), '42');
  const w = fs.readFileSync(path.join(ROOT, 'components/WholeWordText.js'), 'utf8');
  assert.match(w, /const text = joinUnits\(words != null \? String\(words\) : plainWords\(children\)\);/);
});

test('tab bar: the labels stop growing where every whole label fits its tab and the lens, at one size (no "Pr…", "Ev…", "Aju…")', () => {
  const { tabLabelCap } = require('../lib/searchCorner');
  // fits as drawn: no cap
  assert.equal(tabLabelCap({ tabWidth: 80, labelWidth: 60, labelHeight: 20, roomHeight: 31, fontScale: 2 }), null);
  // too wide: stops where the label fits the tab (2% air), measured uncapped at fontScale 3.12
  const c = tabLabelCap({ tabWidth: 80, labelWidth: 160, labelHeight: 30, roomHeight: 31, fontScale: 3.12 });
  assert.ok(Math.abs(c - 3.12 * 0.98 * 80 / 160) < 1e-9, String(c));
  // too tall for the lens (icon above it): the smaller cap wins
  const h = tabLabelCap({ tabWidth: 80, labelWidth: 70, labelHeight: 40, roomHeight: 31, fontScale: 3 });
  assert.ok(Math.abs(h - 3 * 0.98 * 31 / 40) < 1e-9, String(h));
  // never under the default size
  assert.equal(tabLabelCap({ tabWidth: 40, labelWidth: 400, labelHeight: 20, roomHeight: 31, fontScale: 3 }), 1);
  assert.equal(tabLabelCap({ tabWidth: 0, labelWidth: 100, labelHeight: 20, roomHeight: 31, fontScale: 3 }), null, 'not measured yet');
  const g = fs.readFileSync(path.join(ROOT, 'components/GlassTabBar.js'), 'utf8');
  assert.match(g, /import \{ LineMeasure \} from '\.\/SearchCorner';/);
  assert.match(g, /tabLabelCap\(\{ tabWidth: tabW - LABEL_PAD \* 2, labelWidth: lw\.w, labelHeight: lw\.h, roomHeight: lensH - ICON - GAP, fontScale \}\)/);
  assert.match(g, /const cap = caps\.length \? Math\.min\(\.\.\.caps\) : undefined;/, 'the five labels at one size');
  assert.match(g, /<Text numberOfLines=\{1\} maxFontSizeMultiplier=\{cap\}/);
  assert.match(g, /<LineMeasure text=\{options\.tabBarLabel\} style=\{\[s\.label, \{ fontWeight: '700' \}\]\}/);
});

test('Today week strip: the seven day names stop growing at one size where the widest fits its column with air ("SaSoMo" touching, "Mo" smaller, sim 2026-12-03)', () => {
  const tr = fs.readFileSync(path.join(ROOT, 'screens/components/TodayTracker.js'), 'utf8');
  assert.match(tr, /import \{ LineMeasure \} from '\.\.\/\.\.\/components\/SearchCorner';/);
  assert.match(tr, /tabLabelCap\(\{ tabWidth: wdW - WD_AIR, labelWidth: w, fontScale \}\)/);
  assert.match(tr, /const wdCap = wdCaps\.length \? Math\.min\(\.\.\.wdCaps\) : undefined;/);
  assert.match(tr, /<Text style=\{\[s\.wdLabel, d\.isToday && s\.wdLabelToday\]\} maxFontSizeMultiplier=\{wdCap\}>\{t\(WEEKDAY_KEYS\[d\.dayIndex\]\)\}<\/Text>/);
  assert.match(tr, /<LineMeasure text=\{t\(WEEKDAY_KEYS\[d\.dayIndex\]\)\} style=\{\[s\.wdLabel, s\.wdLabelToday\]\} onWidth=\{onWd\(i\)\} \/>/);
  const { tabLabelCap } = require('../lib/searchCorner');
  // the column 52 pt, 6 pt of air: "Mo" 58 pt wide at 3.12x stops at 3.12 * 0.98 * 46 / 58
  const k = tabLabelCap({ tabWidth: 52 - 6, labelWidth: 58, fontScale: 3.12 });
  assert.ok(Math.abs(k - 3.12 * 0.98 * 46 / 58) < 1e-9, String(k));
});

test('Today: a title and its count, the draw label and its value, wrap between them instead of running off the card ("Dosen 0 von 1", "Aufziehen bis 28 u" cut at the edge, sim 2026-12-03)', () => {
  const td = fs.readFileSync(path.join(ROOT, 'screens/TodayScreen.js'), 'utf8');
  for (const st of ['lab', 'drawHead']) {
    const m = td.match(new RegExp(`\\n  ${st}: (\\{[^}]*\\})`));
    assert.ok(m, st);
    assert.match(m[1], /flexDirection: 'row'/, st);
    assert.match(m[1], /flexWrap: 'wrap'/, `${st}: ${m[1]}`);
  }
});

test('Today tracker: "Dosisprotokoll ansehen" wraps beside its arrow, the arrow stays inside the card (it ran past the edge, sim 2026-12-03)', () => {
  const tr = fs.readFileSync(path.join(ROOT, 'screens/components/TodayTracker.js'), 'utf8');
  assert.match(tr.match(/\n  history: (\{[^}]*\})/)[1], /maxWidth: '100%'/);
  assert.match(tr.match(/\n  historyText: (\{[^}]*\})/)[1], /flexShrink: 1/);
});

test('My Protocols log card: Taken / Skipped / Missed stop growing at one size where the widest fits beside its dot ("Erledigt" ran into "Ausgelassen", which was smaller, sim 2026-12-03)', () => {
  const p = fs.readFileSync(path.join(ROOT, 'screens/ProtocolsScreen.js'), 'utf8');
  assert.match(p, /const TRIO_DOT = 7 \+ 6;/);
  assert.match(p, /tabLabelCap\(\{ tabWidth: trioW - TRIO_DOT, labelWidth: w, fontScale \}\)/); // fontScale from useWindowSize (fontScaleChange)
  assert.match(p, /const trioCap = trioCaps\.length \? Math\.min\(\.\.\.trioCaps\) : undefined;/);
  assert.match(p, /<Text style=\{s\.trioLabel\} maxFontSizeMultiplier=\{trioCap\}>\{t\(key\)\}<\/Text>/);
  assert.match(p, /<LineMeasure text=\{t\(key\)\} style=\{s\.trioLabel\} onWidth=\{onTrioWord\(k\)\} \/>/);
  assert.match(p, /<View key=\{k\} style=\{s\.trioCell\} onLayout=\{k === 'Taken' \? onTrioLayout : undefined\}>/);
  assert.match(p.match(/\n  heroDotSm: (\{[^}]*\})/)[1], /width: 7/);
  assert.match(p.match(/\n  trioLabelRow: (\{[^}]*\})/)[1], /gap: 6/);
});

test('a word measure splits where the text may break: spaces and the zero-width break after a hyphen ("Laborwerte-Tagebuch" capped as one word, sim 2026-12-03)', () => {
  const sc = fs.readFileSync(path.join(ROOT, 'components/SearchCorner.js'), 'utf8');
  // a no-break space (a number and its unit, joinUnits) does not split a word
  assert.match(sc, /String\(title \|\| ''\)\.split\(WORD_GAP\)\.filter\(Boolean\)\.join\('\\n'\)/);
  assert.match(sc, /const WORD_GAP = \/\(\?:\(\?!\\u00A0\)\[\\s\\u200B\]\)\+\/;/);
  assert.deepEqual('205\u00A0kcal · 35\u00A0g Kohlenhydrate'.split(/(?:(?!\u00A0)[\s\u200B])+/), ['205\u00A0kcal', '·', '35\u00A0g', 'Kohlenhydrate']);
  const { breakAfterHyphens } = require('../lib/textBreaks');
  assert.deepEqual(breakAfterHyphens('Laborwerte-Tagebuch').split(/[\s\u200B]+/).filter(Boolean), ['Laborwerte-', 'Tagebuch']);
});

test('WholeWordText measures its longest word again at the capped size: the system font is wider when small, so a straight scale-down still split "Kohlenhydrat / e" and "Ballaststoff / e" (sim 2026-12-03)', () => {
  const { refineCap } = require('../lib/searchCorner');
  assert.equal(refineCap({ cap: 1.3, boxWidth: 100, wordWidth: null }), 1.3, 'not measured yet: the first cap');
  assert.equal(refineCap({ cap: 1.3, boxWidth: 100, wordWidth: 90 }), 1.3, 'fits at the cap: kept');
  const k = refineCap({ cap: 1.3, boxWidth: 100, wordWidth: 108 });
  assert.ok(Math.abs(k - 1.3 * 0.98 * 100 / 108) < 1e-9, String(k));
  assert.equal(refineCap({ cap: 1.05, boxWidth: 50, wordWidth: 108 }), 1, 'never under the default size');
  const w = fs.readFileSync(path.join(ROOT, 'components/WholeWordText.js'), 'utf8');
  assert.match(w, /const first = scaled \? wordCap\(\{ boxWidth, wordWidth, fontScale \}\) : null;/);
  assert.match(w, /refineCap\(\{ cap: first, boxWidth, wordWidth: atCap && atCap\.k === first \? atCap\.w : null \}\)/);
  assert.match(w, /\{first \? <WordsMeasure key=\{`c\$\{fontScale\}`\} title=\{text\} style=\{measured\} onWords=\{onCapWords\} maxScale=\{first\} \/> : null\}/);
});

test('a number and its unit never wrap apart ("35 / g" at the largest text size, sim 2026-12-03): a no-break space joins them, display only', () => {
  const { joinUnits } = require('../lib/textBreaks');
  const NB = '\u00A0';
  assert.equal(joinUnits('35 g Kohlenhydrate · 20 g Protein'), `35${NB}g Kohlenhydrate${NB}· 20${NB}g Protein`); // "·" stays on the item before it (fontScaleChange)
  assert.equal(joinUnits('1.400 de 2.200 kcal'), `1.400 de 2.200${NB}kcal`);
  assert.equal(joinUnits('~350 kcal'), `~350${NB}kcal`);
  assert.equal(joinUnits('plano 120 g/dia'), `plano 120${NB}g/dia`);
  assert.equal(joinUnits('0,5 mg · 10 IU · 28 u · 2 ml · 82,5 kg · 15 %'), `0,5${NB}mg${NB}· 10${NB}IU${NB}· 28${NB}u${NB}· 2${NB}ml${NB}· 82,5${NB}kg${NB}· 15${NB}%`);
  assert.equal(joinUnits('faltam 35 g'), `faltam 35${NB}g`);
  // a unit-looking start of a word is a word: untouched
  assert.equal(joinUnits('2 gramas'), '2 gramas');
  assert.equal(joinUnits('Dia 1 de 7'), 'Dia 1 de 7');
  assert.equal(joinUnits('3 Mahlzeiten'), '3 Mahlzeiten');
  assert.equal(joinUnits(null), null);
  assert.equal(joinUnits(42), 42);
  // WholeWordText joins them in what it shows (its string children and the strings of a piece inside it)
  const w = fs.readFileSync(path.join(ROOT, 'components/WholeWordText.js'), 'utf8');
  assert.match(w, /import \{ joinUnits \} from '\.\.\/lib\/textBreaks';/);
  assert.match(w, /const shown = joinedUnits\(children\);/);
  assert.match(w, />\{shown\}<\/Text>/);
});

test('food chat at the largest text size: the title bar, the day panel on top and the composer stop at 1.4x (the nav-bar ceiling) so the thread keeps its room; the title wraps beside its icon, the day total wraps (panel filled the screen, "comida com IA" and "205 kca" cut at the edge, sim 2026-12-03)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'screens/FoodChatScreen.js'), 'utf8');
  assert.match(src, /\nconst BAR_MAX_SCALE = 1\.4;/);
  const style = (k) => { const m = src.match(new RegExp(`\\n  ${k}: (\\{[^}]*\\})`)); assert.ok(m, k); return m[1]; };
  assert.match(style('headTitleRow'), /flexShrink: 1/);
  assert.match(style('headTitle'), /flexShrink: 1/);
  assert.match(style('gLine'), /flexWrap: 'wrap'/);
  assert.match(src, /<WholeWordText style=\{s\.headTitle\} maxScale=\{BAR_MAX_SCALE\}>\{t\('nutri_ai_badge'\)\}<\/WholeWordText>/);
  assert.match(src, /<WholeWordText style=\{\[s\.headDone, \(busy \|\| fuBusy\) && s\.headDoneOff\]\} maxScale=\{BAR_MAX_SCALE\}>/);
  // the day panel
  assert.match(src, /<PlanBars rows=\{todayBars\(dayTot, plan\)\} maxScale=\{BAR_MAX_SCALE\} \/>/);
  for (const st of ['gHead', 'gK', 'gSub', 'gNoPlan']) {
    const all = src.match(new RegExp(`<WholeWordText style=\\{s\\.${st}\\}[^>]*>`, 'g')) || [];
    assert.ok(all.length > 0, st);
    for (const tag of all) assert.match(tag, /maxScale=\{BAR_MAX_SCALE\}/, tag);
  }
  // the composer: recent row, logging-for chip, undo toast, field, AI notice
  for (const st of ['recentLabel', 'recentChipText', 'logDayText', 'toastText', 'caveat']) {
    const m = src.match(new RegExp(`<WholeWordText style=\\{s\\.${st}\\}[^>]*>`));
    assert.ok(m, st);
    assert.match(m[0], /maxScale=\{BAR_MAX_SCALE\}/, m[0]);
  }
  assert.match(src, /style=\{s\.input\}\n\s*maxFontSizeMultiplier=\{BAR_MAX_SCALE\}/);
  // PlanBars passes the ceiling to its texts (the cards keep the full size)
  const pb = fs.readFileSync(path.join(ROOT, 'screens/components/PlanBars.js'), 'utf8');
  assert.match(pb, /export default function PlanBars\(\{ rows, short = false, maxScale = undefined \}\)/);
  assert.equal((pb.match(/<WholeWordText [^>]*maxScale=\{maxScale\}/g) || []).length, 2);
});

test('food entry editor at the largest text size: Cancel · title · Save stop at 1.4x, the sheet bar ceiling ("Salva|r" cut at the edge, the title squeezed out, sim 2026-12-03)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'screens/components/FoodEntryEditor.js'), 'utf8');
  assert.match(src, /\nconst BAR_MAX_SCALE = 1\.4;/);
  assert.match(src, /<WholeWordText style=\{s\.txtBtn\} maxScale=\{BAR_MAX_SCALE\}>\{t\('cancel'\)\}<\/WholeWordText>/);
  assert.match(src, /<WholeWordText style=\{s\.title\} maxScale=\{BAR_MAX_SCALE\} numberOfLines=\{2\}>\{t\('nutri_edit_title'\)\}<\/WholeWordText>/);
  assert.match(src, /<WholeWordText style=\{s\.txtBtnStrong\} maxScale=\{BAR_MAX_SCALE\}>\{t\('nutri_save'\)\}<\/WholeWordText>/);
});

test('WholeWordText measures the room inside its padding: a label with side padding still split "carboidrato / s" (food entry editor, sim 2026-12-03)', () => {
  const { textRoom } = require('../lib/searchCorner');
  assert.equal(textRoom(200, null), 200);
  assert.equal(textRoom(200, { paddingHorizontal: 4 }), 192);
  assert.equal(textRoom(200, { padding: 10, paddingLeft: 2 }), 188);
  assert.equal(textRoom(200, { paddingStart: 3, paddingEnd: 5, borderWidth: 1 }), 190);
  assert.equal(textRoom(200, { paddingHorizontal: '10%' }), 200, 'a percentage is not read');
  assert.equal(textRoom(200, { borderLeftWidth: 2, borderRightWidth: 2, borderWidth: 9 }), 196);
  assert.equal(textRoom(4, { padding: 10 }), 0);
  const w = fs.readFileSync(path.join(ROOT, 'components/WholeWordText.js'), 'utf8');
  assert.match(w, /const w = textRoom\(e\.nativeEvent\.layout\.width, StyleSheet\.flatten\(style\)\);/);
});

test('meal-times sheet at the largest text size: an option\'s count goes under its name instead of squeezing it ("Refeiçõe / s e" beside "5 lembretes", sim 2026-12-03)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'screens/components/MealTimesSheet.js'), 'utf8');
  const style = (k) => { const m = src.match(new RegExp(`\\n  ${k}: (\\{[^}]*\\})`)); assert.ok(m, k); return m[1]; };
  assert.match(style('opt'), /flexWrap: 'wrap'/);
  assert.match(style('optLabel'), /flexGrow: 1, flexShrink: 1, minWidth: '55%'/, 'the name keeps at least half the row; a wider count wraps under it (wrap alone kept "Refeiçõe / s", sim 2026-12-03)');
  assert.doesNotMatch(style('optLabel'), /\bflex: 1\b/, 'flex: 1 squeezes the name to what the count leaves');
});
