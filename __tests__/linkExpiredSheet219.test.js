'use strict';
// Panel nº 219 (founder 2026-12-03, "1 aprovo"; picture docs/design/link-vencido-novo-link.html/.png) and the
// standard sign-in wording (founder 2026-12-03: on common moments the words every big app uses — "Link
// expirado", "Este link expirou ou já foi usado.", "Enviar novo link", "Verifique seu e-mail", "Usar outro
// e-mail", "Sua sessão expirou"; table docs/design/textos-links-padrao.md, commit cb8026e2).
// An emailed link (new password or confirm email) that cannot be used no longer only explains and closes: the
// sheet says "Link expirado", offers "Enviar novo link" to the address of that attempt (known in memory only,
// otherwise typed), and after the tap shows "Verifique seu e-mail" with an honest sentence ("Se houver uma
// conta com {email}, enviamos um novo link." — the server answers the same whether the account exists or not).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function load() {
  const src = fs.readFileSync(path.join(__dirname, '../i18n/translations.js'), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
  return mod.exports.translations;
}
const tr = load();
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const tFor = (lang) => (k) => (tr[lang][k] == null ? k : tr[lang][k]);
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

// docs/design/textos-links-padrao.md, section 1 (every row, six languages) and section 2 (the new keys).
const WORDING = {
  auth_link_failed_title: {
    pt: 'Link expirado', en: 'Link expired', es: 'Enlace caducado', fr: 'Lien expiré', de: 'Link abgelaufen', it: 'Link scaduto',
  },
  auth_link_failed_msg: {
    pt: 'Este link expirou ou já foi usado. Por segurança, cada link vale por pouco tempo.',
    en: 'This link has expired or has already been used. For security, each link is only valid for a short time.',
    es: 'Este enlace ha caducado o ya se ha usado. Por seguridad, cada enlace solo es válido durante poco tiempo.',
    fr: "Ce lien a expiré ou a déjà été utilisé. Par sécurité, chaque lien n'est valable que peu de temps.",
    de: 'Dieser Link ist abgelaufen oder wurde bereits verwendet. Aus Sicherheitsgründen ist jeder Link nur kurz gültig.',
    it: 'Questo link è scaduto o è già stato usato. Per sicurezza, ogni link è valido solo per poco tempo.',
  },
  auth_confirm_link_failed_msg: {
    pt: 'Este link expirou ou já foi usado. Se você já confirmou seu e-mail, basta entrar.',
    en: "This link has expired or has already been used. If you've already confirmed your email, just sign in.",
    es: 'Este enlace ha caducado o ya se ha usado. Si ya has confirmado tu correo, solo tienes que iniciar sesión.',
    fr: "Ce lien a expiré ou a déjà été utilisé. Si vous avez déjà confirmé votre adresse e-mail, il vous suffit de vous connecter.",
    de: 'Dieser Link ist abgelaufen oder wurde bereits verwendet. Wenn du deine E-Mail-Adresse schon bestätigt hast, melde dich einfach an.',
    it: 'Questo link è scaduto o è già stato usato. Se hai già confermato la tua email, ti basta accedere.',
  },
  reset_pw_link_expired: {
    pt: 'Este link expirou ou já foi usado. Para receber um novo, toque em "Esqueceu a senha?" na tela Entrar.',
    en: 'This link has expired or has already been used. To get a new one, tap "Forgot password?" on the sign-in screen.',
    es: 'Este enlace ha caducado o ya se ha usado. Para recibir uno nuevo, toca «¿Olvidaste tu contraseña?» en la pantalla de inicio de sesión.',
    fr: 'Ce lien a expiré ou a déjà été utilisé. Pour en recevoir un nouveau, touchez « Mot de passe oublié ? » sur l\'écran de connexion.',
    de: 'Dieser Link ist abgelaufen oder wurde bereits verwendet. Tippe auf dem Anmeldebildschirm auf „Passwort vergessen?“, um einen neuen zu erhalten.',
    it: 'Questo link è scaduto o è già stato usato. Per riceverne uno nuovo, tocca «Password dimenticata?» nella schermata di accesso.',
  },
  forgot_password_check_title: {
    pt: 'Verifique seu e-mail', en: 'Check your email', es: 'Revisa tu correo', fr: 'Vérifiez votre e-mail', de: 'Prüfe deine E-Mails', it: 'Controlla la tua email',
  },
  forgot_password_sent_msg: {
    pt: 'Se houver uma conta com {email}, enviamos um link para redefinir a senha. Abra o link neste celular para criar a nova senha no DoseTrace.',
    en: 'If an account exists for {email}, we sent a link to reset your password. Open it on this phone to set your new password in DoseTrace.',
    es: 'Si existe una cuenta con {email}, te hemos enviado un enlace para restablecer la contraseña. Ábrelo en este teléfono para crear la nueva contraseña en DoseTrace.',
    fr: 'Si un compte existe pour {email}, nous vous avons envoyé un lien pour réinitialiser votre mot de passe. Ouvrez-le sur ce téléphone pour définir le nouveau mot de passe dans DoseTrace.',
    de: 'Falls es ein Konto für {email} gibt, haben wir dir einen Link zum Zurücksetzen des Passworts gesendet. Öffne ihn auf diesem Handy, um das neue Passwort in DoseTrace festzulegen.',
    it: 'Se esiste un account per {email}, ti abbiamo inviato un link per reimpostare la password. Aprilo su questo telefono per impostare la nuova password in DoseTrace.',
  },
  forgot_password_enter_email: {
    pt: 'Primeiro digite seu e-mail e depois toque em "Esqueceu a senha?".',
    en: 'Enter your email first, then tap "Forgot password?".',
    es: 'Primero introduce tu correo y luego toca «¿Olvidaste tu contraseña?».',
    fr: "Saisissez d'abord votre e-mail, puis touchez « Mot de passe oublié ? ».",
    de: 'Gib zuerst deine E-Mail ein und tippe dann auf „Passwort vergessen?“.',
    it: 'Inserisci prima la tua email, poi tocca «Password dimenticata?».',
  },
  signup_wrong_email: {
    pt: 'Usar outro e-mail', en: 'Use a different email', es: 'Usar otro correo', fr: 'Utiliser une autre adresse e-mail', de: 'Andere E-Mail-Adresse verwenden', it: "Usa un'altra email",
  },
  onboarding_confirm_msg: {
    pt: 'Enviamos um link de confirmação para {email}. Toque no link para ativar sua conta (ele pode abrir uma página da web). Depois, volte aqui e entre.',
    en: 'We sent a confirmation link to {email}. Tap the link to activate your account (it may open a web page). Then come back here and sign in.',
    es: 'Te hemos enviado un enlace de confirmación a {email}. Toca el enlace para activar tu cuenta (puede abrirse una página web). Después, vuelve aquí e inicia sesión.',
    fr: "Nous avons envoyé un lien de confirmation à {email}. Touchez le lien pour activer votre compte (une page web peut s'ouvrir). Revenez ensuite ici pour vous connecter.",
    de: 'Wir haben einen Bestätigungslink an {email} gesendet. Tippe auf den Link, um dein Konto zu aktivieren (eventuell öffnet sich eine Webseite). Komm danach hierher zurück und melde dich an.',
    it: 'Abbiamo inviato un link di conferma a {email}. Tocca il link per attivare il tuo account (potrebbe aprirsi una pagina web). Poi torna qui e accedi.',
  },
  confirm_email_done_msg: {
    pt: 'Seu e-mail foi confirmado e você já está conectado. Bem-vindo ao DoseTrace.',
    en: "Your email is confirmed and you're signed in. Welcome to DoseTrace.",
    es: 'Tu correo está confirmado y ya has iniciado sesión. Bienvenido a DoseTrace.',
    fr: 'Votre e-mail est confirmé et vous êtes connecté. Bienvenue sur DoseTrace.',
    de: 'Deine E-Mail ist bestätigt und du bist angemeldet. Willkommen bei DoseTrace.',
    it: "La tua email è confermata e hai effettuato l'accesso. Benvenuto in DoseTrace.",
  },
  err_title_session: {
    pt: 'Sua sessão expirou', en: 'Your session has expired', es: 'Tu sesión ha caducado', fr: 'Votre session a expiré', de: 'Deine Sitzung ist abgelaufen', it: 'La tua sessione è scaduta',
  },
  // Section 2: the new strings of the sheet.
  link_new_body_unknown: {
    pt: 'Este link expirou ou já foi usado. Digite seu e-mail para receber um novo.',
    en: 'This link has expired or has already been used. Enter your email to get a new one.',
    es: 'Este enlace ha caducado o ya se ha usado. Escribe tu correo para recibir uno nuevo.',
    fr: 'Ce lien a expiré ou a déjà été utilisé. Saisissez votre e-mail pour en recevoir un nouveau.',
    de: 'Dieser Link ist abgelaufen oder wurde bereits verwendet. Gib deine E-Mail-Adresse ein, um einen neuen zu erhalten.',
    it: 'Questo link è scaduto o è già stato usato. Inserisci la tua email per riceverne uno nuovo.',
  },
  link_new_send: {
    pt: 'Enviar novo link', en: 'Send new link', es: 'Enviar nuevo enlace', fr: 'Envoyer un nouveau lien', de: 'Neuen Link senden', it: 'Invia nuovo link',
  },
  // ONE key: while emailed links are PKCE (they open only on the phone that asked) it carries the "this
  // phone" wording; when the Painel /auth pages go live it becomes "Use sempre o e-mail mais recente."
  link_new_hint: {
    pt: 'Use o e-mail mais recente, neste celular.',
    en: 'Use the most recent email, on this phone.',
    es: 'Usa el correo más reciente en este teléfono.',
    fr: "Utilisez l'e-mail le plus récent sur ce téléphone.",
    de: 'Verwende die neueste E-Mail auf diesem Handy.',
    it: "Usa l'email più recente su questo telefono.",
  },
  link_new_sent_maybe: {
    pt: 'Se houver uma conta com {email}, enviamos um novo link.',
    en: 'If an account exists for {email}, we sent a new link.',
    es: 'Si existe una cuenta con {email}, te hemos enviado un nuevo enlace.',
    fr: 'Si un compte existe pour {email}, nous avons envoyé un nouveau lien.',
    de: 'Falls es ein Konto für {email} gibt, haben wir einen neuen Link gesendet.',
    it: 'Se esiste un account per {email}, abbiamo inviato un nuovo link.',
  },
};

