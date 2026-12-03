/**
 * The one-time "I'm 18 or older" confirmation (founder 2026-10-03 "2 sim";
 * docs/specs/premium-and-auth.md PA-100…PA-105). Shown by App.js instead of the app when the
 * account's stored birth year makes it under 18 and it was never confirmed (lib/adultGate).
 *
 * The DoseTrace sheet look, on the ground: confirm → adult_confirmed_at on the account (one key,
 * merge-only; USER_UPDATED then opens the app) and never asked again. Not confirmed → the account
 * stays here with three ways out: download my data (the one export), delete my account (the one
 * two-step delete) and sign out. Nothing is ever deleted automatically. DV-114 (DL-92): offline, the
 * answer is kept on this phone and goes to the account when the internet is back (lib/pendingGate),
 * and the app opens; a refused save says why and stays here — it can be tried again.
 */
import { useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, Platform, Linking } from 'react-native';
import DecoratedText from '../components/DecoratedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../lib/theme';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/friendlyError';
import { ERROR_ICON, errorTitle } from '../lib/errorSheet';
import { adultConfirmPatch, adultYears, storedYear } from '../lib/adultGate';
import { answerGate } from '../lib/pendingGateStore';
import { exportMyData, requestAccountDeletion, finishAccountDeletion, signOutIntended } from '../lib/accountActions';
import { signOutSheet } from '../lib/deviceCopy';
import { getBillingStore } from '../lib/entitlement';
import { deleteAccountSheet } from './SettingsScreen';
import { runSignOut } from '../lib/settingsSignOut';
import { createBusyGuard } from '../lib/busyGuard';
import FeatureIcon from '../components/FeatureIcon';
import { DTSheet, DTPickerSheet, DTWheel } from './components/ProtocolParts';
import FoldChevron from '../components/FoldChevron';
import WholeWordText from '../components/WholeWordText';

