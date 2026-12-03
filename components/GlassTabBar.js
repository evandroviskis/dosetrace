// A-206 (founder 2026-10-31, docs/specs/a206-glass-tab-bar.md): the floating "Liquid Glass" tab bar
// of the approved preview, drawn by the app on Android and iPhone alike (founder 2026-11-01: the iPhone
// uses this bar, not Apple's): a capsule with
// a light edge, a sheen on its upper half and a soft shadow; the chosen tab sits in a glossy lens that
// slides to the next one with a spring and a short stretch, as Apple's bubble does. Active = ink,
// never blue. It takes its own room in the layout (lib/tabBarStyle glassBarRoom), so no screen ends
// behind it. Colours: theme tokens glass* only (lib/theme).
import { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useWindowSize } from '../lib/windowSize';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withSequence, withTiming } from 'react-native-reanimated';
import { useTheme } from '../lib/theme';
import { glassBarRoom, tabBarRoles } from '../lib/tabBarStyle';
import { loadBlurView, loadBlurTargetView } from '../lib/nativeViews';
import { LineMeasure } from './SearchCorner';
import { tabLabelCap } from '../lib/searchCorner';

const PAD = 4;
// AS-22 (sim 2026-12-03, largest text size: "Pr…", "Ev…", "Aju…"): each label is measured on one line,
// uncapped, in the selected weight, and stops growing where the whole label fits its tab and the lens
// under the icon (lib/searchCorner tabLabelCap), the five at one size; never under the default size. The tab (the touch target)
// keeps its size. ICON / GAP: the glyph and the gap above the label; LABEL_PAD: air on each side.
const ICON = 23;
const GAP = 2;
const LABEL_PAD = 2;

// A-206 option A (founder 2026-10-31 15:57 EDT): a real blur (expo-blur) under the capsule, the glass
// tint (glassFill) on top of it. The bar keeps its own room in the layout (GB-3), so the blur softens the
// screen's ground under the capsule — accepted. Without the native view (a binary built before it, e.g.
// today's dev client) BlurView is null and the capsule paints glassFill itself, exactly as before.
const BlurView = loadBlurView();
// SDK 55: the Android blur shows only what its BlurTargetView holds (without one it falls back to no
// blur): the target is the bar's ground, a sibling under the capsule, as the decor view was before.
const BlurTargetView = loadBlurTargetView();
// Blur strength per theme (expo-blur 1–100; its tint overlay grows with it): light glass stays bright,
// dark glass a little deeper.
const BLUR = { light: 24, dark: 32 };
// The tab container and tab roles per platform (lib/tabBarStyle tabBarRoles: tabbar + button on iOS, tablist + tab
// on Android), so VoiceOver and TalkBack read each tab as a tab with its selected state.
const roles = tabBarRoles(Platform.OS);

// The glass highlight: the sheen colour fading out over the upper half (Apple's glass catches the
// light along its top edge). Drawn at the measured size (width, height): sized by style alone, the
// native SVG kept its first size when the window grew (Duo opened, 2026-11-29).
function Sheen({ id, color, strength, radius, width, height }) {
  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={strength} />
          <Stop offset="0.5" stopColor={color} stopOpacity={0} />
          <Stop offset="1" stopColor={color} stopOpacity={strength * 0.25} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height={height} rx={radius} ry={radius} fill={`url(#${id})`} />
    </Svg>
  );
}

