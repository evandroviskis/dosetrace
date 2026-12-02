// Underline / line-through that Android actually paints (bug found 2026-12-02).
// Pure: no React Native imports, safe under node --test. CommonJS so `node --test` can require it.
//
// Why: React Native 0.87+ (this app: 0.88.1) paints textDecorationLine on Android in
// ReactTextView.onDraw through CanvasEffectSpans, and only when the TextView already has a Layout.
// Under Fabric the TextView has no Layout when it draws, so every underline and line-through is
// skipped: proven on the dt1 emulator, where the ReactUnderlineSpan is in the text but layout is
// null at draw time, with or without textDecorationColor, minified or not (fixed upstream by
// react-native PR 58847, not in any 0.88 release yet). iOS paints them natively and stays as is.
//
// So on Android components/DecoratedText draws the line itself: it takes the decoration out of the
// Text style and lays thin Views under (or through) each line, placed from onTextLayout
// (whole-text decoration) or from two zero-size inline markers around a nested decorated span.

const DECORATION_KEYS = ['textDecorationLine', 'textDecorationColor', 'textDecorationStyle'];
// Box keys go on the wrapper View, so the Text keeps only what shapes the glyphs and the measured
// lines stay at the Text's own origin.
const BOX_KEYS = [
  'margin', 'marginHorizontal', 'marginVertical', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginStart', 'marginEnd',
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf',
  'width', 'minWidth', 'maxWidth', 'height', 'minHeight', 'maxHeight',
  'position', 'top', 'bottom', 'left', 'right', 'start', 'end', 'zIndex',
];

function flattenStyle(style) {
  if (!style) return {};
  if (Array.isArray(style)) return style.reduce((acc, s) => Object.assign(acc, flattenStyle(s)), {});
  if (typeof style === 'object') return { ...style };
  return {};
}

function decorationOf(style) {
  const f = flattenStyle(style);
  const raw = f.textDecorationLine;
  if (raw === 'underline') return 'underline';
  if (raw === 'line-through') return 'line-through';
  if (raw === 'underline line-through') return 'underline line-through';
  return null;
}

// The native platforms that paint textDecorationLine themselves.
function paintsNatively(os) {
  return os !== 'android';
}

// Splits a Text style for Android: the decoration (kind + colour), the Text's own style without
// it, and the box keys that move to the wrapper. textAlignVertical 'center' becomes the wrapper's
// justifyContent so a minHeight row keeps its text centred.
function splitDecoratedStyle(style) {
  const f = flattenStyle(style);
  const line = decorationOf(f);
  const color = f.textDecorationColor || f.color || null;
  const textStyle = {};
  const boxStyle = {};
  for (const k of Object.keys(f)) {
    if (DECORATION_KEYS.includes(k)) continue;
    if (BOX_KEYS.includes(k)) boxStyle[k] = f[k];
    else if (k === 'textAlignVertical') { if (f[k] === 'center') boxStyle.justifyContent = 'center'; }
    else textStyle[k] = f[k];
  }
  return { line, color, textStyle, boxStyle, fontSize: typeof f.fontSize === 'number' ? f.fontSize : 14 };
}

// Padding inside the Text: onTextLayout lines are measured from the content box, the Text's frame
// from its border box.
function textPadding(style) {
  const f = flattenStyle(style);
  const n = (v) => (typeof v === 'number' ? v : 0);
  const left = n(f.paddingLeft ?? f.paddingStart ?? f.paddingHorizontal ?? f.padding);
  const top = n(f.paddingTop ?? f.paddingVertical ?? f.padding);
  return { left, top };
}

// Thickness and distance below the baseline, close to the iOS underline (about 1 pt, a tenth of
// the font size under the baseline).
// Advance of a space in Roboto, the Android system font, in em.
const SPACE_EM = 0.25;

