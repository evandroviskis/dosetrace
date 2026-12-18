'use strict';
// Widget builder (lib/widgetData.js), plan 6.1 item 7: discreet vs named, the kinds, today-only / not early / shared
// or ambiguous time, units in full, empty states, midnight roll, 48 h of Nivel, free gate, closed field list.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWidgetSnapshot, neutralSnapshot, ownerTag, UNDO_MS } = require('../lib/widgetData');
const { validateSnapshot, hasName } = require('../lib/widgetSchema');
const { tFor } = require('./helpers/translations');

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m, 0, 0).getTime(); // December 2026, local
const iso = (ms) => new Date(ms).toISOString();
const T0 = at(15, 14, 0);
let nid = 100;
const base = (o = {}) => ({
  id: 1, user_id: 'u1', remote_id: 'c0a8f2d4-0001', name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01',
  interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '80', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', color: '#2F6FED',
  created_at: iso(at(1, 7)), ...o,
});
const inject = base();
const oral = (o = {}) => base({ id: 2, remote_id: 'c0a8f2d4-0002', name: 'Vitamin D3', type: 'oral', reminder_time: '12:00', dose: '2000', dose_unit: 'IU', concentration: null, ...o });
const logRow = (pid, outcome, ms, extra = {}) => ({ id: nid++, protocol_id: pid, outcome, logged_at: iso(ms), ...extra });
const mk = (o = {}) => buildWidgetSnapshot({
  now: T0, tz: 'America/Sao_Paulo', protocols: [inject], logs: [], vials: [], premium: false, showName: false, widgetKind: 'next', theme: 'system',
  language: 'pt', timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor('pt'), ...o,
});
const first = (s) => s.entries[0].view;

test('every snapshot the builder makes is inside the closed contract, for every kind, discreet and named', () => {
  const lvl = { protocols: [inject], calc: () => ({ value: '≈ 62', unit: 'mg', curve: [1, 2, 3], nowX: 0.7 }) };
  for (const widgetKind of ['next', 'today', 'vial', 'level', 'shortcuts']) {
    for (const showName of [false, true]) {
      for (const premium of [false, true]) {
        const s = mk({ widgetKind, showName, premium, level: lvl, protocols: [inject, oral()], vials: [{ protocol_id: 1, doses_taken: 4, total_doses: 10, active: 1 }] });
        assert.deepEqual(validateSnapshot(s), [], `${widgetKind} name=${showName} premium=${premium}`);
      }
    }
  }
});

test('WG-5/WG-6 next dose: discreet = time + units on the syringe, no name or volume; named = name and volume', () => {
  const d = first(mk());
  assert.equal(d.time, '20:00');
  assert.equal(d.when, 'hoje');
  assert.equal(d.detail, '40 unidades na seringa');
  assert.equal(d.name, undefined);
  assert.equal(d.volume, undefined);
  const n = first(mk({ showName: true }));
  assert.equal(n.name, 'Testosterone Cypionate');
  assert.equal(n.volume, '0,4 mL · 40 unidades');
  assert.equal(hasName(mk()), false);
  assert.equal(JSON.stringify(mk()).includes('Testosterone'), false, 'the name appears nowhere in a discreet snapshot (also not in the lock part)');
});

test('WG-16 units are written in full, in the language of the app, never "un."', () => {
  assert.equal(first(mk({ language: 'en', t: tFor('en') })).detail, '40 units in the syringe');
  assert.equal(first(mk({ language: 'de', t: tFor('de') })).detail, '40 Einheiten in der Spritze');
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) assert.doesNotMatch(first(mk({ language: l, t: tFor(l) })).detail, /\bun\.\b/);
});

test('WG-7 the button: direct when today, not early, a non-injectable; open for an injectable (S-25); none for another day', () => {
  const o = mk({ protocols: [oral()], now: at(15, 11, 0) });
  const e = o.entries.find((x) => x.view.button && x.actions.conclude && x.actions.conclude.mode === 'direct');
  assert.ok(e, 'a direct entry exists for the oral dose');
  const inj = mk({ now: at(15, 19, 0) });
  assert.equal(inj.entries[0].actions.conclude.mode, 'open', 'an injectable only opens the app, which asks where');
  const tomorrow = mk({ now: at(15, 21, 0), logs: [logRow(1, 'Taken', at(15, 20, 5))] });
  assert.equal(first(tomorrow).when, 'amanhã');
  assert.equal(first(tomorrow).button, undefined);
  assert.equal(tomorrow.entries[0].actions.conclude, undefined);
});