test('LX-1: every row of textos-links-padrao.md, word for word, in the six languages', () => {
  for (const [key, byLang] of Object.entries(WORDING)) {
    for (const l of LANGS) assert.equal(tr[l][key], byLang[l], `${l}.${key}`);
  }
});

test('LX-2: the two errors the table found are fixed (button cited with its "?"; one term, "confirmado")', () => {
  for (const l of LANGS) {
    assert.ok(tr[l].forgot_password_enter_email.includes(tr[l].forgot_password), `${l}: cites the button exactly as on the screen`);
    assert.ok(tr[l].reset_pw_link_expired.includes(tr[l].forgot_password), `${l}: reset_pw_link_expired cites the button exactly`);
  }
  assert.doesNotMatch(tr.pt.confirm_email_done_msg, /verificado/);
  assert.match(tr.pt.confirm_email_done_title, /confirmado/);
  for (const l of LANGS) {
    assert.doesNotMatch(tr[l].confirm_email_done_msg, /verif|vérifi/i, `${l}: the same term as the title`);
    assert.doesNotMatch(tr[l].auth_link_failed_title, /funcion|work|fonctionn|funktion/i, `${l}: "expired", never "didn't work"`);
  }
  // The approved title "Verifique" is the one of "Esqueceu a senha?" and of the new sheet (one wording).
  assert.equal(require('../lib/authFlow').forgotPasswordSheet({ t: tFor('pt'), email: 'a@b.co', appleShown: true }).title, 'Verifique seu e-mail');
  // pt stays formal.
  for (const k of Object.keys(WORDING)) assert.doesNotMatch(tr.pt[k], /\bdá para\b|\ba gente\b|\bnão deu\b/i, k);
});

