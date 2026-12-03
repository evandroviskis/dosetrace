// A text whose words never break inside themselves (coordinator 2026-11-04; found on the iPhone simulator
// 2026-12-03 at the largest text size: the My Protocols cards split "Protoko / lle", the search results
// and the privacy policy "Datenschut / zrichtlinie"). It measures its longest word in its own style
// (WordsMeasure, out of the flow) and its own box; when the word is wider than the box, the text stops
// growing at the size where the word fits (lib/searchCorner wordCap), never under the default size.
// Below that size it is a plain Text that wraps at words.
// words: the plain text, when the pieces' own words are not the text (lib/searchCorner plainWords reads
// strings, numbers and nested pieces; swept across the app 2026-12-03); maxScale: a bar's own ceiling
// (sheet titles stop at 1.4x), applied to the text and to the measure alike.
import { useState } from 'react';
import { Text, PixelRatio } from 'react-native';
import { WordsMeasure } from './SearchCorner';
import { wordCap, plainWords, refineCap } from '../lib/searchCorner';

export default function WholeWordText({ style, children, words = null, maxScale = undefined, onLayout: onLayoutProp, ...rest }) {
  const text = words != null ? String(words) : plainWords(children);
  const [boxWidth, setBoxWidth] = useState(null);
  const [wordWidth, setWordWidth] = useState(null);
  const fontScale = Math.min(PixelRatio.getFontScale(), maxScale || Infinity);
  // At the default size or below a cap could never apply (never under the default size): no measure.
  const scaled = fontScale > 1 && text.length > 0;
  // The first cap scales the measured word down; the word is then measured again at that cap (the font is
  // wider when small) and the cap corrected once (lib/searchCorner refineCap).
  const [atCap, setAtCap] = useState(null);
  const first = scaled ? wordCap({ boxWidth, wordWidth, fontScale }) : null;
  const cap = first ? refineCap({ cap: first, boxWidth, wordWidth: atCap && atCap.k === first ? atCap.w : null }) : undefined;
  const onWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && w !== wordWidth) setWordWidth(w);
  };
  const onCapWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && !(atCap && atCap.k === first && atCap.w === w)) setAtCap({ k: first, w });
  };
  // A box that hugs its text (a bar title) narrows once capped: only a wider box re-opens the cap, so
  // the cap never spirals down.
  const onLayout = (e) => {
    const w = e.nativeEvent.layout.width;
    if (scaled && w > 0 && (cap == null ? w !== boxWidth : w > boxWidth)) setBoxWidth(w);
    if (onLayoutProp) onLayoutProp(e);
  };
  return (
    <>
      <Text style={style} onLayout={scaled || onLayoutProp ? onLayout : undefined} maxFontSizeMultiplier={cap || maxScale} {...rest}>{children}</Text>
      {scaled ? <WordsMeasure title={text} style={style} onWords={onWords} maxScale={maxScale} /> : null}
      {first ? <WordsMeasure title={text} style={style} onWords={onCapWords} maxScale={first} /> : null}
    </>
  );
}
