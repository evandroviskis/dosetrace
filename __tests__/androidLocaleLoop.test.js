'use strict';
// B1 (Fold emulator fold7, 2026-12-02, release APK 8f50be9b, Android 16, phone en-US, app pt): the app
// sat in a configuration loop. WindowManager logged the app locales [en_US] and [pt_BR,en_US]
// alternately about 30 times a second (config seq +60/s, ~24% CPU idle) and the FAQ how-to video
// played without a picture. Cause (da8a96f6, per-app language for the Android pickers): on Android 13+
// applyLocale ran again from onConfigurationChanged, and it took "the phone language" from
// Resources.getSystem().configuration, which inside the app process already carries the per-app
// language. With pt applied it read pt -> "same as the phone" -> cleared the per-app language ->
// configuration change -> read en -> set pt -> configuration change -> ... forever.
// Fix: on Android 13+ the phone language is LocaleManager.systemLocales (the real system list), the
// per-app language is written only when it differs from the wanted one, and a configuration change
// never re-applies it (the system keeps the per-app language across folds, rotations and restarts).
// Below Android 13 the process-locale path is unchanged (it needs the re-apply after each change).
// The purpose of da8a96f6 stays: the system date / time pickers speak the app language.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const KT = 'modules/dt-exact-alarm/android/src/main/java/expo/modules/dtexactalarm/DtExactAlarmModule.kt';
const src = fs.readFileSync(path.join(__dirname, '..', KT), 'utf8');
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const T33 = /private fun applyLocale[\s\S]*?if \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU\) \{/;

function body(fromRe) {
  const m = fromRe.exec(code);
  assert.ok(m, String(fromRe));
  let i = code.indexOf('{', m.index + m[0].length - 1);
  let depth = 0;
  for (let j = i; j < code.length; j++) {
    if (code[j] === '{') depth++;
    else if (code[j] === '}') { depth--; if (depth === 0) return code.slice(i + 1, j); }
  }
  throw new Error('unbalanced ' + fromRe);
}

test('B1: Android 13+ takes the phone language from LocaleManager.systemLocales, never from Resources.getSystem()', () => {
  const apply = body(/private fun applyLocale\(tag: String\?\) \{/);
  const t33 = body(T33);
  assert.match(t33, /lm\.systemLocales/, 'the real system locale list');
  assert.doesNotMatch(t33, /Resources\.getSystem\(\)/, 'inside the app process it already holds the per-app language');
  // Resources.getSystem() is read only after the Android 13+ branch returned (the legacy path).
  const tIdx = apply.indexOf('VERSION_CODES.TIRAMISU');
  const rIdx = apply.indexOf('Resources.getSystem()');
  assert.ok(tIdx >= 0 && (rIdx === -1 || rIdx > apply.indexOf('return@post', tIdx)), 'no Resources.getSystem() before the Android 13+ branch returns');
});

test('B1: the per-app language is written only when it differs from the wanted one (compared by language tags)', () => {
  const t33 = body(T33);
  assert.match(t33, /if \(lm\.applicationLocales\.toLanguageTags\(\) != target\.toLanguageTags\(\)\) lm\.applicationLocales = target/);
  assert.equal((t33.match(/lm\.applicationLocales = /g) || []).length, 1, 'one guarded write');
});

test('B1: a configuration change re-applies the language only below Android 13 (never on 13+, where it looped)', () => {
  const cb = /override fun onConfigurationChanged\(newConfig: Configuration\) \{([^\n]*)\}/.exec(code);
  assert.ok(cb, 'the fold callback');
  assert.match(cb[1], /DisplayMetricsHolder\.initDisplayMetrics\(ctx\)/, 'A-199 metrics refresh kept');
  assert.match(cb[1], /if \(Build\.VERSION\.SDK_INT < Build\.VERSION_CODES\.TIRAMISU\) appLocaleTag\?\.let \{ applyLocale\(it\) \}/);
});

test('B1: the language chosen in the app still reaches the pickers (setAppLocale applies it at once)', () => {
  assert.match(code, /Function\("setAppLocale"\) \{ tag: String\? ->\s*appLocaleTag = tag\s*applyLocale\(tag\)/);
});
