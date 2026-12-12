'use strict';
// DI-36 (founder 2026-12-11, panel 82349ef9 A; docs/design/diario-insulina-local.html): an optional "Local ·
// <insulin>" row per marked insulin in "Concluir dose"; it opens the EXISTING body map in an insulin mode (only
// abdomen, front of the thigh, back of the upper arm, upper buttock; subcutaneous only; "Outro local / Digite"
// as today). Saving never depends on it; the site is stored on that dose row (dose_logs.injection_site).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../lib/bodySites');
const D = require('../lib/insulinDiary');
const STORE = require('../lib/insulinDiaryStore');
const { needsSiteQuestion } = require('../lib/siteQuestion');
const H = require('./helpers/syncHarness');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const ids = (a) => a.map((p) => p.id).sort();

test('DI-36: insulin mode draws only the insulin areas, per view, subcutaneous only', () => {
  for (const sex of ['male', 'female']) {
    assert.deepEqual(ids(B.insulinFigurePoints(sex, 'front', 300)), ['abdomen_ll', 'abdomen_lr', 'abdomen_ul', 'abdomen_ur', 'thigh_f_l', 'thigh_f_r']);
    assert.deepEqual(ids(B.insulinFigurePoints(sex, 'back', 300)), ['arm_back_l_b', 'arm_back_r_b', 'glute_dimple_l', 'glute_dimple_r']);
  }
  assert.deepEqual(B.insulinViews(), ['front', 'back']);
  // never a flank, a back-of-thigh, an intramuscular or the front-view twin of the arm
  const all = [...B.insulinFigurePoints('male', 'front', 300), ...B.insulinFigurePoints('male', 'back', 300)];
  assert.ok(!all.some((p) => /flank|thigh_b|deltoid|vastus|glute_(ventro|dorso)|ventroglute|dorsoglute|arm_back_[lr]_f/.test(p.id)));
});

test('DI-36: the named list has only the insulin areas (abdomen upper/lower, front thigh | back arm, upper buttock)', () => {
  assert.deepEqual(B.insulinListRows('front').map((r) => r.area), ['abdomen_upper', 'abdomen_lower', 'thigh_front']);
  assert.deepEqual(B.insulinListRows('back').map((r) => r.area), ['arm_back', 'glute_dimple']);
});

test('DI-36: the "longest unused" line reads the person\'s own log inside the insulin areas only', () => {
  const NOW = new Date(2026, 11, 12, 12, 0).getTime();
  const log = (site, daysAgo) => ({ injection_site: JSON.stringify({ type: 'subq', sites: [site] }), logged_at: new Date(NOW - daysAgo * 86400000).toISOString() });
  const logs = [log('abdomen_ul', 2), log('abdomen_ur', 3), log('abdomen_ll', 4), log('abdomen_lr', 5), log('thigh_f_l', 1)];
  const r = B.siteLongest({ view: 'front', type: 'subq', logs, nowMs: NOW, only: B.insulinSiteIds() });
  assert.equal(r.site.id, 'thigh_f_r', 'the never-used insulin spot, not a spot outside the insulin areas');
  const back = B.siteLongest({ view: 'back', type: 'subq', logs: [log('flank_l', 9)], nowMs: NOW, only: B.insulinSiteIds() });
  assert.equal(back, null, 'a flank in the log is no insulin area: hidden until an insulin spot is in the log');
  // without `only` the map is unchanged
  assert.equal(B.siteLongest({ view: 'back', type: 'subq', logs: [log('flank_l', 9)], nowMs: NOW }).site.id !== undefined, true);
});

const humalog = { id: 7, name: 'Humalog', is_insulin: 1, insulin_kind: 'rapid' };
const lantus = { id: 8, name: 'Lantus', is_insulin: 1, insulin_kind: 'basal' };
const SITE = JSON.stringify({ type: 'subq', sites: ['abdomen_ul'] });

test('DI-36: the plan carries each marked insulin\'s own site; none = null; a site of an unmarked insulin is dropped; Save never depends on it', () => {
  const plan = D.planInsulinSave({
    picks: [{ protocol: humalog, on: true, unitsText: '6', site: SITE }, { protocol: lantus, on: true, unitsText: '18' }, { protocol: { id: 9, is_insulin: 1 }, on: false, unitsText: '', site: SITE }],
    nowMs: new Date(2026, 11, 12, 8, 0).getTime(), language: 'pt',
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.doses.map((d) => [d.protocol_id, d.injection_site]), [[7, SITE], [8, null]]);
  const none = D.planInsulinSave({ picks: [{ protocol: humalog, on: true, unitsText: '6' }], nowMs: Date.now(), language: 'en' });
  assert.equal(none.ok, true);
  assert.equal(none.doses[0].injection_site, null);
});

test('DI-36: a typed "Outro local" text is stored as plain text, as the map does today', () => {
  const plan = D.planInsulinSave({ picks: [{ protocol: humalog, on: true, unitsText: '6', site: 'left love handle' }], nowMs: Date.now(), language: 'en' });
  assert.equal(plan.doses[0].injection_site, 'left love handle');
});

test('DI-36: a site typed counts as typed input (closing the sheet asks first)', () => {
  assert.equal(D.hasTypedInput({ sites: { 7: SITE } }), true);
  assert.equal(D.hasTypedInput({ sites: {} }), false);
});

test('DI-36: the site is stored on that dose row (dose_logs.injection_site), others stay NULL', () => {
  const db = H.makeDb();
  const U = 'u1';
  const mk = (n, id) => db.runSync(`INSERT INTO protocols (user_id, name, type, interval_days, doses_per_day, is_insulin, insulin_kind, active, created_at, updated_at, sync_status) VALUES (?, ?, 'rtu', 1, 1, 1, 'rapid', 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`, [U, n]).lastInsertRowId;
  const a = mk('Humalog'); const b = mk('Lantus');
  const plan = D.planInsulinSave({ picks: [{ protocol: { id: a }, on: true, unitsText: '6', site: SITE }, { protocol: { id: b }, on: true, unitsText: '18' }], nowMs: Date.now(), language: 'en' });
  let n = 0;
  STORE.recordInsulinDose(db, { userId: U, plan, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` });
  const rows = db.getAllSync('SELECT protocol_id, injection_site, sync_status FROM dose_logs ORDER BY protocol_id');
  assert.deepEqual(rows.map((r) => [r.protocol_id, r.injection_site, r.sync_status]), [[a, SITE, 'pending'], [b, null, 'pending']]);
});

test('DI-36: the post-Taken site question for injectables stays off for insulin (the optional row is the only way)', () => {
  assert.equal(needsSiteQuestion('rtu', { is_insulin: 1 }), false);
  assert.equal(needsSiteQuestion('rtu', null), true);
});
