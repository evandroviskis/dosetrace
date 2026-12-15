'use strict';
// The widget tap's real data reads (lib/widgetDeps) over a fake phone database: which dose slot is still open, across
// the UTC date boundary, a protocol found by its cloud id or its client id, and a shared time (WG-40, WG-41, WG-12).
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeActionDeps, makeUndoFollowUp, REPLAN_KEY } = require('../lib/widgetDeps');

// The row shape the real database returns: ISO UTC strings.
const row = (id, pid, atMs, over = {}) => ({ id, protocol_id: pid, outcome: 'Taken', logged_at: new Date(atMs).toISOString(), slot_at: new Date(atMs).toISOString(), sync_status: 'synced', ...over });
function phone({ protos, logs = [], nowMs }) {
  return makeActionDeps({
    now: () => nowMs, ensureDb: () => {}, getLocalDataUserId: () => 'u1',
    getActiveProtocols: () => protos, getProtocolById: (id) => protos.find((p) => p.id === id),
    getLogsSince: () => logs,
  });
}
const base = { user_id: 'u1', active: 1, type: 'oral', start_date: '2026-11-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '2000', dose_unit: 'IU', created_at: new Date(2026, 10, 1).toISOString() };

for (const [zone, hour] of [['America/New_York', 20], ['America/Sao_Paulo', 21], ['Pacific/Auckland', 8]]) {
  test(`${zone}: a dose taken in the local evening is the slot taken, and the next day's slot is open again`, () => {
    process.env.TZ = zone;
    const slot = new Date(2026, 11, 15, hour, 0).getTime();
    const proto = { ...base, id: 2, remote_id: 'rid-2', reminder_time: `${String(hour).padStart(2, '0')}:00` };
    const taken = row(1, 2, slot + 60000);
    const d = phone({ protos: [proto], logs: [taken], nowMs: slot + 120000 });
    assert.equal(d.slotOpen(proto, '2026-12-15', slot, 0, slot + 120000), false, 'already Taken: never a second row');
    const open = phone({ protos: [proto], logs: [], nowMs: slot + 120000 });
    assert.equal(open.slotOpen(proto, '2026-12-15', slot, 0, slot + 120000), true);
    // the next local day: yesterday's evening row (a different UTC date than its local one) must not close today's slot
    const tomorrow = slot + 24 * 3600 * 1000;
    const next = phone({ protos: [proto], logs: [taken], nowMs: tomorrow + 120000 });
    assert.equal(next.slotOpen(proto, '2026-12-16', tomorrow, 0, tomorrow + 120000), true, 'the new day is not blocked by last evening');
  });
}

test('2x/day with the evening taken first: the morning slot is still open, the evening one is not', () => {
  process.env.TZ = 'America/New_York';
  const proto = { ...base, id: 3, remote_id: 'rid-3', doses_per_day: 2, reminder_time: '08:00,20:00' };
  const morning = new Date(2026, 11, 15, 8, 0).getTime();
  const evening = new Date(2026, 11, 15, 20, 0).getTime();
  const eveningRow = row(9, 3, evening, { slot_at: new Date(evening).toISOString() });
  const d = phone({ protos: [proto], logs: [eveningRow], nowMs: evening + 60000 });
  assert.equal(d.slotOpen(proto, '2026-12-15', evening, 1, evening + 60000), false, 'the exact slot is taken');
  assert.equal(d.slotOpen(proto, '2026-12-15', morning, 0, evening + 60000), true, 'the other slot is still open (the old count compared doses, not the slot)');
});

test('findProtocol answers by the cloud id and by the client id, never by a local id; the owner comes from the data', () => {
  const protos = [{ ...base, id: 11, remote_id: 'cloud-1', client_id: null }, { ...base, id: 12, remote_id: null, client_id: 'client-2' }];
  const d = phone({ protos, nowMs: Date.now() });
  assert.equal(d.findProtocol('cloud-1').id, 11);
  assert.equal(d.findProtocol('client-2').id, 12);
  assert.equal(d.findProtocol('11'), null);
  assert.equal(d.localOwner(), 'u1');
});

test('sharesSlot: another active protocol whose open slot is the same time', () => {
  process.env.TZ = 'America/New_York';
  const slot = new Date(2026, 11, 15, 20, 0).getTime();
  const a = { ...base, id: 21, remote_id: 'a' };
  const b = { ...base, id: 22, remote_id: 'b' };
  const c = { ...base, id: 23, remote_id: 'c', reminder_time: '09:00' };
  assert.equal(phone({ protos: [a, b], nowMs: slot - 3600000 }).sharesSlot(a, '2026-12-15', slot), true);
  assert.equal(phone({ protos: [a, c], nowMs: slot - 3600000 }).sharesSlot(a, '2026-12-15', slot), false);
  assert.equal(phone({ protos: [a], nowMs: slot - 3600000 }).sharesSlot(a, '2026-12-15', slot), false, 'a protocol never shares with itself');
});

test('WG-42: a Desfazer in the background re-plans the reminders from the headless path too; the note is only the fallback', async () => {
  const m = new Map(); const log = [];
  const storage = { getItem: async (k) => m.get(k) || null, setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); } };
  const ok = makeUndoFollowUp({ storage, isActive: () => false, replan: async () => { log.push('replan'); }, replanLocal: async () => { log.push('local'); }, notifyDataChanged: () => log.push('notify') });
  await ok.afterUndo();
  assert.deepEqual(log, ['notify', 'local']);
  assert.equal(m.has(REPLAN_KEY), false, 'done in the background: nothing owed');
  const bad = makeUndoFollowUp({ storage, isActive: () => false, replan: async () => {}, replanLocal: async () => { throw new Error('busy'); }, notifyDataChanged: () => {} });
  await bad.afterUndo();
  assert.equal(m.get(REPLAN_KEY), '1', 'failed: the note stays for the next time in front');
});
