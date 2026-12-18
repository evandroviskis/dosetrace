'use strict';
// Widget spec rows that had no behaviour test of their own (docs/specs/widget.md, audit 2026-12-16): sign-out and
// account deletion empty the widget (WG-26, WG-28), a replaced phone (WG-27), the day rolling over (WG-24), an update
// over an old version with an old or missing state (WG-33), the refresh right after a change (WG-25), offline
// (WG-39), the free / Premium split (WG-1, WG-19, WG-32), the name switch default (WG-3), six languages (WG-30),
// no emoji (WG-31) and no advice words (WG-32).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { refreshWidget, clearWidgetData, readState, getSecret } = require('../lib/widgetBridge');
const { widgetMayShowFrom, STATE_KEY, SECRET_KEY } = require('../lib/widgetGuard');
const { buildWidgetSnapshot, ownerTag } = require('../lib/widgetData');
const { validateSnapshot } = require('../lib/widgetSchema');
const { handleWidgetAction, drainWidgetQueue } = require('../lib/widgetActions');
const { makeScheduler } = require('../lib/widgetFlight');
const { REPLAN_KEY } = require('../lib/widgetDeps');
const { registerWipe, runRegisteredWipe } = require('../lib/signedOut');
const { finishDeletionCore } = require('../lib/signOutCore');
const { load, tFor } = require('./helpers/translations');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const flush = () => new Promise((r) => setImmediate(r));

const proto = (o = {}) => ({
  id: 1, user_id: 'u1', remote_id: 'c0a8f2d4-0001', name: 'Secret Compound A', type: 'oral', active: 1, start_date: '2026-11-01',
  interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '2000', dose_unit: 'IU', color: '#2F6FED', created_at: iso(at(1, 7)), ...o,
});
const mkStorage = () => {
  const m = new Map();
  return { m, getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); }, multiRemove: async (ks) => { ks.forEach((k) => m.delete(k)); } };
};
const deps = (over = {}) => {
  const writes = [];
  const storage = mkStorage();
  return {
    writes, storage,
    native: { writeSnapshot: (j) => writes.push(JSON.parse(j)), clear: () => writes.push('CLEAR') },
    now: () => at(15, 14, 0),
    mayShow: async () => true,
    randomBytes: (n) => randomBytes(n),
    readBase: async () => ({ tz: 'UTC', theme: 'system', language: 'pt', t: tFor('pt'), widgetKind: 'next', showName: true, timeFormat: '24h' }),
    read: async () => ({ ownerId: 'u1', protocols: [proto()], logs: [], vials: [], premium: false }),
    ...over,
  };
};
const lastSnap = (d) => [...d.writes].reverse().find((w) => w !== 'CLEAR');

// ── WG-26 / WG-28 sign-out, account switch, deletion ───────────────────────────────────────────────────────────────

test('WG-26 a real sign-out empties the widget: the neutral snapshot has no data of the old account, and the next account never gets its secret or its tag', async () => {
  const a = deps();
  assert.equal(await refreshWidget(a), 'written');
  const secretA = (await getSecret(a.storage)); const snapA = lastSnap(a);
  assert.ok(JSON.stringify(snapA).includes('Secret Compound A'), 'named: the old account\'s widget did show its compound');
  // sign-out: the wipe point clears first, then the signed-out refresh runs
  await clearWidgetData({ native: a.native, storage: a.storage });
  assert.equal(a.writes[a.writes.length - 1], 'CLEAR');
  assert.equal(a.storage.m.has(SECRET_KEY), false);
  assert.equal(a.storage.m.has(STATE_KEY), false);
  a.mayShow = async () => false;
  assert.equal(await refreshWidget(a), 'neutral');
  const neutral = lastSnap(a);
  assert.deepEqual(neutral.entries, []);
  const s = JSON.stringify(neutral);
  for (const leak of ['Secret Compound A', '20:00', 'unidades', secretA, snapA.owner]) assert.equal(s.includes(leak), false, `no ${leak} in the neutral state`);
  // another account signs in on the same phone and storage: new secret, new owner tag, nothing of the first
  a.mayShow = async () => true;
  a.read = async () => ({ ownerId: 'u2', protocols: [proto({ id: 9, user_id: 'u2', remote_id: 'b-9', name: 'Other Compound B' })], logs: [], vials: [], premium: false });
  assert.equal(await refreshWidget(a), 'written');
  const snapB = lastSnap(a);
  assert.notEqual(snapB.secret, secretA);
  assert.notEqual(snapB.owner, snapA.owner);
  assert.equal(JSON.stringify(snapB).includes('Secret Compound A'), false);
});