test('WG-40 early guard: more than 2 h before the slot the button opens Today; from slot - 2 h it concludes (an entry boundary)', () => {
  const s = mk({ protocols: [oral()], now: at(15, 8, 0) });
  assert.equal(s.entries[0].view.button.action, 'today');
  assert.equal(s.entries[0].actions.conclude, undefined);
  const flip = s.entries.find((e) => e.from === at(15, 10, 0));
  assert.ok(flip, 'an entry starts at slot - 2 h');
  assert.equal(flip.view.button.action, 'conclude');
  assert.equal(flip.actions.conclude.mode, 'direct');
});

test('WG-41 two protocols at the same time: the button opens Today, nothing to conclude, discreet says how many', () => {
  const s = mk({ protocols: [inject, oral({ reminder_time: '20:00' })], now: at(15, 19, 30) });
  const v = first(s);
  assert.equal(v.button.action, 'today');
  assert.equal(s.entries[0].actions.conclude, undefined);
  assert.equal(v.detail, '2 doses');
  assert.equal(first(mk({ protocols: [inject, oral({ reminder_time: '20:00' })], now: at(15, 19, 30), showName: true })).name, 'Testosterone Cypionate, Vitamin D3');
});

test('the slot is Today\'s open slot: a slot already taken today moves the widget on to the next one', () => {
  const two = oral({ reminder_time: '08:00,20:00', doses_per_day: 2, dose: '500', dose_unit: 'mcg' });
  const s = mk({ protocols: [two], logs: [logRow(2, 'Taken', at(15, 8, 1))], now: at(15, 13, 0) });
  assert.equal(first(s).time, '20:00');
});

test('WG-7 nothing pending today: the next day and time; with no protocol an empty state that opens the app', () => {
  const s = mk({ logs: [logRow(1, 'Taken', at(15, 13, 0))], now: at(15, 14, 0) });
  assert.equal(first(s).when, 'amanhã');
  assert.equal(first(s).time, '20:00');
  const none = mk({ protocols: [] });
  assert.equal(none.kind, 'shortcuts'); // WG-46: no protocol, nothing to show for the next dose: Atalhos, as Ajustes > Widget shows
});

test('WG-10 after a Concluir from the widget: done state with Desfazer for 10 minutes, then the next dose', () => {
  const rec = { at: at(15, 20, 2), pid: 'c0a8f2d4-0002', day: '2026-12-15', ti: 0, slot: at(15, 20, 0), rec: 'r1', undoGen: 0 };
  const o = oral({ reminder_time: '20:00' });
  const s = mk({ protocols: [o], logs: [logRow(2, 'Taken', at(15, 20, 2))], now: at(15, 20, 3), undo: rec });
  const v = first(s);
  assert.equal(v.state, 'done');
  assert.equal(v.doneText, 'Dose concluída às 20:02');
  assert.match(v.nextText, /^Próxima: amanhã, 20:00$/);
  assert.equal(v.undo.action, 'undo');
  assert.ok(s.entries[0].actions.undo.url.includes('rec=r1'));
  const after = s.entries.find((e) => e.from === rec.at + UNDO_MS);
  assert.ok(after, 'the state ends');
  assert.equal(after.view.state, 'ok');
});

