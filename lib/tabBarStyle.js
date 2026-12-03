// A-136 (1): a tab screen takes no bottom safe-area edge. The tab bar sits under it and already
// clears the system bar (its padding above); a bottom edge on the screen added that inset again
// (the Fold taskbar: both book pages stopped ~80 dp above the tab bar).
export const TAB_SCREEN_EDGES = ['top', 'left', 'right'];

// A-206 (founder 2026-10-31; iPhone too since 2026-11-01): the floating glass bar (components/GlassTabBar). It takes
// its own room in the layout — the capsule plus a gap under it and the system's bottom bar — so no
// screen ends behind it. barHeight: the capsule; bottomGap: capsule to the system bar.
export function glassBarRoom(bottomInset = 0) {
  const barHeight = 64;
  const topGap = 6;
  const bottomGap = 8;
  const inset = Math.max(0, Math.ceil(bottomInset || 0));
  return { barHeight, topGap, bottomGap, inset, total: topGap + barHeight + bottomGap + inset };
}

// The height the glass bar takes (both platforms, founder 2026-11-01): what sits above it (the update
// notice) is placed from it.
export function tabBarSpace(bottomInset = 0) {
  return glassBarRoom(bottomInset).total;
}

// Screen readers (iPhone simulator accessibility tree 2026-12-03): iOS has no trait for the role "tab", so a
// tab with that role and no container reached VoiceOver as a bare "Hoje". As UIKit's own tab bar: on iOS the bar
// is a "tabbar" container (UIAccessibilityTraitTabBar: VoiceOver reads each child as "tab, 1 of 5") and each tab a
// button; on Android a "tablist" holding "tab"s (TalkBack: "tab list", "tab"). The selected state rides on each tab.
export function tabBarRoles(os) {
  return os === 'ios' ? { bar: 'tabbar', tab: 'button' } : { bar: 'tablist', tab: 'tab' };
}
