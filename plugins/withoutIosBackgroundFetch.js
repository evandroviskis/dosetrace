// expo-task-manager's auto-applied plugin adds UIBackgroundModes: ["fetch"] on iOS. DoseTrace registers no iOS
// background fetch / periodic task, so that mode is dropped: an undeclared-purpose background mode is an App
// Review question (Guideline 2.5.4) we don't need to answer. Only 'fetch' is removed: since 2026-12-12 the
// iPhone declares 'remote-notification' (expo-notifications enableBackgroundRemoteNotifications) for the one
// silent device_replaced push (lib/replacedWakeTask); that mode is kept.
const { withInfoPlist } = require('expo/config-plugins');

module.exports = function withoutIosBackgroundFetch(config) {
  return withInfoPlist(config, (c) => {
    const modes = c.modResults.UIBackgroundModes;
    if (Array.isArray(modes)) {
      const next = modes.filter((m) => m !== 'fetch');
      if (next.length) c.modResults.UIBackgroundModes = next;
      else delete c.modResults.UIBackgroundModes;
    }
    return c;
  });
};
