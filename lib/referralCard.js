// What the referral card on the entry offer shows (docs/design/codigo-indicacao-link.html, approved by
// the founder 2026-11-30, panel 913d353a). Pure: no React Native imports, safe under node --test.
// CommonJS so `node --test` can require it; Metro/Babel import it via named imports.
//
// - The card is always open: title, field + Aplicar, a hint on where to find the code (no closed row).
// - A code that came from the Play Store link (source play_referrer) says "Código do link aplicado".
// - The iPhone system Paste button (UIPasteControl) only with no code and when lib/referralSync
//   shouldOfferPaste said so; the app never reads the clipboard by itself.
// - BENEFIT_LINE_ON: the extra-month sentence (the server's benefit_text) stays OFF until the store
//   offer-code redemption is proven in both stores (founder decisions 2026-11-20 and 2026-11-24).
'use strict';

const { normalizeReferralCode, isReferralCodeShape } = require('./referralCode');

const BENEFIT_LINE_ON = false;

function referralCardModel({ code, source, benefitText, platform, pasteOffered, text, checking, benefitOn = BENEFIT_LINE_ON } = {}) {
  const applied = !!code;
  const typed = normalizeReferralCode(text);
  const benefit = benefitOn && applied && typeof benefitText === 'string' && benefitText.trim() ? benefitText.trim() : null;
  return {
    applied,
    appliedKey: applied ? (source === 'play_referrer' ? 'eo_ref_link_applied' : 'eo_ref_applied') : null,
    benefit,
    hintKey: applied ? 'eo_ref_change' : 'eo_ref_hint',
    showPaste: !applied && platform === 'ios' && pasteOffered === true,
    canApply: !!typed && typed !== code && !checking,
  };
}

// The line a failed Remover shows in the applied state. Locked (after the first purchase, AP3) keeps
// today's behaviour: the account's code is shown again, no text of its own until its picture is approved.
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

module.exports = { BENEFIT_LINE_ON, referralCardModel, removeErrorKey, pastedFieldText };
