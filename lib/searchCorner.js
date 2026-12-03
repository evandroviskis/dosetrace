// App search entry, B2 (founder 2026-11-04): ONE fixed corner for the magnifier on the five tab
// roots — 8 pt below the status bar (the top safe area), 20 pt from the page's right edge, 44 pt,
// in light and dark, on a phone and on the Fold's left page. Where a tab already has a control in
// that corner (My Protocols "+ Adicionar") the magnifier keeps the corner and the control sits
// immediately to its left, vertically centred with it, 10 pt apart. Pure CommonJS (node --test).
'use strict';

const CORNER = { top: 8, right: 20, size: 44, gap: 10 };

// The header row a tab root draws its title in: the title column takes the room the corner leaves
// (it wraps, never cut), the corner sits at the row's top right.
const HEADER_ROW = { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 };

// The slot's offset inside a header whose top edge sits `headerTop` pt below the top safe area:
// the slot always lands at CORNER.top.
function slotMarginTop(headerTop) {
  return CORNER.top - (Number(headerTop) || 0);
}

// The button's frame on a page `pageWidth` wide (phone width, or the Fold's left page width):
// contentTop / contentRight = where the header row's content box begins below the top safe area and
// ends before the page's right edge (the paddings of the page, the scroll content and the header);
// offsetTop = what the screen tells the slot (SearchCorner offsetTop).
function cornerFrame({ pageWidth, contentTop, contentRight, offsetTop }) {
  return { x: pageWidth - contentRight - CORNER.size, y: contentTop + slotMarginTop(offsetTop), width: CORNER.size, height: CORNER.size };
}

// Whether the title's longest word fits beside the corner slot (sim 2026-11-04: German "Protokolle"
// beside "+ Hinzufügen" did not on a 390 pt phone). When it does not, the title goes under the corner,
// full width, in its own font: it may wrap at a word, never be cut or shrunk. Unknown widths → as drawn.
function titleFits({ pageWidth, wordWidth, slotWidth, sidePadding = CORNER.right, gap = HEADER_ROW.gap }) {
  if (!(wordWidth > 0) || !(slotWidth > 0) || !(pageWidth > 0)) return true;
  return wordWidth <= pageWidth - 2 * sidePadding - gap - slotWidth;
}

// The header when the title goes under the corner: the corner stays first (top right), the title
// below it at full width.
const HEADER_STACKED = { flexDirection: 'column-reverse', alignItems: 'stretch' };
// In a stacked header the title column keeps its own height (a flex: 1 title in a column collapses to 0).
const TITLE_STACKED = { flex: 0, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }; // flex: 0 too: Yoga resolves the basis to 0 while flex > 0

// AS-22: at the largest text sizes a tab title's longest word can be wider than the whole page
// ("Einstellungen"); the title then stops growing at the size where that word still fits (2% air), so a
// word never breaks inside itself. 1 = as the font scale makes it.
function titleScale({ pageWidth, wordWidth, sidePadding = CORNER.right }) {
  const room = pageWidth - 2 * sidePadding;
  if (!(wordWidth > 0) || !(room > 0) || wordWidth <= room) return 1;
  return 0.98 * room / wordWidth;
}

// AS-22 (sim 2026-12-03, largest size, German): "+ Hinzufügen" and the magnifier took 418 pt of a 400 pt
// row. The control left of the magnifier stops growing at the size where the whole corner (its label,
// its own padding, the 10 pt gap and the 44 pt magnifier) still fits the row (2% air); never under the
// default size. Returns the label's maxFontSizeMultiplier, or null when it fits as drawn.
// labelWidth / labelHeight = the label measured uncapped (one line) at the current fontScale.
// Height too (sim 2026-12-03, Portuguese): "+ Adicionar" fit the width but stood 64 pt, and the slot may
// rise only 8 pt (slotLift), so the magnifier dropped 2 pt; the label also stops where the control is
// 60 pt (44 + 2 x 8). The smaller cap wins.
function leadingCap({ pageWidth, labelWidth, labelHeight = null, fontScale, sidePadding = CORNER.right, buttonPadding = 32 }) {
  if (!(pageWidth > 0) || !(fontScale > 0)) return null;
  const room = pageWidth - 2 * sidePadding - buttonPadding - CORNER.gap - CORNER.size;
  const tall = CORNER.size + 2 * CORNER.top;
  const caps = [];
  if (labelWidth > 0 && labelWidth > room) caps.push(fontScale * 0.98 * Math.max(0, room) / labelWidth);
  if (labelHeight > 0 && labelHeight > tall) caps.push(fontScale * 0.98 * tall / labelHeight);
  return caps.length ? Math.max(1, Math.min(...caps)) : null;
}

// AS-1 (sim 2026-12-03, largest size, German): the slot centres the control and the magnifier, so a control
// taller than 44 pt ("+ Hinzufügen" 59.3 pt) pushed the magnifier 7.7 pt down. The slot rises by half the
// excess: the magnifier keeps its frame, the control stays centred on it. Never above the safe area (8 pt).
function slotLift(leadHeight) {
  if (!(leadHeight > CORNER.size)) return 0;
  return Math.min(CORNER.top, (leadHeight - CORNER.size) / 2);
}

// A word never breaks inside itself (coordinator 2026-11-04): a text whose longest word is wider than
// its box stops growing at the size where that word fits (2% air); never under the default size.
// Returns the text's maxFontSizeMultiplier, or null when it fits as drawn.
function wordCap({ boxWidth, wordWidth, fontScale }) {
  if (!(wordWidth > 0) || !(boxWidth > 0) || !(fontScale > 0) || wordWidth <= boxWidth) return null;
  return Math.max(1, fontScale * 0.98 * boxWidth / wordWidth);
}

