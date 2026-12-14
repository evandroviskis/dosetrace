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

test('rootSheetPendingNow: the takeover notice hold counts as pending; the cap is a 3 min backstop', () => {
  assert.equal(rs.rootSheetPendingNow({ noticeHold: true }), true);
  assert.equal(rs.rootSheetPendingNow({ noticeHold: false }), false);
  assert.equal(rs.NOTICE_HOLD_CAP_MS, 3 * 60 * 1000);
});

test('wiring: App holds from Usar aqui, releases on notice / answer / cap', () => {
  const a = src('App.js');
  assert.match(a, /useHereNoticeHold\(/);
  assert.match(a, /NOTICE_HOLD_CAP_MS/);
  assert.match(a, /noticeHold/);
  assert.match(a, /noticeHold: noticeHold/);
});

// Review fix 2 (feat/diario-insulina): the hold was set only by "Usar aqui"; a sign-in's takeover (deviceFlow
// rebuild_queued, signInDevice) got none, and the 45 s cap could end before the queued sync pass ran. The hold
// is now derived from the saved takeover marker (KEYS.takeover, read by deviceFlow.load) with a 3 min backstop.
test('takeoverHoldWanted: both entry paths hold; notice known / seen / other user / no marker do not', () => {
  const w = rs.takeoverHoldWanted;
  const base = { userId: 'u1', noticeKnown: false, noticeSeen: false };
  assert.equal(w({ ...base, explicitHold: true, takeover: null }), true, 'Usar aqui');
  assert.equal(w({ ...base, explicitHold: false, takeover: { userId: 'u1', seq: 3 } }), true, 'sign-in takeover (rebuild_queued), saved marker');
  assert.equal(w({ ...base, explicitHold: false, takeover: { userId: 'u2', seq: 3 } }), false, 'another account marker');
  assert.equal(w({ ...base, explicitHold: false, takeover: null }), false);
  assert.equal(w({ ...base, noticeKnown: true, explicitHold: true, takeover: { userId: 'u1' } }), false, 'notice known');
  assert.equal(w({ ...base, noticeSeen: true, explicitHold: false, takeover: { userId: 'u1' } }), false, 'a lingering marker never re-holds after the notice');
  assert.equal(w({ ...base, userId: null, explicitHold: true, takeover: { userId: 'u1' } }), false, 'no session');
});

test('takeover hold: the cap is a long backstop (3 min), longer than a background sync pass', () => {
  assert.equal(rs.NOTICE_HOLD_CAP_MS, 3 * 60 * 1000);
});

test('wiring: deviceFlow.load reads the takeover marker; App derives the hold from it with the cap', () => {
  assert.match(src('lib/deviceFlow.js'), /takeover: await readJson\(KEYS\.takeover\)/);
  const a = src('App.js');
  assert.match(a, /takeoverHoldWanted\(/);
  assert.match(a, /device\.takeover/);
  assert.match(a, /noticeHoldExpired/);
});

// Senior review L1/L2 (wiring pins).
test('L1 wiring: the explicit hold is cleared when the notice is known or the signed-in user changes', () => {
  const a = src('App.js');
  assert.match(a, /useEffect\(\(\) => \{ if \(noticeKnown\) setNoticeHold\(false\); \}, \[noticeKnown\]\);/);
  assert.match(a, /useEffect\(\(\) => \{ setNoticeHold\(false\); \}, \[noticeUid\]\);/);
});

test('L2 wiring: deviceFlow tells the UI after every takeover marker clear', () => {
  const f = src('lib/deviceFlow.js');
  assert.match(f, /await writeJson\(KEYS\.takeover, null\);\n\s*changed\(\);/g);
  assert.equal((f.match(/writeJson\(KEYS\.takeover, null\);\s*changed\(\)/g) || []).length, 2);
});

test('nit wiring: listedEpoch never goes backwards', () => {
  for (const f of ['screens/TodayScreen.js', 'screens/ProtocolsScreen.js']) {
    const s = src(f);
    assert.doesNotMatch(s, /setListedEpoch\(readEpoch\)/);
    assert.match(s, /setListedEpoch\(\(e\) => Math\.max\(e, readEpoch\)\)/);
  }
});
