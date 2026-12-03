// The referral code card (docs/design/codigo-indicacao-link.html, approved 2026-11-30), ONE component for
// the three places that show it (founder decisions 209 and 210, 2026-12-02,
// docs/design/codigo-indicacao-paywall-ajustes.html):
//  - the entry offer (screens/EntryOfferScreen): the card, always open, with its heading;
//  - the paywall (screens/PaywallScreen, collapsible): the link "Tenho um código de indicação" under the
//    plans that opens the card in the same place, the field ready to type; a code already applied shows
//    the card at once; after the first purchase nothing (lib/referralCard referralEntryView);
//  - the Ajustes screen (screens/ReferralCodeScreen, showTitle false): the card without its heading, the
//    title is the screen's (decision 210).
// The model is lib/referralCard referralCardModel; the rules lib/referralCode through lib/referralSync.
// Locked (frame 5, AP3): the stored record says locked, or the store knows a purchase (lib/entitlement
// hasEverPurchased): with a code, the code fixed; without one, "Nenhum" and the line saying why.
// Theme tokens only (lib/theme), both themes.
import { useState, useEffect, useMemo, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Platform, AppState } from 'react-native';
import DecoratedText from './DecoratedText';
import { ClipboardPasteButton } from 'expo-clipboard';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../lib/theme';
import { applyReferralCode, removeReferralCode, loadReferralCode, flushPendingAttribution, accountReferralSynced, applyPastedReferralCode, shouldOfferPaste, deferReferralCode } from '../lib/referralSync';
import { referralCardModel, removeErrorKey, pastedFieldText, referralEntryView, pendingReferralText, referralBlocksPurchase, referralDeferred, PURCHASE_WAIT_MS } from '../lib/referralCard';
import { hasEverPurchased } from '../lib/entitlement';
import FeatureIcon from './FeatureIcon';
import CheckMark from './CheckMark';
import WholeWordText from './WholeWordText';

// The message for each way Aplicar can fail (lib/referralCode applyReferralCode reasons).
// 'locked' is not here: it turns the card locked (frame 5), never a generic error line.
const REF_ERROR = { shape: 'eo_ref_invalid', unknown: 'eo_ref_unknown', ended: 'eo_ref_ended', offline: 'eo_ref_offline', save: 'eo_ref_save_failed' };

