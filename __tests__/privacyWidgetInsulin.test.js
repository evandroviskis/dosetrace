'use strict';
// The privacy page names the insulin / glucose diary and the home-screen widget (2026-12-16), and the widget claims
// are the ones the code keeps: discreet mode default, snapshot without email / lab / weight / glucose / note.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('the website privacy page names insulin, glucose and the widget', () => {
  const html = read('web/privacy-policy.html').toLowerCase();
  for (const w of ['insulin', 'glucose', 'widget', 'discreet mode', 'app group']) assert.ok(html.includes(w), w);
  assert.match(html, /deleted when you sign out/);
  assert.match(html, /sends nothing off your phone/);
  assert.doesNotMatch(html, /encrypted on (your|the) (phone|device)/);
});

test('the code keeps the widget privacy claims', () => {
  const data = read('lib/widgetData.js');
  assert.match(data, /discreet: input\.showName !== true/);
  assert.match(read('lib/widgetRuntime.js'), /showName: profile\.widgetShowName === true/);
});