test('WG-15/16 today list: header count, rows by time, status words, units in full; discreet has no names; more than 4 are cut with +N', () => {
  const three = [inject, oral({ reminder_time: '12:00' }), oral({ id: 3, remote_id: 'x3', name: 'Zinc', reminder_time: '08:00' })];
  const logs = [logRow(3, 'Taken', at(15, 8, 1)), logRow(2, 'Taken', at(15, 12, 1))];
  const s = mk({ widgetKind: 'today', protocols: three, logs });
  const v = first(s);
  assert.equal(v.count, '2 de 3');
  assert.deepEqual(v.rows.map((r) => r.time), ['8:00', '12:00', '20:00'], 'times as the app writes them');
  assert.deepEqual(v.rows.map((r) => r.statusText), ['Concluída', 'Concluída', 'Pendente']);
  assert.equal(v.rows[2].detail, '40 unidades');
  assert.ok(v.rows.every((r) => r.name === undefined));
  assert.equal(v.rowLabel, 'Dose');
  assert.equal(v.nextTime, '20:00');
  const named = first(mk({ widgetKind: 'today', protocols: three, logs, showName: true }));
  assert.deepEqual(named.rows.map((r) => r.name), ['Zinc', 'Vitamin D3', 'Testosterone Cypionate']);
  const many = [1, 2, 3, 4, 5, 6].map((i) => oral({ id: 10 + i, remote_id: `m${i}`, reminder_time: `0${i}:00` }));
  const cut = first(mk({ widgetKind: 'today', protocols: many }));
  assert.equal(cut.rows.length, 3);
  assert.equal(cut.more, '+3');
  // 1.3.3 (c2b63d90): a kind with nothing to show is not shown; with no protocol at all the widget is the neutral one.
  assert.equal(mk({ widgetKind: 'today', protocols: [] }).kind, 'shortcuts');
});

