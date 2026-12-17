'use strict';
// Android proof, pass 2 (2026-12-17, open Fold with the taskbar): the consultation sheet's question "Quantos dias
// exportar?" and its foot buttons (CSV / PDF) were drawn under the taskbar, so "Continuar" could not be tapped. The
// sheet is inside a Modal that covers the whole window, taskbar included; the native SafeAreaView of that window does
// not report the taskbar, the app's own inset provider does (the way every other sheet clears it: components/useSheetInset
// and lib/footerGap). The sheet must take its bottom gap from that hook, not from the SafeAreaView's bottom edge.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'InsulinConsultSheet.js'), 'utf8');

test('the consultation sheet clears the system bottom bar with the shared hooks, not the Modal SafeAreaView', () => {
  assert.match(src, /useSafeAreaInsets|useSheetEdgePad|useSheetGap/, 'reads the bottom inset from the shared hook');
  const open = src.match(/<SafeAreaView\b([^>]*)>/);
  assert.ok(open, 'the screen still sits in a SafeAreaView');
  assert.match(open[1], /edges=\{\[[^\]]*\]\}/, 'the SafeAreaView names its edges');
  assert.doesNotMatch(open[1].match(/edges=\{(\[[^\]]*\])\}/)[1], /'bottom'/, 'the SafeAreaView leaves the bottom to the shared hook');
});

test('the question sheet and the foot buttons pad their bottom with the hook value', () => {
  assert.match(src, /footerBottomPad\(|useSheetEdgePad\(|useSheetGapFooter\(|insets\.bottom/, 'the foot and the question sheet use the inset');
  assert.match(src, /paddingBottom:\s*(footPad|footGap|askPad|sheetPad|[a-zA-Z.]*[Pp]ad[a-zA-Z]*)/, 'a computed bottom padding is applied');
});