const L = require('../lib/linkExpired');
const t = tFor('pt');

test('LX-3: reset, address known — "Link expirado", the short body, the field filled, hint, Enviar novo link over Agora não', () => {
  const sent = [];
  const sh = L.linkExpiredSheet({ t, kind: 'reset', email: 'ana.souza@email.com', onSend: (k, e) => sent.push([k, e]), onSignIn: () => sent.push('signin') });
  assert.equal(sh.icon, 'warning');
  assert.equal(sh.title, 'Link expirado');
  assert.equal(sh.body, 'Este link expirou ou já foi usado. Por segurança, cada link vale por pouco tempo.');
  assert.equal(sh.input.defaultValue, 'ana.souza@email.com');
  assert.equal(sh.input.keyboardType, 'email-address');
  assert.equal(sh.input.autoCapitalize, 'none');
  assert.equal(sh.input.textContentType, 'emailAddress');
  assert.equal(sh.input.accessibilityLabel, tr.pt.onboarding_email, 'the field says what it is to a screen reader');
  assert.equal(sh.input.autoFocus, false, 'filled: no keyboard over the buttons');
  assert.equal(sh.hint, 'Use o e-mail mais recente, neste celular.');
  // DTSheet stacks two long labels with the LAST one on top: the primary goes last.
  assert.deepEqual(sh.buttons.map((b) => [b.label, b.kind]), [['Agora não', 'secondary'], ['Enviar novo link', 'primary']]);
  assert.equal(sh.buttons[1].needsInput, true, 'the button is off while the field is empty');
  sh.buttons[1].onPress('  ana.souza@email.com ');
  assert.deepEqual(sent, [['reset', 'ana.souza@email.com']], 'the typed (trimmed) address of the field is the one sent');
  assert.equal(sh.buttons[0].onPress, undefined, 'Agora não only closes');
});

