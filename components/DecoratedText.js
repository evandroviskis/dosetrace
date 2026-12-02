// A Text whose underline / line-through shows on Android too (bug 2026-12-02, cause in
// lib/textDecoration.js: React Native 0.88 skips textDecorationLine on Android under Fabric).
//
// iOS: exactly the plain <Text> it replaces (the native underline in its textDecorationColor).
// Android: the same Text without the decoration, inside a View that draws the line itself, in the
// same colour (textDecorationColor, else the text colour), from the measured lines. A decorated
// <Text> nested inside it (a link inside a sentence) is located by two zero-size inline markers.
//
// Use it for every Text that has, or contains a nested Text that has, textDecorationLine
// (__tests__/androidTextDecoration.test.js enforces it).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { decorationOf, paintsNatively, spanRects, splitDecoratedStyle, textPadding, wholeTextRects } from '../lib/textDecoration';

const NATIVE = paintsNatively(Platform.OS);
const MARKER = { width: 0, height: 0 };

export default function DecoratedText(props) {
  if (NATIVE) return <Text {...props} />;
  return <AndroidDecoratedText {...props} />;
}

function AndroidDecoratedText({ style, children, onTextLayout, onLayout, ...rest }) {
  const outer = useMemo(() => splitDecoratedStyle(style), [style]);
  const padding = useMemo(() => textPadding(style), [style]);
  const [lines, setLines] = useState(null);
  const [frame, setFrame] = useState({ x: 0, y: 0 });
  const [marks, setMarks] = useState({});
  const boxRef = useRef(null);
  const markRefs = useRef({});

  const handleTextLayout = useCallback((e) => {
    setLines(e.nativeEvent.lines);
    if (onTextLayout) onTextLayout(e);
  }, [onTextLayout]);
  const handleLayout = useCallback((e) => {
    const { x, y } = e.nativeEvent.layout;
    setFrame((f) => (f.x === x && f.y === y ? f : { x, y }));
    if (onLayout) onLayout(e);
  }, [onLayout]);

  // Nested decorated spans, one level deep (how the app writes them): marker, span without the
  // decoration, marker.
  const spans = [];
  const kids = React.Children.map(children, (child, i) => {
    if (!React.isValidElement(child) || child.type !== Text) return child;
    const kind = decorationOf(child.props.style);
    if (!kind) return child;
    const inner = splitDecoratedStyle(child.props.style);
    spans.push({ i, kind, color: inner.color || outer.color, fontSize: inner.fontSize || outer.fontSize });
    const ref = (key) => (node) => { if (node) markRefs.current[key] = node; else delete markRefs.current[key]; };
    return (
      <React.Fragment key={child.key != null ? child.key : `dt${i}`}>
        <View style={MARKER} ref={ref(`s${i}`)} />
        {React.cloneElement(child, { style: [inner.textStyle, inner.boxStyle] })}
        <View style={MARKER} ref={ref(`e${i}`)} />
      </React.Fragment>
    );
  });
  const spanCount = spans.length;

  // Inline views get no onLayout: measure the markers against the wrapper once the text is laid out.
  useEffect(() => {
    if (!lines || spanCount === 0 || !boxRef.current) return;
    for (const [key, node] of Object.entries(markRefs.current)) {
      if (!node || typeof node.measureLayout !== 'function') continue;
      node.measureLayout(boxRef.current, (x, y) => {
        setMarks((m) => (m[key] && m[key].x === x && m[key].y === y ? m : { ...m, [key]: { x, y } }));
      }, () => {});
    }
  }, [lines, frame, spanCount]);

  const rects = [];
  if (lines) {
    const origin = { x: frame.x + padding.left, y: frame.y + padding.top };
    if (outer.line) {
      for (const r of wholeTextRects(lines, { line: outer.line, fontSize: outer.fontSize, origin })) rects.push({ ...r, color: outer.color });
    }
    for (const sp of spans) {
      const rs = spanRects(marks[`s${sp.i}`], marks[`e${sp.i}`], lines, { line: sp.kind, fontSize: sp.fontSize, padding: { left: origin.x, top: origin.y } });
      for (const r of rs) rects.push({ ...r, color: sp.color });
    }
  }

  return (
    <View style={outer.boxStyle} ref={boxRef}>
      <Text {...rest} style={outer.textStyle} onTextLayout={handleTextLayout} onLayout={handleLayout}>{kids}</Text>
      {rects.map((r, k) => (
        <View key={k} pointerEvents="none" style={{ position: 'absolute', left: r.left, top: r.top, width: r.width, height: r.height, backgroundColor: r.color }} />
      ))}
    </View>
  );
}
