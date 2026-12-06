/* DoseTrace — /auth/reset and /auth/confirm (docs/specs/auth-links.md; design docs/specs/desenhos/auth-links.html).
 *
 * - Opening the page makes no network call: e-mail scanners open links on their own, and the link works only once.
 *   Supabase is called only when the person taps the button.
 * - The token leaves the address bar on load (history.replaceState). The token and the session live only in this
 *   page's memory: nothing is kept in browser storage or cookies. After success the session is signed out.
 * - Only the public anon key is used (eas.json EXPO_PUBLIC_SUPABASE_ANON_KEY).
 * - Words: the shared wording table (app commit cb8026e2, docs/design/textos-links-padrao.md) and, for the phrases
 *   that "stay as in any app", the app's i18n/translations.js keys of the same name. Keys starting with web_ are the
 *   approved design's own sentences.
 * - Text is always set with textContent, never as HTML.
 */
(function (root) {
  'use strict';

  var SUPABASE_URL = 'https://mqfvnqfusqyhqhowfweh.supabase.co';
  var ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1xZnZucWZ1c3F5aHFob3dmd2VoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU0MzQ0NzksImV4cCI6MjA5MTAxMDQ3OX0.Mx9E4AnJ2C5_ceAbFSfDBt43YgdCHq7lJKKeR27atug';
  var MIN_PASSWORD = 6; // same as the app (lib/authFlow.js MIN_PASSWORD) and Supabase
  var LEGACY_LINK = 'dosetrace://reset-password';

  var STR = {
    pt: {
      web_reset_title: 'Redefinir senha',
      web_reset_intro: 'Toque em Continuar para criar uma nova senha para sua conta DoseTrace. Funciona em qualquer aparelho.',
      ob_continue: 'Continuar',
      web_link_once: 'Este link só pode ser usado uma vez',
      reset_pw_title: 'Crie uma nova senha',
      reset_pw_new: 'Nova senha',
      reset_pw_confirm: 'Confirmar senha',
      web_show: 'Mostrar',
      web_hide: 'Ocultar',
      web_rule_len: 'Pelo menos 6 caracteres',
      web_rule_match: 'As senhas coincidem',
      reset_pw_save: 'Salvar nova senha',
      reset_pw_mismatch: 'As senhas não coincidem.',
      auth_password_too_short: 'A senha deve ter pelo menos 6 caracteres.',
      auth_password_weak: 'Escolha uma senha mais forte: mais longa, com letras e números.',
      reset_pw_same: 'A nova senha precisa ser diferente da anterior.',
      reset_pw_done_title: 'Senha atualizada',
      web_reset_done_msg: 'Abra o DoseTrace e entre com seu e-mail e a nova senha.',
      web_open_app: 'Abrir o DoseTrace',
      web_open_panel: 'Entrar no painel',
      auth_link_failed_title: 'Link expirado',
      link_new_body_unknown: 'Este link expirou ou já foi usado. Digite seu e-mail para receber um novo.',
      onboarding_email: 'E-mail',
      auth_email_ph: 'voce@exemplo.com',
      link_new_send: 'Enviar novo link',
      link_new_hint: 'Use sempre o e-mail mais recente.',
      auth_invalid_email: 'Digite um e-mail válido.',
      forgot_password_check_title: 'Verifique seu e-mail',
      link_new_sent_maybe: 'Se houver uma conta com {email}, enviamos um novo link.',
      signup_wrong_email: 'Usar outro e-mail',
      web_confirm_title: 'Confirme seu e-mail',
      web_confirm_intro: 'Toque no botão abaixo para confirmar o e-mail da sua conta DoseTrace.',
      web_confirm_btn: 'Confirmar e-mail',
      confirm_email_done_title: 'E-mail confirmado',
      web_confirm_done_msg: 'Seu e-mail foi confirmado. Abra o DoseTrace e entre.',
      auth_confirm_link_failed_msg: 'Este link expirou ou já foi usado. Se você já confirmou seu e-mail, basta entrar.',
      error_network: 'Problema de conexão. Verifique sua internet e tente novamente.',
      error_generic: 'Algo deu errado. Tente novamente.',
      auth_too_many: 'Muitas tentativas. Aguarde um momento e tente novamente.',
      web_legacy_body: 'Abra o DoseTrace para escolher uma nova senha. Este link abre o app.',
      web_legacy_hint: 'Está no computador? Abra este mesmo e-mail no celular onde o DoseTrace está instalado — a nova senha é definida dentro do app.'
    },
    en: {
      web_reset_title: 'Reset password',
      web_reset_intro: 'Tap Continue to create a new password for your DoseTrace account. Works on any device.',
      ob_continue: 'Continue',
      web_link_once: 'This link can only be used once',
      reset_pw_title: 'Set a new password',
      reset_pw_new: 'New password',
      reset_pw_confirm: 'Confirm password',
      web_show: 'Show',
      web_hide: 'Hide',
      web_rule_len: 'At least 6 characters',
      web_rule_match: 'Passwords match',
      reset_pw_save: 'Save new password',
      reset_pw_mismatch: "The passwords don't match.",
      auth_password_too_short: 'Password must be at least 6 characters.',
      auth_password_weak: 'Choose a stronger password: longer, with letters and numbers.',
      reset_pw_same: 'Your new password must be different from your old one.',
      reset_pw_done_title: 'Password updated',
      web_reset_done_msg: 'Open DoseTrace and sign in with your email and new password.',
      web_open_app: 'Open DoseTrace',
      web_open_panel: 'Open the dashboard',
      auth_link_failed_title: 'Link expired',
      link_new_body_unknown: 'This link has expired or has already been used. Enter your email to get a new one.',
      onboarding_email: 'Email address',
      auth_email_ph: 'you@example.com',
      link_new_send: 'Send new link',
      link_new_hint: 'Always use the most recent email.',
      auth_invalid_email: 'Please enter a valid email address.',
      forgot_password_check_title: 'Check your email',
      link_new_sent_maybe: 'If an account exists for {email}, we sent a new link.',
      signup_wrong_email: 'Use a different email',
      web_confirm_title: 'Confirm your email',
      web_confirm_intro: 'Tap the button below to confirm the email for your DoseTrace account.',
      web_confirm_btn: 'Confirm email',
      confirm_email_done_title: 'Email confirmed',
      web_confirm_done_msg: 'Your email is confirmed. Open DoseTrace and sign in.',
      auth_confirm_link_failed_msg: "This link has expired or has already been used. If you've already confirmed your email, just sign in.",
      error_network: 'Connection problem. Check your internet and try again.',
      error_generic: 'Something went wrong. Please try again.',
      auth_too_many: 'Too many attempts. Please wait a moment and try again.',
      web_legacy_body: 'Open DoseTrace to choose a new password. This link opens the app.',
      web_legacy_hint: 'On a computer? Open this same email on the phone where DoseTrace is installed — the new password is set inside the app.'
    },
    es: {
      web_reset_title: 'Restablecer contraseña',
      web_reset_intro: 'Toca Continuar para crear una nueva contraseña para tu cuenta de DoseTrace. Funciona en cualquier dispositivo.',
      ob_continue: 'Continuar',
      web_link_once: 'Este enlace solo se puede usar una vez',
      reset_pw_title: 'Crea una nueva contraseña',
      reset_pw_new: 'Nueva contraseña',
      reset_pw_confirm: 'Confirmar contraseña',
      web_show: 'Mostrar',
      web_hide: 'Ocultar',
      web_rule_len: 'Al menos 6 caracteres',
      web_rule_match: 'Las contraseñas coinciden',
      reset_pw_save: 'Guardar nueva contraseña',
      reset_pw_mismatch: 'Las contraseñas no coinciden.',
      auth_password_too_short: 'La contraseña debe tener al menos 6 caracteres.',
      auth_password_weak: 'Elige una contraseña más segura: más larga, con letras y números.',
      reset_pw_same: 'La nueva contraseña tiene que ser distinta de la anterior.',
      reset_pw_done_title: 'Contraseña actualizada',
      web_reset_done_msg: 'Abre DoseTrace e inicia sesión con tu correo y la nueva contraseña.',
      web_open_app: 'Abrir DoseTrace',
      web_open_panel: 'Entrar al panel',
      auth_link_failed_title: 'Enlace caducado',
      link_new_body_unknown: 'Este enlace ha caducado o ya se ha usado. Escribe tu correo para recibir uno nuevo.',
      onboarding_email: 'Correo electrónico',
      auth_email_ph: 'tu@ejemplo.com',
      link_new_send: 'Enviar nuevo enlace',
      link_new_hint: 'Usa siempre el correo más reciente.',
      auth_invalid_email: 'Introduce una dirección de correo válida.',
      forgot_password_check_title: 'Revisa tu correo',
      link_new_sent_maybe: 'Si existe una cuenta con {email}, te hemos enviado un nuevo enlace.',
      signup_wrong_email: 'Usar otro correo',
      web_confirm_title: 'Confirma tu correo',
      web_confirm_intro: 'Toca el botón de abajo para confirmar el correo de tu cuenta de DoseTrace.',
      web_confirm_btn: 'Confirmar correo',
      confirm_email_done_title: 'Correo confirmado',
      web_confirm_done_msg: 'Tu correo está confirmado. Abre DoseTrace e inicia sesión.',
      auth_confirm_link_failed_msg: 'Este enlace ha caducado o ya se ha usado. Si ya has confirmado tu correo, solo tienes que iniciar sesión.',
      error_network: 'Problema de conexión. Comprueba tu conexión a internet e inténtalo de nuevo.',
      error_generic: 'Algo salió mal. Inténtalo de nuevo.',
      auth_too_many: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
      web_legacy_body: 'Abre DoseTrace para elegir una nueva contraseña. Este enlace abre la app.',
      web_legacy_hint: '¿Estás en una computadora? Abre este mismo correo en el teléfono donde tienes DoseTrace — la contraseña se cambia dentro de la app.'
    },
    fr: {
      web_reset_title: 'Réinitialiser le mot de passe',
      web_reset_intro: 'Touchez Continuer pour créer un nouveau mot de passe pour votre compte DoseTrace. Fonctionne sur tous les appareils.',
      ob_continue: 'Continuer',
      web_link_once: "Ce lien ne peut être utilisé qu'une seule fois",
      reset_pw_title: 'Définir un nouveau mot de passe',
      reset_pw_new: 'Nouveau mot de passe',
      reset_pw_confirm: 'Confirmer le mot de passe',
      web_show: 'Afficher',
      web_hide: 'Masquer',
      web_rule_len: 'Au moins 6 caractères',
      web_rule_match: 'Les mots de passe correspondent',
      reset_pw_save: 'Enregistrer le mot de passe',
      reset_pw_mismatch: 'Les mots de passe ne correspondent pas.',
      auth_password_too_short: 'Le mot de passe doit contenir au moins 6 caractères.',
      auth_password_weak: 'Choisissez un mot de passe plus sûr : plus long, avec des lettres et des chiffres.',
      reset_pw_same: 'Le nouveau mot de passe doit être différent de l’ancien.',
      reset_pw_done_title: 'Mot de passe mis à jour',
      web_reset_done_msg: 'Ouvrez DoseTrace et connectez-vous avec votre e-mail et le nouveau mot de passe.',
      web_open_app: 'Ouvrir DoseTrace',
      web_open_panel: 'Ouvrir le tableau de bord',
      auth_link_failed_title: 'Lien expiré',
      link_new_body_unknown: 'Ce lien a expiré ou a déjà été utilisé. Saisissez votre e-mail pour en recevoir un nouveau.',
      onboarding_email: 'Adresse e-mail',
      auth_email_ph: 'vous@exemple.com',
      link_new_send: 'Envoyer un nouveau lien',
      link_new_hint: "Utilisez toujours l'e-mail le plus récent.",
      auth_invalid_email: 'Veuillez saisir une adresse e-mail valide.',
      forgot_password_check_title: 'Vérifiez votre e-mail',
      link_new_sent_maybe: 'Si un compte existe pour {email}, nous avons envoyé un nouveau lien.',
      signup_wrong_email: 'Utiliser une autre adresse e-mail',
      web_confirm_title: 'Confirmez votre e-mail',
      web_confirm_intro: "Touchez le bouton ci-dessous pour confirmer l'adresse e-mail de votre compte DoseTrace.",
      web_confirm_btn: "Confirmer l'e-mail",
      confirm_email_done_title: 'E-mail confirmé',
      web_confirm_done_msg: 'Votre e-mail est confirmé. Ouvrez DoseTrace et connectez-vous.',
      auth_confirm_link_failed_msg: "Ce lien a expiré ou a déjà été utilisé. Si vous avez déjà confirmé votre adresse e-mail, il vous suffit de vous connecter.",
      error_network: 'Problème de connexion. Vérifiez votre connexion Internet et réessayez.',
      error_generic: 'Une erreur s’est produite. Veuillez réessayer.',
      auth_too_many: 'Trop de tentatives. Veuillez patienter un instant et réessayer.',
      web_legacy_body: 'Ouvrez DoseTrace pour choisir un nouveau mot de passe. Ce lien ouvre l’app.',
      web_legacy_hint: 'Sur un ordinateur ? Ouvrez ce même e-mail sur le téléphone où DoseTrace est installé — le mot de passe se change dans l’app.'
    },
    de: {
      web_reset_title: 'Passwort zurücksetzen',
      web_reset_intro: 'Tippe auf Weiter, um ein neues Passwort für dein DoseTrace-Konto zu erstellen. Funktioniert auf jedem Gerät.',
      ob_continue: 'Weiter',
      web_link_once: 'Dieser Link kann nur einmal verwendet werden',
      reset_pw_title: 'Neues Passwort festlegen',
      reset_pw_new: 'Neues Passwort',
      reset_pw_confirm: 'Passwort bestätigen',
      web_show: 'Anzeigen',
      web_hide: 'Verbergen',
      web_rule_len: 'Mindestens 6 Zeichen',
      web_rule_match: 'Passwörter stimmen überein',
      reset_pw_save: 'Neues Passwort speichern',
      reset_pw_mismatch: 'Die Passwörter stimmen nicht überein.',
      auth_password_too_short: 'Das Passwort muss mindestens 6 Zeichen lang sein.',
      auth_password_weak: 'Wähle ein sichereres Passwort: länger, mit Buchstaben und Zahlen.',
      reset_pw_same: 'Das neue Passwort muss sich vom alten unterscheiden.',
      reset_pw_done_title: 'Passwort aktualisiert',
      web_reset_done_msg: 'Öffne DoseTrace und melde dich mit deiner E-Mail-Adresse und dem neuen Passwort an.',
      web_open_app: 'DoseTrace öffnen',
      web_open_panel: 'Zum Dashboard',
      auth_link_failed_title: 'Link abgelaufen',
      link_new_body_unknown: 'Dieser Link ist abgelaufen oder wurde bereits verwendet. Gib deine E-Mail-Adresse ein, um einen neuen zu erhalten.',
      onboarding_email: 'E-Mail-Adresse',
      auth_email_ph: 'du@beispiel.de',
      link_new_send: 'Neuen Link senden',
      link_new_hint: 'Verwende immer die neueste E-Mail.',
      auth_invalid_email: 'Bitte eine gültige E-Mail-Adresse eingeben.',
      forgot_password_check_title: 'Prüfe deine E-Mails',
      link_new_sent_maybe: 'Falls es ein Konto für {email} gibt, haben wir einen neuen Link gesendet.',
      signup_wrong_email: 'Andere E-Mail-Adresse verwenden',
      web_confirm_title: 'Bestätige deine E-Mail-Adresse',
      web_confirm_intro: 'Tippe auf die Schaltfläche unten, um die E-Mail-Adresse deines DoseTrace-Kontos zu bestätigen.',
      web_confirm_btn: 'E-Mail bestätigen',
      confirm_email_done_title: 'E-Mail bestätigt',
      web_confirm_done_msg: 'Deine E-Mail-Adresse ist bestätigt. Öffne DoseTrace und melde dich an.',
      auth_confirm_link_failed_msg: 'Dieser Link ist abgelaufen oder wurde bereits verwendet. Wenn du deine E-Mail-Adresse schon bestätigt hast, melde dich einfach an.',
      error_network: 'Verbindungsproblem. Prüfe deine Internetverbindung und versuche es erneut.',
      error_generic: 'Etwas ist schiefgelaufen. Bitte versuche es erneut.',
      auth_too_many: 'Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.',
      web_legacy_body: 'Öffne DoseTrace, um ein neues Passwort zu wählen. Dieser Link öffnet die App.',
      web_legacy_hint: 'Am Computer? Öffne dieselbe E-Mail auf dem Handy, auf dem DoseTrace installiert ist — das neue Passwort wird in der App gesetzt.'
    },
    it: {
      web_reset_title: 'Reimposta password',
      web_reset_intro: 'Tocca Continua per creare una nuova password per il tuo account DoseTrace. Funziona su qualsiasi dispositivo.',
      ob_continue: 'Continua',
      web_link_once: 'Questo link può essere usato una sola volta',
      reset_pw_title: 'Imposta una nuova password',
      reset_pw_new: 'Nuova password',
      reset_pw_confirm: 'Conferma password',
      web_show: 'Mostra',
      web_hide: 'Nascondi',
      web_rule_len: 'Almeno 6 caratteri',
      web_rule_match: 'Le password coincidono',
      reset_pw_save: 'Salva nuova password',
      reset_pw_mismatch: 'Le password non coincidono.',
      auth_password_too_short: 'La password deve contenere almeno 6 caratteri.',
      auth_password_weak: 'Scegli una password più sicura: più lunga, con lettere e numeri.',
      reset_pw_same: 'La nuova password deve essere diversa da quella precedente.',
      reset_pw_done_title: 'Password aggiornata',
      web_reset_done_msg: 'Apri DoseTrace e accedi con la tua email e la nuova password.',
      web_open_app: 'Apri DoseTrace',
      web_open_panel: 'Apri la dashboard',
      auth_link_failed_title: 'Link scaduto',
      link_new_body_unknown: 'Questo link è scaduto o è già stato usato. Inserisci la tua email per riceverne uno nuovo.',
      onboarding_email: 'Indirizzo email',
      auth_email_ph: 'tu@esempio.it',
      link_new_send: 'Invia nuovo link',
      link_new_hint: "Usa sempre l'email più recente.",
      auth_invalid_email: 'Inserisci un indirizzo email valido.',
      forgot_password_check_title: 'Controlla la tua email',
      link_new_sent_maybe: 'Se esiste un account per {email}, abbiamo inviato un nuovo link.',
      signup_wrong_email: "Usa un'altra email",
      web_confirm_title: 'Conferma la tua email',
      web_confirm_intro: "Tocca il pulsante qui sotto per confermare l'email del tuo account DoseTrace.",
      web_confirm_btn: 'Conferma email',
      confirm_email_done_title: 'Email confermata',
      web_confirm_done_msg: 'La tua email è confermata. Apri DoseTrace e accedi.',
      auth_confirm_link_failed_msg: 'Questo link è scaduto o è già stato usato. Se hai già confermato la tua email, ti basta accedere.',
      error_network: 'Problema di connessione. Controlla la tua connessione a internet e riprova.',
      error_generic: 'Qualcosa è andato storto. Riprova.',
      auth_too_many: 'Troppi tentativi. Attendi un momento e riprova.',
      web_legacy_body: 'Apri DoseTrace per scegliere una nuova password. Questo link apre l’app.',
      web_legacy_hint: 'Sei al computer? Apri questa stessa email sul telefono dove hai DoseTrace — la nuova password si imposta nell’app.'
    }
  };

  function pickLang(nav) {
    var list = nav && nav.languages && nav.languages.length ? nav.languages : [nav && nav.language];
    for (var i = 0; i < list.length; i++) {
      var c = String(list[i] || '').slice(0, 2).toLowerCase();
      if (STR[c]) return c;
    }
    return 'en';
  }

  function parseQuery(s) {
    var out = {};
    String(s || '').replace(/^[?#]/, '').split('&').forEach(function (part) {
      if (!part) return;
      var i = part.indexOf('=');
      var k = i < 0 ? part : part.slice(0, i);
      var v = i < 0 ? '' : part.slice(i + 1);
      try { k = decodeURIComponent(k.replace(/\+/g, ' ')); v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { /* keep raw */ }
      out[k] = v;
    });
    return out;
  }

  function isPhone(nav) {
    var ua = String((nav && nav.userAgent) || '');
    return /iphone|ipad|ipod|android/i.test(ua) || (/Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1);
  }

  function each(list, fn) { for (var i = 0; i < list.length; i++) fn(list[i]); }

  function start(win) {
    var doc = win.document;
    var nav = win.navigator || {};
    var page = doc.body.getAttribute('data-page');
    var lang = pickLang(nav);
    var S = STR[lang];

    // Read the link, then take it out of the address bar before anything else happens.
    var loc = win.location;
    var search = String(loc.search || '');
    var hash = String(loc.hash || '');
    var q = parseQuery(search);
    var tokenHash = q.token_hash || '';
    var type = q.type || '';
    try { if (search || hash) win.history.replaceState(null, '', loc.pathname); } catch (e) { /* old browser: carry on */ }

    doc.documentElement.setAttribute('lang', lang);
    doc.title = (page === 'confirm' ? S.web_confirm_title : S.web_reset_title) + ' · DoseTrace';
    each(doc.querySelectorAll('[data-t]'), function (el) { el.textContent = S[el.getAttribute('data-t')]; });
    each(doc.querySelectorAll('[data-t-ph]'), function (el) { el.setAttribute('placeholder', S[el.getAttribute('data-t-ph')]); });
    var phone = isPhone(nav);
    each(doc.querySelectorAll('[data-phone]'), function (el) { el.hidden = !phone; });
    each(doc.querySelectorAll('[data-desktop]'), function (el) { el.hidden = phone; });

    function $(id) { return doc.getElementById(id); }

    function show(id, focus) {
      each(doc.querySelectorAll('[data-screen]'), function (el) { el.hidden = el.id !== id; });
      if (focus === false) return; // first screen: leave focus where the browser put it
      var target = focus ? $(focus) : $(id + '-title');
      if (target && target.focus) { try { target.focus(); } catch (e) { /* ignore */ } }
    }

    function setErr(id, key) {
      var el = $(id);
      el.textContent = key ? S[key] : '';
      el.hidden = !key;
    }

    function setBusy(btn, on) {
      btn.disabled = on;
      if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
    }

    // One call to Supabase Auth. Resolves to { ok, status, body } or { offline: true }.
    function call(method, path, body, bearer) {
      var headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' };
      if (bearer) headers.Authorization = 'Bearer ' + bearer;
      var init = { method: method, headers: headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
      if (body) init.body = JSON.stringify(body);
      var p;
      try { p = win.fetch(SUPABASE_URL + path, init); } catch (e) { return Promise.resolve({ offline: true, status: 0, body: {} }); }
      return p.then(function (res) {
        return res.text().then(function (t) {
          var j = {};
          try { j = t ? JSON.parse(t) : {}; } catch (e) { j = {}; }
          return { ok: !!res.ok, status: res.status, body: j || {} };
        }, function () { return { ok: !!res.ok, status: res.status, body: {} }; });
      }, function () { return { offline: true, status: 0, body: {} }; });
    }

    function errCode(r) { return String((r.body && (r.body.error_code || r.body.error)) || ''); }
    function errMsg(r) { return String((r.body && (r.body.msg || r.body.message || r.body.error_description)) || ''); }
    function tooMany(r) { return r.status === 429 || /rate_limit/.test(errCode(r)); }
    function linkRefused(r) { return r.status >= 400 && r.status < 500; }

    function signOut(token) {
      // Ends only this browser session (scope=local); the person stays signed in on their phone.
      return call('POST', '/auth/v1/logout?scope=local', null, token);
    }

    if (page === 'reset') startReset(); else if (page === 'confirm') startConfirm();

    function startReset() {
      var accessToken = null;
      var busy = false;

      if (!tokenHash && (q.code || hash.length > 1)) {
        // Old e-mails (PKCE ?code=… or #fragment) keep opening the app, as before.
        var link = LEGACY_LINK + '?' + (q.code ? search.replace(/^\?/, '') : hash.slice(1));
        $('legacy-open').setAttribute('href', link);
        show('legacy', false);
        if (phone) win.setTimeout(function () { win.location.href = link; }, 700);
        return;
      }
      show(tokenHash ? 'r1' : 'r4', false);

      var go = $('r1-go');
      go.addEventListener('click', function () {
        if (busy) return undefined;
        busy = true;
        setErr('r1-err', null);
        setBusy(go, true);
        return call('POST', '/auth/v1/verify', { type: 'recovery', token_hash: tokenHash }).then(function (r) {
          busy = false;
          setBusy(go, false);
          if (r.ok && r.body.access_token) {
            accessToken = r.body.access_token;
            tokenHash = '';
            $('r2-user').value = (r.body.user && r.body.user.email) || '';
            show('r2', 'r2-p1');
            return;
          }
          if (r.offline) return setErr('r1-err', 'error_network');
          if (tooMany(r)) return setErr('r1-err', 'auth_too_many');
          if (linkRefused(r)) return show('r4', 'r4-email');
          setErr('r1-err', 'error_generic');
        });
      });

      var p1 = $('r2-p1');
      var p2 = $('r2-p2');
      function rules() {
        $('r2-rule-len').setAttribute('data-ok', p1.value.length >= MIN_PASSWORD ? '1' : '0');
        $('r2-rule-match').setAttribute('data-ok', p1.value.length > 0 && p1.value === p2.value ? '1' : '0');
      }
      p1.addEventListener('input', rules);
      p2.addEventListener('input', rules);
      rules();

      [['r2-show1', p1], ['r2-show2', p2]].forEach(function (pair) {
        var btn = $(pair[0]);
        var input = pair[1];
        btn.addEventListener('click', function () {
          var showing = input.type === 'password';
          input.setAttribute('type', showing ? 'text' : 'password');
          btn.textContent = showing ? S.web_hide : S.web_show;
          btn.setAttribute('aria-pressed', showing ? 'true' : 'false');
        });
      });

      var save = $('r2-save');
      $('r2-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (busy) return undefined;
        setErr('r2-err', null);
        if (p1.value.length < MIN_PASSWORD) return setErr('r2-err', 'auth_password_too_short');
        if (p1.value !== p2.value) return setErr('r2-err', 'reset_pw_mismatch');
        busy = true;
        setBusy(save, true);
        return call('PUT', '/auth/v1/user', { password: p1.value }, accessToken).then(function (r) {
          busy = false;
          setBusy(save, false);
          if (r.ok) {
            var token = accessToken;
            accessToken = null;
            p1.value = '';
            p2.value = '';
            $('r2-user').value = '';
            show('r3');
            return signOut(token);
          }
          if (r.offline) return setErr('r2-err', 'error_network');
          if (tooMany(r)) return setErr('r2-err', 'auth_too_many');
          var c = errCode(r);
          var m = errMsg(r);
          if (c === 'same_password') return setErr('r2-err', 'reset_pw_same');
          if (c === 'weak_password' || (r.status === 422 && /password/i.test(m))) {
            var reasons = (r.body.weak_password && r.body.weak_password.reasons) || [];
            var short = reasons.indexOf('length') >= 0 || /at least|characters/i.test(m);
            return setErr('r2-err', short ? 'auth_password_too_short' : 'auth_password_weak');
          }
          if (r.status === 401 || r.status === 403 || /jwt|session/.test(c)) {
            accessToken = null;
            return show('r4', 'r4-email');
          }
          setErr('r2-err', 'error_generic');
        });
      });

      var email = $('r4-email');
      var send = $('r4-send');
      $('r4-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (busy) return undefined;
        setErr('r4-err', null);
        var addr = String(email.value || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return setErr('r4-err', 'auth_invalid_email');
        busy = true;
        setBusy(send, true);
        return call('POST', '/auth/v1/recover', { email: addr }).then(function (r) {
          busy = false;
          setBusy(send, false);
          if (r.ok) {
            // The server answers the same whether the account exists or not, so the sentence says "if".
            $('r5-msg').textContent = S.link_new_sent_maybe.replace('{email}', addr);
            show('r5');
            return;
          }
          if (r.offline) return setErr('r4-err', 'error_network');
          if (tooMany(r)) return setErr('r4-err', 'auth_too_many');
          if (/email/.test(errCode(r))) return setErr('r4-err', 'auth_invalid_email');
          setErr('r4-err', 'error_generic');
        });
      });

      $('r5-other').addEventListener('click', function () {
        email.value = '';
        setErr('r4-err', null);
        show('r4', 'r4-email');
      });
    }

    function startConfirm() {
      var busy = false;
      var ok = tokenHash && (type === '' || type === 'email' || type === 'signup');
      show(ok ? 'c1' : 'c3', false);
      var go = $('c1-go');
      go.addEventListener('click', function () {
        if (busy || !tokenHash) return undefined;
        busy = true;
        setErr('c1-err', null);
        setBusy(go, true);
        return call('POST', '/auth/v1/verify', { type: type === 'signup' ? 'signup' : 'email', token_hash: tokenHash }).then(function (r) {
          busy = false;
          setBusy(go, false);
          if (r.ok) {
            tokenHash = '';
            // Website session, painel-site.md CC-6: an account created on the website (signup_source 'web', set only
            // by the website sign-up) also gets "Entrar no painel"; an account made in the app keeps today's page.
            var meta = (r.body.user && r.body.user.user_metadata) || {};
            var web = meta.signup_source === 'web';
            $('c2-panel').hidden = !web;
            $('c2-open').setAttribute('class', web ? 'btn sec2' : 'btn'); // the panel is the main way; the app button is the outlined one
            show('c2');
            if (r.body.access_token) return signOut(r.body.access_token);
            return;
          }
          if (r.offline) return setErr('c1-err', 'error_network');
          if (tooMany(r)) return setErr('c1-err', 'auth_too_many');
          if (linkRefused(r)) return show('c3');
          setErr('c1-err', 'error_generic');
        });
      });
    }
  }

  root.DTAuth = { STR: STR, pickLang: pickLang, MIN_PASSWORD: MIN_PASSWORD };
  if (root.document && root.document.body && root.document.body.getAttribute('data-page')) start(root);
})(this);