test('WG-16 an insulin row shows its units only when a dose was logged', () => {
  const ins = base({ id: 7, remote_id: 'ins7', name: 'Lantus', is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', dose: null, dose_unit: null, concentration: null });
  const open = first(mk({ widgetKind: 'today', protocols: [ins], now: at(15, 6, 0) }));
  assert.equal(open.rows[0].detail, undefined);
  const done = first(mk({ widgetKind: 'today', protocols: [ins], logs: [logRow(7, 'Taken', at(15, 7, 31), { dose_amount: 14 })], now: at(15, 9, 0) }));
  assert.equal(done.rows[0].detail, '14 unidades');
});

test('WG-12 an insulin next dose: the button only opens the app (never direct), no units guessed', () => {
  const ins = base({ id: 7, remote_id: 'ins7', is_insulin: 1, insulin_kind: 'basal', reminder_time: '20:00', dose: null, dose_unit: null, concentration: null });
  const s = mk({ protocols: [ins], now: at(15, 19, 0) });
  assert.equal(s.entries[0].actions.conclude.mode, 'open');
  assert.equal(first(s).detail, undefined);
});

test('WG-12b an insulin next dose with the name on: the name shows once (no detail, no volume), never repeated as a detail', () => {
  const ins = base({ id: 7, remote_id: 'ins7', name: 'Humalog', is_insulin: 1, insulin_kind: 'rapid', reminder_time: '20:00', dose: null, dose_unit: null, concentration: null });
  const v = first(mk({ protocols: [ins], now: at(15, 19, 0), showName: true }));
  assert.equal(v.name, 'Humalog');
  assert.equal(v.detail, undefined, 'the insulin has no fixed dose: no detail line');
  assert.equal(v.volume, undefined);
  const d = first(mk({ protocols: [ins], now: at(15, 19, 0) }));
  assert.equal(d.detail, undefined, 'discreet: time only');
});

test('WG-17 Frasco: doses left, a bar, days; "Frasco 1" when discreet, "Frasco" + name when named; no vial: an invitation', () => {
  const recon = base({ type: 'recon', amount: '10', unit: 'mg', water: '2', concentration: null, dose: '0.5', dose_unit: 'mg', interval_days: 3 });
  const vial = { protocol_id: 1, doses_taken: 14, total_doses: 20, active: 1 };
  const d = first(mk({ widgetKind: 'vial', protocols: [recon], vials: [vial] }));
  assert.equal(d.title, 'Frasco 1');
  assert.equal(d.remaining, '6');
  assert.equal(d.remainingCaption, 'doses restantes');
  assert.equal(d.bar, 0.3);
  assert.equal(d.days, 'acaba em 18 dias');
  assert.equal(d.name, undefined);
  const n = first(mk({ widgetKind: 'vial', protocols: [recon], vials: [vial], showName: true }));
  assert.equal(n.title, 'Frasco');
  assert.equal(n.name, 'Testosterone Cypionate');
  assert.equal(first(mk({ widgetKind: 'vial', protocols: [recon], vials: [] })).kind, 'next', 'no vial: the widget shows the next dose (c2b63d90)');
});

test('WG-19 Nivel for a free account is only the invitation (no curve, no number, no compound); premium shows the levels', () => {
  const lvl = { protocols: [inject], calc: () => ({ value: '≈ 62', unit: 'mg', curve: [1, 2], nowX: 0.5 }) };
  const free = mk({ widgetKind: 'level', premium: false, level: lvl, showName: true });
  assert.equal(first(free).state, 'premium');
  assert.equal(first(free).levels, undefined);
  assert.equal(JSON.stringify(free).includes('Testosterone'), false);
  assert.ok(free.entries[0].actions.premium);
  assert.equal(first(mk({ widgetKind: 'level', premium: true, level: lvl })).state, 'ok');
});

test('Nivel follows the saved selection: order kept, small = first, medium <= 3, +N, discreet hides names', () => {
  const ps = [1, 2, 3, 4, 5].map((i) => base({ id: i, remote_id: `p${i}`, name: `Comp ${i}`, color: `#00000${i}` }));
  const calc = (p) => ({ value: `≈ ${p.id}`, unit: 'mg', curve: [p.id], nowX: 0.7 });
  const s = mk({ widgetKind: 'level', premium: true, level: { protocols: [ps[2], ps[0], ps[4], ps[1], ps[3]], calc } });
  const v = first(s);
  assert.deepEqual(v.levels.map((l) => l.value), ['≈ 3', '≈ 1', '≈ 5'], 'the saved order, at most 3 (the small size uses the first)');
  assert.equal(v.more, '+2 no app');
  assert.ok(v.levels.every((l) => l.name === undefined), 'discreet: no names');
  assert.deepEqual(v.levels.map((l) => l.color), ['#000003', '#000001', '#000005']);
  const named = first(mk({ widgetKind: 'level', premium: true, showName: true, level: { protocols: [ps[2], ps[0]], calc } }));
  assert.deepEqual(named.levels.map((l) => l.name), ['Comp 3', 'Comp 1']);
  assert.equal(named.more, undefined);
  assert.equal(named.chip, 'Estimativa');
  assert.equal(named.caption, 'no corpo, segundo o modelo');
  assert.equal(named.footnoteShort, 'Não é um exame');
  assert.equal(named.footnote, 'Valor estimado a partir das suas doses. Não é um exame.');
});

test('Nivel with an empty selection, or nothing with a curve, shows the next dose; with no protocol it is Atalhos (WG-46, never a default pick)', () => {
  assert.equal(first(mk({ widgetKind: 'level', premium: true, level: { protocols: [], calc: () => null } })).kind, 'next');
  assert.equal(first(mk({ widgetKind: 'level', premium: true, level: { protocols: [inject], calc: () => null } })).kind, 'next');
  assert.equal(first(mk({ widgetKind: 'level', premium: true })).kind, 'next');
  assert.equal(mk({ widgetKind: 'level', premium: true, protocols: [] }).kind, 'shortcuts');
});

test('WG-18/R11 Nivel entries are hourly and end at 48 h, then the widget goes neutral (never an old value)', () => {
  const calc = (p, T) => ({ value: `≈ ${Math.round(T / 3600000) % 100}`, unit: 'mg', curve: [1], nowX: 0.7 });
  const s = mk({ widgetKind: 'level', premium: true, level: { protocols: [inject], calc } });
  assert.equal(s.horizonMs, T0 + 48 * 3600000);
  assert.equal(s.entries.length, 48, "hourly entries 0..47; the 48th hour is the horizon");
  assert.equal(s.entries[1].from - s.entries[0].from, 3600000);
});

test('Nivel of a fast compound (t1/2 under 12 h): 15-minute entries for the first 8 h, then hourly to 48 h, within the 96 cap', () => {
  const fast = base({ id: 5, remote_id: 'f5', name: 'Ipamorelin', dose: '200', dose_unit: 'mcg', concentration: '1' });
  const calc = (p, T) => ({ value: `≈ ${Math.floor(T / 60000)}`, unit: 'mg', curve: [1], nowX: 0.7 }); // every moment differs, so none is deduped
  const s = mk({ widgetKind: 'level', premium: true, level: { protocols: [fast], calc } });
  const from = s.entries.map((e) => e.from - T0);
  assert.deepEqual(from.slice(0, 33), Array.from({ length: 33 }, (_, i) => i * 15 * 60000), 'now, then every 15 min up to 8 h');
  assert.equal(from[33], 9 * 3600000, 'hourly after the 8th hour');
  assert.ok(from.slice(33).every((x, i, a) => i === 0 || x - a[i - 1] === 3600000));
  assert.ok(s.entries.length <= 96 && s.entries.length === 33 + 39, String(s.entries.length));
  assert.equal(s.horizonMs, T0 + 48 * 3600000);
  // the slowest of the selection decides nothing: the FASTEST one does
  const slow = mk({ widgetKind: 'level', premium: true, level: { protocols: [inject, fast], calc } });
  assert.equal(slow.entries[1].from - T0, 15 * 60000);
  // a compound that is not fast keeps hourly entries
  const norm = mk({ widgetKind: 'level', premium: true, level: { protocols: [inject], calc } });
  assert.equal(norm.entries[1].from - T0, 3600000);
});

test('WG-21 shortcuts: the meal button always, the glucose button only with an insulin protocol', () => {
  assert.deepEqual(first(mk({ widgetKind: 'shortcuts' })).buttons.map((b) => b.action), ['food']);
  const ins = base({ id: 7, remote_id: 'i7', is_insulin: 1, insulin_kind: 'basal' });
  const s = mk({ widgetKind: 'shortcuts', protocols: [inject, ins] });
  assert.deepEqual(first(s).buttons.map((b) => b.action), ['food', 'glucose']);
  assert.ok(s.entries[0].actions.glucose.url.endsWith('/glucose'));
});

test('WG-22 lock part: only the time of the next dose, in both name settings, no name, no units', () => {
  for (const showName of [false, true]) {
    const l = mk({ showName }).entries[0].lock;
    assert.equal(l.time, '20:00');
    assert.equal(l.label, 'Próxima dose · 20:00');
    assert.equal(l.title, 'Próxima dose'); // the caption of the Android lock layout, so it never cuts the label
  }
});

test('WG-24 midnight roll: an entry starts at every midnight and the day label changes without the app', () => {
  const s = mk({ logs: [logRow(1, 'Taken', at(15, 13, 0))] });
  const midnight = s.entries.find((e) => e.from === at(16, 0, 0));
  assert.ok(midnight || s.entries.length > 1);
  assert.equal(first(s).when, 'amanhã');
  const later = s.entries.find((e) => e.from > at(16, 0, 0));
  assert.equal(later.view.when, 'hoje');
});

test('entries cover 7 days and never exceed the cap; the horizon is stamped; a snapshot is built for the phone\'s zone', () => {
  const s = mk({ protocols: [oral({ reminder_time: '06:00,10:00,14:00,18:00,22:00', doses_per_day: 5 })] });
  assert.ok(s.entries.length <= 96);
  assert.ok(s.horizonMs > T0);
  assert.equal(s.tz, 'America/Sao_Paulo');
});

test('WG-23 the owner is an opaque tag, never the account id; no email / token / weight / lab / glucose / note anywhere', () => {
  const s = mk();
  const j = JSON.stringify(s);
  assert.equal(j.includes('user-1'), false);
  assert.equal(s.owner, ownerTag('user-1'));
  assert.equal(s.owner.length, 16);
  assert.notEqual(ownerTag('user-1'), ownerTag('user-2'));
  for (const bad of ['@', 'token', 'password', 'weight', 'glucose_value']) assert.equal(j.toLowerCase().includes(bad), false, bad);
});

test('theme and language follow the app choice (R13); an unknown theme falls back to system', () => {
  assert.equal(mk({ theme: 'dark' }).theme, 'dark');
  assert.equal(mk({ theme: 'weird' }).theme, 'system');
  assert.equal(mk({ language: 'fr', t: tFor('fr') }).lang, 'fr');
});

test('only the chosen kind plus the lock part is written; an unknown kind falls back to next', () => {
  assert.equal(mk({ widgetKind: 'today' }).kind, 'today');
  assert.equal(mk({ widgetKind: 'nope' }).kind, 'next');
  assert.equal(first(mk({ widgetKind: 'nope' })).kind, 'next');
});

test('WG-26 the neutral snapshot has no entries and no data of any account', () => {
  const n = neutralSnapshot({ now: T0, tz: 'x', theme: 'light', language: 'pt', t: tFor('pt'), widgetKind: 'next', showName: true, premium: true, secret: 's', owner: 'o' });
  assert.deepEqual(n.entries, []);
  assert.equal(n.premium, false);
  assert.deepEqual(validateSnapshot(n), []);
  assert.equal(n.neutral.body, 'Abra o DoseTrace');
});

test('paused, ended or deleted protocols never reach the widget', () => {
  const dead = [base({ active: 0 }), base({ deleted_at: '2026-12-01' }), base({ ended_at: '2026-12-01' })];
  assert.equal(mk({ protocols: dead }).kind, 'shortcuts'); // WG-46: nothing live to show, so Atalhos
});

test('a protocol made offline has no cloud id yet: its button only opens Today (never a link the app could not resolve)', () => {
  const offline = base({ remote_id: null, client_id: null });
  const e = mk({ protocols: [offline], now: at(15, 19, 30) }).entries[0]; // inside the 2 h window, so only the missing id keeps it from a direct button
  assert.equal(e.view.button.action, 'today');
  assert.equal(e.actions.conclude, undefined);
  assert.deepEqual(validateSnapshot(mk({ protocols: [offline], now: at(15, 19, 30) })), []);
  const withId = mk({ protocols: [base({ remote_id: null, client_id: 'client-9' })], now: at(15, 19, 30) }).entries[0];
  assert.equal(withId.view.button.action, 'conclude', 'a client id is enough');
});

test('a Concluir link drawn as open carries m=o so the handler never writes from it (both platforms); a direct one does not', () => {
  const inj = mk({ now: at(15, 19, 0) });
  assert.match(inj.entries[0].actions.conclude.url, /[?&]m=o(&|$)/);
  const o = mk({ protocols: [oral()], now: at(15, 11, 0) });
  const d = o.entries.find((x) => x.actions.conclude && x.actions.conclude.mode === 'direct');
  assert.doesNotMatch(d.actions.conclude.url, /[?&]m=/);
});

// DI-22 (docs/specs/diario-insulina.md): an insulin has no effect on rings and streaks, and Today's ring leaves it out. The
// widget's count and dots leave it out the same way (same isInsulinProtocol), while the insulin rows stay in the medium list (WG-16).
test('DI-22 Doses de hoje: the count and the dots leave the insulins out, the rows keep them', () => {
  const ins = base({ id: 7, remote_id: 'ins7', name: 'Lantus', is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', dose: null, dose_unit: null, concentration: null });
  const ins2 = base({ id: 8, remote_id: 'ins8', name: 'Novorapid', is_insulin: 1, insulin_kind: 'basal', reminder_time: '13:00', dose: null, dose_unit: null, concentration: null });
  const prots = [inject, oral({ reminder_time: '12:00' }), ins, ins2];
  const logs = [logRow(7, 'Taken', at(15, 7, 31), { dose_amount: 14 }), logRow(2, 'Taken', at(15, 12, 1))];
  const v = first(mk({ widgetKind: 'today', protocols: prots, logs, now: at(15, 14, 0) }));
  assert.equal(v.count, '1 de 2', 'two non-insulin doses, one taken; the taken insulin is not counted');
  assert.deepEqual(v.dots, [true, false], 'one dot per non-insulin dose');
  assert.equal(v.rows.length, 4, 'the list still shows the insulin rows');
  // only insulins today: no count and no dots (never "0 de 0")
  const only = first(mk({ widgetKind: 'today', protocols: [ins], logs: [logRow(7, 'Taken', at(15, 7, 31), { dose_amount: 14 })], now: at(15, 9, 0) }));
  assert.equal(only.state, 'ok');
  assert.equal(only.count, undefined);
  assert.equal(only.dots, undefined);
  assert.equal(only.rows.length, 1);
});

test('a typed dose and a draw volume are never rounded to one decimal (0.25 mg is not 0.3 mg; 0.25 mL is not 0.3 mL)', () => {
  const sema = base({ name: 'Semaglutide', dose: '0.25', dose_unit: 'mg', concentration: '1', concentration_unit: 'mg' });
  const n = first(mk({ protocols: [sema], showName: true }));
  assert.equal(n.volume, '0,25 mL · 25 unidades');
  const small = base({ name: 'Semaglutide', dose: '0.125', dose_unit: 'mg', concentration: '1', concentration_unit: 'mg' });
  assert.equal(first(mk({ protocols: [small], showName: true })).volume, '0,13 mL · 12,5 unidades');
  const pill = oral({ dose: '0.25', dose_unit: 'mg' });
  const d = first(mk({ protocols: [pill] }));
  assert.match(JSON.stringify(d), /0,25 mg/);
  assert.doesNotMatch(JSON.stringify(d), /0,3 mg/);
});

test('quarter-hour Nivel entries also cover a 6 h to 12 h half-life, stay within the 96 cap; 12 h and slower stay hourly', () => {
  // No catalog compound sits between 6 h and 12 h today, so the entry lookup is faked for a fresh load of the builder.
  const S = require('../lib/serumModel');
  const wdPath = require.resolve('../lib/widgetData');
  const origEntry = S.curveEntryOf; const origWd = require.cache[wdPath];
  try {
    for (const [hours, quarter] of [[8, true], [11.9, true], [12, false], [30, false]]) {
      S.curveEntryOf = () => ({ hours });
      delete require.cache[wdPath];
      const wd = require('../lib/widgetData');
      const calc = (p, T) => ({ value: `≈ ${Math.floor(T / 60000)}`, unit: 'mg', curve: [1], nowX: 0.7 });
      const s = wd.buildWidgetSnapshot({
        now: T0, tz: 'America/Sao_Paulo', protocols: [inject], logs: [], vials: [], premium: true, showName: false, widgetKind: 'level', theme: 'system',
        language: 'pt', timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor('pt'), level: { protocols: [inject], calc },
      });
      assert.equal(s.entries[1].from - T0, quarter ? 15 * 60000 : 3600000, `t1/2 ${hours} h`);
      assert.ok(s.entries.length <= wd.MAX_ENTRIES, `${s.entries.length} entries`);
      assert.equal(s.horizonMs, T0 + 48 * 3600000);
    }
  } finally {
    S.curveEntryOf = origEntry;
    delete require.cache[wdPath];
    if (origWd) require.cache[wdPath] = origWd;
  }
});

test('"+N na app" counts only rows that have a publishable number (a depot-only compound is not counted)', () => {
  const ps = [1, 2, 3, 4, 5].map((i) => base({ id: i, remote_id: `q${i}`, name: `Comp ${i}`, color: `#00000${i}` }));
  const calc = (p) => (p.id === 4 ? null : { value: `≈ ${p.id}`, unit: 'mg', curve: [p.id], nowX: 0.7 });
  const v = first(mk({ widgetKind: 'level', premium: true, level: { protocols: ps, calc } }));
  assert.deepEqual(v.levels.map((l) => l.value), ['≈ 1', '≈ 2', '≈ 3']);
  assert.equal(v.more, '+1 no app', 'only Comp 5 did not fit; Comp 4 has no number and is not counted');
  const none = first(mk({ widgetKind: 'level', premium: true, level: { protocols: [ps[0], ps[3]], calc } }));
  assert.equal(none.more, undefined, 'a skipped depot-only row is not "+1"');
});
