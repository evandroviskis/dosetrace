'use strict';
// My Body rules (docs/specs/my-body.md). Pure (node --test); the screens only draw them.
// Everything here SHOWS the user's own records — counts, the names and dates they typed.
// Nothing is interpreted, ranked or advised. (The lab cards: lib/labReports.js.)

// MB2-2 (A-125): the Vaccines tile names the latest vaccine — the newest date given, the one
// added last on the same day; a vaccine without a date only when none has one. The date is the
// one the user typed; never a schedule.
function latestVaccine(list) {
  const day = (v) => (typeof v.date_given === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v.date_given) ? v.date_given.slice(0, 10) : '');
  let best = null;
  for (const v of Array.isArray(list) ? list : []) {
    if (!v) continue;
    if (!best) { best = v; continue; }
    const dv = day(v), db = day(best);
    if (dv !== db ? dv > db : String(v.created_at || '') > String(best.created_at || '')) best = v;
  }
  return best ? { name: best.name, date: day(best) || null } : null;
}

// MB-9: Export only when there is something to export (prototype labsScreen / vaxScreen):
// the Lab test journal with any test or vaccine, the Vaccine journal with a vaccine.
function exportVisible(screen, { tests = 0, vaccines = 0 } = {}) {
  if (screen === 'vaccines') return vaccines > 0;
  if (screen === 'labs') return tests > 0 || vaccines > 0;
  return false;
}

// MB-21: Save on the vaccine sheet needs a name.
function vaccineNameMissing(name) { return !String(name == null ? '' : name).trim(); }

// MB-18 / MB-22: the delete questions (prototype mdel / vaxdel copy).
function deleteValueCopy(t, marker, dateText) {
  return {
    title: t('blood_value_delete_title'),
    body: t('blood_value_delete_body').replace('{marker}', marker).replace('{date}', dateText),
  };
}
function deleteVaccineCopy(t, name) {
  return { title: t('vax_delete_title'), body: t('vax_delete_body').replace('{name}', name) };
}

// DI-24 (docs/specs/diario-insulina.md, picture docs/design/diario-insulina-meu-corpo.html option A): the
// Insulin and glucose diary card shows only when the account has an insulin protocol (active or ended) or any
// diary row. Its one line is the last entry time and the count of the week, never a glucose number.
const { isInsulinProtocol } = require('./insulinFlag');
const { hubSummary } = require('./insulinDiary');
const { formatDate } = require('./localeFormat');

function insulinCardShown({ protocols = [], rows = [] } = {}) {
  return (rows || []).length > 0 || (protocols || []).some(isInsulinProtocol);
}

function insulinCardLine({ rows = [], nowMs = Date.now(), t, language, timeText = (hhmm) => hhmm } = {}) {
  const sum = hubSummary(rows, nowMs);
  if (!sum) return t('ins_hub_empty');
  const last = new Date(sum.lastMs);
  const now = new Date(nowMs);
  const pad = (n) => String(n).padStart(2, '0');
  const time = timeText(`${pad(last.getHours())}:${pad(last.getMinutes())}`);
  const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((dayOf(now) - dayOf(last)) / 86400000);
  let when;
  if (diff === 0) when = t('ins_when_today').replace('{time}', time);
  else if (diff === 1) when = t('ins_when_yesterday').replace('{time}', time);
  else when = t('ins_when_date').replace('{date}', formatDate(last, language, 'dayMonthAuto', now)).replace('{time}', time);
  return t('ins_hub_last').replace('{when}', when).replace('{n}', String(sum.weekCount));
}

module.exports = { insulinCardShown, insulinCardLine, latestVaccine, exportVisible, vaccineNameMissing, deleteValueCopy, deleteVaccineCopy };
