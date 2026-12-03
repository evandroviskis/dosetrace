'use strict';
// A-110 RG-7 (founder 2026-10-07, screenshot of App info on his Fold): a row must carry the name the
// phone shows on the screen its button opens. Samsung calls "Pause app activity if unused"
// "Manage app if unused". Names below are Samsung's own strings, read from the Fold's Settings
// (SecSettings) and Device care (SmartManager_v5) resources on 2026-10-07 — pt = pt-BR, es = es-US.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');
const R = require('../lib/reminderHealth');
const T = require('../i18n/translations.js').translations || require('../i18n/translations.js');

const SAMSUNG = {
  hibernation: { en: 'Manage app if unused', pt: 'Gerenciar aplicativo não usado', es: 'Administrar aplicación no usada',
    fr: "Gérer l'appli si inutilisée", de: 'App verwalten, wenn ungenutzt', it: 'Gestisci app se non utilizzate' },
  deepSleep: { en: 'Deep sleeping apps', pt: 'Aplicativos em suspensão profunda', es: 'Aplicaciones en suspensión profunda',
    fr: 'Applications en veille profonde', de: 'Apps in tiefem Standby', it: 'App in sospensione avanzata' },
  limits: { en: 'Background usage limits', pt: 'Limites de uso em segundo plano', es: 'Límites de uso en segundo plano',
    fr: 'Limites utilisation arrière-plan', de: 'Grenzen der Hintergrundnutzung', it: 'Limiti per l’uso in background' },
};
const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it'];

test('RG-7 Samsung: the hibernation row is titled with Samsung\'s name on a Samsung phone only', () => {
  assert.equal(R.rowTitleKey('hibernation', 'samsung'), 'rc_hibernation_samsung');
  assert.equal(R.rowTitleKey('hibernation', 'SAMSUNG'), 'rc_hibernation_samsung');
  assert.equal(R.rowTitleKey('hibernation', 'Google'), 'rc_hibernation');
  assert.equal(R.rowTitleKey('hibernation', null), 'rc_hibernation');
  assert.equal(R.rowTitleKey('alarms', 'samsung'), null, 'other rows keep their own title');
  for (const l of LANGS) assert.equal(T[l].rc_hibernation_samsung, SAMSUNG.hibernation[l], l);
});

test('RG-7 Samsung: deep sleeping apps and its path use Samsung\'s own names in all 6 languages', () => {
  for (const l of LANGS) {
    assert.equal(T[l].rc_deep_sleep, SAMSUNG.deepSleep[l], `${l} rc_deep_sleep`);
    assert.ok(T[l].rc_deep_sleep_sub.includes(SAMSUNG.limits[l]), `${l} rc_deep_sleep_sub names "${SAMSUNG.limits[l]}"`);
  }
});

test('RG-7 Samsung: Check reminders and the setup step title rows through rowTitleKey', () => {
  // RS (2026-11-05): the conversation's summary rows and step titles use the phone's own names.
  const src = read('components/ReminderConversation.js');
  assert.match(src, /rowTitleKey\(c\.id, health\.manufacturer, health\.androidApi\)/);
  const C = require('../lib/reminderConversation');
  assert.equal(C.stepTitle('hibernation', { manufacturer: 'samsung' }), 'rc_hibernation_samsung');
  for (const l of LANGS) assert.ok(T[l].rcv_deep_sleep_path.includes(SAMSUNG.limits[l]) && T[l].rcv_deep_sleep_path.includes(SAMSUNG.deepSleep[l]), `${l} rcv_deep_sleep_path`);
});

// RS-14 (Galaxy S25 Ultra SM-S938U, One UI 9 / Android 17, release APK c6dadb48, 2026-12-03): the battery
// step said "escolha Sem restrições" while Samsung's App info › Bateria page names the choice "Não restrito".
// Read on that phone with Settings in each app language (cmd locale set-app-locales, pt = pt-BR, es = es-US
// and es-ES alike): Samsung's names differ from stock Android's (android15SettingNames.test.js) in five
// languages, so a Samsung phone gets Samsung's word and every other phone keeps Android's.
const SAMSUNG_UNRESTRICTED = { en: 'Unrestricted', pt: 'Não restrito', es: 'No restringido', fr: 'Non restreinte',
  de: 'Nicht eingeschränkt', it: 'Senza restrizioni' };
const { renderText } = require('../lib/assistantText');
const say = (l, m) => (m.parts || [m]).map((p) => renderText((k) => T[l][k], p.key, p.params)).join(' ');
const rsBase = { os: 'android', permission: 'granted', doseChannelImportance: 3, batteryOptimized: true, exactAlarms: true,
  hibernationExempt: false, lastRefresh: null, nowMs: Date.UTC(2026, 11, 3, 12), remindersOn: true, silent: false,
  activeWithTime: 1, scheduledCount: 12, syncedOnce: true };
const batteryWhere = (h) => {
  const C = require('../lib/reminderConversation');
  return C.choose(C.startConversation(h), 'start', h).conv.messages.filter((m) => m.item === 'battery' && m.kind === 'app')[1];
};

test('RS-14 Samsung: the battery step names Samsung\'s own choice ("Não restrito"), in all 6 languages', () => {
  for (const api of [33, 34, 35, 36]) {
    const m = batteryWhere({ ...rsBase, manufacturer: 'samsung', androidApi: api });
    assert.equal(say('pt', m), 'Vou abrir a página do DoseTrace. Lá, toque em Bateria e escolha Não restrito.', `api ${api}`);
    for (const l of LANGS) {
      assert.equal(T[l].rc_battery_ok_samsung, SAMSUNG_UNRESTRICTED[l], l);
      assert.ok(say(l, m).includes(SAMSUNG_UNRESTRICTED[l]) && say(l, m).includes(T[l].rc_battery), `${l}: ${say(l, m)}`);
    }
  }
});

test('RS-14: a phone that is not a Samsung keeps Android\'s own word for the battery choice', () => {
  const m = batteryWhere({ ...rsBase, manufacturer: 'Google', androidApi: 34 });
  assert.equal(say('pt', m), 'Vou abrir a página do DoseTrace. Lá, toque em Bateria e escolha Sem restrições.');
});

test('RS-14 Samsung: the Today battery alert names Samsung\'s choice on a Samsung phone, Android\'s elsewhere', () => {
  for (const l of LANGS) {
    assert.ok(T[l].today_alert_battery_body_samsung.includes(SAMSUNG_UNRESTRICTED[l]), `${l}: ${T[l].today_alert_battery_body_samsung}`);
    assert.ok(T[l].today_alert_battery_body.includes(T[l].rc_battery_ok), l);
  }
  assert.equal(T.pt.today_alert_battery_body_samsung, 'Deixe a bateria do DoseTrace em Não restrito para os lembretes chegarem na hora.');
  const src = read('screens/TodayScreen.js');
  assert.match(src, /isSamsung\(remindersHealth && remindersHealth\.manufacturer\) \? 'today_alert_battery_body_samsung' : 'today_alert_battery_body'/);
});
