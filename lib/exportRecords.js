// Build portable health-record exports (CSV + print-ready HTML) from the user's
// own data — with the user choosing exactly what goes in the report. Pure string
// builders, no RN/Expo imports, so they're unit-testable; the screen writes the
// returned string to a file and shares it.
//
// These are the USER'S records, reformatted for portability. Nothing is
// interpreted, flagged, or scored — values are reproduced as entered.
// CommonJS so `node --test` can require it; Metro imports it fine.
// A-203: a result with a sign or in words is exported exactly as the app shows it (lib/labValue).
const { labExportValue, chartPoints } = require('./labValue');
const { BOM, csvSep, csvGuard } = require('./csvSafe');

// Merge naming variants of a marker (case / punctuation / word order) into one
// series, e.g. "Testosterone, Total" ⇄ "Total Testosterone".
// The text key: case, punctuation and word order merged.
function markerTextKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[.,;:()/\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .sort()
    .join(' ');
}

// The marker key every screen groups, stars and searches by (2026-12-06, Website session): a name in any
// language column of lib/markerNames, or of a synonym row sharing a name with it, is one marker, so
// "Testosterona total" and "Total Testosterone" are one chart. Other names keep their text key.
// (markerNames is required here, not at the top, because it reads markerTextKey from this file.)
function canonicalMarker(name) {
  const k = markerTextKey(name);
  return require('./markerNames').markerGroupKey(k) || k;
}

// Group raw biomarker rows into per-marker series (values over time, oldest →
// newest). Display name = the user's most recent label for that marker.
// A-207: opts.language shows each name in the app's language (lib/markerNames; required here, not at
// the top, because markerNames reads markerTextKey from this file).
// DV-074: one order for a marker's readings — the report date, then the batch (created_at), so the newest batch
// of the newest day is the latest on the marker screen, the hub and the export alike.
function byReportThenBatch(a, b) {
  if (a.report_date !== b.report_date) return a.report_date < b.report_date ? -1 : 1;
  const ca = String(a.created_at || ''), cb = String(b.created_at || '');
  return ca < cb ? -1 : ca > cb ? 1 : 0;
}

function markerSeries(biomarkers, opts) {
  const { markerLabel } = require('./markerNames');
  const byKey = {};
  for (const r of biomarkers || []) (byKey[canonicalMarker(r.marker)] ||= []).push(r);
  return Object.entries(byKey).map(([key, rs]) => {
    const sorted = rs.slice().sort(byReportThenBatch);
    const latest = sorted[sorted.length - 1];
    return {
      key,
      display: opts && opts.language ? markerLabel(latest.marker, opts.language) : latest.marker,
      unit: latest.unit || '',
      // A-203: the sign and the words travel with each reading.
      points: sorted.map(r => ({ date: r.report_date, value: r.value, unit: r.unit, qualifier: r.qualifier ?? null, value_text: r.value_text ?? null })),
    };
  }).sort((a, b) => a.display.localeCompare(b.display));
}

const fmtNum = n => (Number.isFinite(n) ? String(Number(Number(n).toFixed(2))) : String(n));

