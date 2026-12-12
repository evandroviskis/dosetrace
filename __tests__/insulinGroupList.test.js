'use strict';
// DI-26 / picture screen 5: the Protocols list shows every active insulin as ONE grouped card "Insulinas";
// the data model stays one protocols row per insulin, each reachable (switch, End) from its own page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { splitInsulins, groupLines } = require('../lib/insulinGroup');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const PS = read('screens/ProtocolsScreen.js');

const lantus = { id: 1, name: 'Lantus', is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', type: 'rtu' };
const humalog = { id: 2, name: 'Humalog', is_insulin: 1, insulin_kind: 'rapid', reminder_time: '', type: 'rtu' };
const quiet = { id: 3, name: 'Tresiba', is_insulin: 1, insulin_kind: 'basal', reminder_time: '21:00', insulin_no_reminder: 1, type: 'rtu' };
const bpc = { id: 4, name: 'BPC-157', type: 'recon' };
const vit = { id: 5, name: 'D3', type: 'oral' };

test('splitInsulins: insulins leave the plain list, order kept, nothing else touched', () => {
  const r = splitInsulins([bpc, lantus, vit, humalog]);
  assert.deepEqual(r.insulins.map((p) => p.id), [1, 2]);
  assert.deepEqual(r.rest.map((p) => p.id), [4, 5]);
  assert.deepEqual(splitInsulins([bpc]).insulins, []);
});

test('groupLines: kind, habitual time or none, reminder on only with a time and the reminder switch on', () => {
  const [a, b, c] = groupLines([lantus, humalog, quiet]);
  assert.equal(a.kind, 'basal'); assert.equal(a.time, '07:30'); assert.equal(a.reminder, true);
  assert.equal(b.kind, 'rapid'); assert.equal(b.time, null); assert.equal(b.reminder, false);
  assert.equal(c.time, '21:00'); assert.equal(c.reminder, false);
});

test('the list renders ONE grouped card, insulins out of the type sections and the sorted list', () => {
  assert.match(PS, /splitInsulins\(/);
  assert.match(PS, /renderInsulinGroup\(/);
  assert.match(PS, /t\('ins_group_title'\)/);
  assert.match(PS, /t\('ins_sched_no_time'\)/);
  assert.match(PS, /t\('ins_no_reminder'\)/);
  assert.match(PS, /const rtuProtocols = protocols\.filter\(p => p\.type === 'rtu' && !isInsulinProtocol\(p\)\)/);
});

test('each line opens that insulin\'s own page (switch and End live there); End keeps history, no Delete', () => {
  const g = PS.slice(PS.indexOf('const renderInsulinGroup'), PS.indexOf('const renderInsulinGroup') + 3500);
  assert.match(g, /onPress=\{\(\) => openProtocolById\(/);
  assert.match(g, /t\('ins_add_insulin'\)/);
  assert.match(PS, /deleteProtocol=\{isInsulinProtocol\(p\) \? null : deleteProtocol/);
});

test('theme tokens only, no emoji in the group card', () => {
  const g = PS.slice(PS.indexOf('const renderInsulinGroup'), PS.indexOf('const renderInsulinGroup') + 3500);
  assert.doesNotMatch(g, /#[0-9a-fA-F]{3,8}\b|'(white|black)'|rgba?\(/);
  assert.doesNotMatch(g, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  assert.match(g, /FeatureIcon name="droplet"/);
});

test('iOS walk 7: the Protocols hub counts the insulin group as one item (the same count the free plan uses)', () => {
  const ps = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');
  assert.match(ps, /<WholeWordText style=\{s\.heroNum\}>\{freeLimitCount\(protocols\)\}<\/WholeWordText>/);
  assert.match(ps, /import \{[^}]*freeLimitCount[^}]*\} from '\.\.\/lib\/insulinDiary'/);
  const { freeLimitCount } = require('../lib/insulinDiary');
  assert.equal(freeLimitCount([{ is_insulin: 1, active: 1 }, { is_insulin: 1, active: 1 }, { active: 1 }]), 2);
});
