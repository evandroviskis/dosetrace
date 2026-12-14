'use strict';
// A burst of events reloads once: trigger() (re)starts one timer, the reload runs waitMs after the last
// trigger. cancel() drops a pending reload (unmount). Tested in __tests__/protocolsReloadCoalesce.test.js.
function coalesceReload(reload, waitMs = 250) {
  let timer = null;
  return {
    trigger() { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; reload(); }, waitMs); },
    cancel() { if (timer) clearTimeout(timer); timer = null; },
  };
}
module.exports = { coalesceReload };