test('WG-26 a token refresh or re-auth of the same user never empties the widget (nothing clears, the secret and tag stay)', async () => {
  const d = deps();
  await refreshWidget(d);
  const first = lastSnap(d);
  for (let i = 0; i < 3; i++) assert.equal(await refreshWidget(d), 'written');
  const again = lastSnap(d);
  assert.equal(again.secret, first.secret);
  assert.equal(again.owner, first.owner);
  assert.equal(again.entries.length > 0, true);
  assert.equal(d.writes.includes('CLEAR'), false);
  // and the guard itself: the same signed-in user is always allowed
  assert.equal(widgetMayShowFrom({ user: { id: 'u1' }, localOwner: 'u1' }), true);
});

test('WG-28 account deletion: the wipe starts with the widget, and nothing of it survives (snapshot, secret, undo state, the re-plan flag)', async () => {
  const d = deps();
  await refreshWidget(d);
  d.storage.m.set(STATE_KEY, JSON.stringify({ undo: null, gens: {}, records: {} })); // a kept Desfazer record
  d.storage.m.set(REPLAN_KEY, '1'); // a Desfazer from the widget left while the app was in the background
  assert.ok(d.storage.m.has(SECRET_KEY) && d.storage.m.has(STATE_KEY));
  const order = [];
  registerWipe(() => ({
    stopSyncEngine() {},
    clearWidgetData: () => { order.push('widget'); return clearWidgetData({ native: d.native, storage: d.storage }); },
    clearLocalDatabase: () => order.push('database'),
  }));
  const wiped = [];
  const auth = { signOut: async () => ({ error: null }), getSession: async () => ({ data: { session: null }, error: null }) };
  const r = await finishDeletionCore({
    auth, userId: 'u1', intent: { mark: () => {}, consume: () => false }, signOutGoogle: async () => {},
    setWipePending: async (v) => wiped.push(v), wipeNow: () => runRegisteredWipe(),
  });
  await flush();
  assert.deepEqual(wiped[0], 'deleted:u1');
  assert.equal(order[0], 'widget', 'the widget goes first');
  assert.ok(order.includes('database'));
  assert.equal(d.writes[d.writes.length - 1], 'CLEAR', 'the native snapshot is cleared');
  assert.equal(d.storage.m.size, 0, 'no widget key is left on the phone');
  assert.ok(r && (r.ok || r.failed !== undefined));
});

// ── WG-27 one device at a time ─────────────────────────────────────────────────────────────────────────────────────

test('WG-27 a replaced phone: the widget is the neutral state, a Concluir does nothing and a queued one is never written', async () => {
  const user = { id: 'u1' };
  const verdict = { kind: 'replaced', userId: 'u1' };
  const may = async () => widgetMayShowFrom({ user, localOwner: 'u1', verdict });
  const d = deps({ mayShow: may });
  assert.equal(await refreshWidget(d), 'neutral');
  assert.deepEqual(lastSnap(d).entries, []);
  assert.equal(JSON.stringify(lastSnap(d)).includes('Secret Compound A'), false);
  const st = mkStorage(); st.m.set(SECRET_KEY, 'sec');
  let wrote = 0;
  const w = { now: () => at(15, 20, 1), os: 'ios', mayShow: may, storage: st, localOwner: () => 'u1', findProtocol: () => proto(), sharesSlot: () => false, slotOpen: () => true,
    keyUsed: () => false, concludeSlot: async () => { wrote += 1; return 'logged'; }, withTransaction: (f) => f(), getDoseLog: () => null, undoDeps: {}, native: { readQueue: () => [], done: () => {} } };
  const url = `dosetrace://widget/conclude?pid=c0a8f2d4-0001&day=2026-12-15&ti=0&slot=${at(15, 20)}&o=${ownerTag('u1')}&s=sec&g=0`;
  assert.equal((await handleWidgetAction(url, w)).result, 'blocked');
  const done = [];
  const q = { ...w, native: { readQueue: () => [{ id: 'q1', action: 'conclude', pid: 'c0a8f2d4-0001', day: '2026-12-15', ti: 0, slot: at(15, 20), owner: ownerTag('u1'), secret: 'sec', undoGen: 0, tapMs: at(15, 20, 1) }], done: (id, r) => done.push([id, r]) } };
  const out = await drainWidgetQueue(q);
  assert.equal(wrote, 0, 'a replaced phone never writes a dose');
  assert.equal(out[0].result, 'blocked');
  assert.equal(out[0].kept, true, 'kept while the block may be a hiccup; a tap older than 24 h is dropped');
  // the account comes back to this phone (the person chose "use this phone"): the block is gone
  assert.equal(widgetMayShowFrom({ user, localOwner: 'u1', verdict: null }), true);
});

