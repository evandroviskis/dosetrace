// The live preview of Ajustes > Widget (docs/design/widget-dosetrace.html section 5): the small widget as it will
// look, drawn from the SAME snapshot the builder (lib/widgetData) writes for the phone, so the picture cannot say
// something the widget does not. Theme tokens only (the widget itself follows the app's theme choice).
import { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../lib/theme';
import FeatureIcon from './FeatureIcon';

// widget icon tokens (lib/widgetSchema ICONS) → the app's own vector set
const ICON = { syringe: 'syringe', check: 'check', list: 'list', vial: 'type_vial', curve: 'curve', food: 'food', drop: 'droplet', star: 'star', lock: 'lock', clock: 'clock' };

function Spark({ curve, nowX, color, width = 96, height = 26 }) {
  const pts = (curve || []).slice(0, 40);
  if (pts.length < 2) return null;
  const max = Math.max(...pts, 1e-9);
  return (
    <View style={{ width, height, flexDirection: 'row', alignItems: 'flex-end' }}>
      {pts.map((v, i) => (
        <View key={i} style={{ width: width / pts.length, height: Math.max(1, (v / max) * height), backgroundColor: color, opacity: Math.abs(i / (pts.length - 1) - nowX) < 0.03 ? 1 : 0.45 }} />
      ))}
    </View>
  );
}

export default function WidgetPreview({ snapshot }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  // The full title of the level widget needs more than the two lines of the square in some languages (French): the
  // real widget then uses titleShort, so the preview measures a hidden copy of the full title and does the same.
  const [titleTooLong, setTitleTooLong] = useState(false);
  const entry = snapshot && snapshot.entries && snapshot.entries[0];
  if (!entry) {
    return (
      <View style={s.widget}>
        <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.title} numberOfLines={1}>{snapshot ? snapshot.neutral.title : ''}</Text>
        <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={2}>{snapshot ? snapshot.neutral.body : ''}</Text>
      </View>
    );
  }
  const v = entry.view;
  const useShort = !!v.titleShort && titleTooLong;
  const label = (
    <View style={s.lbl}>
      <FeatureIcon name={ICON[v.icon] || 'syringe'} size={14} color={colors.ink2} />
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.lblText} numberOfLines={2}>{useShort ? v.titleShort : v.title}</Text>
      {v.titleShort ? <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={[s.lblText, s.measure]} onTextLayout={(e) => setTitleTooLong(e.nativeEvent.lines.length > 2)} accessible={false} importantForAccessibility="no-hide-descendants">{v.title}</Text> : null}
    </View>
  );
  let body = null;
  if (v.kind === 'next' && v.state === 'ok') {
    body = (<>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.big}>{v.time}</Text>
      {v.name ? <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.nm} numberOfLines={1}>{v.name}</Text> : null}
      {v.detail && !v.name ? <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={2}>{v.detail}</Text> : null}
      {v.volume ? <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={1}>{v.volume}</Text> : null}
    </>);
  } else if (v.kind === 'today' && v.state === 'ok') {
    body = (<>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.nm}>{v.count}</Text>
      {v.nextTime ? <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.big2}>{v.nextTime}</Text> : <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small}>{v.body}</Text>}
      {v.nextDetail ? <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={1}>{v.nextDetail}</Text> : null}
    </>);
  } else if (v.kind === 'vial' && v.state === 'ok') {
    body = (<>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.big2}>{v.remaining}</Text>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={1}>{v.remainingCaption}</Text>
      <View style={s.bar}><View style={[s.barFill, { width: `${Math.round((v.bar || 0) * 100)}%` }]} /></View>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={1}>{v.days}</Text>
    </>);
  } else if (v.kind === 'level' && v.state === 'ok') {
    const l = v.levels[0];
    body = (<>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.chip}>{v.chip}</Text>
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.bigLevel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{l.value} <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small}>{l.unit}</Text></Text>
      <Spark curve={l.curve} nowX={l.nowX} color={colors.data} height={16} />
      <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.tiny} numberOfLines={1}>{v.footnoteShort || v.footnote}</Text>
    </>);
  } else if (v.kind === 'shortcuts') {
    body = (<View style={s.shorts}>
      {v.buttons.map((b) => (
        <View key={b.action} style={s.short}>
          <FeatureIcon name={ICON[b.icon] || 'food'} size={16} color={colors.ink} />
          <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.shortText} numberOfLines={2}>{b.label}</Text>
        </View>
      ))}
    </View>);
  } else {
    body = <Text maxFontSizeMultiplier={1} allowFontScaling={false} style={s.small} numberOfLines={3}>{v.body}</Text>;
  }
  return (
    <View style={s.widget} accessible accessibilityRole="image">
      {label}
      <View style={s.body}>{body}</View>
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  widget: { width: 130, height: 130, borderRadius: 22, backgroundColor: c.raised, padding: 11, overflow: 'hidden' },
  lbl: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  measure: { position: 'absolute', left: 19, top: 0, width: 89, flex: 0, opacity: 0 },
  lblText: { flex: 1, fontSize: 11, lineHeight: 13, fontWeight: '600', color: c.ink2 },
  body: { flex: 1, justifyContent: 'flex-end', gap: 3 },
  big: { fontSize: 34, lineHeight: 36, fontWeight: '300', color: c.ink, letterSpacing: -1 },
  bigLevel: { fontSize: 22, lineHeight: 26, fontWeight: '300', color: c.ink, letterSpacing: -0.5 },
  big2: { fontSize: 26, lineHeight: 30, fontWeight: '300', color: c.ink, letterSpacing: -0.6 },
  title: { fontSize: 12, fontWeight: '600', color: c.ink },
  nm: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: c.ink },
  small: { fontSize: 11, lineHeight: 14, color: c.ink2 },
  tiny: { fontSize: 9, lineHeight: 11, color: c.ink3 },
  chip: { alignSelf: 'flex-start', fontSize: 9, lineHeight: 11, fontWeight: '600', letterSpacing: 0.4, color: c.ink, backgroundColor: c.well, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2, overflow: 'hidden' },
  bar: { height: 5, borderRadius: 3, backgroundColor: c.well, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: c.ink, borderRadius: 3 },
  shorts: { gap: 6, flex: 1, justifyContent: 'flex-end' },
  short: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.well, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 7 },
  shortText: { flex: 1, fontSize: 10.5, lineHeight: 12, fontWeight: '700', color: c.ink },
});