test('LX-4: reset, address unknown — the field is empty with its placeholder, the keyboard opens, the body asks for it', () => {
  const sh = L.linkExpiredSheet({ t, kind: 'reset', email: '', onSend() {}, onSignIn() {} });
  assert.equal(sh.title, 'Link expirado');
  assert.equal(sh.body, 'Este link expirou ou já foi usado. Digite seu e-mail para receber um novo.');
  assert.equal(sh.input.defaultValue, '');
  assert.equal(sh.input.placeholder, tr.pt.auth_email_ph);
  assert.equal(sh.input.autoFocus, true);
  assert.equal(sh.buttons[1].needsInput, true);
  assert.equal(L.linkExpiredSheet({ t, kind: 'reset', email: null, onSend() {} }).input.defaultValue, '');
});

test('LX-5: confirm — "Link expirado", the confirm body, Enviar novo link over Entrar (with the address of the field)', () => {
  const calls = [];
  const sh = L.linkExpiredSheet({ t, kind: 'confirm', email: 'ana.souza@email.com', onSend: (k, e) => calls.push([k, e]), onSignIn: (e) => calls.push(['signin', e]) });
  assert.equal(sh.title, 'Link expirado');
  assert.equal(sh.body, 'Este link expirou ou já foi usado. Se você já confirmou seu e-mail, basta entrar.');
  assert.equal(sh.input.defaultValue, 'ana.souza@email.com');
  assert.equal(sh.hint, tr.pt.link_new_hint);
  assert.deepEqual(sh.buttons.map((b) => [b.label, b.kind]), [['Entrar', 'secondary'], ['Enviar novo link', 'primary']]);
  sh.buttons[0].onPress(' ana.souza@email.com');
  sh.buttons[1].onPress('ana.souza@email.com');
  assert.deepEqual(calls, [['signin', 'ana.souza@email.com'], ['confirm', 'ana.souza@email.com']]);
  // An unknown address on a confirm link keeps the confirm body (the person who already confirmed just signs in).
  assert.equal(L.linkExpiredSheet({ t, kind: 'confirm', email: '', onSend() {}, onSignIn() {} }).body, tr.pt.auth_confirm_link_failed_msg);
  // Every language: nothing is left as a raw key.
  for (const l of LANGS) {
    for (const kind of ['reset', 'confirm']) {
      for (const email of ['', 'a@b.co']) {
        const s = L.linkExpiredSheet({ t: tFor(l), kind, email, onSend() {}, onSignIn() {} });
        for (const v of [s.title, s.body, s.hint, s.input.placeholder, s.input.accessibilityLabel, ...s.buttons.map((b) => b.label)]) {
          assert.ok(v && !/^[a-z]+(_[a-z0-9]+)+$/.test(v), `${l}/${kind}: ${v}`);
        }
      }
    }
  }
});

