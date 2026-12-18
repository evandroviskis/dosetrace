'use strict';
// The curve's x-axis under the chart: "−3d" at the left end, "Now" under the Now line, "+30d" at the right end.
// 1.3.3 (found on the Duo, largest text, 2026-12-18): the old rule hid "−3d" when the labels touched and put "Now" at
// a fixed 14 px left of the line, so at a large text size "−3d" vanished and "Now" sat ~50 px right of its line.
// Now every label is placed under its own tick and none is dropped: "Now" is centred on the line (clamped inside the
// row), the ends stay at their edges, and a label that would touch an earlier one moves to the next row down.
// Order of placement (the earlier keeps row 0): left end, right end, Now. Widths are measured on screen;
// 0 = not measured yet (everything on row 0). Pure.
const GAP = 4;
function axisPlacement({ plotW, nowCenter, nowW, leftW, rightW }) {
  const W = plotW > 0 ? plotW : 0;
  const items = [
    { key: 'left', w: leftW > 0 ? leftW : 0, x: 0 },
    { key: 'right', w: rightW > 0 ? rightW : 0, x: Math.max(0, W - (rightW > 0 ? rightW : 0)) },
    { key: 'now', w: nowW > 0 ? nowW : 0, x: 0 },
  ];
  const now = items[2];
  const c = isFinite(nowCenter) ? nowCenter : 0;
  now.x = W > 0 && now.w > 0 ? Math.min(Math.max(0, c - now.w / 2), Math.max(0, W - now.w)) : Math.max(0, c);
  const out = {};
  const rows = [];
  let measured = nowW > 0;
  for (const it of items) {
    let r = 0;
    if (measured && it.w > 0) {
      while ((rows[r] || []).some((o) => it.x < o.x + o.w + GAP && o.x < it.x + it.w + GAP)) r += 1;
    }
    (rows[r] = rows[r] || []).push(it);
    out[it.key] = { x: it.x, row: r };
  }
  out.rows = Math.max(1, rows.length);
  return out;
}
module.exports = { axisPlacement };
