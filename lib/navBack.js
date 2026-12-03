'use strict';
// The back row of a pushed screen names the tab it returns to (pre-build pass round 2: Progress
// opened from Today's reality-check alert said "‹ Journey" and went back to Today). state = the
// Main stack's navigation state; the route below the current one is MainTabs, whose active tab
// is where Back lands. Unknown → Journey (Progress's home). Pure (node --test).
const TAB_KEYS = { Today: 'tab_today', Protocols: 'tab_protocols', Journey: 'tab_journey', Body: 'tab_body', Settings: 'tab_settings' };
// App.js tabDefs: the tab navigator's first screen, the tab it starts on.
const FIRST_TAB = 'Today';

// The tab Back lands on from the screen on top of `state`: the active tab of the MainTabs right below
// it, or null when the route below is not MainTabs. Right after the app starts React Navigation keeps the
// tab navigator's first state out of the MainTabs route (no `state` until the first tab change; Fold
// emulator 2026-12-03: Progress read "‹ Evolução", then "‹ Hoje" once a tab had been tapped, the Dose log
// "‹ Voltar"), so it is then the tab it was opened on (params.screen) or its first tab — the same rule as
// the glass tab bar (lib/mainBar.js mainBarState), so the back row and the highlighted tab agree.
function tabUnder(state) {
  if (!state || !Array.isArray(state.routes)) return null;
  const below = state.routes[(state.index != null ? state.index : state.routes.length - 1) - 1];
  if (!below || below.name !== 'MainTabs') return null;
  const tabs = below.state;
  if (tabs && Array.isArray(tabs.routes) && tabs.routes.length) {
    const active = tabs.routes[tabs.index != null ? tabs.index : 0];
    return active && TAB_KEYS[active.name] ? active.name : null;
  }
  const opened = below.params && below.params.screen;
  return TAB_KEYS[opened] ? opened : FIRST_TAB;
}

function backTabKey(state, fallback = 'tab_journey') {
  if (!state || !Array.isArray(state.routes)) return fallback;
  const below = state.routes[(state.index != null ? state.index : state.routes.length - 1) - 1];
  // Opened over the app search (an "Entenda os números" hit): Back returns to the search, so it reads "Back".
  if (below && below.name === 'AppSearch') return 'back';
  const tab = tabUnder(state);
  return tab ? TAB_KEYS[tab] : fallback;
}

module.exports = { backTabKey, tabUnder, TAB_KEYS };
