'use strict';
// Insulin diary, the Protocols list (docs/specs/diario-insulina.md DI-26; picture screen 5): every active insulin
// shows as ONE grouped card "Insulinas". The data model is unchanged: one protocols row per insulin, each with its
// own page (the "É uma insulina" switch and End live there). Pure CommonJS (node --test).
const { isInsulinProtocol, insulinKindOf } = require('./insulinFlag');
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

module.exports = { splitInsulins, groupLines };