export default function AgeConfirmScreen({ session }) {
  const { t, language, timeFormat } = useLanguage();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(null); // 'confirm' | 'export' | 'delete' | 'signout'
  const [sheet, setSheet] = useState(null);
  // One sign-out at a time; the Sign out link spins while it runs.
  const signOutGuard = useMemo(() => createBusyGuard((b) => setBusy(b ? 'signout' : null)), []);
  const tornDown = useRef(false);
  // After the server deleted the account, the phone is cleared and signed out exactly once —
  // whether the note is closed with OK, the scrim or Android back (Gate B).
  const runTeardown = () => {
    // Already running: that run settles it; the buttons are never left disabled.
    if (tornDown.current) { setBusy(null); return; }
    tornDown.current = true;
    // The phone could not sign out (no SIGNED_OUT ran): the existing "Couldn't sign out" copy; the
    // buttons work again and Delete again tears down again (Gate B of 5cb065f, 1).
    const failed = () => { tornDown.current = false; setBusy(null); ok(t('settings_signout_failed_title'), t('settings_signout_failed_body')); };
    finishAccountDeletion().then((r) => { if (r && r.failed) failed(); else setBusy(null); }).catch(failed);
  };
  const closeSheet = () => {
    const closing = sheet;
    setSheet(null);
    if (closing && closing.teardown) runTeardown();
  };
  const user = session && session.user;
  const storedY = storedYear(user && user.user_metadata);
  // The real birth year (decided 2026-10-03 by logic): picked on the app's year wheel, from
  // this year − 18 back to 1900. Nothing is preselected — the stored under-18 year is never
  // offered — and Confirm stays off until a year is picked.
  const years = useMemo(() => adultYears(new Date()), []);
  const [year, setYear] = useState(null);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [wheelIndex, setWheelIndex] = useState(0);

  // DV-233: a sheet without its own glyph here is an error sheet — the warning triangle.
  const ok = (title, body, icon = ERROR_ICON, onPress) => setSheet({ icon, title, body, buttons: [{ label: t('ok'), kind: 'primary', onPress }] });

  async function confirmAdult() {
    if (busy) return;
    const patch = adultConfirmPatch(new Date().toISOString(), year);
    if (!patch) return;
    setBusy('confirm');
    // One merge-only write: adult_confirmed_at + birth_year, no other key.
    // DV-114 (DL-92): offline, the answer is kept on this phone (lib/pendingGateStore) and goes to the
    // account when the internet is back; App.js opens the app at once and the toast says so.
    const r = await answerGate({ userId: user && user.id, patch, write: () => supabase.auth.updateUser({ data: patch }) });
    setBusy(null);
    if (r.status === 'failed') {
      // Refused (not offline), or the phone could not keep it: stay here and say why.
      ok(errorTitle(t, 'age'), friendlyError(r.error, t, 'error_save_failed'));
    }
    // Saved: USER_UPDATED refreshes the session and App.js opens the app. Pending: App.js opens it
    // at once, with the answer laid over the account.
  }

  async function exportData() {
    if (busy || !user) return;
    setBusy('export');
    try {
      // DV-086: exportMyData brings the records down first when the phone has none.
      const r = await exportMyData(user, t('settings_export_title'));
      if (r.saved) ok(t('settings_export_title'), t('settings_export_done'), 'check');
    } catch {
      ok(errorTitle(t, 'file'), t('settings_export_error'));
    }
    setBusy(null);
  }

  // The existing two-step delete, as DoseTrace sheets: warn, then the last chance.
  // DV-087 (DL-60, AD-79 item 6): the same first sheet as Settings — a store subscription that will renew adds
  // that deleting does not cancel it and the store's page (Manage subscription).
  async function askDelete() {
    let store = null;
    try { store = await getBillingStore(); } catch { store = null; }
    setSheet({ icon: 'warning', ...deleteAccountSheet({ t, store, platform: Platform.OS, onConfirm: askDeleteFinal, openUrl: (u) => Linking.openURL(u) }) });
  }
  function askDeleteFinal() {
    setSheet({
      icon: 'warning',
      title: t('settings_delete_final_title'),
      body: t('settings_delete_final_msg'),
      buttons: [{ label: t('cancel'), kind: 'secondary' }, { label: t('settings_delete_final_confirm'), kind: 'danger', onPress: doDelete }],
    });
  }
  async function doDelete() {
    setBusy('delete');
    try {
      const result = await requestAccountDeletion();
      if (result.noSession) { setBusy(null); ok(errorTitle(t, 'session'), t('error_no_session')); return; }
      // A sync pass still running is not "offline" (Delete account UI, founder 2026-10-17, 2).
      if (result.syncBusy) { setBusy(null); ok(t('settings_delete_syncbusy_title'), t('settings_delete_syncbusy_body'), 'refresh'); return; }
      if (result.offline) { setBusy(null); ok(errorTitle(t, 'deleteAccount'), t('settings_delete_offline')); return; }
      if (result.replaced) { setBusy(null); return; } // A-119 OD-10: screen 2 takes over, nothing was deleted
      if (result.deviceWait) { setBusy(null); ok(t('settings_delete_device_wait_title'), t('settings_delete_device_wait')); return; } // Gate B M4; title: founder 2026-10-20
      if (result.appleManualRevokeNeeded) {
        setBusy(null);
        setSheet({
          icon: 'check',
          title: t('settings_delete_apple_revoke_title'),
          body: t(Platform.OS === 'android' ? 'settings_delete_apple_revoke_note_android' : 'settings_delete_apple_revoke_note'),
          teardown: true,
          buttons: [{ label: t('ok'), kind: 'primary', onPress: runTeardown }],
        });
        return;
      }
      runTeardown();
    } catch (e) {
      setBusy(null);
      ok(errorTitle(t, 'deleteAccount'), friendlyError(e, t, 'error_deletion_failed'));
    }
  }

  // Sign out asks first (as in Settings) and never wipes changes that are not backed up yet.
  function askSignOut() {
    if (busy) return;
    setSheet({
      icon: 'door',
      title: t('settings_signout'),
      body: t('settings_signout_confirm_local'),
      buttons: [{ label: t('cancel'), kind: 'secondary' }, { label: t('settings_signout'), kind: 'primary', onPress: doSignOut }],
    });
  }
  // The one flow (lib/settingsSignOut runSignOut) and the one sheet (A-119 OD-9): never blocked —
  // with changes not backed up, the sheet says what and offers "Sign out anyway"; "Couldn't sign out"
  // when the phone could not complete it.
  async function doSignOut() {
    await runSignOut({
      signOut: (opts) => signOutIntended(opts),
      guard: signOutGuard,
      onFailed: () => ok(t('settings_signout_failed_title'), t('settings_signout_failed_body')),
      onBlocked: (r, anyway) => setSheet(signOutSheet({ t, language, timeFormat, offline: r.offline, summary: r.summary, lastBackup: r.lastBackup, onAnyway: anyway, onStay: () => {} })),
    });
  }

  const spin = (k) => (busy === k ? <ActivityIndicator color={k === 'confirm' ? colors.onAct : colors.ink} /> : null);

  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={s.center} bounces={false}>
        <View style={s.sheet} accessibilityViewIsModal>
          <View style={s.icon}><FeatureIcon name="shield" size={26} color={colors.ink} /></View>
          <WholeWordText style={s.title} accessibilityRole="header">{t('age_gate_title')}</WholeWordText>
          <WholeWordText style={s.body}>{t('age_gate_body').replace('{year}', storedY != null ? String(storedY) : '')}</WholeWordText>
          <View style={s.field}>
            <WholeWordText style={s.fieldLabel}>{t('profile_birth_year')}</WholeWordText>
            <TouchableOpacity style={s.select} onPress={() => { setWheelIndex(year != null ? Math.max(0, years.indexOf(year)) : 0); setWheelOpen(true); }} disabled={!!busy} accessibilityRole="button" accessibilityLabel={t('profile_birth_year')}>
              <WholeWordText style={[s.selectText, year == null && s.selectEmpty]}>{year != null ? String(year) : t('age_gate_year_ph')}</WholeWordText>
              <FoldChevron open={false} color={colors.ink3} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={[s.btn, s.btnPrimary, (year == null) && s.btnDim]} onPress={confirmAdult} disabled={!!busy || year == null} accessibilityRole="button" accessibilityState={{ disabled: !!busy || year == null }}>
            {spin('confirm') || <WholeWordText style={[s.btnText, s.btnTextPrimary]}>{t('age_gate_confirm')}</WholeWordText>}
          </TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.btnSecondary]} onPress={exportData} disabled={!!busy} accessibilityRole="button">
            {spin('export') || <WholeWordText style={s.btnText}>{t('settings_export_title')}</WholeWordText>}
          </TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.btnDanger]} onPress={askDelete} disabled={!!busy} accessibilityRole="button">
            {spin('delete') || <WholeWordText style={[s.btnText, s.btnTextDanger]}>{t('settings_delete')}</WholeWordText>}
          </TouchableOpacity>
          <TouchableOpacity style={s.link} onPress={askSignOut} disabled={!!busy} accessibilityRole="button">
            {spin('signout') || <DecoratedText style={s.linkText}>{t('settings_signout')}</DecoratedText>}
          </TouchableOpacity>
          <WholeWordText style={s.note}>{t('age_gate_note')}</WholeWordText>
        </View>
      </ScrollView>
      <DTPickerSheet visible={wheelOpen} title={t('profile_birth_year')} doneLabel={t('done')} onDone={() => { setYear(years[wheelIndex]); setWheelOpen(false); }}>
        <DTWheel columns={[{ kind: 'year', values: years.map(String), index: wheelIndex }]} onChange={(_c, i) => setWheelIndex(i)} />
      </DTPickerSheet>
      <DTSheet config={sheet} onClose={closeSheet} />
    </SafeAreaView>
  );
}