test('LX-6: the tap sends to the same endpoints the app uses; after it "Verifique seu e-mail" with the honest sentence', async () => {
  const calls = [];
  const deps = {
    sendPasswordReset: async (e) => { calls.push(['reset', e]); return { error: null }; },
    sendSignupConfirmation: async (e) => { calls.push(['confirm', e]); return { error: null }; },
  };
  const a = await L.sendNewLink({ t, kind: 'reset', email: ' ana.souza@email.com ', deps });
  assert.deepEqual(calls, [['reset', 'ana.souza@email.com']]);
  assert.equal(a.icon, 'check');
  assert.equal(a.title, 'Verifique seu e-mail');
  assert.equal(a.body, 'Se houver uma conta com ana.souza@email.com, enviamos um novo link.');
  assert.deepEqual(a.buttons.map((b) => [b.label, b.kind]), [[tr.pt.ok, 'primary']]);
  const b = await L.sendNewLink({ t: tFor('en'), kind: 'confirm', email: 'a$&b@c.io', deps });
  assert.deepEqual(calls[1], ['confirm', 'a$&b@c.io']);
  assert.equal(b.title, 'Check your email');
  assert.equal(b.body, 'If an account exists for a$&b@c.io, we sent a new link.', 'the address is shown literally');
  // Never "we sent a new link to {email}" without the "if": the server cannot confirm the account exists.
  for (const l of LANGS) assert.match(tr[l].link_new_sent_maybe, /^(If|Si|Se|Falls)\b[\s\S]*\{email\}/, l);
  for (const l of LANGS) assert.equal(tr[l].link_new_sent_msg, undefined, `${l}: no sentence that claims it was sent`);
});

