'use strict';
// Found on the iPhone Duo simulator 2026-12-18 at Accessibility extra large text: the title of the Progresso
// detail screen split in the middle of the word ("Progres / so"). The pushed screen's title measured its room
// while the screen was still settling (426 pt of about 700) and the cap drawn from that number never reached the
// rendered text. Like the bar and sheet titles (1.4x), the title of a pushed detail screen now stops growing at
// 1.4x, where the longest title word of every language fits the row with room to spare. Same for the other
// detail screens that use the same title (Dose log, Referral code, Team messages, Widget settings).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the Progress screen title stops growing at 1.4x so the word never splits', () => {
  assert.match(read('screens/ProgressScreen.js'), /<WholeWordText style=\{s\.title\} maxScale=\{1\.4\}>\{t\('cal_snap_title'\)\}<\/WholeWordText>/);
});

test('the other detail screen titles stop at 1.4x too', () => {
  const log = read('screens/LogScreen.js');
  assert.equal((log.match(/<WholeWordText style=\{\[s\.title, s\.titleLead\]\} maxScale=\{1\.4\}>\{t\('log_title'\)\}/g) || []).length, 1);
  assert.equal((log.match(/<WholeWordText style=\{s\.title\} maxScale=\{1\.4\}>\{t\('log_title'\)\}/g) || []).length, 1);
  assert.match(read('screens/ReferralCodeScreen.js'), /<WholeWordText style=\{s\.title\} maxScale=\{1\.4\} accessibilityRole="header">\{t\('settings_referral_code'\)\}/);
  assert.match(read('screens/TeamMessagesScreen.js'), /<WholeWordText style=\{s\.title\} maxScale=\{1\.4\} accessibilityRole="header">\{t\('settings_team_messages'\)\}/);
  assert.match(read('screens/WidgetSettingsScreen.js'), /<WholeWordText style=\{s\.title\} maxScale=\{1\.4\} accessibilityRole="header">\{t\('widget_settings_title'\)\}/);
});