// ── WG-24 the day rolls over without the app ───────────────────────────────────────────────────────────────────────

test('WG-24 midnight: at 23:50 the list is all done and tomorrow\'s dose waits; the entry that starts at 00:00 shows a fresh pending day, no app needed', () => {
  const o = proto({ reminder_time: '20:00' });
  const logs = [{ id: 1, protocol_id: 1, outcome: 'Taken', logged_at: iso(at(15, 20, 5)) }];
  const mk = (kind, now) => buildWidgetSnapshot({ now, tz: 'America/Sao_Paulo', protocols: [o], logs, vials: [], premium: false, showName: false, widgetKind: kind, theme: 'system', language: 'pt', timeFormat: '24h', owner: ownerTag('u1'), secret: 's', rev: 1, gen: 1, t: tFor('pt') });
  const today = mk('today', at(15, 23, 50));
  assert.equal(today.entries[0].view.count, '1 de 1');
  const midnight = today.entries.find((e) => e.from === at(16, 0, 0));
  assert.ok(midnight, 'an entry starts exactly at midnight');
  assert.equal(midnight.view.count, '0 de 1', 'the new day starts with nothing done');
  assert.deepEqual(midnight.view.rows.map((r) => r.statusText), ['Pendente']);
  const next = mk('next', at(15, 23, 50));
  assert.equal(next.entries[0].view.when, 'amanhã');
  assert.equal(next.entries.find((e) => e.from === at(16, 0, 0)).view.when, 'hoje');
  assert.deepEqual(validateSnapshot(next), []);
});

// ── WG-33 update over an old version ───────────────────────────────────────────────────────────────────────────────

test('WG-33 an update over an old install: a missing, empty, old-shaped or broken kept state never stops the refresh and nothing else is lost', async () => {
  for (const [name, stored] of [['none', null], ['empty object', '{}'], ['old shape (undo only)', '{"undo":null}'], ['broken json', '{not json'], ['an array', '[]'], ['a string', '"x"']]) {
    const d = deps();
    if (stored !== null) d.storage.m.set(STATE_KEY, stored);
    d.storage.m.set('dosetrace_theme_mode', 'dark'); // a key of the app itself, untouched by the widget
    assert.equal(await refreshWidget(d), 'written', name);
    const s = lastSnap(d);
    assert.deepEqual(validateSnapshot(s), [], name);
    assert.equal(s.entries.length > 0, true, name);
    const st = await readState(d.storage);
    assert.ok(st && typeof st === 'object' && st.gens && st.records, `${name}: a usable state`);
    assert.equal(d.storage.m.get('dosetrace_theme_mode'), 'dark', `${name}: the app's own data is not touched`);
  }
});

test('WG-33 the first refresh after an update replaces an older snapshot; an older or unknown version is refused by the contract, never drawn', async () => {
  const d = deps();
  assert.equal(await refreshWidget(d), 'written');
  const good = lastSnap(d);
  assert.deepEqual(validateSnapshot(good), []);
  assert.notEqual(validateSnapshot({ ...good, v: 0 }).length, 0, 'a snapshot of an older contract is refused');
  assert.notEqual(validateSnapshot({ ...good, v: 2 }).length, 0, 'and so is a newer one');
  assert.match(read('targets/widget/Snapshot.swift'), /s\.v == supportedVersion/);
  assert.match(read('modules/dt-widget/android/src/main/java/expo/modules/dtwidget/WidgetRenderer.kt'), /SUPPORTED = 1/);
});

