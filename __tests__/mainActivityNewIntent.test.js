'use strict';
// Android cold start from a widget (found on dt1, 2026-12-16): with the process dead but the app's task still in the
// recents, a tap on a widget shortcut ("Registrar refeicao" / "Registrar glicemia") re-creates MainActivity with the
// task's FIRST link (Activity.getIntent) and delivers the tapped one only to onNewIntent, before JS runs, where it is
// lost. Linking.getInitialURL then answered the old link (the other shortcut's screen). MainActivity now keeps the
// newest intent (setIntent) so the initial URL is the tapped link.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const plugin = require('../plugins/withMainActivityNewIntent');

const TEMPLATE = `package io.outcom.dosetrace

import android.os.Build
import android.os.Bundle

import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  /**
   * Returns the name of the main component registered from JavaScript.
   */
  override fun getMainComponentName(): String = "main"
}
`;

test('the plugin adds onNewIntent with setIntent and the Intent import, once', () => {
  const once = plugin.addNewIntent(TEMPLATE);
  assert.match(once, /import android\.content\.Intent/);
  assert.match(once, /override fun onNewIntent\(intent: Intent\) \{\s*super\.onNewIntent\(intent\)\s*setIntent\(intent\)\s*\}/);
  assert.equal(plugin.addNewIntent(once), once, 'idempotent');
  assert.equal((once.match(/override fun onNewIntent/g) || []).length, 1);
});

test('the plugin is registered in app.json', () => {
  const app = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app.json'), 'utf8'));
  assert.ok(app.expo.plugins.includes('./plugins/withMainActivityNewIntent'));
});
