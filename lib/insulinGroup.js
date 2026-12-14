'use strict';
// Insulin diary, the Protocols list (docs/specs/diario-insulina.md DI-26; picture screen 5): every active insulin
// shows as ONE grouped card "Insulinas". The data model is unchanged: one protocols row per insulin, each with its
// own page (the "É uma insulina" switch and End live there). Pure CommonJS (node --test).
const { isInsulinProtocol, insulinKindOf } = require('./insulinFlag');
const { isActiveRow } = require('./insulinDiary');
const { sortedDoseTimes, isAsNeeded } = require('./schedule');
const { protocolReminderTimes } = require('./notificationPlan');

// The list split: the insulins (order kept) and everything else (order kept).
function splitInsulins(list) {
  const insulins = [], rest = [];
  for (const p of list || []) (isInsulinProtocol(p) ? insulins : rest).push(p);
  return { insulins, rest };
}

// One line of the group card: its kind, the habitual time ('HH:MM' or null = "Sem horário fixo") and whether a
// reminder is on (a time with the reminder switch off has none).
function groupLines(insulins) {
  return (insulins || []).map((p) => ({
    protocol: p,
    kind: insulinKindOf(p),
    time: isAsNeeded(p) ? null : (sortedDoseTimes(p)[0] || null),
    reminder: protocolReminderTimes(p).length > 0,
  }));
}

// The page "Insulinas" (picture screen 5), Lembretes: one line per insulin, the time only while a reminder is on.
function reminderLines(insulins) {
  return groupLines(insulins).map((l) => ({ protocol: l.protocol, time: l.reminder ? l.time : null }));
}

// The "É uma insulina" line under each switch: the plain line with one insulin, led by its name with several.
function switchSub(sub, name, count) {
  return count > 1 ? name + ' · ' + sub : sub;
}

// The Protocols hub card names (iPhone 2026-12-12): the same split as the list, every active insulin as ONE entry
// (the free limit counts them as one, DI-8), placed where the first insulin was. nameOf(p) = the display name.
function hubEntries(list, nameOf, groupTitle) {
  const out = [];
  let grouped = false;
  for (const p of (list || []).filter(isActiveRow)) {
    if (isInsulinProtocol(p)) {
      if (!grouped) { grouped = true; out.push({ key: 'insulins', name: groupTitle, color: p.color }); }
    } else out.push({ key: p.id, name: nameOf(p), color: p.color });
  }
  return out;
}

module.exports = { hubEntries, splitInsulins, groupLines, reminderLines, switchSub };
