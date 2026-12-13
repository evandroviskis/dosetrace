// Founder 2026-12-12 (panel bb409e6d, 2a1277e8 "A"): tapping the tab already chosen returns it to its
// start. The glass bar (lib/mainBar mainBarPress) and the five tab screens meet here: each screen
// registers { isAtStart, toStart, scrollTop } (lib/useTabReset); the bar asks the chosen tab to go back
// to its start, or, when it is there already, to scroll its main list to the top.
const handlers = {};

export function registerTabReset(tab, handler) {
  handlers[tab] = handler;
  return () => { if (handlers[tab] === handler) delete handlers[tab]; };
}

// scroll false: the screens over the tab were just closed — only the in-screen detail goes back.
// Returns 'start' (went back), 'top' (scrolled) or 'none'.
export function resetTab(tab, { scroll } = {}) {
  const h = handlers[tab];
  if (!h) return 'none';
  if (!h.isAtStart()) { h.toStart(); return 'start'; }
  if (scroll) { h.scrollTop(); return 'top'; }
  return 'none';
}
