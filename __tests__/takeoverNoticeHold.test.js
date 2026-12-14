'use strict';
// Late takeover notice (iOS, feat/diario-insulina): after "Usar aqui" the takeover's rebuild is queued for the
// next sync pass (lib/deviceFlow settleTakeover: reason rebuild_queued) and the notice is written only after
// that rebuild, so it can arrive 30-35 s later. A feature-discovery sheet opened in the gap and was hidden when
// the notice arrived. The discovery sheet now waits from "Usar aqui" until the notice is known, the takeover
// is known to bring none, or NOTICE_HOLD_CAP_MS.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rs = require('../lib/rootSheet');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('useHereNoticeHold: only a queued rebuild keeps the hold after the takeover answer', () => {
  assert.equal(rs.useHereNoticeHold({ go: false, reason: 'rebuild_queued' }), true);
  assert.equal(rs.useHereNoticeHold({ go: true, outcome: 'normal' }), false);
  assert.equal(rs.useHereNoticeHold({ go: true, outcome: 'rebuilt' }), false);
  assert.equal(rs.useHereNoticeHold({ go: false, reason: 'claim_pending' }), false);
  assert.equal(rs.useHereNoticeHold(null), false);
});

test('rootSheetPendingNow: the takeover notice hold counts as pending; the cap is 45 s', () => {
  assert.equal(rs.rootSheetPendingNow({ noticeHold: true }), true);
  assert.equal(rs.rootSheetPendingNow({ noticeHold: false }), false);
  assert.equal(rs.NOTICE_HOLD_CAP_MS, 45 * 1000);
});

test('noticeHoldStillNeeded: released once the notice is known', () => {
  assert.equal(rs.noticeHoldStillNeeded({ hold: true, noticeKnown: false }), true);
  assert.equal(rs.noticeHoldStillNeeded({ hold: true, noticeKnown: true }), false);
  assert.equal(rs.noticeHoldStillNeeded({ hold: false, noticeKnown: false }), false);
});

test('wiring: App holds from Usar aqui, releases on notice / answer / cap', () => {
  const a = src('App.js');
  assert.match(a, /useHereNoticeHold\(/);
  assert.match(a, /NOTICE_HOLD_CAP_MS/);
  assert.match(a, /noticeHold/);
  assert.match(a, /noticeHoldStillNeeded\(/);
  assert.match(a, /noticeHold: noticeHold/);
});
