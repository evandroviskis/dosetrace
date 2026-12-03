// The goals by category (docs/specs/onboarding-protocol.md OB-10 / OB-11, picture
// docs/design/onboarding-protocolo.html section 8): the 4 categories with their icon and name, the
// goals as equal tiles 2 per row, all 18 at once, ordered by how often accounts chose them (founder
// 2026-11-20 09:56). ONE
// component for onboarding and Ajustes › Editar perfil (DV-113). The rules are lib/goalCategories.
// value: the selected goal keys (primary_goal, same keys as before); onToggle(key).
import { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../lib/theme';
import FeatureIcon from './FeatureIcon';
import CheckMark from './CheckMark';
import { tileStyles } from './CompoundPills';
import { goalSections, legacyGoals } from '../lib/goalCategories';
import WholeWordText, { useCapGroup } from './WholeWordText';

export default function GoalTiles({ value, onToggle, t }) {
  const { colors } = useTheme();
  const s = useMemo(() => StyleSheet.create({ ...tileStyles(colors), ...styles(colors) }), [colors]);
  // One text size for all the tiles: the smallest any of them needs (each shrank on its own, sim 2026-12-03).
  const tileGroup = useCapGroup();
  const list = Array.isArray(value) ? value : [];
  const v = goalSections(t);
  const legacy = legacyGoals(list);
  const tile = (key, label, on) => (
    <TouchableOpacity key={key} style={[s.tile, on && s.tileOn]} onPress={() => onToggle(key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <WholeWordText style={[s.tileText, on && s.tileTextOn]} measureStyle={[s.tileText, s.tileTextOn]} group={tileGroup}>{label}</WholeWordText>
      {on ? <View style={s.tileCheck}><CheckMark size={18} color={colors.ink} /></View> : null}
    </TouchableOpacity>
  );
  return (
    <View style={s.wrap}>
      {v.sections.map((sec) => (
        <View key={sec.key} style={s.section}>
          <View style={s.head}>
            <FeatureIcon name={sec.icon} size={18} color={colors.ink2} />
            <WholeWordText style={s.headText}>{sec.label.toUpperCase()}</WholeWordText>
          </View>
          <View style={s.tileGrid}>{sec.items.map((g) => tile(g.key, g.label, list.includes(g.key)))}</View>
        </View>
      ))}
      {/* A stored key outside the 18 (an old "athletic") stays visible, selected, so it can be removed. */}
      {legacy.length ? <View style={s.tileGrid}>{legacy.map((k) => tile(k, t('profile_goal_' + k) || k, true))}</View> : null}
    </View>
  );
}

function styles(c) {
  return {
    wrap: { gap: 18 },
    section: { gap: 10 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
    headText: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.6, color: c.ink2 },
  };
}
