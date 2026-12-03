/**
 * Shown when the app is opened from a password-reset email link.
 *
 * The link deep-links into the app (see sendPasswordReset) and App.js exchanges
 * the PKCE code for a session BEFORE rendering this screen — which is what makes
 * updateUser({ password }) permitted here. Without this screen the reset link
 * dead-ended on the marketing site.
 *
 * Graduated (prototype authScreen 'reset', docs/specs/premium-and-auth.md PA-60/61/65):
 * every message is a DoseTrace sheet in the user's language — never the raw server text,
 * never a hard-coded English button.
 */
import { useState, useMemo } from 'react';
import {
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../lib/theme';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { validateNewPassword, newPasswordValue, authErrorMessage } from '../lib/authFlow';
import { saveRecoveryPassword, discardPendingRecovery } from '../lib/recoveryLink';
import AuthField from '../components/AuthField';
import useKeyboardLift from '../components/useKeyboardLift';
import { DTSheet } from './components/ProtocolParts';
import { errorSheet as errorSheetConfig } from '../lib/errorSheet';
import WholeWordText from '../components/WholeWordText';

// recovery: the link's pending session (lib/recoveryLink). The account the app may be signed
// in to is untouched until the new password is saved (PA-76).
export default function ResetPasswordScreen({ recovery, onDone }) {
  // A-152: the focused field stays above the keyboard on Android too (the KeyboardAvoidingView pads
  // on iPhone only; the app draws edge to edge on Android, so nothing moved there).
  const kb = useKeyboardLift();
  const { t } = useLanguage();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState(null);

  // DV-233: the warning triangle and "Couldn't save" (lib/errorSheet); both typed passwords stay.
  const errorSheet = (body) => setSheet(errorSheetConfig(t, 'save', body));

  async function save() {
    if (loading) return;
    const bad = validateNewPassword(password, confirm);
    if (bad) { errorSheet(t(bad.key)); return; }
    setLoading(true);
    const res = await saveRecoveryPassword(recovery, newPasswordValue(password));
    setLoading(false);
    if (res.error) {
      if (res.terminal) {
        // The link's session is gone (used, expired, account removed): say so, then leave.
        setSheet(errorSheetConfig(t, 'link', t('reset_pw_link_expired'), { done: true })); // "This link didn't work"
        return;
      }
      errorSheet(authErrorMessage(res.error, t, 'reset'));
      return;
    }
    // The password is saved and the app is signed in with it (or, if that last step
    // failed, the user signs in with it). Done (or closing the sheet) goes on.
    setSheet({
      icon: 'check',
      title: t('reset_pw_done_title'),
      body: t(res.signedIn === false ? 'reset_pw_done_signin' : 'reset_pw_done_msg'),
      done: true,
      buttons: [{ label: t('done'), kind: 'primary' }], // closing it (Done or the scrim) goes on — closeSheet
    });
  }

  async function notNow() {
    await discardPendingRecovery();
    if (onDone) onDone();
  }

  function closeSheet() {
    const wasDone = sheet && sheet.done;
    setSheet(null);
    if (wasDone && onDone) setTimeout(onDone, 300);
  }

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          {...kb.scrollProps}
          style={s.flex}
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <WholeWordText style={s.title}>{t('reset_pw_title')}</WholeWordText>
          <WholeWordText style={s.sub}>{t('reset_pw_sub')}</WholeWordText>

          <AuthField
            label={t('reset_pw_new')}
            inputProps={kb.fieldProps('new', { next: 'confirm' })}
            value={password}
            onChangeText={setPassword}
            password
            autoComplete="new-password"
            textContentType="newPassword"
            showLabel={t('auth_show_password')}
            hideLabel={t('auth_hide_password')}
          />
          <AuthField
            label={t('reset_pw_confirm')}
            inputProps={kb.fieldProps('confirm')}
            value={confirm}
            onChangeText={setConfirm}
            password
            autoComplete="new-password"
            textContentType="newPassword"
            showLabel={t('auth_show_password')}
            hideLabel={t('auth_hide_password')}
          />

          <TouchableOpacity
            style={[s.btn, loading && s.btnDisabled]}
            onPress={save}
            disabled={loading}
            accessibilityRole="button"
          >
            {loading
              ? <ActivityIndicator color={colors.onAct} />
              : <WholeWordText style={s.btnText}>{t('reset_pw_save')}</WholeWordText>}
          </TouchableOpacity>
          {/* A way out (Gate B re-review): drop this link and go on — the account the app is
              signed in to (if any) was never touched. */}
          <TouchableOpacity style={s.linkBtn} onPress={notNow} disabled={loading} accessibilityRole="button">
            <DecoratedText style={s.linkText}>{t('ob_not_now')}</DecoratedText>
          </TouchableOpacity>
          {kb.spacer}
        </ScrollView>
      </KeyboardAvoidingView>
      <DTSheet config={sheet} onClose={closeSheet} />
    </SafeAreaView>
  );
}

// Graduated (prototype.html authScreen() 'reset'): large title, ink2 sentence,
// labelled well inputs (radius 16) with the eye, one ink capsule action. Theme tokens only.
const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.ground },
  flex: { flex: 1 },
  body: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 24, gap: 14, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '600', color: c.ink, letterSpacing: -0.6 },
  sub: { fontSize: 17, lineHeight: 22, color: c.ink2 },
  btn: {
    minHeight: 52,
    borderRadius: 26,
    backgroundColor: c.act,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: c.onAct, fontSize: 17, fontWeight: '700' },
  linkBtn: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  linkText: { fontSize: 17, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick, textAlign: 'center' },
});
