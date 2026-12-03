'use strict';
// Council 1.3.2: the entry offer -> "Ver todos os planos" -> purchase (or restore) on the full paywall ->
// the paywall goes back to the offer, which had read Premium only once (load). A paying user saw the
// prices and the buy button again. When the offer regains focus after it opened the paywall, it reads
// the entitlement again and, Premium, leaves as a purchase (finish('purchased')).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'screens', 'EntryOfferScreen.js'), 'utf8');

test('EP-1: "Ver todos os planos" marks that the paywall was opened before navigating to it', () => {
  const at = SRC.indexOf("t('eo_all_plans')");
  assert.ok(at > 0);
  const btn = SRC.slice(SRC.lastIndexOf('<TouchableOpacity', at), at);
  assert.match(btn, /onPress=\{openAllPlans\}/, 'the button goes through openAllPlans');
  const fn = SRC.slice(SRC.indexOf('function openAllPlans'), SRC.indexOf('function openAllPlans') + 300);
  assert.match(fn, /toPaywall\.current = true;[\s\S]{0,80}navigation\.navigate\('Paywall', \{ source: 'entry_offer' \}\)/);
  assert.match(SRC, /const toPaywall = useRef\(false\)/);
});

test('EP-2: back on the offer after the paywall, the entitlement is read again and Premium finishes as purchased', () => {
  const at = SRC.indexOf("navigation.addListener('focus'");
  assert.ok(at > 0, 'a focus listener on the offer');
  const body = SRC.slice(at, at + 600);
  assert.match(body, /if \(!toPaywall\.current\) return;/, 'only after it opened the paywall');
  assert.match(body, /toPaywall\.current = false;/, 'once per visit');
  assert.match(body, /getEntitlement\(\)/, 'reads Premium again');
  assert.match(body, /ent && ent\.premium[\s\S]{0,40}finish\('purchased'\)/, 'Premium: the offer is left as a purchase');
  assert.match(body, /mounted\.current/, 'never after the screen is gone');
  // The listener is removed with the screen (addListener returns the unsubscribe).
  assert.match(SRC.slice(at - 200, at + 40), /return navigation\.addListener\('focus'/);
});
