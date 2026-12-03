// What the referral card on the entry offer shows (docs/design/codigo-indicacao-link.html, approved by
// the founder 2026-11-30, panel 913d353a). Pure: no React Native imports, safe under node --test.
// CommonJS so `node --test` can require it; Metro/Babel import it via named imports.
//
// - The card is always open: title, field + Aplicar, a hint on where to find the code (no closed row).
// - A code that came from the Play Store link (source play_referrer) says "Código do link aplicado".
// - The iPhone system Paste button (UIPasteControl) only with no code and when lib/referralSync
//   shouldOfferPaste said so; the app never reads the clipboard by itself.
// - Locked (frame 5, after the first purchase): the code with the check, no field, no Aplicar, no
//   Remover, no Paste, and one line saying why (eo_ref_locked_note).
// - BENEFIT_LINE_ON: the extra-month sentence (the server's benefit_text) stays OFF until the store
//   offer-code redemption is proven in both stores (founder decisions 2026-11-20 and 2026-11-24).
// - AP3 also without a code (decisions 209/210, 2026-12-02, docs/design/codigo-indicacao-paywall-ajustes.html):
//   purchased (lib/entitlement hasEverPurchased, the store history) locks the card too. Bought with a
//   code: the code locked (frame 5). Bought without one: "Nenhum" and one line saying a code can no
//   longer be added (eo_ref_locked_none_note), no field, no Aplicar, no Paste. Unknown (null): as before.
// - The same card shows in three places (components/ReferralCodeCard): the entry offer, the paywall
//   (a link under the plans that opens it, referralEntryView) and the Ajustes screen.
'use strict';

const { normalizeReferralCode, isReferralCodeShape } = require('./referralCode');

const BENEFIT_LINE_ON = false;

function referralCardModel({ code, source, benefitText, platform, pasteOffered, text, checking, locked, purchased, benefitOn = BENEFIT_LINE_ON } = {}) {
  const applied = !!code;
  // Frame 5 (approved 2026-11-30, "1 A"): after the first purchase the code is fixed (rule 96 A, AP3).
  // A stored record that says locked === true, or a purchase the store knows of (purchased === true,
  // with or without a code, decision 209) locks the card; unknown (null) is the card as before.
  const isLocked = (applied && locked === true) || purchased === true;
  const typed = normalizeReferralCode(text);
  const benefit = benefitOn && applied && typeof benefitText === 'string' && benefitText.trim() ? benefitText.trim() : null;
  return {
    applied,
    locked: isLocked,
    appliedKey: applied ? (source === 'play_referrer' ? 'eo_ref_link_applied' : 'eo_ref_applied') : null,
    benefit,
    noneKey: isLocked && !applied ? 'ref_none' : null,
    hintKey: isLocked ? null : applied ? 'eo_ref_change' : 'eo_ref_hint',
    lockedKey: isLocked ? (applied ? 'eo_ref_locked_note' : 'eo_ref_locked_none_note') : null,
    showField: !isLocked,
    showRemove: applied && !isLocked,
    showPaste: !applied && !isLocked && platform === 'ios' && pasteOffered === true,
    canApply: !isLocked && !!typed && typed !== code && !checking,
  };
}

// The line a failed Remover shows in the applied state. Locked (after the first purchase, AP3) has no
// error line: the stored record is read again and the card turns locked (frame 5).
function removeErrorKey(r) {
  if (r && r.ok) return null;
  if (r && r.reason === 'locked') return null;
  return 'eo_ref_remove_failed';
}

// What the system Paste button handed over, when it is a plain code (copied from the creator's video
// or profile, as the hint says) rather than the download page's "DTCODE:<CODE>": it goes into the
// field for her to tap Aplicar. Any other text (or an image): null, nothing happens.
function pastedFieldText(data) {
  const text = typeof data === 'string' ? data : data && data.type === 'text' ? data.text : null;
  if (typeof text !== 'string') return null;
  const code = normalizeReferralCode(text);
  return isReferralCodeShape(code) ? code : null;
}

// Where the card shows (decision 209). Not collapsible (the entry offer, the Ajustes screen): always the
// card. The paywall (collapsible): nothing until the stored code and the purchase answer were read (no
// link that appears and vanishes); nothing once locked (no code can be added after the first purchase);
// the card at once when a code is applied ("o paywall mostra direto o cartão ... sem o link") or after
// the link was tapped; otherwise the link. → 'card' | 'link' | 'none'.
function referralEntryView({ card, collapsible, opened, ready } = {}) {
  if (!collapsible) return 'card';
  if (!ready || !card || card.locked) return 'none';
  return card.applied || opened ? 'card' : 'link';
}

// The Ajustes row's subtitle: the applied code, or "Nenhum" (ref_none). rec: lib/referralCode's stored record.
function referralRowSubtitle(rec, t) {
  const code = rec && typeof rec.code === 'string' ? rec.code : '';
  return isReferralCodeShape(code) ? { text: code, isCode: true } : { text: t('ref_none'), isCode: false };
}

// A code typed in the field but not applied (no tap on Aplicar) is applied before a purchase (council
// 1.3.2; the entry offer and the paywall only sent a code already applied). The pending text: what the
// field holds, when it differs from the applied code and the card is not locked; otherwise null.
function pendingReferralText({ text, code, locked } = {}) {
  if (locked) return null;
  const typed = normalizeReferralCode(text);
  return typed && typed !== code ? typed : null;
}

// Whether that apply answer stops the purchase: any failure except locked (after the first purchase the
// code is fixed and the card turns locked; the purchase goes on). null (nothing was pending) never stops it.
function referralBlocksPurchase(r) {
  if (!r || r.ok) return false;
  return r.reason !== 'locked';
}

// The screens ask the card (its ref, components/ReferralCodeCard applyPending) right before buying. No
// card (the paywall link still closed, or the card not shown): nothing pending, buy. A failed apply, or
// one that threw, does not buy: the card shows its error line.
async function referralReadyToBuy(card) {
  if (!card || typeof card.applyPending !== 'function') return true;
  try {
    return (await card.applyPending()) !== false;
  } catch {
    return false;
  }
}

module.exports = { BENEFIT_LINE_ON, referralCardModel, removeErrorKey, pastedFieldText, referralEntryView, referralRowSubtitle, pendingReferralText, referralBlocksPurchase, referralReadyToBuy };
