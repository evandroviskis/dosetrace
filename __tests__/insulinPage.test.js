'use strict';
// DI-26 / picture screen 5: the "Insulinas" protocol page, opened from the grouped card on the Protocols list.
// Rows: Compostos (each insulin, kind, habitual time or no fixed time, opening its own page), "É uma insulina"
// per insulin, Lembretes, End per insulin (history kept, never Delete), Adicionar insulina (same group).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { reminderLines, switchSub } = require('../lib/insulinGroup');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const PS = read('screens/ProtocolsScreen.js');

const lantus = { id: 1, name: 'Lantus', is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', type: 'rtu' };
const humalog = { id: 2, name: 'Humalog', is_insulin: 1, insulin_kind: 'rapid', reminder_time: '', type: 'rtu' };
const quiet = { id: 3, name: 'Tresiba', is_insulin: 1, insulin_kind: 'basal', reminder_time: '21:00', insulin_no_reminder: 1, type: 'rtu' };

test('reminderLines: one line per insulin, the time only when a reminder is on', () => {
  const r = reminderLines([lantus, humalog, quiet]);
  assert.deepEqual(r.map((x) => [x.protocol.id, x.time]), [[1, '07:30'], [2, null], [3, null]]);
});

test('switchSub: the plain line with one insulin, the name in front with several', () => {
  assert.equal(switchSub('Registro em unidades', 'Lantus', 1), 'Registro em unidades');
  assert.equal(switchSub('Registro em unidades', 'Lantus', 2), 'Lantus · Registro em unidades');
});

function page() {
  const i = PS.indexOf('const renderInsulinPage');
  assert.ok(i > 0, 'renderInsulinPage exists');
  return PS.slice(i, PS.indexOf("\n  };\n", i));
}

test('the grouped card header opens the page; the page is a view of its own with a back to the list', () => {
  assert.match(PS, /const \[insPage, setInsPage\] = useState\(false\)/);
  assert.match(PS, /view = openProtocol \? 'detail' : showList && insPage \? 'insulins' : showList \? 'list' : 'heroes'/);
  const g = PS.slice(PS.indexOf('const renderInsulinGroup'), PS.indexOf('const renderInsulinGroup') + 1500);
  assert.match(g, /onPress=\{\(\) => setInsPage\(true\)\}/);
  assert.match(PS, /view === 'insulins'/);
});

test('rows: Compostos (opens each insulin\'s own page), the switch per insulin, Lembretes, End per insulin, Add', () => {
  const p = page();
  assert.match(p, /t\('ins_group_title'\)/);
  assert.match(p, /t\('ins_compounds_label'\)/);
  assert.match(p, /groupLines\(/);
  assert.match(p, /t\('ins_sched_no_time'\)/);
  assert.match(p, /openInsulinFromPage\(/);
  assert.match(p, /t\('ins_switch_label'\)/);
  assert.match(p, /switchInsulin\(/);
  assert.match(p, /t\('ins_reminders_label'\)/);
  assert.match(p, /openEdit\(.*, 4\)/);
  assert.match(p, /t\('ins_end_one'\)/);
  assert.match(p, /askEndInsulin\(/);
  assert.match(p, /openInsulinFlow\(null\)/);
  assert.match(p, /t\('ins_add_insulin'\)/);
  assert.doesNotMatch(p, /deleteProtocol|protocols_delete/, 'End keeps the history; an insulin has no Delete here');
});

test('End asks first with the approved line, keeps the history, writes through the one End', () => {
  const i = PS.indexOf('function askEndInsulin');
  assert.ok(i > 0);
  const f = PS.slice(i, PS.indexOf("\n  }\n", i));
  assert.match(f, /t\('ins_end_one_body'\)/);
  assert.match(f, /endProtocolFully\(/);
  assert.doesNotMatch(f, /deleteProtocol|purgeProtocol/);
});

test('the page closes itself when the last insulin is gone; an insulin opened from it comes back to it', () => {
  assert.match(PS, /if \(insPage && !protocols\.some\(isInsulinProtocol\)\) setInsPage\(false\)/);
  assert.match(PS, /const openInsulinFromPage = \(id\) => \{ if \(book\) setInsPage\(false\); openProtocolById\(id\); \};/);
  assert.match(PS, /if \(p && !isInsulinProtocol\(p\)\) setInsPage\(false\)/);
});

test('theme tokens only, no emoji on the page', () => {
  const p = page();
  assert.doesNotMatch(p, /#[0-9a-fA-F]{3,8}\b|'(white|black)'|rgba?\(/);
  assert.doesNotMatch(p, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test('iOS walk 6: the End title of one insulin is the question every End title is', () => {
  const ps = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');
  const fn = ps.slice(ps.indexOf('function askEndInsulin(p) {'), ps.indexOf('function endFromNewVialWindow'));
  assert.match(fn, /title: t\('end_protocol_confirm_title'\)\.replace\('\{name\}', nm\)/);
  assert.match(ps, /<WholeWordText style=\{s\.insPgEnd\}>\{t\('ins_end_one'\)/, 'the page button keeps its plain label');
});

test('iOS walk 8: the Insulins page title and the diary title share the inset of the section labels (the design gives both 3 px)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const ps = fs.readFileSync(path.join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');
  const lab = ps.match(/insPgLabel: \{[^}]*paddingHorizontal: (\d+)/)[1];
  assert.match(ps, new RegExp(`insPgTitle: \\{[^}]*paddingHorizontal: ${lab}`));
  const sec = fs.readFileSync(path.join(__dirname, '..', 'screens/components/InsulinDiarySection.js'), 'utf8');
  const day = sec.match(/dayHead: \{[^}]*marginLeft: (\d+)/)[1];
  assert.match(sec, new RegExp(`  title: \\{[^}]*marginLeft: ${day}`));
});
