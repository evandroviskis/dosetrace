'use strict';
// SR-16 (delta council 1.3.2, backend, 2026-12-05): removing this phone's push token on sign-out is best effort —
// offline, or on a forced sign-out, the delete fails and the row (and with it the server's reminder plan) stayed,
// so the server would have kept sending the account's reminders to a phone with nobody signed in. A removal that
// fails is remembered on the PHONE (a per-phone key, never in lib/accountKeys, so it survives the sign-out wipe)
// and the next start forgets it on the server through forget_push_token (anon or signed in; signed in it keeps
// only the current account's row of this token). Pure CommonJS, tested by __tests__/serverRemindersHardening.
const FORGET_KEY = 'dosetrace_push_forget';
const MAX_KEPT = 5;

async function readList(storage) {
  try { const raw = await storage.getItem(FORGET_KEY); const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []; } catch { return []; }
}
async function writeList(storage, list) {
  try { if (list.length) await storage.setItem(FORGET_KEY, JSON.stringify(list.slice(-MAX_KEPT))); else await storage.removeItem(FORGET_KEY); } catch { /* next time */ }
}

// del(token) → { error } (the supabase delete). Returns true when nothing is left to forget.
async function removeToken({ token, storage, del }) {
  if (!token) return true;
  let failed = false;
  try { const r = await del(token); failed = !!(r && r.error); } catch { failed = true; }
  if (!failed) return true;
  const list = await readList(storage);
  if (!list.includes(token)) list.push(token);
  await writeList(storage, list);
  return false;
}

// rpc(name, args) → { error }. Never throws; a token that fails again is kept for the next start.
async function flushForget({ storage, rpc }) {
  const list = await readList(storage);
  if (!list.length) return;
  const left = [];
  for (const token of list) {
    let ok = false;
    try { const r = await rpc('forget_push_token', { p_token: token }); ok = !(r && r.error); } catch { ok = false; }
    if (!ok) left.push(token);
  }
  // Read again: a token remembered while the calls ran (a sign-out meanwhile) is kept, never overwritten.
  const now = await readList(storage);
  await writeList(storage, now.filter((t) => !list.includes(t) || left.includes(t)));
}

module.exports = { FORGET_KEY, MAX_KEPT, removeToken, flushForget };
