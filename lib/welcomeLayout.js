'use strict';
// Welcome screen (founder 2026-12-13): "Começar" stays pinned at the bottom; the top block (logo, name, phrase,
// then the language chips) sits lower so the logo's centre is about 45% of the screen height from the top,
// slightly above the middle, and the content fills more of the lower part. On a short screen the block is held
// back so it never reaches "Começar". Before: a fixed 114 pt above the logo (about a quarter of an iPhone).
const WELCOME_LOGO_FRACTION = 0.45;
const WELCOME_LOGO_SIZE = 112;
const WELCOME_OLD_TOP = 114;
const WELCOME_MIN_TOP = 16; // never closer than this to the top of the scroll area
const WELCOME_CLEARANCE = 16; // always this much air between the block and "Começar"

// The padding above the logo inside the scroll area.
//   windowHeight    the window's height
//   originY         the scroll area's top, measured in window coordinates
//   availableHeight the scroll area's height (it ends where "Começar"'s footer starts)
//   blockHeight     the height of the logo + name + phrase + language chips, without the padding above
function welcomeHeadTop({ windowHeight, originY, availableHeight, blockHeight }) {
  const ok = [windowHeight, originY, availableHeight, blockHeight].every((n) => Number.isFinite(n) && n >= 0);
  if (!ok || windowHeight <= 0 || availableHeight <= 0) return WELCOME_OLD_TOP;
  const wanted = windowHeight * WELCOME_LOGO_FRACTION - WELCOME_LOGO_SIZE / 2 - originY;
  const room = availableHeight - blockHeight - WELCOME_CLEARANCE;
  return Math.round(Math.max(WELCOME_MIN_TOP, Math.min(wanted, room)));
}
module.exports = { WELCOME_LOGO_FRACTION, WELCOME_LOGO_SIZE, WELCOME_OLD_TOP, WELCOME_MIN_TOP, WELCOME_CLEARANCE, welcomeHeadTop };
