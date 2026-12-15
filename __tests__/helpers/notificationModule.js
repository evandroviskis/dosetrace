'use strict';
// The WHOLE lib/notificationActions.js under plain node, its imports replaced by fakes (the same approach as
// notificationActionRetry.test.js). over: fakes that replace the defaults; shared.store: the phone's AsyncStorage.
const { read } = require('./extractFn');
const { notificationTakeTarget } = require('../../lib/markTaken');
const { parseDoseId, foodReminderDay, notifData } = require('../../lib/notificationPlan');

const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

function loadModule(over = {}, shared = {}) {
  const src = read('lib/notificationActions.js')
    .split('\n').filter((l) => !/^import\s/.test(l)).join('\n')
    .replace(/^export\s+/gm, '');
  const log = [];
  const store = shared.store || {};
  let taskFn = null;
  const N = {
    dismissNotificationAsync: async (id) => log.push(['dismiss', id]),
    scheduleNotificationAsync: async (req) => log.push(['post', req.content.title]),
    clearLastNotificationResponseAsync: async () => {},
    getLastNotificationResponseAsync: async () => null,
    registerTaskAsync: async () => {},
    addNotificationResponseReceivedListener: () => {},
  };
  const deps = {
    AppState: { currentState: 'active', addEventListener: () => {} },
    Platform: { OS: 'android' },
    AsyncStorage: { getItem: async (k) => (k in store ? store[k] : null), setItem: async (k, v) => { store[k] = v; } },
    initDatabase: () => {},
    getProtocolById: (id) => ({ id, name: 'Zinc', type: 'oral', active: 1 }),
    recordDoseTaken: (id, o) => { log.push(['write', id, o]); return { logId: 7, protocol: { name: 'Zinc', type: 'oral' }, dayKey: TODAY }; },
    notificationTakeTarget, parseDoseId, foodReminderDay, notifData,
    localISO: require('../../lib/localDate').localISO,
    needsSiteQuestion: () => false, isInsulinProtocol: () => false,
    newQuestion: (q) => q,
    saveQuestion: async (_s, q) => log.push(['question', q]),
    snoozeNotification: async () => {},
    cancelTodaysDoseReminders: async (id, n) => log.push(['cancelToday', id, n]),
    syncAllNotifications: async () => {},
    closeFoodDay: async () => true,
    postInfoNotice: async (c) => log.push(['post', c.title]),
    readAppLanguage: async () => 'en',
    enterBackgroundRun: () => 'gen', leaveBackgroundRun: () => {}, resetBackgroundRun: () => {},
    requestSync: () => log.push(['sync']),
    notifyDataChanged: (k) => log.push(['changed', k]),
    Analytics: { doseLogged: (e) => log.push(['analytics', e]), notifAction: () => {} },
    isWakePayload: () => false,
    refreshNow: async () => {},
    require: (m) => {
      if (m === 'expo-notifications') return N;
      if (m === 'expo-task-manager') return { isTaskDefined: () => false, defineTask: (_n, fn) => { taskFn = fn; } };
      if (m === '../i18n/translations') return { translations: { en: { notif_taken_nothing_title: 'Nothing new logged', notif_taken_nothing_body: 'x' } } };
      throw new Error('unexpected require ' + m);
    },
    ...over,
  };
  const names = Object.keys(deps);
  // eslint-disable-next-line no-new-func
  const mod = new Function(...names, `${src}\nreturn { handleNotificationResponse, ${/function concludeSlot/.test(src) ? 'concludeSlot,' : ''} };`)(...names.map((n) => deps[n]));
  return { ...mod, log, store, task: () => taskFn };
}

const response = (over = {}, date = 1760950000000) => ({
  actionIdentifier: 'MARK_TAKEN',
  notification: { date, request: { identifier: `dose-12-${TODAY}-t1`, content: { data: { protocolId: 12, dayKey: TODAY, ti: 1, ...over } } } },
});

module.exports = { loadModule, response, TODAY };
