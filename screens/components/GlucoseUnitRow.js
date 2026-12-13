// Insulin diary (docs/specs/diario-insulina.md DI-17, DI-37; picture docs/design/diario-insulina-unidade-glicemia.html
// screens 3 and 5): "Unidade da glicemia" in Ajustes, with the unit in use written beside it. A tap opens the
// choice; changing it shows what changes and what does not (new readings only, nothing converted) before it is
// stored. Before the first choice the same question as the diary's is asked (nothing preselected). Durable and
// per account (lib/glucoseUnit); each reading keeps the unit it was saved with. Shown only to an account with
// an insulin (the diary). Theme tokens only (the Settings stack look, s passed by Settings).
import { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import FeatureIcon from '../../components/FeatureIcon';
import WholeWordText from '../../components/WholeWordText';
import { getCachedUser } from '../../lib/supabase';
import { getActiveProtocols } from '../../lib/database';
import { hasActiveInsulin } from '../../lib/insulinDiary';
import { readGlucoseUnit, chooseGlucoseUnit } from '../../lib/glucoseUnitRuntime';
import { GlucoseUnitQuestion, GlucoseUnitChangeSheet } from './GlucoseUnitSheets';

export default function GlucoseUnitRow({ s, colors, t, onError }) {
  const [unit, setUnit] = useState(null);
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    getCachedUser().then(async (user) => {
      if (!alive || !user) return;
      const g = await readGlucoseUnit();
      if (!alive) return;
      setUnit(g.unit);
      try { setShown(hasActiveInsulin(getActiveProtocols(user.id) || [])); } catch { setShown(false); }
    }).catch(() => {});
    return () => { alive = false; };
  }, []));
  async function use(next) {
    setOpen(false);
    const ok = await chooseGlucoseUnit(next);
    if (ok) setUnit(next); else if (onError) onError(new Error('save'));
  }
  if (!shown) return null;
  return (
    <View style={s.setStack}>
      <TouchableOpacity style={s.setStackHead} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${t('ins_set_glucose_unit')}, ${unit || t('ins_gu_not_set')}`}>
        <FeatureIcon name="droplet" size={28} color={colors.text} />
        <WholeWordText style={[s.rowLabel, { flex: 1 }]}>{t('ins_set_glucose_unit')}</WholeWordText>
        <Text style={[s.rowLabel, { color: colors.ink2 }]}>{unit || t('ins_gu_not_set')}</Text>
        <Text style={[s.rowLabel, { color: colors.ink2 }]}>{'›'}</Text>
      </TouchableOpacity>
      <WholeWordText style={s.rowSub}>{t('ins_gu_row_sub')}</WholeWordText>
      {unit ? (
        <GlucoseUnitChangeSheet visible={open} current={unit} onUse={use} onClose={() => setOpen(false)} />
      ) : (
        <GlucoseUnitQuestion visible={open} onChosen={(u) => { setUnit(u); setOpen(false); }} onClose={() => setOpen(false)} />
      )}
    </View>
  );
}
