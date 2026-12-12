// Insulin diary (docs/specs/diario-insulina.md DI-17): the glucose unit in Ajustes, chosen once (mg/dL or
// mmol/L) and stamped on each new reading; changing it never rewrites the readings already saved. One account
// key (Supabase merges user_metadata's top-level keys); a failed save reverts and says so. Shown only to an
// account with an insulin (the diary). Theme tokens only (the Settings stack look, s passed by Settings).
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import FeatureIcon from '../../components/FeatureIcon';
import SegmentedBar from '../../components/SegmentedBar';
import WholeWordText from '../../components/WholeWordText';
import { supabase, getCachedUser } from '../../lib/supabase';
import { getActiveProtocols } from '../../lib/database';
import { glucoseUnitOf, hasActiveInsulin } from '../../lib/insulinDiary';

export default function GlucoseUnitRow({ s, colors, t, onError }) {
  const [unit, setUnit] = useState('mg/dL');
  const [shown, setShown] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    getCachedUser().then((user) => {
      if (!alive || !user) return;
      setUnit(glucoseUnitOf(user.user_metadata && user.user_metadata.glucose_unit));
      try { setShown(hasActiveInsulin(getActiveProtocols(user.id) || [])); } catch { setShown(false); }
    }).catch(() => {});
    return () => { alive = false; };
  }, []));
  async function save(next) {
    const before = unit;
    setUnit(next);
    let error = null;
    try { ({ error } = await supabase.auth.updateUser({ data: { glucose_unit: next } })); } catch (e) { error = e; }
    if (error) { setUnit(before); if (onError) onError(error); }
  }
  if (!shown) return null;
  return (
    <View style={s.setStack}>
      <View style={s.setStackHead}>
        <FeatureIcon name="droplet" size={28} color={colors.text} />
        <WholeWordText style={s.rowLabel}>{t('ins_set_glucose_unit')}</WholeWordText>
      </View>
      <SegmentedBar
        accessibilityLabel={t('ins_set_glucose_unit')}
        items={[{ key: 'mg/dL', label: 'mg/dL' }, { key: 'mmol/L', label: 'mmol/L' }]}
        value={unit}
        onChange={save}
      />
      <WholeWordText style={s.rowSub}>{t('ins_set_glucose_sub')}</WholeWordText>
    </View>
  );
}
