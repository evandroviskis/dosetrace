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

test('the site policy is dated December 5, 2026', () => {
  assert.match(p, /Last updated: December 5, 2026/);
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
