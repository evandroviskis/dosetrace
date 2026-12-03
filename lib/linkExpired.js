'use strict';
// Panel nº 219 (founder 2026-12-03 "1 aprovo"; picture docs/design/link-vencido-novo-link.html/.png; wording
// docs/design/textos-links-padrao.md). An emailed link — new password or confirm email — that cannot be used:
// the DoseTrace sheet says "Link expirado" and offers "Enviar novo link" right there, to the address of that
// attempt when this run of the app knows it (lib/authDraft, memory only), otherwise to the address typed in the
// field (the button stays off until something is typed). After the tap: "Verifique seu e-mail" with the honest
// sentence — the server answers the same whether the account exists or not, so the app never says it was sent
// (PA-56). Pure (node --test): the sends come in through deps.
const { EMAIL_RE, authErrorMessage } = require('./authFlow');
const { errorSheet } = require('./errorSheet');

// kind: 'reset' | 'confirm'. onSend(kind, email) on "Enviar novo link"; onSignIn(email) on "Entrar" (confirm).
function linkExpiredSheet({ t, kind, email, onSend, onSignIn }) {
  const known = String(email || '').trim();
  const confirm = kind === 'confirm';
  const body = confirm ? t('auth_confirm_link_failed_msg') : t(known ? 'auth_link_failed_msg' : 'link_new_body_unknown');
  // DTSheet hands the field's text to a button's onPress; two long labels stack with the LAST one on top.
  const secondary = confirm
    ? { label: t('onboarding_signin_title'), kind: 'secondary', onPress: (typed) => onSignIn && onSignIn(String(typed || '').trim()) }
    : { label: t('ob_not_now'), kind: 'secondary' };
  return {
    icon: 'warning',
    title: t('auth_link_failed_title'),
    body,
    input: {
      defaultValue: known,
      placeholder: t('auth_email_ph'),
      accessibilityLabel: t('onboarding_email'),
      keyboardType: 'email-address',
      autoCapitalize: 'none',
      autoComplete: 'email',
      textContentType: 'emailAddress',
      // Filled: no keyboard over the buttons; empty: the keyboard opens on the field.
      autoFocus: !known,
    },
    // One key: "neste celular" while emailed links are PKCE; it becomes "Use sempre o e-mail mais recente."
    // when the Painel's /auth pages go live and the email templates change.
    hint: t('link_new_hint'),
    buttons: [
      secondary,
      { label: t('link_new_send'), kind: 'primary', needsInput: true, onPress: (typed) => onSend && onSend(kind, String(typed || '').trim()) },
    ],
  };
}

// The send behind "Enviar novo link": the same calls the app already makes (reset → "Esqueceu a senha?",
// confirm → "Reenviar link"). Resolves to the next sheet: "Verifique seu e-mail", or the existing
// "Não foi possível enviar o link" with the reason in the person's language (never the raw server text).
async function sendNewLink({ t, kind, email, deps }) {
  const addr = String(email || '').trim();
  if (!EMAIL_RE.test(addr)) return errorSheet(t, 'sendLink', t('auth_invalid_email'));
  const context = kind === 'confirm' ? 'signup' : 'reset_request';
  let error = null;
  try {
    const res = kind === 'confirm' ? await deps.sendSignupConfirmation(addr) : await deps.sendPasswordReset(addr);
    error = res && res.error;
  } catch (e) {
    error = e || new Error('send failed');
  }
  if (error) return errorSheet(t, 'sendLink', authErrorMessage(error, t, context));
  return {
    icon: 'check',
    title: t('forgot_password_check_title'),
    // Replacer function: a "$" in an address is kept literally.
    body: t('link_new_sent_maybe').replace('{email}', () => addr),
    buttons: [{ label: t('ok'), kind: 'primary' }],
  };
}

module.exports = { linkExpiredSheet, sendNewLink };
