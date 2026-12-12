'use strict';
// DI-29: the insulin diary CSV and PDF have fixed names in the cache folder and are removed by the
// sign-out, account-delete and account-switch wipes with the other shared health files (lib/exportFile.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const ef = require('../lib/exportFile');

const FS = { cacheDirectory: 'file:///cache/', documentDirectory: 'file:///docs/' };

test('DI-29: the two diary files have fixed names and are in the shared list', () => {
  assert.equal(ef.INSULIN_CSV_NAME, 'dosetrace_insulin_diary.csv');
  assert.equal(ef.INSULIN_PDF_NAME, 'dosetrace_insulin_diary.pdf');
  assert.ok(ef.SHARED_FILE_NAMES.includes(ef.INSULIN_CSV_NAME));
  assert.ok(ef.SHARED_FILE_NAMES.includes(ef.INSULIN_PDF_NAME));
});

test('DI-29: the wipe list holds both files in the cache and in Documents', () => {
  const paths = ef.exportFilePaths(FS);
  for (const n of [ef.INSULIN_CSV_NAME, ef.INSULIN_PDF_NAME]) {
    assert.ok(paths.includes('file:///cache/' + n), n + ' in cache');
    assert.ok(paths.includes('file:///docs/' + n), n + ' in documents');
  }
});

test('DI-29: removeExportFiles deletes both diary files', async () => {
  const gone = [];
  await ef.removeExportFiles({ ...FS, deleteAsync: async (p) => { gone.push(p); } });
  assert.ok(gone.includes('file:///cache/dosetrace_insulin_diary.csv'));
  assert.ok(gone.includes('file:///cache/dosetrace_insulin_diary.pdf'));
});

test('DI-29: sign-out, account switch and delete reach removeExportFiles through clearExportFile', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['lib/signedOut.js', 'lib/accountGuard.js']) {
    assert.match(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), /clearExportFile/);
  }
});