// ref: { applyPending() } for the entry offer and the paywall (council 1.3.2): before buying, a code typed
// but not applied is applied the same way as Aplicar; resolves false only when the server said the code is
// bad (shape, unknown, ended), so the screen does not start the purchase and the card shows its error line.
// Gate B: an outage (offline / save) buys and keeps the typed code unchecked, checked later by
// flushPendingAttribution; the screens wait at most PURCHASE_WAIT_MS (lib/referralCard referralReadyToBuy).
export default forwardRef(function ReferralCodeCard({ kb, busy = false, showTitle = true, collapsible = false }, ref) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const [refText, setRefText] = useState('');
  const [refCode, setRefCode] = useState(null);
  const [refSource, setRefSource] = useState(null); // typed | link | play_referrer (frame 4: the link line)
  const [refBenefit, setRefBenefit] = useState(null); // the server benefit_text of the applied code
  const [refLocked, setRefLocked] = useState(false); // frame 5: the code is fixed after the first purchase (AP3)
  const [purchased, setPurchased] = useState(null); // the store knows a purchase (AP3 without a code, decision 209)
  const [refError, setRefError] = useState(null);
  const [refChecking, setRefChecking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [pasteOffered, setPasteOffered] = useState(false); // iPhone: something copied and no code yet
  const [codeRead, setCodeRead] = useState(false);
  const [purchaseRead, setPurchaseRead] = useState(false);
  const [opened, setOpened] = useState(false); // the paywall link was tapped
  const inputRef = useRef(null);
  const focusOnOpen = useRef(false);

  // The code the account really has: the server keeps its first code, which may replace one typed
  // or pasted here (lib/referralCode), so the stored code is read again once the sync answered.
  const refreshCode = useCallback(() => loadReferralCode().then((rec) => {
    if (rec && mounted.current) { setRefCode(rec.code); setRefSource(rec.source || null); setRefBenefit(rec.benefitText || null); setRefText(rec.code); setRefLocked(rec.locked === true); }
  }), []);

  useEffect(() => {
    refreshCode().finally(() => { if (mounted.current) setCodeRead(true); });
    accountReferralSynced().then(() => refreshCode()).catch(() => {}); // the sign-in sync (App.js)
    // AP3: a purchase the store knows of locks the card, also with no code. A slow store never holds
    // the card: after PURCHASE_WAIT_MS it is unknown (the card as before; the server still refuses).
    let waited = false;
    const timer = setTimeout(() => { waited = true; if (mounted.current) setPurchaseRead(true); }, PURCHASE_WAIT_MS);
    hasEverPurchased().then((v) => { if (mounted.current) { setPurchased(v); setPurchaseRead(true); } }).catch(() => {}).finally(() => { if (!waited) clearTimeout(timer); });
    return () => clearTimeout(timer);
  }, []);

  // The iPhone Paste button (UIPasteControl) shows when something is copied and there is no code yet;
  // checked again when she comes back to the app (the hint sends her to the video to copy it).
  useEffect(() => {
    let live = true;
    const check = () => shouldOfferPaste({ hasCode: !!refCode }).then((v) => { if (live && mounted.current) setPasteOffered(!!v); }).catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { live = false; sub.remove(); };
  }, [refCode]);

  // Aplicar asks the server (lib/referralCode checkReferralCode). Only a code it says is valid is
  // applied; unknown / ended / could not check keep what she typed so she can fix it or try again.
  // One run at a time: Aplicar and a purchase (applyPending) share it; resolves the server answer, or
  // null when nothing was pending.
  const applyRun = useRef(null);
  async function applyCode() {
    if (applyRun.current) return applyRun.current;
    if (!pendingReferralText({ text: refText, code: refCode, locked: card.locked })) return null;
    applyRun.current = runApply(refText).finally(() => { applyRun.current = null; });
    return applyRun.current;
  }
  async function runApply(text) {
    setRefChecking(true);
    setRefError(null);
    const r = await applyReferralCode(text);
    if (!mounted.current) return r;
    setRefChecking(false);
    if (r.ok) {
      setRefCode(r.code);
      setRefSource('typed');
      setRefBenefit(r.benefitText || null);
      setRefText(r.code);
      // RevenueCat + the server record (AP4, AP5); pending if offline. The answer may bring the
      // account's first code back (recorded_code): then that one is shown.
      flushPendingAttribution().then(() => refreshCode()).catch(() => {});
      return r;
    }
    // Locked (after the first purchase): no error line, the stored record is read again and the card
    // turns into frame 5 (the code fixed, with the line saying why).
    if (r.reason === 'locked') { refreshCode(); return r; }
    setRefError(t(REF_ERROR[r.reason] || 'eo_ref_save_failed'));
    return r;
  }

  useImperativeHandle(ref, () => ({
    applyPending: async () => {
      const typed = pendingReferralText({ text: refText, code: refCode, locked: card.locked });
      const r = await applyCode();
      if (typed && referralDeferred(r)) await deferReferralCode(typed);
      return !referralBlocksPurchase(r);
    },
  }));

  // Remover asks the server first (lib/referralCode removeReferralCode). Only a removal that worked
  // clears the row; locked (after the first purchase) shows the account's code again; offline keeps it.
  const removingRef = useRef(false);
  async function removeCode() {
    if (removingRef.current) return;
    removingRef.current = true;
    setRemoving(true);
    setRefError(null);
    const r = await removeReferralCode();
    removingRef.current = false;
    if (!mounted.current) return;
    setRemoving(false);
    if (r && r.ok) { setRefCode(null); setRefSource(null); setRefBenefit(null); setRefText(''); setRefLocked(false); return; }
    const key = removeErrorKey(r);
    if (key) setRefError(t(key));
    refreshCode();
  }

  // iPhone: the system Paste button hands over what she copied. "DTCODE:<CODE>" (the download page) is
  // applied at once; a plain code (copied from the video) goes into the field; other text: nothing.
  async function pasteCode(data) {
    if (refChecking) return;
    setRefChecking(true);
    setRefError(null);
    const r = await applyPastedReferralCode(data);
    if (!mounted.current) return;
    setRefChecking(false);
    if (r && r.ok) {
      setRefCode(r.code);
      setRefSource('link');
      setRefBenefit(r.benefitText || null);
      setRefText(r.code);
      refreshCode();
      return;
    }
    if (r && r.reason === 'not_code') {
      const plain = pastedFieldText(data); // a plain code copied from the video: into the field, she taps Aplicar
      if (plain) setRefText(plain);
      return;
    }
    if (r && r.reason === 'locked') { refreshCode(); return; }
    if (r && r.reason) setRefError(t(REF_ERROR[r.reason] || 'eo_ref_save_failed'));
  }

  const card = referralCardModel({ code: refCode, source: refSource, benefitText: refBenefit, platform: Platform.OS, pasteOffered, text: refText, checking: refChecking, locked: refLocked, purchased });
  const view = referralEntryView({ card, collapsible, opened, ready: codeRead && purchaseRead });

  // The paywall link opens the card "já com o campo pronto para digitar" (the field takes the focus).
  useEffect(() => {
    if (view !== 'card' || !focusOnOpen.current) return undefined;
    focusOnOpen.current = false;
    const id = setTimeout(() => { if (inputRef.current && inputRef.current.focus) inputRef.current.focus(); }, 60);
    return () => clearTimeout(id);
  }, [view]);

  if (view === 'none') return null;
  if (view === 'link') {
    return (
      <View style={s.linkRow}>
        <TouchableOpacity style={s.linkBtn} onPress={() => { focusOnOpen.current = true; setOpened(true); }} disabled={busy} accessibilityRole="button">
          <DecoratedText style={s.link}>{t('ref_paywall_link')}</DecoratedText>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <>
      {/* The referral code (docs/design/codigo-indicacao-link.html, approved 2026-11-30): always open,
          title (not on the Ajustes screen, decision 210), applied line + Remover, the field + Aplicar, the
          hint on where to find the code and, on iPhone with no code, the system Paste button. Frame 5
          (locked after the first purchase): the code with the check, or "Nenhum" when she bought without
          one, and one line saying why; no field, no Aplicar, no Remover. The benefit line only through the model (off). */}
      <View style={[s.coupon, s.couponOpen]}>
        {showTitle ? (
          <View style={s.couponHead}>
            <FeatureIcon name="star" size={18} color={colors.ink2} />
            <WholeWordText style={s.couponHeadText} accessibilityRole="header">{t('eo_ref_label')}</WholeWordText>
          </View>
        ) : null}
        {card.applied ? (
          <View style={s.okLine}>
            <CheckMark size={16} color={colors.ok} />
            <WholeWordText style={s.couponTitle}>{t(card.appliedKey).replace('{code}', refCode)}</WholeWordText>
            {card.showRemove ? (
              <TouchableOpacity style={s.linkBtn} onPress={removeCode} disabled={busy || removing} accessibilityRole="button" accessibilityState={{ busy: removing }}>
                {removing ? <ActivityIndicator size="small" color={colors.ink2} /> : <DecoratedText style={s.link}>{t('eo_ref_remove')}</DecoratedText>}
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
        {card.noneKey ? <WholeWordText style={s.couponTitle}>{t(card.noneKey)}</WholeWordText> : null}
        {card.benefit ? <WholeWordText style={s.couponBenefit}>{card.benefit}</WholeWordText> : null}
        {card.lockedKey ? <WholeWordText style={s.couponLocked}>{t(card.lockedKey)}</WholeWordText> : null}
        {card.showField ? (
          <View style={s.fieldRow}>
            <TextInput
              {...(kb ? kb.fieldProps('referral', { ref: inputRef }) : { ref: inputRef })}
              style={s.field}
              value={refText}
              onChangeText={(v) => { setRefText(v); if (refError) setRefError(null); }}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              maxLength={20}
              returnKeyType="done"
              onSubmitEditing={() => { if (card.canApply) applyCode(); }}
              accessibilityLabel={t('eo_ref_label')}
              placeholderTextColor={colors.ink3}
            />
            <TouchableOpacity style={[s.applyBtn, !card.canApply && s.busy]} onPress={applyCode} disabled={!card.canApply} accessibilityRole="button">
              {refChecking ? <ActivityIndicator size="small" color={colors.ink2} /> : <WholeWordText style={s.applyText}>{t('eo_ref_apply')}</WholeWordText>}
            </TouchableOpacity>
          </View>
        ) : null}
        {refError ? <WholeWordText style={s.fieldError}>{refError}</WholeWordText> : null}
        {card.hintKey ? <WholeWordText style={s.couponHint}>{t(card.hintKey)}</WholeWordText> : null}
        {card.showPaste ? (
          <View style={s.pasteRow}>
            <ClipboardPasteButton
              style={s.pasteBtn}
              acceptedContentTypes={['plain-text']}
              displayMode="iconAndLabel"
              onPress={pasteCode}
            />
          </View>
        ) : null}
      </View>
    </>
  );
});

const makeStyles = (c) => StyleSheet.create({
  coupon: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.tick, backgroundColor: c.raised },
  couponOpen: { flexDirection: 'column', alignItems: 'stretch', gap: 8, paddingVertical: 12 },
  couponTitle: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.ink },
  couponHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  couponHeadText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '700', color: c.ink },
  okLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  couponBenefit: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: c.data },
  couponHint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  couponLocked: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  pasteRow: { flexDirection: 'row' },
  // UIPasteControl needs a size (expo-clipboard); its look, label and icon are the system's own.
  pasteBtn: { width: 140, height: 36 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  field: { flex: 1, minHeight: 50, borderRadius: 14, backgroundColor: c.well, paddingHorizontal: 14, fontSize: 17, color: c.ink, letterSpacing: 0.5 },
  applyBtn: { minHeight: 50, borderRadius: 25, backgroundColor: c.well, borderWidth: 1, borderColor: c.line, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  applyText: { fontSize: 15, fontWeight: '700', color: c.ink },
  fieldError: { fontSize: 13, lineHeight: 18, color: c.risk },
  busy: { opacity: 0.6 },
  // The paywall link: the paywall's own underlined links (design .reflink: centred, 15 pt, -4 pt margins).
  linkRow: { flexDirection: 'row', justifyContent: 'center', marginVertical: -4 },
  linkBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  link: { fontSize: 15, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
});