// The DoseTrace sheet (ProtocolParts DTSheet): raised card, radius 26, padding 20, a 48-pt well
// circle for the icon, title 22/700, body 17 ink2, capsule buttons. Theme tokens only.
const makeStyles = (c) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.ground },
  center: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14, width: '100%', maxWidth: Math.min(520, CONTENT_MAX_WIDTH), alignSelf: 'center' },
  icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.ink },
  body: { fontSize: 17, lineHeight: 22, color: c.ink2 },
  btn: { minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnPrimary: { backgroundColor: c.act },
  btnDim: { opacity: 0.35 },
  field: { gap: 8 },
  fieldLabel: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },
  select: { minHeight: 52, borderRadius: 16, backgroundColor: c.well, borderWidth: 1, borderColor: c.line, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  selectText: { flex: 1, fontSize: 17, color: c.ink },
  selectEmpty: { color: c.ink3 },
  btnSecondary: { backgroundColor: c.well },
  btnDanger: { backgroundColor: c.well },
  btnText: { fontSize: 17, fontWeight: '600', color: c.ink },
  btnTextPrimary: { color: c.onAct },
  btnTextDanger: { color: c.risk },
  link: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  linkText: { fontSize: 17, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
  note: { fontSize: 13, lineHeight: 18, color: c.ink2 },
});
