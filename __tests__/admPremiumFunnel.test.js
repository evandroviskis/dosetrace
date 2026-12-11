'use strict';
// Card 121 (founder): the Premium funnel per week, from public.analytics_events (paywall_viewed, paywall_cta_tapped,
// purchase_completed). user_id is always null; the device is properties->>'install_id'. Read like the other panel
// reads (service key, PostgREST), apart from the summary: GET /api/adm?part=premium. Fake Supabase, dummy values only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake.js');
const adm = require('../api/adm.js');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'web', 'adm.html'), 'utf8');
const SCRIPT = HTML.match(/<script>\n([\s\S]*?)<\/script>/)[1];
const T = (0, eval)('(' + SCRIPT.match(/var T=(\{[\s\S]*?\n  \});/)[1] + ')');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const NOW = Date.parse('2026-12-09T12:00:00Z'); // a Wednesday; its week starts Monday 2026-12-07
const ev = (event, at, install) => ({ event, created_at: at, install_id: install });

test('Card 121 aggregation: 8 UTC weeks starting Monday, events and distinct devices per type, the same install_id repeated counts once as a device', () => {
  const rows = [
    ev('paywall_viewed', '2026-12-07T00:00:00Z', 'dev-a'), ev('paywall_viewed', '2026-12-08T10:00:00Z', 'dev-a'), ev('paywall_viewed', '2026-12-09T09:00:00Z', 'dev-a'),
    ev('paywall_viewed', '2026-12-09T09:30:00Z', 'dev-b'), ev('paywall_viewed', '2026-12-09T09:31:00Z', null),
    ev('paywall_cta_tapped', '2026-12-08T10:01:00Z', 'dev-a'), ev('paywall_cta_tapped', '2026-12-08T10:02:00Z', 'dev-a'),
    ev('purchase_completed', '2026-12-08T10:03:00Z', 'dev-a'),
    ev('paywall_viewed', '2026-12-06T23:59:59Z', 'dev-c'), // Sunday: still the week of 2026-11-30
    ev('paywall_viewed', '2026-10-19T00:00:00Z', 'dev-d'), // first day of the oldest week
    ev('paywall_viewed', '2026-10-18T23:59:59Z', 'dev-e'), // before the 8 weeks
    ev('paywall_closed', '2026-12-08T10:00:00Z', 'dev-z'), // not one of the three events
  ];
  const p = adm.premiumWeeks(rows, NOW);
  assert.equal(p.weeks.length, 8);
  assert.equal(p.weeks[0].week, '2026-10-19'); assert.equal(p.weeks[7].week, '2026-12-07');
  assert.equal(p.weeks[7].partial, true); assert.equal(p.weeks[6].partial, false);
  assert.deepEqual(p.weeks[7].paywall_viewed, { events: 5, devices: 2 }, 'dev-a x3, dev-b, one without install_id: that one counts as an event, not as a device');
  assert.deepEqual(p.weeks[7].paywall_cta_tapped, { events: 2, devices: 1 }, 'same install_id twice: 2 events, 1 device');
  assert.deepEqual(p.weeks[7].purchase_completed, { events: 1, devices: 1 });
  assert.deepEqual(p.weeks[6].paywall_viewed, { events: 1, devices: 1 });
  assert.deepEqual(p.weeks[6].purchase_completed, { events: 0, devices: 0 }, 'a week with no event is a measured 0');
  assert.deepEqual(p.weeks[0].paywall_viewed, { events: 1, devices: 1 });
  assert.equal(p.start, '2026-10-19');
  assert.ok(!JSON.stringify(p).includes('dev-'), 'install ids never leave the server');
});

