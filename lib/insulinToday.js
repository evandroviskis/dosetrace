'use strict';
// Insulin rows on Today (docs/specs/diario-insulina.md DI-13; approved picture screen 6). Pure CommonJS.
// One row per active insulin, "name · kind": a basal (or premix) with a habitual time reads "Horário habitual
// 07:30" and offers Concluir and Pular until that day is answered; a rapid without a time reads "Unidades a
// cada aplicação" and always offers Concluir (any number a day, DI-22a). Never a ring, streak or Missed row.
const { isInsulinProtocol, insulinKindOf } = require('./insulinFlag');
const { sortedDoseTimes, isAsNeeded } = require('./schedule');

function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

// → { protocol, kind, time ('HH:MM' or null), asNeeded, taken: [{ atMs, units }] (today, oldest first),
//     answered (a Taken or Skipped today on a timed insulin), canTake (Concluir: always, any number a day), canSkip }
function insulinRow(p, logs, nowMs = Date.now()) {
  const now = new Date(nowMs);
  const mine = (logs || []).filter((l) => l && l.protocol_id === p.id && l.sync_status !== 'deleted' && sameDay(new Date(l.logged_at), now));
  const taken = mine.filter((l) => l.outcome === 'Taken').map((l) => ({ atMs: Date.parse(l.logged_at), units: l.dose_amount == null ? null : Number(l.dose_amount) })).sort((a, b) => a.atMs - b.atMs);
  const asNeeded = isAsNeeded(p);
  const time = asNeeded ? null : (sortedDoseTimes(p)[0] || null);
  const answered = !asNeeded && mine.some((l) => l.outcome === 'Taken' || l.outcome === 'Skipped');
  return { protocol: p, kind: insulinKindOf(p), time, asNeeded, taken, answered, canTake: true, canSkip: !asNeeded && !answered };
}

// Today's insulin rows, timed ones by their time first, then the as-needed ones (picture: Lantus 07:30, Humalog).
function insulinRows(protocols, logs, nowMs = Date.now()) {
  const rows = (protocols || []).filter((p) => p && isInsulinProtocol(p) && p.active !== 0 && !p.deleted_at).map((p) => insulinRow(p, logs, nowMs));
  return rows.sort((a, b) => (a.time ? 0 : 1) - (b.time ? 0 : 1) || String(a.time || '').localeCompare(String(b.time || '')) || (a.protocol.id - b.protocol.id));
}

// The slot a Pular writes (a timed insulin: today at its time).
function skipSlotMs(row, nowMs = Date.now()) {
  if (!row || !row.time) return null;
  const [h, m] = row.time.split(':').map(Number);
  const d = new Date(nowMs); d.setHours(h, m, 0, 0);
  return d.getTime();
}

module.exports = { insulinRow, insulinRows, skipSlotMs };