// ── WG-25 the widget follows a change at once ──────────────────────────────────────────────────────────────────────

test('WG-25 a dose logged in the app shows on the widget at the next refresh; the refresh runs a moment after the change, once for a burst', async () => {
  const d = deps({ readBase: async () => ({ tz: 'UTC', theme: 'system', language: 'pt', t: tFor('pt'), widgetKind: 'today', showName: false, timeFormat: '24h' }) });
  await refreshWidget(d);
  assert.equal(lastSnap(d).entries[0].view.count, '0 de 1');
  d.read = async () => ({ ownerId: 'u1', protocols: [proto()], logs: [{ id: 5, protocol_id: 1, outcome: 'Taken', logged_at: iso(at(15, 13, 55)) }], vials: [], premium: false });
  await refreshWidget(d);
  assert.equal(lastSnap(d).entries[0].view.count, '1 de 1', 'the dose just logged is on the widget');
  // the trigger: a burst of changes makes one refresh, 300 ms to 1.2 s later, never waiting for a periodic update
  let ran = 0; const timers = [];
  const sch = makeScheduler(() => { ran += 1; }, { setT: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearT: (id) => { timers[id - 1] = null; } });
  sch.schedule(200); sch.schedule(200); sch.schedule(200);
  const live = timers.filter(Boolean);
  assert.equal(live.length, 1);
  assert.ok(live[0].ms <= 1200);
  live[0].fn(); await flush();
  assert.equal(ran, 1);
  const rt = read('lib/widgetRuntime.js');
  assert.match(rt, /addSyncListener\(\(\) => scheduleWidgetRefresh\(\)\)/, 'a data change (notifyDataChanged: a dose in the app or on the notification) schedules a refresh');
  assert.match(rt, /afterRun: \(\) => scheduleWidgetRefresh\(200\)/, 'a dose concluded or undone from the widget refreshes after 200 ms');
  assert.match(read('lib/notificationActions.js'), /notifyDataChanged\('dose_logs'\)/, 'the notification conclude path announces the change');
});

// ── WG-39 offline ──────────────────────────────────────────────────────────────────────────────────────────────────

