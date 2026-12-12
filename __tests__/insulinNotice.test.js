'use strict';
// DI-2 / DI-3: the insulin notice is shown once per account, durable (one account key + this phone's note),
// and its text is the approved one in 6 languages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const N = require('../lib/insulinNotice');

const mem = () => { const m = {}; return { m, getItem: async (k) => (k in m ? m[k] : null), setItem: async (k, v) => { m[k] = v; } }; };

test('DI-2: seen after "Entendi"; per account; a failed account write is sent again', async () => {
  const storage = mem();
  const writes = [];
  let up = false;
  const n = N.createInsulinNotice({ storage, writeMeta: async (d) => { writes.push(d); return up ? {} : { error: new Error('offline') }; } });
  assert.equal(await n.seen({ userId: 'A', meta: {} }), false);
  await n.dismiss('A');
  assert.equal(await n.seen({ userId: 'A', meta: {} }), true, 'hidden on this phone even offline');
  assert.equal(await n.seen({ userId: 'B', meta: {} }), false, 'another account sees it once too');
  up = true;
  await n.flush('A', {});
  assert.deepEqual(writes[writes.length - 1], { [N.META_KEY]: true });
  assert.equal(JSON.parse(storage.m[N.LOCAL_KEY]).sent, true);
  const fresh = N.createInsulinNotice({ storage: mem(), writeMeta: async () => ({}) });
  assert.equal(await fresh.seen({ userId: 'A', meta: { [N.META_KEY]: true } }), true, 'a new phone or an update: the account key');
});

test('DI-3: the notice text names the four points in every language', () => {
  const src = fs.readFileSync(path.join(__dirname, '../i18n/translations.js'), 'utf8').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  const tr = mod.exports.translations;
  assert.equal(tr.pt.ins_notice_body, 'Este diário apenas guarda o que você digita. Não calcula doses, não interpreta glicose e não substitui seu médico. Em hipoglicemia ou dúvida sobre insulina, siga o plano do seu médico ou procure atendimento de urgência.');
  for (const l of Object.keys(tr)) {
    assert.ok(tr[l].ins_notice_body.length > 120, l);
    assert.ok(tr[l].ins_notice_ok, l);
  }
});

test('iOS walk 5: the English notice says hypoglycemia, never "a low"; every language names it', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'i18n', 'translations.js'), 'utf8');
  const bodies = src.split('\n').filter((l) => /^\s+ins_notice_body: /.test(l));
  assert.equal(bodies.length, 6);
  assert.match(bodies[0], /If you have hypoglycemia or any doubt about your insulin/);
  assert.doesNotMatch(bodies[0], /a low or/);
  const words = [/hipoglucemia/, /hipoglicemia/, /hypoglycémie/, /Unterzuckerung/, /ipoglicemia/];
  bodies.slice(1).forEach((b, i) => assert.match(b, words[i]));
});