test('LX-7: a failed send shows the existing "Não foi possível enviar o link"; a malformed address is refused before any call', async () => {
  const calls = [];
  const deps = {
    sendPasswordReset: async (e) => { calls.push(e); return { error: { status: 429, code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' } }; },
    sendSignupConfirmation: async (e) => { calls.push(e); throw new Error('Network request failed'); },
  };
  const a = await L.sendNewLink({ t, kind: 'reset', email: 'ana@email.com', deps });
  assert.equal(a.icon, 'warning');
  assert.equal(a.title, tr.pt.err_title_send_link);
  assert.equal(a.title, 'Não foi possível enviar o link');
  assert.ok(a.body && a.body !== 'email rate limit exceeded', 'never the raw server message');
  const b = await L.sendNewLink({ t, kind: 'confirm', email: 'ana@email.com', deps });
  assert.equal(b.title, 'Não foi possível enviar o link');
  assert.ok(b.body);
  const c = await L.sendNewLink({ t, kind: 'reset', email: 'ana', deps });
  assert.equal(c.title, 'Não foi possível enviar o link');
  assert.equal(c.body, tr.pt.auth_invalid_email);
  assert.deepEqual(calls, ['ana@email.com', 'ana@email.com'], 'nothing sent for a malformed address');
});

test('LX-8: the address of the attempt lives in memory only and is forgotten with the typed address', () => {
  const d = read('lib', 'authDraft.js');
  assert.match(d, /export function rememberLinkEmail\(kind, email\)/);
  assert.match(d, /export function linkEmail\(kind\)/);
  assert.match(d, /export function clearAuthDraft\(\) \{ draftEmail = ''; linkEmails = \{\}; \}/);
  assert.doesNotMatch(d, /AsyncStorage|SecureStore|import /, 'never written to storage');
  const sb = read('lib', 'supabase.js');
  // The reset request and the signup confirmation remember the address only when the server took the request.
  assert.match(sb, /export async function sendPasswordReset\(email\) \{\n\s+const res = await supabase\.auth\.resetPasswordForEmail\(email, \{\n\s+redirectTo: passwordResetRedirectUrl\(\),\n\s+\}\);\n\s+if \(!res\.error\) rememberLinkEmail\('reset', email\);\n\s+return res;/);
  assert.match(sb, /export async function sendSignupConfirmation\(email\) \{\n\s+const res = await supabase\.auth\.resend\(\{ type: 'signup', email, options: \{ emailRedirectTo: emailConfirmRedirectUrl\(\) \} \}\);\n\s+if \(!res\.error\) rememberLinkEmail\('confirm', email\);\n\s+return res;/);
  const auth = read('screens', 'AuthScreen.js');
  assert.match(auth, /const \{ error \} = await sendSignupConfirmation\(addr\);/, 'Resend link uses the same call');
  assert.doesNotMatch(auth, /supabase\.auth\.resend\(/, 'one place for the resend');
  assert.match(auth, /if \(next === 'signed_in'\) return;\n\s+rememberLinkEmail\('confirm', email\.trim\(\)\);[^\n]*\n\s+setSignupDone\(true\);/, 'the sign-up address is the confirm attempt');
});

test('LX-9: App.js — the reset and confirm failures open this sheet; the old explain-and-close sheet is gone', () => {
  const app = read('App.js');
  assert.match(app, /import \{ linkExpiredSheet, sendNewLink \} from '\.\/lib\/linkExpired';/);
  assert.match(app, /linkExpiredSheet\(\{ t, kind: linkFailed, email: linkEmail\(linkFailed\), onSend: onLinkSend, onSignIn: onLinkSignIn \}\)/);
  // One config per failed link (memo): a re-render of the root never resets what the person typed in the field.
  assert.match(app, /const expiredSheet = useMemo\(\(\) => \(linkFailed === 'reset' \|\| linkFailed === 'confirm'[\s\S]{0,220}: null\), \[linkFailed, t\]\);/);
  assert.match(app, /else if \(linkResult\) setLinkResult\(null\);/);
  assert.doesNotMatch(app, /errorSheet\(t, 'link'/, 'rebuild = replace: no second sheet for the same moment');
  assert.match(app, /sendNewLink\(\{ t, kind, email, deps: \{ sendPasswordReset, sendSignupConfirmation \} \}\)/);
  // The answer (sent / error) is the next sheet of the same DTSheet, before any failed-link sheet.
  assert.match(app, /: linkResult\n\s+\? linkResult\n\s+: linkFailed/);
  // Entrar: the sign-in form, with the address of the field (onboarding marked seen, as its own Entrar does).
  assert.match(app, /const onLinkSignIn = \(email\) => \{\n\s+if \(email\) setAuthDraft\(email\);\n\s+onFinishOnboarding && onFinishOnboarding\('signin'\);\n\s+setSignInAsk\(\(n\) => n \+ 1\);\n\s+\};/);
  assert.match(app, /<AuthScreen onBack=\{onBackToOnboarding\} initialMode=\{authEntry\.mode\} signInAsk=\{signInAsk\} \/>/);
  const auth = read('screens', 'AuthScreen.js');
  assert.match(auth, /const signInAskSeen = useRef\(signInAsk\);\n\s+useEffect\(\(\) => \{\n\s+if \(!signInAsk \|\| signInAsk === signInAskSeen\.current\) return;\n\s+signInAskSeen\.current = signInAsk;\n\s+setSignupDone\(false\);\n\s+setMode\('signin'\);\n\s+setPassword\(''\);\n\s+setEmailState\(getAuthDraft\(\)\);\n\s+\}, \[signInAsk\]\);/);
});

test('LX-10: the sheet is the app\'s DTSheet — email keyboard, accessible field, theme tokens only, no emoji', () => {
  const pp = read('screens', 'components', 'ProtocolParts.js');
  const field = pp.slice(pp.indexOf('{shown.input ? ('), pp.indexOf(') : null}', pp.indexOf('{shown.input ? (')));
  assert.match(field, /keyboardType=\{shown\.input\.keyboardType\}/);
  assert.match(field, /autoFocus=\{shown\.input\.autoFocus !== false\}/);
  assert.match(field, /accessibilityLabel=\{shown\.input\.accessibilityLabel \|\| shown\.title\}/);
  assert.match(field, /placeholderTextColor=\{c\.ink3\}/);
  const lx = read('lib', 'linkExpired.js');
  assert.doesNotMatch(lx, /#[0-9a-f]{3,8}\b|'white'|'black'|rgba?\(/i, 'no colour: DTSheet draws it with the theme tokens (both themes)');
  assert.doesNotMatch(lx, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'no emoji');
  for (const l of LANGS) for (const k of Object.keys(WORDING)) assert.doesNotMatch(tr[l][k], /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, `${l}.${k}`);
});
