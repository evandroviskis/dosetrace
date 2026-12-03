'use strict';
// RS-3 / RS-6 / RG-7 on stock Android 15 (Fold emulator 2026-12-02, Android 15 pt-BR; evidence
// docs/evidence/reminder-setup-conversation/fold-aberto-06c-android15-uso-da-bateria-pelo-app.png and
// fold-aberto-08b-android15-nome-gerenciar-app-fora-de-uso.png): the conversation said "toque em Bateria"
// while App info shows "Uso da bateria pelo app" and, inside it, "Permitir o uso em segundo plano" ›
// "Sem restrições"; and it said "Pausar atividade no app se não estiver em uso" while the switch is now
// "Gerenciar o app fora de uso". The names below are AOSP Settings' own strings on android15-release
// (packages/apps/Settings res/values-*/strings.xml: battery_details_title,
// manager_battery_usage_allow_background_usage_title, manager_battery_usage_unrestricted_title,
// unused_apps_switch_v2) — pt = pt-BR, es = es-US (as the app's other Android names). Samsung keeps
// its own names (samsungSettingNames.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../lib/reminderConversation');
const R = require('../lib/reminderHealth');
const T = require('../i18n/translations.js').translations;
const { renderText } = require('../lib/assistantText');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const text = (t, m) => (m.parts || [m]).map((p) => renderText(t, p.key, p.params)).join(' ');
const NOW = Date.UTC(2026, 11, 2, 12);
const AOSP15 = {
  page: { en: 'App battery usage', pt: 'Uso da bateria pelo app', es: 'Uso de batería en la app', fr: "Utilisation de la batterie par l'appli", de: 'Akkunutzung der App', it: 'Utilizzo della batteria per le app' },
  background: { en: 'Allow background usage', pt: 'Permitir o uso em segundo plano', es: 'Permitir uso en segundo plano', fr: "Autoriser l'utilisation en arrière-plan", de: 'Hintergrundnutzung zulassen', it: "Consenti l'utilizzo in background" },
  unrestricted: { en: 'Unrestricted', pt: 'Sem restrições', es: 'Sin restricciones', fr: 'Sans restriction', de: 'Uneingeschränkt', it: 'Senza limitazioni' },
  hibernation: { en: 'Manage app if unused', pt: 'Gerenciar o app fora de uso', es: 'Administrar la app si no se usa', fr: "Gérer l'appli si inutilisée", de: 'App bei Nichtnutzung pausieren', it: "Gestisci l'app se inutilizzata" },
};
const base = { os: 'android', permission: 'granted', doseChannelImportance: 3, batteryOptimized: true, exactAlarms: true, hibernationExempt: false,
  lastRefresh: null, nowMs: NOW, remindersOn: true, silent: false, activeWithTime: 1, scheduledCount: 12, syncedOnce: true };
const pixel15 = { ...base, manufacturer: 'Google', androidApi: 35 };
const pixel14 = { ...base, manufacturer: 'Google', androidApi: 34 };
const samsung15 = { ...base, manufacturer: 'samsung', androidApi: 35 };
const batteryMsg = (h) => C.choose(C.startConversation(h), 'start', h).conv.messages.filter((m) => m.item === 'battery' && m.kind === 'app')[1];

test('RS-6 Android 15: the battery step names "Uso da bateria pelo app" › "Permitir o uso em segundo plano" › "Sem restrições"', () => {
  const m = batteryMsg(pixel15);
  assert.equal(text((k) => T.pt[k], m), 'Vou abrir a página do DoseTrace. Lá, toque em Uso da bateria pelo app, depois em Permitir o uso em segundo plano e escolha Sem restrições.');
  assert.deepEqual(m.parts[1].bold, ['page', 'background', 'unrestricted'], 'the three names to tap are bold');
  for (const l of LANGS) {
    const s = text((k) => T[l][k], m);
    for (const name of ['page', 'background', 'unrestricted']) assert.ok(s.includes(AOSP15[name][l]), `${l} names "${AOSP15[name][l]}": ${s}`);
  }
  // After "nothing changed" the same names are said again.
  const step = C.choose(C.startConversation(pixel15), 'start', pixel15).conv;
  const away = C.choose(step, 'act', pixel15).conv;
  assert.equal(away.phase, 'away');
  const back = C.returned(away, pixel15);
  assert.equal(back.phase, 'retry');
  const again = [...back.messages].reverse().find((x) => x.kind === 'app' && x.item === 'battery');
  assert.match(text((k) => T.pt[k], again), /Uso da bateria pelo app, depois em Permitir o uso em segundo plano e escolha Sem restrições\.$/);
});

test('RS-6: before Android 15 the battery step keeps "Bateria" › "Sem restrições"; Samsung says "Bateria" › "Não restrito"', () => {
  // RS-14 (S25 One UI, 2026-12-03): Samsung's battery page names the choice "Não restrito" (samsungSettingNames.test.js).
  assert.equal(text((k) => T.pt[k], batteryMsg(samsung15)), 'Vou abrir a página do DoseTrace. Lá, toque em Bateria e escolha Não restrito.');
  for (const h of [pixel14, { ...base, manufacturer: 'Google' }]) {
    assert.equal(text((k) => T.pt[k], batteryMsg(h)), 'Vou abrir a página do DoseTrace. Lá, toque em Bateria e escolha Sem restrições.', JSON.stringify([h.manufacturer, h.androidApi]));
  }
});

test('RG-7 Android 15: the hibernation switch is "Gerenciar o app fora de uso" on stock Android 15+; Samsung and older keep theirs', () => {
  assert.equal(R.rowTitleKey('hibernation', 'Google', 35), 'rc_hibernation_a15');
  assert.equal(R.rowTitleKey('hibernation', 'motorola', 36), 'rc_hibernation_a15');
  assert.equal(R.rowTitleKey('hibernation', 'Google', 34), 'rc_hibernation');
  assert.equal(R.rowTitleKey('hibernation', 'Google', null), 'rc_hibernation');
  assert.equal(R.rowTitleKey('hibernation', 'samsung', 35), 'rc_hibernation_samsung');
  assert.equal(R.rowTitleKey('alarms', 'Google', 35), null);
  assert.equal(C.stepTitle('hibernation', pixel15), 'rc_hibernation_a15');
  for (const l of LANGS) assert.equal(T[l].rc_hibernation_a15, AOSP15.hibernation[l], l);
  // The step itself names it.
  const h = { ...pixel15, batteryOptimized: false };
  const conv = C.choose(C.startConversation(h), 'start', h).conv;
  const why = conv.messages.find((m) => m.item === 'hibernation' && m.kind === 'app');
  assert.equal(text((k) => T.pt[k], why), 'Desligue "Gerenciar o app fora de uso". Assim o Android nunca pausa o DoseTrace, mesmo se você ficar meses sem abrir o app.');
});

test('Android 15 names: the phone\'s Android version is read and reaches every title', () => {
  const n = read('lib/notifications.js');
  assert.match(n, /androidApi: Platform\.OS === 'android' \? \(Number\(Platform\.Version\) \|\| null\) : null,/);
  assert.match(read('components/ReminderConversation.js'), /rowTitleKey\(c\.id, health\.manufacturer, health\.androidApi\)/);
  assert.match(read('lib/reminderConversation.js'), /rowTitleKey\(id, h && h\.manufacturer, h && h\.androidApi\)/);
});