test('Card 121 server: part=premium reads analytics_events with the service key, answers the weeks; { missing: true } without the table; admin session only', async () => {
  F.envOn();
  try {
    const nowIso = new Date().toISOString();
    const data = (u) => {
      if (u.startsWith(F.SB + '/rest/v1/analytics_events?')) {
        assert.match(u, /select=event,created_at,install_id:properties->>install_id/);
        assert.match(u, /event=in\.\(paywall_viewed,paywall_cta_tapped,purchase_completed\)/);
        assert.match(u, /created_at=gte\.\d{4}-\d{2}-\d{2}T00:00:00Z/);
        return F.json([{ event: 'paywall_viewed', created_at: nowIso, install_id: 'dev-1' }, { event: 'paywall_viewed', created_at: nowIso, install_id: 'dev-1' }]);
      }
      throw new Error(u);
    };
    const r = await F.call(adm, { url: '/api/adm?part=premium', headers: F.bearer('admin') }, { data });
    assert.equal(r.code, 200);
    assert.equal(r.json.premium.weeks.length, 8);
    assert.deepEqual(r.json.premium.weeks[7].paywall_viewed, { events: 2, devices: 1 });
    assert.ok(!r.body.includes('dev-1'));
    const miss = await F.call(adm, { url: '/api/adm?part=premium', headers: F.bearer('admin') }, { data: () => F.json({ message: 'relation does not exist' }, 404) });
    assert.deepEqual(miss.json.premium, { missing: true });
    const none = await F.call(adm, { url: '/api/adm?part=premium', headers: {} });
    assert.equal(none.code, 401);
  } finally { F.envOff(); }
});

test('Card 121 page: "Premium funnel" block next to "Where do people drop off?", devices as the main number with events beside, the fixed floor warning, DEFS row, phone section', () => {
  assert.match(SCRIPT, /function loadPremium\(\)\{AUTH\.api\('GET',null,'\/api\/adm\?part=premium'\)/);
  assert.match(SCRIPT, /function secPremium\(\)\{return blk\('premium',t\('q_premium'\),pfLine\(\),pfBody\(\)\)/);
  assert.match(SCRIPT, /function pfBody\(\)\{[\s\S]*?return h\+'<div class="pfnote">'\+esc\(t\('pf_note'\)\)/, 'the warning is always printed, with or without data');
  assert.match(SCRIPT, /<div class="rcol">'\+secFunnelQ\(\)\+secPremium\(\)\+secFicam\(\)/, 'desktop: right under the funnel');
  assert.match(SCRIPT, /mobSection\('premium',[\s\S]*?pfBody\(\)/, 'phone: its own section');
  const load = SCRIPT.match(/function load\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.ok(load.includes('loadPremium();'), 'read after the main answer');
  const def = SCRIPT.match(/\{id:"P5"[^\n]*\}/)[0];
  assert.ok(/src:"Supabase/.test(def) && /range:/.test(def) && /install_id/.test(def) && /RevenueCat/.test(def));
  assert.match(SCRIPT, /srcBtn\('P5'\)/);
});

test('Card 121 labels: 6 languages, none empty, no em dash, no emoji; formal pt; the warning says floor, logged-in, measurement off, test accounts, RevenueCat', () => {
  const keys = ['q_premium', 'pf_viewed', 'pf_tapped', 'pf_bought', 'pf_devices', 'pf_events', 'pf_note', 'pf_week', 'pf_week_h', 'pf_partial', 'pf_nm', 'pf_nm_why', 'pf_line'];
  for (const l of LANGS) for (const k of keys) {
    const v = String(T[l][k] || '');
    assert.ok(v.trim(), l + ' ' + k);
    assert.ok(!/—/.test(v), 'no em dash ' + l + ' ' + k);
    assert.ok(!/\p{Extended_Pictographic}/u.test(v), 'no emoji ' + l + ' ' + k);
  }
  assert.ok(/RevenueCat/.test(T.en.pf_note) && /RevenueCat/.test(T.pt.pf_note) && /RevenueCat/.test(T.it.pf_note));
  assert.match(T.pt.pf_note, /piso/); assert.match(T.pt.pf_note, /teste/);
  assert.equal(T.pt.q_premium, 'Funil do Premium');
  assert.ok(T.en.pf_week.includes('{d}') && T.pt.pf_week.includes('{d}'));
});

test('Card 121 css: tokens only, never wider than a 390 px phone', () => {
  const css = HTML.match(/\/\* \[pf-css-start\] \*\/([\s\S]*?)\/\* \[pf-css-end\] \*\//);
  assert.ok(css, 'pf css block');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b|\bblack\b/i.test(css[1].replace(/white-space/g, '')), 'tokens only');
  assert.match(css[1], /minmax\(0,/, 'columns can shrink');
  assert.ok(!/min-width:\s*\d{3,}px/.test(css[1]) && !/[^-]width:\s*\d{3,}px/.test(css[1]), 'no fixed wide width');
});
