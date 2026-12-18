'use strict';
// The site's privacy policy mirrors the app's 1.3.2 policy (app session, feat/referral-link 575c42ee, SR-18,
// founder 2026-12-05 question 1 = A). Publish it on the day 1.3.2 is released, when the server reminders on
// iPhone really start; until then this commit stays off main. The site keeps its own lines (This website,
// the affiliate link, track.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const p = fs.readFileSync(path.join(__dirname, '..', 'web', 'privacy-policy.html'), 'utf8');

// App 1.3.3 (measurements diary, insulin mark, home-screen widget): the site policy mirrors the app text of
// 2026-12-17 (founder board, origin website, 2026-12-17, all A; proposal docs/design/home-e-privacidade-1-3-3.html
// part 2). Published on the day 1.3.3 is in the stores, apart from the home page.
test('the site policy is dated December 17, 2026, with a marker for the publication date', () => {
  assert.match(p, /Last updated: December 17, 2026/);
  assert.doesNotMatch(p, /Last updated: December 5, 2026/);
  assert.match(p, /<!-- PUBLISH-DATE: change the date below to the day the policy goes live -->\n\s*<p class="updated">/);
});

test('1.3.3 section 1: the measurements diary and the insulin mark are named in the health and journal data', () => {
  assert.ok(p.includes('"Reality check" results, and the notes you write. If you use the measurements diary (insulin, glucose, blood pressure, and other measures), it also holds the insulin units you log, your blood glucose readings, your blood pressure (systolic, diastolic, and, if you type it, pulse), the other measures you type (a name, a value, and a unit), the medicine you tie a measurement to, and the meal and the note you attach to an entry. If you mark a protocol as insulin, we also keep that mark and its kind (basal, rapid, premixed, or other). The diary is kept in your account, synced like the rest of your data, and deleted with Delete account.</p>'));
});

test('1.3.3 section 1: the widget paragraph follows the journal data paragraph', () => {
  const W = '<p><strong>Home-screen and lock-screen widget.</strong> If you add the DoseTrace widget, the app saves a small summary on your phone for the widget to show (on iPhone in an App Group shared with the widget, on Android in the app\u2019s own storage). The app builds this summary itself, and it holds only what the widget shows: the next dose with its time and units, the vial, and the estimated amount (the compound name only if you turn off discreet mode). It does not hold your email, lab results, weight, glucose readings, or notes. Discreet mode is on by default and hides the compound name. The summary is deleted when you sign out. The widget sends nothing off your phone.</p>';
  const flat = p.replace(/&rsquo;/g, '\u2019').replace(/'/g, '\u2019');
  assert.ok(flat.includes(W.replace(/'/g, '\u2019')), 'widget paragraph');
  assert.ok(p.indexOf('Home-screen and lock-screen widget.') > p.indexOf('<strong>Health and journal data.</strong>'));
  assert.ok(!p.includes('estimated level'), 'widget term matches the app policy (c45047c7): estimated amount');
  assert.ok(p.indexOf('Home-screen and lock-screen widget.') < p.indexOf('<h2>2. Where your information is kept</h2>'));
});

test('1.3.3 section 3: the diary is only shown back to you, never used for ads, and no AI feature reads it', () => {
  assert.ok(p.includes('data brokers. Your measurements diary is used only to show it back to you in the app, in the exports you ask for, and to sync it to your account. It is not used for ads, and no AI feature reads it.</p>'));
});

test('1.3.3 section 5: the diary is not sent to any AI feature', () => {
  assert.ok(p.includes('not the content. Your measurements diary (insulin units, glucose, blood pressure, other measures, meals, and notes) is not sent to any AI feature. The protocol assistant'));
});

test('1.3.3 section 8: how deleting clears the diary values and the insulin mark', () => {
  assert.ok(p.includes('and its dose logs and vials, and the insulin mark and kind if it had them; only a small marker remains'));
  assert.ok(p.includes('knows it was deleted. A measurements diary entry you delete is marked as removed, and what it held (glucose, blood pressure, pulse, other measure, meal, note, and the medicine it was tied to) is cleared from our database; only its ID, its time, and the removal mark remain, for the same reason. Deleting your account in Settings permanently removes your synced data (the diary included) and your sign-in from our servers;'));
});

test('1.3.3 text rules: the policy never says the app interprets, alerts, recommends or diagnoses the diary, and has no banned words', () => {
  const diary = p.slice(p.indexOf('If you use the measurements diary'), p.indexOf('<h2>2.'))
    + p.slice(p.indexOf('Your measurements diary is used only'), p.indexOf('<h2>4.'))
    + p.slice(p.indexOf('Your measurements diary (insulin units'), p.indexOf('Your measurements diary (insulin units') + 200)
    + p.slice(p.indexOf('A measurements diary entry'), p.indexOf('A measurements diary entry') + 400);
  assert.ok(diary.length > 600);
  assert.doesNotMatch(diary, /interpret|alert|recommend|diagnos|advis|prescri|doctor|calculator|does the math/i);
  assert.doesNotMatch(p, /[\u{1F000}-\u{1FAFF}☀-➿]/u, 'no emoji');
  assert.doesNotMatch(p, /calculator|does the math|prescribed|your doctor/i);
});

test('section 4 says the server prepares iPhone reminders when the app has not been opened (SR-18)', () => {
  assert.ok(p.includes('<strong>Apple Push Notification service</strong> on iPhone. On iPhone, the app also tells our server how far ahead it has scheduled your reminders and whether notifications are allowed. If you have not opened the app for a while, our server prepares the reminders that are due and sends their text through <strong>Expo</strong> and <strong>Apple Push Notification service</strong>. It is the same text your phone would show, such as the dose amount; the compound name is included only when "Show names in notifications" is on. You can turn reminders off'));
});

test('the journal data names the dose observation (fasting or with a meal, the note)', () => {
  assert.ok(p.includes('whether you took a dose fasting or with a meal, the observation you write about a dose, and whether you changed an amount by hand;'));
});

test('the site keeps its own lines', () => {
  assert.match(p, /<strong>This website\.<\/strong>/);
  assert.match(p, /href="\/affiliates"/);
  assert.match(p, /track\.js/);
});

test('delta council 1.3.2 (e749e37a): the server sends some iPhone reminders; sign-out offline keeps the token until the next connection', () => {
  assert.ok(p.includes('scheduled on your phone. On iPhone, if you have not opened the app for a while, our server sends some of them (see below).'));
  assert.ok(p.includes('The app removes this token when you sign out (if the phone is offline at that moment, the next time the app opens with a connection; until then our server may still send reminders to that phone) or when'));
});

test('one phone: stopping notifications to a replaced phone is best effort, same words as the app policy (fa662787)', () => {
  assert.ok(p.includes('to tell you which phone your account is on when you sign in on another one, and to try to stop notifications to a phone that was replaced. This is best effort and does not always work, for example if the app was closed or the phone was in a power-saving mode.</p>'));
  assert.ok(!p.includes('and to stop notifications to a phone that was replaced.'));
});