function lineMetrics(fontSize) {
  const size = typeof fontSize === 'number' && fontSize > 0 ? fontSize : 14;
  return { thickness: 1, under: Math.max(1, Math.round(size * 0.1 * 2) / 2) };
}

function yFor(kind, baseline, xHeight, fontSize) {
  const { under } = lineMetrics(fontSize);
  if (kind === 'line-through') return baseline - (typeof xHeight === 'number' && xHeight > 0 ? xHeight : fontSize * 0.5) * 0.6;
  return baseline + under;
}

function kindsOf(line) {
  if (line === 'underline line-through') return ['underline', 'line-through'];
  return line ? [line] : [];
}

// Whole-text decoration: one rect per laid-out line. lines = onTextLayout's nativeEvent.lines;
// origin = where the Text's content box starts inside the wrapper.
function wholeTextRects(lines, { line, fontSize, origin = { x: 0, y: 0 } }) {
  const out = [];
  if (!Array.isArray(lines)) return out;
  const { thickness } = lineMetrics(fontSize);
  for (const l of lines) {
    if (!l || !(l.width > 0)) continue;
    const text = typeof l.text === 'string' ? l.text : '';
    if (text.trim() === '' && text.length > 0) continue;
    const baseline = typeof l.baseline === 'number' ? l.baseline : l.y + l.height - (l.descender || 0);
    // A wrapped line keeps its trailing space in the measured width; the line stops at the word.
    const trailing = (text.replace(/\n+$/, '').match(/ +$/) || [''])[0].length;
    const width = Math.max(0, l.width - trailing * (fontSize || 14) * SPACE_EM);
    if (!(width > 0)) continue;
    for (const kind of kindsOf(line)) {
      out.push({ kind, left: origin.x + l.x, top: origin.y + yFor(kind, baseline, l.xHeight, fontSize) - thickness / 2, width, height: thickness });
    }
  }
  return out;
}

// Nested span: the zero-size inline markers before and after it give x (and the baseline as y),
// measured against the wrapper (inline views get no onLayout, so they are measured with
// measureLayout); padding = where the Text's content box starts in the wrapper. A span that wraps is drawn to the end of its first line, across full
// middle lines and from the start of its last line.
function spanRects(start, end, lines, { line, fontSize, padding = { left: 0, top: 0 }, offset = { x: 0, y: 0 } }) {
  const out = [];
  if (!start || !end || !Array.isArray(lines) || lines.length === 0) return out;
  const { thickness } = lineMetrics(fontSize);
  const baselines = lines.map((l) => padding.top + (typeof l.baseline === 'number' ? l.baseline : l.y + l.height - (l.descender || 0)));
  const lineAt = (y) => {
    let best = 0;
    for (let i = 1; i < baselines.length; i++) if (Math.abs(baselines[i] - y) < Math.abs(baselines[best] - y)) best = i;
    return best;
  };
  const a = lineAt(start.y);
  const b = lineAt(end.y);
  for (let i = a; i <= b; i++) {
    const l = lines[i];
    const lineLeft = padding.left + l.x;
    const text = typeof l.text === 'string' ? l.text : '';
    const trailing = (text.replace(/\n+$/, '').match(/ +$/) || [''])[0].length;
    const lineRight = lineLeft + Math.max(0, l.width - trailing * (fontSize || 14) * SPACE_EM);
    const x1 = i === a ? start.x : lineLeft;
    const x2 = i === b ? end.x : lineRight;
    if (!(x2 - x1 > 0.5)) continue;
    for (const kind of kindsOf(line)) {
      out.push({ kind, left: offset.x + x1, top: offset.y + yFor(kind, baselines[i], l.xHeight, fontSize) - thickness / 2, width: x2 - x1, height: thickness });
    }
  }
  return out;
}

module.exports = {
  DECORATION_KEYS, BOX_KEYS, flattenStyle, decorationOf, paintsNatively, splitDecoratedStyle,
  textPadding, lineMetrics, wholeTextRects, spanRects,
};