// ── CSV ──────────────────────────────────────────────────────────────
function csvEscape(v, sep = ',') {
  if (v == null) return '';
  const s = String(v);
  return (s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes(sep)) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvRow(fields, sep = ',') { return fields.map((v) => csvEscape(v, sep)).join(sep); }

// opts: { labels, selectedMarkers?: Set<key>, selectedVaccineIds?: Set<id> }
// A null/absent selection means "include everything".
function buildRecordsCSV(data, opts) {
  const labels = opts.labels;
  const selM = opts.selectedMarkers || null;
  const selV = opts.selectedVaccineIds || null;
  const lines = [];
  const sep = csvSep(opts && opts.language);
  const row = (fields) => csvRow(fields, sep);

  const series = markerSeries(data.biomarkers, { language: opts && opts.language }).filter(s => !selM || selM.has(s.key));
  lines.push(labels.labsHeading);
  lines.push(row([labels.colMarker, labels.colDate, labels.colValue, labels.colUnit]));
  for (const s of series) {
    for (const p of s.points) lines.push(row([csvGuard(s.display), p.date, labExportValue(p), csvGuard(p.unit)]));
  }

  const vax = [...(data.vaccines || [])]
    .filter(v => !selV || selV.has(v.id))
    .sort((a, b) => ((a.date_given || '') < (b.date_given || '') ? 1 : -1));
  lines.push('');
  lines.push(labels.vaccinesHeading);
  // DV-079: every field the person typed (manufacturer, dose number, lot, provider, location).
  lines.push(row([labels.colVaccine, labels.colGiven, labels.colNextDue, labels.colManufacturer, labels.colDose, labels.colLot, labels.colProvider, labels.colLocation, labels.colNotes]));
  for (const v of vax) lines.push(row([v.name, v.date_given, v.next_due, v.manufacturer, v.dose_number, v.batch_lot, v.provider, v.location, v.notes].map((x, i) => (i === 1 || i === 2 ? x : csvGuard(x)))));

  return BOM + lines.join('\n');
}

// ── HTML (for expo-print → PDF) ──────────────────────────────────────
function htmlEscape(v) {
  if (v == null) return '';
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// A neutral inline SVG trend line for one marker (no bands, no flags, no colors
// beyond a single line). Needs ≥2 points — only readings with a number (A-203: a word result is
// never a point; the caller passes chartPoints).
function svgCurve(points) {
  const W = 520, H = 150, PAD = 22, GUT = 46;
  const vals = points.map(p => p.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const span = hi - lo, plotW = W - GUT, usableH = H - PAD * 2, n = points.length;
  const xy = points.map((p, i) => ({
    x: (plotW * i) / (n - 1),
    y: PAD + usableH * (1 - (p.value - lo) / span),
  }));
  const poly = xy.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const dots = xy.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#185FA5"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" xmlns="http://www.w3.org/2000/svg">
    <polyline points="${poly}" fill="none" stroke="#185FA5" stroke-width="2"/>${dots}
    <text x="${W - GUT + 6}" y="${PAD + 4}" font-size="12" fill="#999">${htmlEscape(fmtNum(hi))}</text>
    <text x="${W - GUT + 6}" y="${H - PAD + 4}" font-size="12" fill="#999">${htmlEscape(fmtNum(lo))}</text>
  </svg>`;
}

// opts: { labels, title, exportedOn, disclaimer, formatDate?, selectedMarkers?, selectedVaccineIds?, nameLine? }
// nameLine (docs/specs/adherence-report.md AR-20): "Nome: Marina Costa Silva" — the full name only, never the nickname;
// absent → no name line.
function buildRecordsHTML(data, opts) {
  const { labels, title, exportedOn, disclaimer } = opts;
  const fmt = typeof opts.formatDate === 'function' ? opts.formatDate : (d => d);
  const selM = opts.selectedMarkers || null;
  const selV = opts.selectedVaccineIds || null;

  const series = markerSeries(data.biomarkers, { language: opts && opts.language }).filter(s => !selM || selM.has(s.key));
  const labsSection = series.length === 0
    ? `<p class="empty">${htmlEscape(labels.noLabs)}</p>`
    : series.map(s => `
        <div class="marker">
          <h3>${htmlEscape(s.display)}${s.unit ? ` <span class="unit">(${htmlEscape(s.unit)})</span>` : ''}</h3>
          ${chartPoints(s.points).length >= 2 ? svgCurve(chartPoints(s.points)) : ''}
          <table>
            <thead><tr><th>${htmlEscape(labels.colDate)}</th><th>${htmlEscape(labels.colValue)}</th><th>${htmlEscape(labels.colUnit)}</th></tr></thead>
            <tbody>
              ${s.points.slice().reverse().map(p => `<tr><td>${htmlEscape(fmt(p.date))}</td><td class="num">${htmlEscape(labExportValue(p))}</td><td>${htmlEscape(p.unit)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>`).join('');

  const vax = [...(data.vaccines || [])]
    .filter(v => !selV || selV.has(v.id))
    .sort((a, b) => ((a.date_given || '') < (b.date_given || '') ? 1 : -1));
  const vaxSection = vax.length === 0
    ? `<p class="empty">${htmlEscape(labels.noVaccines)}</p>`
    : `<table>
        <thead><tr><th>${htmlEscape(labels.colVaccine)}</th><th>${htmlEscape(labels.colGiven)}</th><th>${htmlEscape(labels.colNextDue)}</th><th>${htmlEscape(labels.colManufacturer)}</th><th>${htmlEscape(labels.colDose)}</th><th>${htmlEscape(labels.colLot)}</th><th>${htmlEscape(labels.colProvider)}</th><th>${htmlEscape(labels.colLocation)}</th><th>${htmlEscape(labels.colNotes)}</th></tr></thead>
        <tbody>
          ${vax.map(v => `<tr><td>${htmlEscape(v.name)}</td><td>${htmlEscape(fmt(v.date_given))}</td><td>${htmlEscape(v.next_due ? fmt(v.next_due) : '')}</td><td>${htmlEscape(v.manufacturer)}</td><td>${htmlEscape(v.dose_number == null ? '' : String(v.dose_number))}</td><td>${htmlEscape(v.batch_lot)}</td><td>${htmlEscape(v.provider)}</td><td>${htmlEscape(v.location)}</td><td>${htmlEscape(v.notes)}</td></tr>`).join('')}
        </tbody>
      </table>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1a1a1a; padding: 28px; font-size: 13px; }
    h1 { font-size: 20px; margin: 0 0 2px; }
    h2 { font-size: 15px; margin: 26px 0 8px; border-bottom: 2px solid #185FA5; padding-bottom: 4px; color: #185FA5; }
    h3 { font-size: 14px; margin: 16px 0 6px; color: #222; }
    h3 .unit { color: #888; font-weight: 400; font-size: 12px; }
    .name { font-size: 13px; color: #1a1a1a; margin: 2px 0 2px; }
    .meta { color: #888; font-size: 11px; margin-bottom: 4px; }
    .disclaimer { color: #888; font-size: 10px; margin-top: 6px; font-style: italic; }
    .marker { margin-bottom: 18px; page-break-inside: avoid; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0 8px; }
    th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #e6e6e6; }
    th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; color: #999; }
    .empty { color: #999; font-style: italic; }
    svg { margin: 4px 0; }
  </style></head><body>
    <h1>${htmlEscape(title)}</h1>
    ${opts.nameLine ? `<div class="name">${htmlEscape(opts.nameLine)}</div>` : ''}
    <div class="meta">${htmlEscape(exportedOn)}</div>
    <div class="disclaimer">${htmlEscape(disclaimer)}</div>
    <h2>${htmlEscape(labels.labsHeading)}</h2>
    ${labsSection}
    <h2>${htmlEscape(labels.vaccinesHeading)}</h2>
    ${vaxSection}
  </body></html>`;
}

module.exports = { byReportThenBatch, canonicalMarker, markerTextKey, markerSeries, csvEscape, csvRow, buildRecordsCSV, buildRecordsHTML };
