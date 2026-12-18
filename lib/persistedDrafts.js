'use strict';
// Drafts that survive the app being killed (founder rule "NEVER lose user-entered data", spec DM-27): what lib/draftStore and
// lib/sheetDraft keep in memory for a fold / unfold is also written to the phone, so the OS killing the backgrounded app (or a cold
// start) does not lose the text. On the phone only: never synced, never sent anywhere. Pure CommonJS with an injected storage (the
// app binds AsyncStorage in lib/persistedDraftsStore; node --test: __tests__/persistedDrafts.test.js). Nothing here ever throws or
// waits for the screen: a write is queued and the storage failing leaves the in-memory behaviour as it is.
//
// One record { userId, entries: { <name>: { at, v, state } } } under one storage key; <name> is the sheet key, plus "#<identity>"
// for a sheet that edits one row (the same sheet opened on row Y never touches row X's draft). It is
//  - never offered to another user (hydrate / takeCold check the owner) and removed on a real sign-out (clearAllDrafts -> clearAll);
//  - cleared per entry with the in-memory draft (Salvar, explicit close / discard);
//  - never touched by a token refresh or the re-auth of the same user (hydrate is idempotent per user);
//  - ignored once an entry is older than 24 h, or written by another shape version `v` of its sheet.
// A restored draft is handed out once per entry and per start (takeCold): the sheet applies it the next time it is opened, only when
// it is for the same row (match) -- an entry that does not match is left alone.
const { onClearAll, setPersistence } = require('./draftStore');

const STORAGE_KEY = 'dt:sheetDrafts:v1';
const TTL_MS = 24 * 60 * 60 * 1000;
// The shape version of each family of plain draftStore drafts (the part of the key before the first colon); a sheet passes its own.
// Bump one family when its kept state changes shape: the others stay readable.
const FAMILY_V = { protocolNote: 1, doseNote: 1, progress: 1, logSite: 1, foodChat: 1 };
const DEFAULT_V = 1;
const familyV = (key) => { const f = FAMILY_V[String(key).split(':')[0]]; return f == null ? DEFAULT_V : f; };

let cfg = null; // { storage, getUserId, now }
let entries = {}; // name -> { at, v, state } as on the phone for `owner`
let owner = null;
let cold = new Map(); // name -> { at, v, state } read at start, not yet handed out
let hydratedFor = null;
let readyFor = null; // the user whose read finished
let hydrating = null;
let generation = 0; // a real sign-out while a read is in flight: the late result is not applied
let removedEarly = new Set(); // removed before the read finished: never brought back by it
let typedRun = new Set(); // names written in this run (a clear of one of these while the read runs is the person's own)
let rawP = null; // the phone's record, read once per start (prefetch)
let readyListeners = [];
let dirty = false;
let writing = null;

const now = () => (cfg && cfg.now ? cfg.now() : Date.now());
const uid = () => { try { return cfg && cfg.getUserId ? cfg.getUserId() || null : null; } catch { return null; } };
const nameOf = (key, id) => (id == null ? key : `${key}#${id}`);

function configure(c) {
  cfg = c || null; entries = {}; owner = null; cold = new Map(); hydratedFor = null; readyFor = null; hydrating = null;
  generation += 1; removedEarly = new Set(); typedRun = new Set(); rawP = null; readyListeners = []; dirty = false;
}

