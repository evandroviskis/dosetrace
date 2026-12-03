// The date and time wheels of the add / edit protocol steps (My Protocols part 18, the
// prototype wheelCols()): three columns with the chosen row in the middle. Pure values only
// (CommonJS, unit-testable); screens/components/ProtocolParts.js DTWheel draws them.

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function daysIn(y, m) { return new Date(y, m + 1, 0).getDate(); }

// Date: month (short names, e.g. "Sep"), day, year. A start date may be years back (a
// protocol started long ago) or a little ahead, so the years run from 10 back to 2 ahead,
// always including the chosen year.
// opts (A-121 SG-8, the end-date wheel only; the other uses keep the default): minISO = the first
// day that can be chosen (no year before it; dateAfter never goes below it), yearsAhead = how far
// the years run (the end date: 5).
function dateColumns(iso, now, monthLabels, opts = {}) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(iso || '');
  const y = ok ? Number(iso.slice(0, 4)) : now.getFullYear();
  const m = ok ? Number(iso.slice(5, 7)) - 1 : now.getMonth();
  const d = ok ? Number(iso.slice(8, 10)) : now.getDate();
  const minY = /^\d{4}-\d{2}-\d{2}$/.test(opts.minISO || '') ? Number(opts.minISO.slice(0, 4)) : null;
  const ahead = Number.isFinite(opts.yearsAhead) ? opts.yearsAhead : 2;
  const y0 = minY != null ? Math.min(minY, y) : Math.min(now.getFullYear() - 10, y);
  const y1 = Math.max(now.getFullYear() + ahead, y);
  const years = [];
  for (let k = y0; k <= y1; k++) years.push(k);
  const days = [];
  for (let k = 1; k <= daysIn(y, m); k++) days.push(k);
  // kind: what the column holds, its name for VoiceOver / TalkBack (WheelColumn, i18n wheel_<kind>).
  return [
    { kind: 'month', values: monthLabels.map(String), index: m },
    { kind: 'day', values: days.map(String), index: Math.min(d, days.length) - 1 },
    { kind: 'year', values: years.map(String), index: years.indexOf(y) },
  ];
}

// The date after turning one column; the day is clamped to the month (Feb 31 → Feb 28/29).
function dateAfter(iso, now, col, index, opts = {}) {
  const cols = dateColumns(iso, now, Array.from({ length: 12 }, (_, i) => String(i)), opts);
  let m = cols[0].index, d = cols[1].index + 1, y = Number(cols[2].values[cols[2].index]);
  if (col === 0) m = Math.max(0, Math.min(11, index));
  if (col === 1) d = index + 1;
  if (col === 2) y = Number(cols[2].values[Math.max(0, Math.min(cols[2].values.length - 1, index))]);
  d = Math.max(1, Math.min(d, daysIn(y, m)));
  const out = `${y}-${pad2(m + 1)}-${pad2(d)}`;
  // The wheel cannot settle before its first valid day (SG-13): it snaps back to it.
  if (/^\d{4}-\d{2}-\d{2}$/.test(opts.minISO || '') && out < opts.minISO) return opts.minISO;
  return out;
}

// Time: hour, minute (every minute, as the old picker allowed) and AM/PM on a 12-hour
// clock; hour and minute on a 24-hour clock. `dayParts` = the locale's [AM, PM] words.
function timeColumns(hhmm, h12, dayParts) {
  const [H, M] = String(hhmm || '12:00').split(':').map(Number);
  const mins = [];
  for (let k = 0; k < 60; k++) mins.push(pad2(k));
  if (h12) {
    const hrs = [];
    for (let k = 1; k <= 12; k++) hrs.push(String(k));
    return [
      { kind: 'hour', values: hrs, index: ((H + 11) % 12) },
      { kind: 'minute', values: mins, index: M },
      { kind: 'dayPart', values: dayParts, index: H >= 12 ? 1 : 0 },
    ];
  }
  const hrs = [];
  for (let k = 0; k < 24; k++) hrs.push(pad2(k));
  return [{ kind: 'hour', values: hrs, index: H }, { kind: 'minute', values: mins, index: M }];
}

function timeAfter(hhmm, h12, col, index) {
  let [H, M] = String(hhmm || '12:00').split(':').map(Number);
  if (col === 1) M = Math.max(0, Math.min(59, index));
  if (h12) {
    const pm = H >= 12;
    if (col === 0) H = (index + 1) % 12 + (pm ? 12 : 0);
    if (col === 2) H = (H % 12) + (index === 1 ? 12 : 0);
  } else if (col === 0) H = Math.max(0, Math.min(23, index));
  return `${pad2(H)}:${pad2(M)}`;
}

// What a wheel column does when a scroll comes to rest at offset y (rows `row` high).
// A scroll the app started itself after a tap (fromTap) is never a new choice: iOS can
// report its end one row past the tapped row (2026-10-03: tap 2027 → 2028), so the
// tapped row stays chosen and the column is put back on it. A user's swipe picks the row
// it stops on. → { pick: rowIndex | null, snapTo: rowIndex | null }
function wheelSettle({ y, row, count, lastSent, fromTap }) {
  const i = Math.max(0, Math.min(count - 1, Math.round(y / row)));
  if (fromTap) return { pick: null, snapTo: i === lastSent ? null : lastSent };
  return { pick: i === lastSent ? null : i, snapTo: null };
}

// The person's hand on a wheel (manual-form-no-default-time MF-15 / MF-16). touched: a drag, a
// row tap or a VoiceOver adjust happened since the wheel opened, even one that ended on the same
// row. moving: the columns whose drag or momentum has not come to rest yet (their value is not
// settled, so Done must wait). Events from DTWheel's onInteract: 'dragStart', 'momentumStart',
// 'settled', 'tap'.
const WHEEL_IDLE = Object.freeze({ touched: false, moving: Object.freeze([]) });
function wheelMotion(state, event, col = 0) {
  const s = state || WHEEL_IDLE;
  const moving = new Set(s.moving);
  if (event === 'dragStart' || event === 'momentumStart') moving.add(col);
  else if (event === 'settled') moving.delete(col);
  const touched = s.touched || event === 'dragStart' || event === 'momentumStart' || event === 'tap';
  return { touched, moving: [...moving].sort((a, b) => a - b) };
}

module.exports = { dateColumns, dateAfter, timeColumns, timeAfter, wheelSettle, WHEEL_IDLE, wheelMotion };
