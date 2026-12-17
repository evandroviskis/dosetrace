'use strict';
// Shared rules of every CSV the app exports (insulin diary, records). Pure CommonJS.
// - Separator: the languages with a decimal comma (pt, es, fr, de, it) write ";" (Excel there reads a comma
//   as the decimal mark and would break the columns); English writes ",".
// - A UTF-8 byte order mark first, so Excel opens the accents right.
// - A text cell that starts with = + - @ (or a tab / carriage return) gets an apostrophe in front, so a
//   spreadsheet never runs it as a formula (CSV injection).
const BOM = '\uFEFF';
function csvSep(language) { return ['pt', 'es', 'fr', 'de', 'it'].includes(language) ? ';' : ','; }
function csvGuard(v) {
  const s = v == null ? '' : String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
// RFC 4180 quoting: a value in quotes when it holds the separator, a quote or a line break.
function csvQuote(v, sep = ',') {
  const s = v == null ? '' : String(v);
  return (s.includes('"') || s.includes('\r') || s.includes('\n') || s.includes(sep)) ? `"${s.replace(/"/g, '""')}"` : s;
}
module.exports = { BOM, csvSep, csvGuard, csvQuote };