async function drain() {
  if (hydrating) { try { await hydrating; } catch { /* the read failed: write what is in memory */ } }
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

function readRaw() {
  if (!rawP) rawP = Promise.resolve().then(() => cfg.storage.getItem(STORAGE_KEY)).catch(() => null);
  return rawP;
}
// Starts the read of the phone's record at app start (before the session is known), so the sheets find it ready.
function prefetch() { if (cfg && cfg.storage) readRaw(); }

// True when what the phone kept for the signed-in user has been read (or there is nobody / no storage to read for).
function isReady() {
  const u = uid();
  return !cfg || !cfg.storage || !u || readyFor === u;
}
// The same for one user: false while his read is not done (a later sign-in, a user the phone was not read for yet).
function isReadyFor(userId) {
  return !cfg || !cfg.storage || !userId || readyFor === userId;
}
// Calls fn once the read finished (at once when it already did).
function whenReady(fn) {
  if (isReady()) { try { fn(); } catch { /* the caller's own */ } return; }
  readyListeners.push(fn);
}
function fireReady() {
  const l = readyListeners; readyListeners = [];
  for (const fn of l) { try { fn(); } catch { /* the caller's own */ } }
}

async function load(userId, gen) {
  const raw = await readRaw();
  if (gen !== generation || !raw) return;
  let p = null;
  try { p = JSON.parse(raw); } catch { p = null; }
  // another user's (or an unreadable) record: never offered and not deleted here (a real sign-out wipes it; this user's first write replaces it)
  if (!p || typeof p !== 'object' || p.userId !== userId || !p.entries || typeof p.entries !== 'object') return;
  const t = now();
  let changed = Object.keys(entries).length > 0; // typed since the app started: the phone gets the merged copy
  for (const name of Object.keys(p.entries)) {
    const e = p.entries[name];
    if (!e || typeof e.at !== 'number' || t - e.at > TTL_MS || t < e.at - 60000 || removedEarly.has(name)) { changed = true; continue; }
    if (entries[name]) continue; // typed since the app started: newer than the phone's copy
    entries[name] = { at: e.at, v: e.v, state: e.state };
    cold.set(name, { at: e.at, v: e.v, state: e.state });
  }
  owner = userId;
  if (changed) flush();
}

// Reads what the phone holds for this user (once per user per start). Resolves when done; never throws.
function hydrate(userId) {
  if (!cfg || !cfg.storage || !userId) return Promise.resolve();
  if (hydratedFor === userId) return hydrating || Promise.resolve();
  if (owner && owner !== userId) { entries = {}; cold = new Map(); owner = null; removedEarly = new Set(); typedRun = new Set(); } // another user: nothing of the last one stays
  hydratedFor = userId; readyFor = null;
  const gen = generation;
  const p = load(userId, gen).catch(() => { /* unreadable: nothing restored */ }).then(() => {
    if (gen !== generation) return;
    readyFor = userId;
    if (hydrating === p) hydrating = null;
    fireReady();
  });
  hydrating = p;
  return p;
}

// opts: { id, v } -- id: the row this draft is for (its own entry), v: the sheet's shape version.
function persist(key, state, opts = {}) {
  if (!cfg) return;
  const u = uid();
  if (!u) return;
  if (owner !== u) { entries = {}; cold = new Map(); owner = u; removedEarly = new Set(); typedRun = new Set(); }
  if (hydratedFor !== u) hydrate(u);
  let copy;
  try { copy = JSON.parse(JSON.stringify(state)); } catch { return; }
  const name = nameOf(key, opts.id);
  removedEarly.delete(name);
  typedRun.add(name);
  entries[name] = { at: now(), v: opts.v == null ? DEFAULT_V : opts.v, state: copy }; // (a state read at start stays in `cold` until the sheet takes it)
  flush();
}

// Removes the entry of this sheet / row. Another row's entry is never touched.
function remove(key, id) {
  const name = nameOf(key, id);
  cold.delete(name);
  if (hydrating) removedEarly.add(name); // the read still running must not bring it back
  if (!entries[name]) return;
  delete entries[name];
  flush();
}

// Removes every copy of this sheet, whatever row it was for (an explicit close of a window the screen clears from outside).
function removeKey(key) {
  const names = new Set([...Object.keys(entries), ...cold.keys()].filter((n) => n === key || n.startsWith(`${key}#`)));
  for (const n of names) remove(key, n === key ? undefined : n.slice(key.length + 1));
}

// The state restored from the phone for this sheet / row, once: { state, at } (at = when it was last kept), or null when none,
// older than 24 h, written by another shape version, for another user or not matching. Only a match (and only the entry of this
// identity) is consumed; anything else stays for the sheet it belongs to.
function takeCold(key, opts = {}) {
  const u = uid();
  if (!u || owner !== u) return null;
  const name = nameOf(key, opts.id);
  const c = cold.get(name);
  if (!c) return null;
  if (now() - c.at > TTL_MS || (c.v || 0) !== (opts.v == null ? DEFAULT_V : opts.v) || c.state === undefined) {
    cold.delete(name); delete entries[name]; flush();
    return null;
  }
  if (typeof opts.match === 'function') {
    let ok = false;
    try { ok = !!opts.match(c.state); } catch { ok = false; }
    if (!ok) return null;
  }
  cold.delete(name);
  return { state: c.state, at: c.at };
}

// A real sign-out (the wipe): everything on the phone goes, and so does what was read.
function clearAll() {
  entries = {}; cold = new Map(); owner = null; hydratedFor = null; readyFor = null; hydrating = null;
  generation += 1; removedEarly = new Set(); typedRun = new Set(); rawP = null; readyListeners = [];
  if (cfg && cfg.storage) flush();
}
onClearAll(() => clearAll());

// The plain draftStore drafts (protocol note, weigh-in, dose site, food chat) go through the same layer.
// A clear while the read of the phone is still running removes nothing unless this key was typed in this run: the screen clearing
// a blank form on mount is not the person discarding the draft the read is about to bring (the same rule as lib/sheetDraft).
const clearPlain = (key) => { if (!isReady() && !typedRun.has(nameOf(key))) return; remove(key); };
const bindDraftStore = () => setPersistence({
  set: (key, value) => persist(key, value, { v: familyV(key) }),
  clear: clearPlain,
  cold: (key) => { const h = takeCold(key, { v: familyV(key) }); return h ? h.state : undefined; },
});
bindDraftStore();

// Resolves when the queued writes are done (tests).
const settled = async () => { while (writing) await writing; };

module.exports = { bindDraftStore, STORAGE_KEY, TTL_MS, FAMILY_V, configure, prefetch, hydrate, isReady, isReadyFor, whenReady, persist, remove, removeKey, takeCold, clearAll, settled };
