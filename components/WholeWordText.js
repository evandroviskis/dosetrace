// A text whose words never break inside themselves (coordinator 2026-11-04; found on the iPhone simulator
// 2026-12-03 at the largest text size: the My Protocols cards split "Protoko / lle", the search results
// and the privacy policy "Datenschut / zrichtlinie"). It measures its longest word in its own style
// (WordsMeasure, out of the flow) and its own box; when the word is wider than the box, the text stops
// growing at the size where the word fits (lib/searchCorner wordCap), never under the default size.
// Below that size it is a plain Text that wraps at words.
// words: the plain text, when the pieces' own words are not the text (lib/searchCorner plainWords reads
// strings, numbers and nested pieces; swept across the app 2026-12-03); maxScale: a bar's own ceiling
// (sheet titles stop at 1.4x), applied to the text and to the measure alike.
// A number and its unit are joined by a no-break space in what it shows ("35 / g" wrapped apart, sim
// 2026-12-03; lib/textBreaks joinUnits): its strings and the strings of a piece inside it. Display only.
// measureStyle: the style its words are measured in (a tile measures in its selected, bold style, so a tap
// never changes the size); group: a useCapGroup() shared by tiles that show one size.
// minScale (< 1, narrow table cells only): when the longest word cannot fit its box even at the default size,
// the text is drawn a little smaller, where the word fits, never under minScale ("Kostenlo / s" in the 62-pt
// column of the Grátis e Premium sheet, iPhone, German, normal size, 2026-12-03; lib/searchCorner wordShrink).
// Without it nothing is measured at the default size (no cost for the rest of the app).
import { useState, useEffect, useCallback, useMemo, isValidElement, cloneElement } from 'react';
import { Text, StyleSheet } from 'react-native';
import { useWindowSize } from '../lib/windowSize';
import { WordsMeasure } from './SearchCorner';
import { wordCap, plainWords, refineCap, textRoom, measureAt, groupCap, wordShrink, refineShrink } from '../lib/searchCorner';
import { joinUnits } from '../lib/textBreaks';

const joinedUnits = (c) => (typeof c === 'string' ? joinUnits(c)
  : Array.isArray(c) ? c.map(joinedUnits)
    : isValidElement(c) && typeof c.props.children === 'string' ? cloneElement(c, null, joinUnits(c.props.children))
      : c);

// The tiles of one group share ONE size (goal tiles at the largest size each shrank on their own, sim
// 2026-12-03): every WholeWordText given the same group reports the cap it needs, and each shows the smallest
// (lib/searchCorner groupCap). const tileGroup = useCapGroup(); <WholeWordText group={tileGroup}>.
let groupSeq = 0;
export function useCapGroup() {
  const [caps, setCaps] = useState({});
  const report = useCallback((id, k) => setCaps((m) => (m[id] === k ? m : { ...m, [id]: k })), []);
  const drop = useCallback((id) => setCaps((m) => {
    if (!(id in m)) return m;
    const n = { ...m };
    delete n[id];
    return n;
  }), []);
  const cap = groupCap(Object.values(caps));
  return useMemo(() => ({ report, drop, cap }), [report, drop, cap]);
}

