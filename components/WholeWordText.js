// A text whose words never break inside themselves (coordinator 2026-11-04; found on the iPhone simulator
// 2026-12-03 at the largest text size: the My Protocols cards split "Protoko / lle", the search results
// and the privacy policy "Datenschut / zrichtlinie"). It measures its longest word in its own style
// (WordsMeasure, out of the flow) and its own box; when the word is wider than the box, the text stops
// growing at the size where the word fits (lib/searchCorner wordCap), never under the default size.
// Below that size it is a plain Text that wraps at words.
// words: the plain text when the children are pieces (marked words); maxScale: a bar's own ceiling
// (sheet titles stop at 1.4x), applied to the text and to the measure alike.
import { useState } from 'react';
import { Text, PixelRatio } from 'react-native';
import { WordsMeasure } from './SearchCorner';
import { wordCap } from '../lib/searchCorner';

export default function WholeWordText({ style, children, words = null, maxScale = undefined, onLayout: onLayoutProp, ...rest }) {
  const text = words != null ? String(words) : (typeof children === 'string' || typeof children === 'number' ? String(children) : '');
  const [boxWidth, setBoxWidth] = useState(null);
  const [wordWidth, setWordWidth] = useState(null);
  const fontScale = Math.min(PixelRatio.getFontScale(), maxScale || Infinity);
  // At the default size or below a cap could never apply (never under the default size): no measure.
  const scaled = fontScale > 1 && text.length > 0;
  const cap = scaled ? wordCap({ boxWidth, wordWidth, fontScale }) || undefined : undefined;
  const onWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && w !== wordWidth) setWordWidth(w);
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
    </>
  );
}