export default function GlassTabBar({ state, descriptors, navigation, insets }) {
  const { colors: c, isDark } = useTheme();
  const room = glassBarRoom(insets.bottom);
  const [w, setW] = useState(0);
  const n = state.routes.length;
  const tabW = w > 0 ? (w - PAD * 2) / n : 0;
  const x = useSharedValue(0);
  const sx = useSharedValue(1);
  const blurTarget = useRef(null);
  // Through a hook: the bar draws again when the system text size changes while the app runs ("Pro…",
  // "Ev…" after large → largest without a relaunch, sim 2026-12-03).
  const { fontScale } = useWindowSize();
  const [labelSize, setLabelSize] = useState({});
  const onLabel = (key) => (w, h) => setLabelSize((m) => (m[key] && m[key].w === w && m[key].h === h ? m : { ...m, [key]: { w, h } }));

  useEffect(() => {
    if (!tabW) return;
    x.value = withSpring(PAD + state.index * tabW, { damping: 15, stiffness: 170, mass: 0.9 });
    sx.value = withSequence(withTiming(1.18, { duration: 110 }), withSpring(1, { damping: 9, stiffness: 180 }));
  }, [state.index, tabW]); // eslint-disable-line react-hooks/exhaustive-deps

  const lens = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { scaleX: sx.value }] }));

  const lensH = room.barHeight - PAD * 2;
  // One size for the five labels (as drawn at the default size): the smallest cap among them.
  const caps = fontScale > 1 ? state.routes.map((route) => {
    const lw = labelSize[route.key] || {};
    return tabLabelCap({ tabWidth: tabW - LABEL_PAD * 2, labelWidth: lw.w, labelHeight: lw.h, roomHeight: lensH - ICON - GAP, fontScale });
  }).filter((k) => k != null) : [];
  const cap = caps.length ? Math.min(...caps) : undefined;
  // With the blur, the capsule's own paint is the ground under it (what the bar's room shows anyway),
  // which keeps Android's elevation shadow; the glass tint (glassFill) sits on the blur.
  return (
    <View style={{ height: room.total, paddingTop: room.topGap, paddingBottom: room.bottomGap + room.inset, backgroundColor: c.ground }}>
      {BlurView && BlurTargetView ? (
        <BlurTargetView ref={blurTarget} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.ground }]} />
      ) : null}
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessibilityRole={roles.bar}
        style={[s.bar, { height: room.barHeight, borderRadius: room.barHeight / 2, backgroundColor: BlurView ? c.ground : c.glassFill, borderColor: c.glassEdge, shadowColor: c.glassShade }]}
      >
        {BlurView ? (
          <BlurView
            pointerEvents="none"
            blurMethod="dimezisBlurView"
            blurTarget={blurTarget}
            intensity={isDark ? BLUR.dark : BLUR.light}
            tint={isDark ? 'dark' : 'light'}
            style={[StyleSheet.absoluteFill, { borderRadius: room.barHeight / 2, overflow: 'hidden' }]}
          >
            <View style={[StyleSheet.absoluteFill, { backgroundColor: c.glassFill }]} />
          </BlurView>
        ) : null}
        <Sheen id="glassBarSheen" color={c.glassSheen} strength={isDark ? 0.14 : 0.85} radius={room.barHeight / 2} width={w} height={room.barHeight} />
        {tabW > 0 && (
          <Animated.View pointerEvents="none" style={[s.lens, { width: tabW, height: lensH, borderRadius: lensH / 2, backgroundColor: c.glassLens, borderColor: c.glassEdge }, lens]}>
            <Sheen id="glassLensSheen" color={c.glassSheen} strength={isDark ? 0.22 : 1} radius={lensH / 2} width={tabW} height={lensH} />
          </Animated.View>
        )}
        {state.routes.map((route, i) => {
          const { options } = descriptors[route.key];
          const focused = state.index === i;
          const color = focused ? c.ink : c.ink3;
          const onPress = () => {
            const ev = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !ev.defaultPrevented) navigation.navigate(route.name, route.params);
          };
          return (
            <Pressable key={route.key} onPress={onPress} style={[s.tab, { height: lensH }]} accessibilityRole={roles.tab} accessibilityState={{ selected: focused }} accessibilityLabel={options.tabBarLabel}>
              {options.tabBarIcon ? options.tabBarIcon({ focused, color, size: 23 }) : null}
              <Text numberOfLines={1} maxFontSizeMultiplier={cap} style={[s.label, { color, fontWeight: focused ? '700' : '600' }]}>{options.tabBarLabel}</Text>
              {fontScale > 1 ? <LineMeasure text={options.tabBarLabel} style={[s.label, { fontWeight: '700' }]} onWidth={onLabel(route.key)} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    marginHorizontal: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD, overflow: 'visible',
    borderWidth: StyleSheet.hairlineWidth, elevation: 10, shadowOpacity: 1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 },
  },
  lens: { position: 'absolute', left: 0, top: PAD, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: GAP },
  label: { fontSize: 10.5 },
});