test('WG-39 offline: nothing in the widget path touches the network; a Concluir writes only a pending local row, and a replay after the sync writes no second one', async () => {
  for (const f of ['lib/widgetActions.js', 'lib/widgetData.js', 'lib/widgetBridge.js', 'lib/widgetDeps.js', 'lib/widgetLevel.js', 'lib/widgetFlight.js', 'lib/widgetSerial.js', 'lib/widgetGuard.js']) {
    assert.doesNotMatch(read(f), /\bfetch\(|XMLHttpRequest|supabase|require\('\.\/sync'\)/, `${f} makes no network call`);
  }
  const st = mkStorage(); st.m.set(SECRET_KEY, 'sec');
  const rows = new Map(); const ledger = new Set();
  const w = { now: () => at(15, 20, 1), os: 'ios', mayShow: async () => true, storage: st, localOwner: () => 'u1', findProtocol: () => proto(), sharesSlot: () => false, slotOpen: () => ![...rows.values()].some((r) => r.sync_status !== 'deleted'),
    keyUsed: (k) => ledger.has(k),
    concludeSlot: async (r, o) => { if (ledger.has(r.claimKey)) return 'same'; ledger.add(r.claimKey); const id = rows.size + 1; rows.set(id, { id, outcome: 'Taken', sync_status: 'pending', source_key: r.claimKey }); o.onLogged({ logId: id, vialId: null }); return 'logged'; },
    withTransaction: (f) => f(), getDoseLog: (id) => rows.get(id) || null, undoDeps: {}, native: { readQueue: () => [], done: () => {} } };
  const url = `dosetrace://widget/conclude?pid=c0a8f2d4-0001&day=2026-12-15&ti=0&slot=${at(15, 20)}&o=${ownerTag('u1')}&s=sec&g=0`;
  assert.equal((await handleWidgetAction(url, w)).result, 'done');
  assert.equal(rows.size, 1);
  assert.equal([...rows.values()][0].sync_status, 'pending', 'saved on the phone, waiting for the next sync');
  [...rows.values()][0].sync_status = 'synced'; // the connection came back and the engine sent it
  const again = await handleWidgetAction(url, w);
  assert.notEqual(again.result, 'done');
  assert.equal(rows.size, 1, 'no duplicate after the sync');
});

// ── WG-1 / WG-19 / WG-32 free and Premium ──────────────────────────────────────────────────────────────────────────

const free = (kind, o = {}) => buildWidgetSnapshot({
  now: at(15, 14, 0), tz: 'America/Sao_Paulo', protocols: [proto({ type: 'rtu', dose: '80', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg' })], logs: [], vials: [{ protocol_id: 1, doses_taken: 4, total_doses: 10, active: 1 }],
  premium: false, showName: true, widgetKind: kind, theme: 'system', language: 'pt', timeFormat: '24h', owner: ownerTag('u1'), secret: 's', rev: 1, gen: 1, t: tFor('pt'),
  level: { protocols: [proto()], calc: () => ({ value: '≈ 62', unit: 'mg', curve: [1, 2, 3], nowX: 0.7 }) }, ...o,
});

test('WG-1 a free account gets every kind; only Nivel estimado is the Premium invitation (no paywall state, no premium action anywhere else)', () => {
  for (const kind of ['next', 'today', 'vial', 'shortcuts']) {
    const s = free(kind);
    assert.equal(s.premium, false);
    assert.ok(s.entries.length > 0, kind);
    for (const e of s.entries) {
      assert.notEqual(e.view.state, 'premium', kind);
      assert.equal(e.actions.premium, undefined, kind);
      assert.equal(e.lock.time.length > 0, true, `${kind}: the lock part is free`);
    }
  }
  const level = free('level');
  assert.equal(level.entries[0].view.state, 'premium');
  assert.ok(level.entries[0].actions.premium);
  assert.equal(JSON.stringify(level).includes('62'), false, 'no number for a free account');
  assert.equal(JSON.stringify(level).includes('Secret Compound A'), false, 'no compound in the invitation');
});

test('WG-19 Premium comes and goes without choosing again: the saved kind stays Nivel, the invitation turns into data and back', () => {
  assert.equal(free('level').entries[0].view.state, 'premium');
  const paid = free('level', { premium: true });
  assert.equal(paid.entries[0].view.state, 'ok');
  assert.equal(paid.kind, 'level');
  assert.equal(free('level', { premium: false }).entries[0].view.state, 'premium', 'after Premium ends: the invitation again');
});

// ── WG-3 the name switch is off unless the account turned it on ───────────────────────────────────────────────────

test('WG-3 the name stays hidden for a new install and for any value that is not exactly true (never a string or a number)', () => {
  for (const showName of [undefined, null, false, 'true', 1, 'on', {}]) {
    const s = free('next', { showName });
    assert.equal(s.discreet, true, String(showName));
    assert.equal(JSON.stringify(s).includes('Secret Compound A'), false, String(showName));
  }
  assert.equal(free('next', { showName: true }).discreet, false);
  assert.match(read('lib/widgetRuntime.js'), /showName: profile\.widgetShowName === true/, 'the app reads the account setting the same strict way');
});

// ── WG-30 / WG-31 / WG-32 the words ────────────────────────────────────────────────────────────────────────────────

const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const widgetKeys = () => Object.keys(load().translations.en).filter((k) => /^(widget_|settings_widget)/.test(k));
const placeholders = (s) => (String(s).match(/\{[a-z]+\}/g) || []).sort().join(',');

test('WG-30 every widget string exists in all six languages, filled, with the same placeholders and no stray extra keys', () => {
  const { translations } = load();
  const keys = widgetKeys();
  assert.ok(keys.length >= 60);
  for (const l of LANGS) {
    for (const k of keys) {
      const v = translations[l][k];
      assert.equal(typeof v, 'string', `${l}.${k}`);
      assert.ok(v.trim().length > 0, `${l}.${k} is empty`);
      assert.notEqual(v, k, `${l}.${k} shows its own key`);
      assert.equal(placeholders(v), placeholders(translations.en[k]), `${l}.${k} placeholders`);
    }
    const extra = Object.keys(translations[l]).filter((k) => /^(widget_|settings_widget)/.test(k) && !keys.includes(k));
    assert.deepEqual(extra, [], `${l} has widget keys that English does not`);
  }
  // the gallery name and description exist for every language, in the app and in the Android resources
  for (const l of LANGS) assert.ok(translations[l].widget_gallery_desc.length > 20, l);
  for (const l of LANGS) {
    const dir = l === 'en' ? 'values' : `values-${l}`;
    const xml = read(`modules/dt-widget/android/src/main/res/${dir}/dt_widget_strings.xml`);
    assert.ok(xml.includes('gallery') || xml.includes('desc'), `${l}: Android gallery strings`);
  }
});

test('WG-30 Portuguese widget text is formal and free of regional speech', () => {
  const { translations } = load();
  for (const k of widgetKeys()) assert.doesNotMatch(translations.pt[k], /\b(a gente|dá para|deu para|beliscar|bora|tá )\b/i, k);
});

const EMOJI = /[\p{Extended_Pictographic}\u{1F000}-\u{1FAFF}\u{FE0F}\u{200D}]/u;

test('WG-31 no emoji in any widget or Ajustes > Widget text: the app strings, the Android resources, the generated Swift strings and the snapshot fixtures', () => {
  const { translations } = load();
  for (const l of LANGS) for (const k of widgetKeys()) assert.doesNotMatch(translations[l][k], EMOJI, `${l}.${k}`);
  const files = [];
  const walk = (d) => { for (const n of fs.readdirSync(path.join(root, d))) { const p = `${d}/${n}`; const st = fs.statSync(path.join(root, p)); if (st.isDirectory()) { if (n !== 'build') walk(p); } else if (/\.(xml|swift|kt|json)$/.test(n)) files.push(p); } };
  walk('modules/dt-widget/android/src'); walk('targets/widget'); walk('__tests__/fixtures/widget');
  assert.ok(files.length > 20);
  for (const f of files) assert.doesNotMatch(read(f), EMOJI, f);
  for (const f of ['screens/WidgetSettingsScreen.js', 'components/WidgetPreview.js', 'lib/widgetData.js']) assert.doesNotMatch(read(f), EMOJI, f);
});

test('WG-31 every snapshot a widget draws is free of emoji for every kind, language and name setting', () => {
  for (const l of LANGS) for (const kind of ['next', 'today', 'vial', 'level', 'shortcuts']) for (const showName of [false, true]) for (const premium of [false, true]) {
    const s = free(kind, { language: l, t: tFor(l), showName, premium });
    assert.doesNotMatch(JSON.stringify(s), EMOJI, `${l} ${kind}`);
  }
});

const ADVICE = {
  en: /\b(should|recommend\w*|advis\w*|suggest\w*|ideal|optimal|too (high|low)|take (it )?now)\b/i,
  pt: /\b(deve|deveria|recomend\w*|ideal|ótimo|tome agora|muito (alto|baixo))\b/i,
  es: /\b(debe|debería|recomend\w*|ideal|óptimo|tome ahora|muy (alto|bajo))\b/i,
  fr: /\b(devez|devriez|recommand\w*|idéal|optimal|prenez maintenant|trop (haut|bas))\b/i,
  de: /\b(sollten|empfehl\w*|ideal|optimal|jetzt nehmen|zu (hoch|niedrig))\b/i,
  it: /\b(dovrest\w*|consigl\w*|ideale|ottimale|prendi ora|troppo (alto|basso))\b/i,
};

test('WG-32 the widget never advises: no "take now", no target, range or high / low word in any widget text, in six languages, in the gallery text or in the drawn snapshots', () => {
  const { translations } = load();
  for (const l of LANGS) for (const k of widgetKeys()) assert.doesNotMatch(translations[l][k], ADVICE[l], `${l}.${k}`);
  for (const l of LANGS) for (const kind of ['next', 'today', 'vial', 'level', 'shortcuts']) {
    const s = free(kind, { language: l, t: tFor(l), premium: true });
    assert.doesNotMatch(JSON.stringify(s), ADVICE[l], `${l} ${kind}`);
  }
  const level = free('level', { premium: true }).entries[0].view;
  assert.ok(level.chip && level.footnote, 'always the Estimate chip and the "not an exam" line');
  const { translations: t } = load();
  assert.match(t.pt.widget_gallery_desc, /registro|lembretes/);
});

// ── WG-4 the preview is the widget ─────────────────────────────────────────────────────────────────────────────────

test('WG-4 the Ajustes preview is made by the same builder and the same reads as the real widget, for the choice being made, and writes nothing to the phone', () => {
  const rt = read('lib/widgetRuntime.js');
  const i = rt.indexOf('export async function previewWidget');
  const body = rt.slice(i, rt.indexOf('\n}\n', i));
  assert.match(body, /readBase\(\)/);
  assert.match(body, /readData\(widgetKind\)/);
  assert.match(body, /buildWidgetSnapshot\(\{ \.\.\.base, \.\.\.data, now,/);
  assert.doesNotMatch(body, /native\.|writeSnapshot|AsyncStorage\.setItem/);
  const refresh = rt.slice(rt.indexOf('export function refreshWidgetNow'), i);
  assert.match(refresh, /read: readData/);
  assert.match(refresh, /readBase/);
  // the two texts of the preview switch with the name setting, and the preview shows the first entry the widget shows now
  const { translations } = load();
  assert.notEqual(translations.pt.widget_preview_discreet, translations.pt.widget_preview_named);
  assert.match(read('screens/WidgetSettingsScreen.js'), /previewCaptionKey\(showName, shownKind\)/);
});

// ── WG-35 before the first unlock ──────────────────────────────────────────────────────────────────────────────────

test('WG-35 iPhone: the snapshot file opens after the first unlock only, and a missing or unreadable file draws the neutral state (never a crash)', () => {
  assert.match(read('modules/dt-widget/ios/DtWidgetModule.swift'), /completeFileProtectionUntilFirstUserAuthentication/);
  const snap = read('targets/widget/Snapshot.swift');
  assert.match(snap, /static func neutralContent\(_ s: Snapshot\?\)/);
  assert.match(snap, /guard let s = s, s\.v == supportedVersion/);
  assert.match(snap, /return \[\(now, neutralContent\(s\)\)\]/);
  const entry = read('targets/widget/DoseTraceWidget.swift');
  assert.match(snap, /static func load\(\) -> Snapshot\?/);
  assert.match(snap, /try\? Data\(contentsOf: url\)/);
  assert.match(snap, /try\? JSONDecoder\(\)\.decode\(Snapshot\.self, from: data\)/);
  assert.match(entry, /SnapshotStore\.timeline\(now: Date\(\), snapshot: SnapshotStore\.load\(\)\)/);
});

test('WG-46 the preview caption follows the kind actually shown (discreet: level says amount, shortcuts none)', () => {
  const W = require('../lib/widgetSettings');
  const { translations } = load();
  assert.equal(W.previewCaptionKey(false, 'next'), 'widget_preview_discreet');
  assert.equal(W.previewCaptionKey(false, 'today'), 'widget_preview_discreet');
  assert.equal(W.previewCaptionKey(false, 'vial'), 'widget_preview_discreet');
  assert.equal(W.previewCaptionKey(false, 'level'), 'widget_preview_discreet_level');
  assert.equal(W.previewCaptionKey(true, 'level'), 'widget_preview_named');
  assert.equal(W.previewCaptionKey(false, 'shortcuts'), null);
  assert.equal(W.previewCaptionKey(true, 'shortcuts'), null);
  // a saved 'level' with nothing to show falls back (effectiveKind): the caption is the fallback kind's
  const shown = W.shownKinds(['next']);
  assert.equal(W.previewCaptionKey(false, W.selectedKind('level', shown)), 'widget_preview_discreet');
  assert.equal(W.previewCaptionKey(false, W.selectedKind('level', W.shownKinds(['next', 'level']))), 'widget_preview_discreet_level');
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(translations[l].widget_preview_discreet_level, l);
    assert.notEqual(translations[l].widget_preview_discreet_level, translations[l].widget_preview_discreet, l);
  }
});