export default function WholeWordText({ style, children, words = null, maxScale = undefined, minScale = undefined, measureStyle = null, group = null, onLayout: onLayoutProp, ...rest }) {
  const text = joinUnits(words != null ? String(words) : plainWords(children));
  const shown = joinedUnits(children);
  // The font scale through a hook: the text draws again when the system text size changes while the app
  // runs (sim 2026-12-03), and every measure below belongs to the scale it was taken at (measureAt).
  const fontScale = Math.min(useWindowSize().fontScale || 1, maxScale || Infinity);
  const [boxAt, setBoxAt] = useState(null);
  const [wordAt, setWordAt] = useState(null);
  const boxWidth = measureAt(boxAt, fontScale);
  const wordWidth = measureAt(wordAt, fontScale);
  // At the default size or below a cap could never apply (never under the default size): no measure.
  const scaled = fontScale > 1 && text.length > 0;
  // minScale: the word is measured at the default size too (it may not fit even there).
  const measuring = scaled || (minScale > 0 && minScale < 1 && text.length > 0);
  // The first cap scales the measured word down; the word is then measured again at that cap (the font is
  // wider when small) and the cap corrected once (lib/searchCorner refineCap).
  const [capAt, setCapAt] = useState(null);
  const atCap = capAt && capAt.s === fontScale ? capAt : null;
  const first = scaled ? wordCap({ boxWidth, wordWidth, fontScale }) : null;
  const cap = first ? refineCap({ cap: first, boxWidth, wordWidth: atCap && atCap.k === first ? atCap.w : null }) : undefined;
  // In a group: the smallest cap any member needs (its own cap never reads the group's: no feedback).
  const [id] = useState(() => `g${++groupSeq}`);
  const report = group ? group.report : null;
  const drop = group ? group.drop : null;
  useEffect(() => { if (report) report(id, cap ?? null); }, [report, id, cap]);
  useEffect(() => (drop ? () => drop(id) : undefined), [drop, id]);
  const shownCap = group && group.cap != null ? Math.min(group.cap, cap || Infinity) : cap;
  const measured = measureStyle || style;
  // Under the default size (minScale): the font size where the word fits, measured again once at that size.
  const [shrinkAt, setShrinkAt] = useState(null);
  const firstShrink = measuring ? wordShrink({ boxWidth, wordWidth, fontScale, minScale }) : null;
  const atShrink = shrinkAt && shrinkAt.s === fontScale && shrinkAt.k === firstShrink ? shrinkAt.w : null;
  const shrink = firstShrink ? refineShrink({ shrink: firstShrink, boxWidth, wordWidth: atShrink, minScale }) : null;
  const flat = StyleSheet.flatten(style) || {};
  const flatMeasured = StyleSheet.flatten(measured) || {};
  const smaller = (st, k) => (k ? { fontSize: (st.fontSize || 14) * k, ...(st.lineHeight ? { lineHeight: st.lineHeight * k } : null) } : null);
  const shrunkStyle = smaller(flat, shrink);
  const onShrinkWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && !(shrinkAt && shrinkAt.k === firstShrink && shrinkAt.s === fontScale && shrinkAt.w === w)) setShrinkAt({ k: firstShrink, s: fontScale, w });
  };
  const onWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && w !== wordWidth) setWordAt({ w, k: fontScale });
  };
  const onCapWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && !(atCap && atCap.k === first && atCap.w === w)) setCapAt({ k: first, s: fontScale, w });
  };
  // A box that hugs its text (a bar title) narrows once capped: only a wider box re-opens the cap, so
  // the cap never spirals down. A box measured at another size is unknown (boxWidth null): any width counts.
  const onLayout = (e) => {
    const w = textRoom(e.nativeEvent.layout.width, StyleSheet.flatten(style));
    if (measuring && w > 0 && (shrink != null ? w > boxWidth : shownCap == null ? w !== boxWidth : w > boxWidth)) setBoxAt({ w, k: fontScale });
    if (onLayoutProp) onLayoutProp(e);
  };
  // Mounted again at a new font scale, so the text and its word measures report their new sizes.
  return (
    <>
      <Text key={`t${fontScale}`} style={shrunkStyle ? [style, shrunkStyle] : style} onLayout={measuring || onLayoutProp ? onLayout : undefined} maxFontSizeMultiplier={shownCap || maxScale} {...rest}>{shown}</Text>
      {measuring ? <WordsMeasure key={`w${fontScale}`} title={text} style={measured} onWords={onWords} maxScale={maxScale} /> : null}
      {first ? <WordsMeasure key={`c${fontScale}`} title={text} style={measured} onWords={onCapWords} maxScale={first} /> : null}
      {firstShrink ? <WordsMeasure key={`s${fontScale}`} title={text} style={[measured, smaller(flatMeasured, firstShrink)]} onWords={onShrinkWords} maxScale={fontScale > 1 ? 1 : maxScale} /> : null}
    </>
  );
}
