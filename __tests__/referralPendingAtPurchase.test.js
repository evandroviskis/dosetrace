'use strict';
// Council 1.3.2: a referral code typed in the card but not applied (no tap on Aplicar) was dropped at
// purchase: the entry offer and the paywall only sent a code already applied. Decided (follows from
// intent): before buying, text in the field that differs from the applied code is applied first, the
// same way Aplicar does (the card shows the result); if that fails for any reason except locked, the
// purchase does not start and the card shows its usual error line.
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

test('RPP-2: referralBlocksPurchase: any failure except locked stops the purchase', () => {
  assert.equal(C.referralBlocksPurchase(null), false, 'nothing was pending');
  assert.equal(C.referralBlocksPurchase({ ok: true, code: 'ANA-IG' }), false);
  assert.equal(C.referralBlocksPurchase({ ok: false, reason: 'locked', code: 'BETO' }), false);
  for (const reason of ['shape', 'unknown', 'ended', 'offline', 'save', undefined]) {
    assert.equal(C.referralBlocksPurchase({ ok: false, reason }), true, String(reason));
  }
  assert.equal(C.referralBlocksPurchase(undefined), false);
});

test('RPP-3: referralReadyToBuy asks the card; no card (collapsed or gone) buys, a failed or thrown apply does not', async () => {
  assert.equal(await C.referralReadyToBuy(null), true);
  assert.equal(await C.referralReadyToBuy(undefined), true);
  assert.equal(await C.referralReadyToBuy({}), true);
  assert.equal(await C.referralReadyToBuy({ applyPending: async () => true }), true);
  assert.equal(await C.referralReadyToBuy({ applyPending: async () => false }), false);
  assert.equal(await C.referralReadyToBuy({ applyPending: async () => { throw new Error('x'); } }), false);
});

test('RPP-4: the card exposes applyPending through its ref, on the same apply path as Aplicar', () => {
  const src = read('components', 'ReferralCodeCard.js');
  assert.match(src, /export default forwardRef\(function ReferralCodeCard\(/);
  assert.match(src, /useImperativeHandle\(ref, \(\) => \(\{[\s\S]{0,200}applyPending: async \(\) => !referralBlocksPurchase\(await applyCode\(\)\)/);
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