// The cap measured again (sim 2026-12-03): the system font is drawn wider at small sizes than a straight
// scale-down of its large size predicts ("Kohlenhydrat / e" still split at the first cap). wordWidth = the
// longest word measured AT the cap; when it is still wider than the box, the cap shrinks by the excess
// (2% air); never under the default size.
function refineCap({ cap, boxWidth, wordWidth }) {
  if (!(cap > 0) || !(wordWidth > 0) || !(boxWidth > 0)) return cap;
  return Math.max(1, cap * Math.min(1, 0.98 * boxWidth / wordWidth));
}

// A word that cannot fit its box even at the default size ("Kostenlo / s" in the 62-pt column of the Grátis e
// Premium sheet, iPhone, German, normal text size, 2026-12-03): where a text allows it (WholeWordText minScale,
// narrow table cells only), it is drawn a little smaller, at the size where the word fits (2% air), never
// under minScale. wordWidth = the word as drawn at fontScale (already limited by the text's maxScale). Returns
// the factor for the text's own font size (with the cap at 1 above the default size), or null: it fits, or
// the cap alone makes it fit (wordCap), or no minScale.
function wordShrink({ boxWidth, wordWidth, fontScale, minScale }) {
  if (!(minScale > 0 && minScale < 1) || !(wordWidth > 0) || !(boxWidth > 0) || !(fontScale > 0) || wordWidth <= boxWidth) return null;
  const at = fontScale * 0.98 * boxWidth / wordWidth; // the multiplier of the plain font size where the word fits
  if (fontScale > 1 && at >= 1) return null;
  return Math.max(minScale, at / Math.min(1, fontScale));
}

// The shrink measured again (the font is drawn wider at smaller sizes): wordWidth = the word at the shrink;
// still wider than the box → smaller by the excess (2% air); never under minScale.
function refineShrink({ shrink, boxWidth, wordWidth, minScale }) {
  if (!(shrink > 0) || !(wordWidth > 0) || !(boxWidth > 0)) return shrink;
  return Math.max(minScale || 0, shrink * Math.min(1, 0.98 * boxWidth / wordWidth));
}

// A measure belongs to the font scale it was taken at (sim 2026-12-03: the system text size changed while
// the app ran and WholeWordText kept the widths of the old size). m = { w, k: fontScale }; another scale → null.
function measureAt(m, fontScale) {
  return m && m.k === fontScale ? m.w : null;
}

// The tiles of one group share one size (goal tiles each shrank on their own at the largest size, sim
// 2026-12-03): the smallest cap any of them needs, or null when none needs one.
function groupCap(caps) {
  const ks = (caps || []).filter((k) => typeof k === 'number' && k > 0);
  return ks.length ? Math.min(...ks) : null;
}

// The room a text's lines get inside its own box: the laid-out width less its side padding and borders
// (a label with paddingHorizontal still split "carboidrato / s" at the cap, sim 2026-12-03). A percentage
// is not read. style = the flattened style.
function textRoom(width, style) {
  const st = style || {};
  const n = (...vs) => { for (const v of vs) if (v != null) return typeof v === 'number' ? v : 0; return 0; };
  const left = n(st.paddingLeft, st.paddingStart, st.paddingHorizontal, st.padding) + n(st.borderLeftWidth, st.borderStartWidth, st.borderWidth);
  const right = n(st.paddingRight, st.paddingEnd, st.paddingHorizontal, st.padding) + n(st.borderRightWidth, st.borderEndWidth, st.borderWidth);
  return Math.max(0, width - left - right);
}

// The plain words of a text's children (strings, numbers and the pieces nested in it, e.g. a marked
// number inside a sentence), for WholeWordText's measure. Nothing else (null, false) counts.
function plainWords(children) {
  if (children == null || children === false || children === true) return '';
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(plainWords).join('');
  if (typeof children === 'object' && children.props) return plainWords(children.props.children);
  return '';
}

// The tab bar (sim 2026-12-03, largest size: "Pr…", "Ev…", "Aju…"): a label stops growing where the
// whole label fits its tab on one line and fits the lens under the icon (2% air); never under the default
// size. labelWidth / labelHeight = the label measured uncapped on one line; roomHeight = the lens height
// left under the icon. Returns the label's maxFontSizeMultiplier, or null when it fits as drawn.
function tabLabelCap({ tabWidth, labelWidth, labelHeight, roomHeight, fontScale }) {
  if (!(tabWidth > 0) || !(fontScale > 0)) return null;
  const caps = [];
  if (labelWidth > tabWidth) caps.push(fontScale * 0.98 * tabWidth / labelWidth);
  if (roomHeight > 0 && labelHeight > roomHeight) caps.push(fontScale * 0.98 * roomHeight / labelHeight);
  return caps.length ? Math.max(1, Math.min(...caps)) : null;
}

// AS-18 / BK-10: one column with the app search as a tab's right page ('search', SearchCorner
// SEARCH_PAGE) = the window folded with it open: it moves to the phone search screen. A rule on the
// state, not on a remembered book → one-column change: Ajustes, Meus protocolos and Corpo mount a new
// SearchCorner when they fold (two header trees), and that one never saw the change (Fold 2026-12-02).
function foldMovesSearch({ book, sel } = {}) {
  return !book && sel === 'search';
}

module.exports = { foldMovesSearch, CORNER, HEADER_ROW, HEADER_STACKED, TITLE_STACKED, slotMarginTop, cornerFrame, titleFits, titleScale, leadingCap, wordCap, slotLift, plainWords, tabLabelCap, refineCap, textRoom, measureAt, groupCap, wordShrink, refineShrink };
