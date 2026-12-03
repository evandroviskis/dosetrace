'use strict';
// Council 1.3.2: a referral code typed in the card but not applied (no tap on Aplicar) was dropped at
// purchase: the entry offer and the paywall only sent a code already applied. Decided (follows from
// intent): before buying, text in the field that differs from the applied code is applied first, the
// same way Aplicar does (the card shows the result). Gate B (b019bb42): only an answer where the server
// said the code is bad (shape, unknown, ended) stops the purchase and the card shows its error line; a
// creator-API outage never blocks a sale: offline / save (or a throw, or a check slower than the cap) buy,
// and the typed code is kept unchecked (lib/referralCode deferReferralCode), checked and recorded later by
// flushPendingAttribution. An unchecked code never reaches RevenueCat before the server said it is valid.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../lib/referralCard');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('RPP-1: pendingReferralText: typed text that differs from the applied code, unless the card is locked', () => {
  assert.equal(C.pendingReferralText({ text: 'ana-ig', code: null }), 'ANA-IG');
  assert.equal(C.pendingReferralText({ text: ' ana-ig ', code: 'BETO' }), 'ANA-IG');
  assert.equal(C.pendingReferralText({ text: 'ANA-IG', code: 'ANA-IG' }), null, 'already applied');
  assert.equal(C.pendingReferralText({ text: '', code: null }), null);
  assert.equal(C.pendingReferralText({ text: '   ', code: null }), null);
  assert.equal(C.pendingReferralText({ text: undefined, code: null }), null);
  assert.equal(C.pendingReferralText({ text: 'ANA-IG', code: null, locked: true }), null, 'a locked card has no field');
});

test('RPP-2: referralBlocksPurchase: only a code the server said is bad stops the purchase; an outage never does', () => {
  assert.equal(C.referralBlocksPurchase(null), false, 'nothing was pending');
  assert.equal(C.referralBlocksPurchase({ ok: true, code: 'ANA-IG' }), false);
  assert.equal(C.referralBlocksPurchase({ ok: false, reason: 'locked', code: 'BETO' }), false);
  for (const reason of ['shape', 'unknown', 'ended']) {
    assert.equal(C.referralBlocksPurchase({ ok: false, reason }), true, reason);
  }
  for (const reason of ['offline', 'save', undefined]) {
    assert.equal(C.referralBlocksPurchase({ ok: false, reason }), false, String(reason));
  }
  assert.equal(C.referralBlocksPurchase(undefined), false);
});

test('RPP-2b: referralDeferred: offline / save keep the typed code unchecked for later; nothing else does', () => {
  for (const reason of ['offline', 'save']) assert.equal(C.referralDeferred({ ok: false, reason }), true, reason);
  for (const r of [null, undefined, { ok: true, code: 'ANA' }, { ok: false, reason: 'locked' }, { ok: false, reason: 'unknown' }, { ok: false, reason: 'ended' }, { ok: false, reason: 'shape' }]) {
    assert.equal(C.referralDeferred(r), false, JSON.stringify(r));
  }
});

test('RPP-3: referralReadyToBuy asks the card; no card buys, a bad code does not, a throw buys', async () => {
  assert.equal(await C.referralReadyToBuy(null), true);
  assert.equal(await C.referralReadyToBuy(undefined), true);
  assert.equal(await C.referralReadyToBuy({}), true);
  assert.equal(await C.referralReadyToBuy({ applyPending: async () => true }), true);
  assert.equal(await C.referralReadyToBuy({ applyPending: async () => false }), false);
  assert.equal(await C.referralReadyToBuy({ applyPending: async () => { throw new Error('x'); } }), true, 'a broken check never blocks a sale');
});

test('RPP-3b: a slow check never holds Buy: after PURCHASE_WAIT_MS the purchase goes ahead', async () => {
  assert.equal(C.PURCHASE_WAIT_MS, 4000, 'the existing card wait, not a new long one');
  const never = { applyPending: () => new Promise(() => {}) };
  const t0 = Date.now();
  assert.equal(await C.referralReadyToBuy(never, { waitMs: 30 }), true);
  assert.ok(Date.now() - t0 < 1000);
  // A bad answer inside the cap still stops it; a bad answer after the cap is too late (already buying).
  const late = { applyPending: () => new Promise((r) => setTimeout(() => r(false), 80)) };
  assert.equal(await C.referralReadyToBuy(late, { waitMs: 20 }), true);
  const quick = { applyPending: () => new Promise((r) => setTimeout(() => r(false), 5)) };
  assert.equal(await C.referralReadyToBuy(quick, { waitMs: 200 }), false);
});

test('RPP-4: the card exposes applyPending through its ref, on the same apply path as Aplicar', () => {
  const src = read('components', 'ReferralCodeCard.js');
  assert.match(src, /export default forwardRef\(function ReferralCodeCard\(/);
  const handle = src.slice(src.indexOf('useImperativeHandle(ref'), src.indexOf('useImperativeHandle(ref') + 600);
  assert.match(handle, /applyPending: async \(\) => \{/);
  assert.match(handle, /const typed = pendingReferralText\(\{ text: refText, code: refCode, locked: card\.locked \}\);/, 'the code typed when Buy was tapped');
  assert.match(handle, /const r = await applyCode\(\);/);
  assert.match(handle, /if \(typed && referralDeferred\(r\)\) await deferReferralCode\(typed\);/, 'an outage keeps it unchecked for later');
  assert.match(handle, /return !referralBlocksPurchase\(r\);/);
  assert.doesNotMatch(src, /const PURCHASE_WAIT_MS = /, 'one wait, in lib/referralCard');
  const apply = src.slice(src.indexOf('async function applyCode'), src.indexOf('async function removeCode'));
  assert.match(apply, /pendingReferralText\(\{ text: refText, code: refCode, locked: card\.locked \}\)/, 'the same rule as the field');
  assert.match(apply, /applyReferralCode\(/, 'the same server path as Aplicar');
  assert.match(apply, /if \(applyRun\.current\) return applyRun\.current;/, 'a purchase during Aplicar waits for that answer');
  assert.match(apply, /setRefError\(t\(REF_ERROR\[r\.reason\]/, 'a failure shows the usual error line');
});

for (const [name, file] of [['entry offer', 'EntryOfferScreen.js'], ['paywall', 'PaywallScreen.js']]) {
  test(`RPP-5: the ${name} applies a pending code before the purchase and stops when it failed`, () => {
    const src = read('screens', file);
    assert.match(src, /<ReferralCodeCard ref=\{referralCard\}/);
    assert.match(src, /const referralCard = useRef\(null\)/);
    assert.match(src, /import \{[^}]*referralReadyToBuy[^}]*\} from '\.\.\/lib\/referralCard'/);
    const buy = src.slice(src.indexOf('async function doPurchase'), src.indexOf('async function handleRestore'));
    const busy = buy.indexOf('busyRef.current = true');
    const ready = buy.indexOf('await referralReadyToBuy(referralCard.current)');
    assert.ok(busy > 0 && ready > busy, 'after the purchase guard (one store action at a time)');
    assert.ok(ready < buy.indexOf('purchasePackage('), 'before the purchase');
    assert.ok(ready < buy.indexOf('syncReferralAttributes('), 'before the attributes are sent');
    assert.match(buy, /if \(codeOk\) \{[\s\S]*purchasePackage\(/, 'the purchase only when the code is fine');
    assert.match(buy, /if \(!codeOk\) \{ if \(mounted\.current\) setPurchasing\(false\); return; \}/, 'a failed code ends quietly: the card says why');
  });
}
