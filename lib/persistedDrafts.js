'use strict';
// Sheet drafts that survive the app being killed (founder rule "NEVER lose user-entered data", spec DM-27): what lib/sheetDraft
// keeps in memory for a fold / unfold is also written to the phone, so the OS killing the backgrounded app (or a cold start) does
// not lose the text. On the phone only: never synced, never sent anywhere. Pure CommonJS with an injected storage (the app binds
// AsyncStorage in lib/persistedDraftsStore; node --test: __tests__/persistedDrafts.test.js). Nothing here ever throws or waits for
// the screen: a write is queued and the storage failing leaves the in-memory behaviour as it is.
//
// One record { userId, entries: { <sheet key>: { at, state } } } under one storage key. It is
//  - dropped when it belongs to another user (hydrate) and removed on a real sign-out (clearAllDrafts -> clearAll);
//  - cleared per sheet with the in-memory draft (Salvar, explicit close / discard);
//  - never touched by a token refresh or the re-auth of the same user (hydrate is idempotent per user);
//  - ignored once an entry is older than 24 h (an OS-kill case is covered; a draft popping up days later is not wanted).
// A restored draft is handed out once per sheet and per start (takeCold): the sheet applies it the next time it is opened.
const { onClearAll } = require('./draftStore');

const STORAGE_KEY = 'dt:sheetDrafts:v1';
const TTL_MS = 24 * 60 * 60 * 1000;
// Sheets whose opening deliberately starts empty and that are not mounted while closed (the screen clears them at every opening).
const NOT_PERSISTED = new Set(['insulinCreate']);

let cfg = null; // { storage, getUserId, now }
let entries = {}; // key -> { at, state } as on the phone for `owner`
let owner = null;
let cold = new Map(); // key -> { at, state } read at start, not yet handed out
let hydratedFor = null;
let dirty = false;
let writing = null;

const now = () => (cfg && cfg.now ? cfg.now() : Date.now());
const uid = () => { try { return cfg && cfg.getUserId ? cfg.getUserId() || null : null; } catch { return null; } };

function configure(c) { cfg = c || null; entries = {}; owner = null; cold = new Map(); hydratedFor = null; dirty = false; }

async function drain() {
  while (dirty) {
    dirty = false;
    const keys = Object.keys(entries);
    try {
      if (keys.length === 0) await cfg.storage.removeItem(STORAGE_KEY);
      else await cfg.storage.setItem(STORAGE_KEY, JSON.stringify({ userId: owner, entries }));
    } catch { /* storage failed: the in-memory draft still works */ }
  }
}
function flush() {
  if (!cfg || !cfg.storage) return Promise.resolve();
  dirty = true;
  if (!writing) writing = drain().finally(() => { writing = null; });
  return writing;
}

// Reads what the phone holds for this user (once per user per start). Another user's record is removed.
async function hydrate(userId) {
  if (!cfg || !cfg.storage || !userId || hydratedFor === userId) return;
  hydratedFor = userId;
  try {
    const raw = await cfg.storage.getItem(STORAGE_KEY);
    if (!raw) return;
    let p = null;
    try { p = JSON.parse(raw); } catch { p = null; }
    if (!p || typeof p !== 'object' || p.userId !== userId || !p.entries || typeof p.entries !== 'object') {
      // another user's (or an unreadable) record: never offered; removed unless this start already typed something (that write replaces it)
      if (Object.keys(entries).length === 0) await cfg.storage.removeItem(STORAGE_KEY);
      else flush();
      return;
    }
    const t = now();
    let dropped = false;
    for (const k of Object.keys(p.entries)) {
      const e = p.entries[k];
      if (!e || typeof e.at !== 'number' || t - e.at > TTL_MS || t < e.at - 60000 || NOT_PERSISTED.has(k)) { dropped = true; continue; }
      if (entries[k]) continue; // typed since the app started: newer than the phone's copy
      entries[k] = { at: e.at, state: e.state };
      cold.set(k, { at: e.at, state: e.state });
    }
    owner = userId;
    if (dropped) flush();
  } catch { /* unreadable: nothing restored */ }
}

function persist(key, state) {
  if (!cfg || NOT_PERSISTED.has(key)) return;
  const u = uid();
  if (!u) return;
  if (owner !== u) { entries = {}; cold = new Map(); owner = u; }
  let copy;
  try { copy = JSON.parse(JSON.stringify(state)); } catch { return; }
  entries[key] = { at: now(), state: copy }; // (a state read at start stays in `cold` until the sheet takes it: its keep effect may run first)
  flush();
}

function remove(key) {
  cold.delete(key);
  if (!entries[key]) return;
  delete entries[key];
  flush();
}

// The state restored from the phone for this sheet, once; null when none or older than 24 h.
function takeCold(key) {
  if (!cold.has(key)) return null;
  const c = cold.get(key);
  cold.delete(key);
  if (!c || now() - c.at > TTL_MS) return null;
  return c.state === undefined ? null : c.state;
}

// A real sign-out (the wipe): everything on the phone goes, and so does what was read.
function clearAll() {
  entries = {}; cold = new Map(); owner = null; hydratedFor = null;
  if (cfg && cfg.storage) flush();
}
onClearAll(() => clearAll());

// Resolves when the queued writes are done (tests).
const settled = async () => { while (writing) await writing; };

module.exports = { STORAGE_KEY, TTL_MS, configure, hydrate, persist, remove, takeCold, clearAll, settled };
