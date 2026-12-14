'use strict';
// A-119 one active device per account (docs/specs/one-active-device.md OD-2..OD-17; AD-77,
// DL-102..DL-108): this phone's side of the takeover, as plain logic. Every dependency is injected —
// lib/deviceRuntime.js wires Supabase, AsyncStorage, the Keychain and the app's sync; the two-device
// harness (__tests__/helpers/devicePhone.js) wires the in-memory server. Never imported inside
// onAuthStateChange work that must stay synchronous: App.js calls it from its deferred sign-in work.
//
// What it keeps, OUTSIDE the stores a sign-out wipes (AsyncStorage keys no wipe step removes), so a
// kill or a background run never loses it (OD-4):
//   verdict — the server's confirmed answer that this phone lost the account ('replaced') or that the
//             account was deleted ('gone'), with what and how many this phone had unsent (OD-6).
//   ask     — another device holds the account and this phone never signed in while it did (DL-103,
//             screen 4): no sync until the person answers.
//   notice  — the takeover notice for this phone (screens 1 / 1b), shown once (OD-2).
//   claim   — a takeover this phone asked for and the server has not confirmed yet (OD-5): retried
//             first; no push meanwhile; never a wipe on it.
//   backup  — the server time of this phone's last full backup (the sign-out sheet).

const { parseStatus, isVerdict, versionBelow } = require('./deviceRules');

const KEYS = {
  verdict: 'dosetrace_device_verdict',
  ask: 'dosetrace_device_ask',
  notice: 'dosetrace_device_notice',
  seen: 'dosetrace_device_notice_seen',
  claim: 'dosetrace_device_claim',
  backup: 'dosetrace_last_full_backup',
  update: 'dosetrace_device_update',
  takeover: 'dosetrace_device_takeover', // { userId, seq }: what is changed here after that point is kept (Gate B H3; lib/changeSeq)
};
const inPass = (ctx) => ctx === 'sync' || ctx === 'refused';
// A device status read for the profile / user_metadata guard is reused for this long.
const STATUS_FRESH_MS = 30 * 1000;
// A sign-in noted but never followed by its work (killed, abandoned) is forgotten after this long.
const INTENT_TTL_MS = 3 * 60 * 1000;

function createDeviceFlow(d) {
  const kv = d.store;
  const nowMs = d.now || (() => Date.now());
  const readJson = async (k) => {
    try { const raw = await kv.getItem(k); return raw ? JSON.parse(raw) : null; } catch { return null; }
  };
  const writeJson = async (k, v) => {
    try { if (v == null) await kv.removeItem(k); else await kv.setItem(k, JSON.stringify(v)); } catch { /* best effort */ }
  };
  const changed = () => { try { if (d.onChange) d.onChange(); } catch { /* UI only */ } };
  let last = { userId: null, status: null, at: 0 };
  const remember = (userId, status) => { last = { userId, status, at: nowMs() }; };

  async function deviceArgs(extra) {
    let id = null;
    try { id = await d.deviceId(); } catch { id = null; }
    if (!id) return null;
    return { p_device: id, ...(extra || {}) };
  }
  // Gate B round 2 (finding 2): a device call that never answers would hold every later check (they
  // run one at a time) — the sync passes, the sign-in work, "Use here", the deletion check, and a
  // deliberate sign-out's forced sync. Each call gives up after rpcTimeoutMs: "no answer" (network).
  const rpcTimeoutMs = d.rpcTimeoutMs || 10000;
  async function rpc(name, extra) {
    const a = await deviceArgs(extra);
    if (!a) return { res: null, noDevice: true };
    let res;
    let timer = null;
    try {
      const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve({ data: null, error: { name: 'TimeoutError', message: 'device call timed out' } }), rpcTimeoutMs); });
      res = await Promise.race([Promise.resolve().then(() => d.rpc(name, a)), timeout]);
    } catch (e) {
      res = { data: null, error: e || { message: 'rpc failed' } };
    } finally {
      clearTimeout(timer);
    }
    return { res };
  }
  function info() {
    let i = null;
    try { i = d.deviceInfo ? d.deviceInfo() : null; } catch { i = null; }
    return { p_platform: (i && i.platform) || null, p_name: (i && i.name) || null, p_brand: (i && i.brand) || null };
  }

  async function noteVersion(s) {
    if (!s || !('min_version' in s)) return;
    const below = versionBelow(d.appVersion, s.min_version);
    const prev = await readJson(KEYS.update);
    if (below && !(prev && prev.min === s.min_version)) { await writeJson(KEYS.update, { min: s.min_version }); changed(); }
    if (!below && prev) { await writeJson(KEYS.update, null); changed(); }
  }

  // OD-4 / OD-6 / DL-85: the server confirmed this phone lost the account (or the account is gone).
  // What it had unsent is counted NOW (before anything is wiped) and stored with the verdict; sync
  // stops and the reminders are cancelled. Nothing is pulled. The wipe itself waits for the person's
  // "Continue" (screen 2) — or, killed before that, the next open (the verdict is still here).
  // Review fix: a wipe already under way for this account ("wipe:<id>" / "deleted:<id>", set by
  // lib/signOutCore before the wipe) must not get a verdict written back over it.
  async function wipeUnderWay(userId) {
    try {
      const m = d.wipePending ? await d.wipePending() : null;
      return !!userId && (m === `wipe:${userId}` || m === `deleted:${userId}`);
    } catch { return false; }
  }
  // opts.sessionEnded: checkAccountGone calls this after the session ended on purpose of the probe, so the
  // stored-session re-check below does not apply to it.
  async function onVerdict(userId, s, opts = {}) {
    if (await wipeUnderWay(userId)) return;
    let summary = null;
    let unknown = false;
    try { summary = await d.summarize(userId); } catch { unknown = true; }
    const kind = s.status === 'account_gone' ? 'gone' : 'replaced';
    const prev = await readJson(KEYS.verdict);
    const at = s.at || (prev && prev.userId === userId && prev.at) || null;
    // Review fix: the answer, the count and the reads above take time; a Continue / sign-out / wipe may have
    // landed meanwhile. Look again right before the write — a verdict on a signed-out phone locks the screen.
    if (await wipeUnderWay(userId)) return;
    if (!opts.sessionEnded) {
      try { if (d.hasStoredSession && !(await d.hasStoredSession(userId))) return; } catch { return; }
    }
    await writeJson(KEYS.verdict, { kind, userId, at, summary, unknown });
    await writeJson(KEYS.ask, null);
    await writeJson(KEYS.claim, null);
    remember(userId, s.status);
    try { if (d.stopSync) d.stopSync(); } catch { /* stopped either way */ }
    try { if (d.cancelReminders) await d.cancelReminders(); } catch { /* the wipe cancels them too */ }
    changed();
  }

  // DL-104 / OD-15 / OD-2: after a takeover this phone rebuilds its copy from the server and keeps the
  // notice. Gate B M1: the rebuild runs only inside a sync pass (passes run one at a time, and the pass
  // re-reads rebuild_owed from the server first), so one owed rebuild runs once; a check outside a pass
  // asks for a pass. Gate B H3: what the person typed on this phone after its own sign-in is kept and
  // re-sent; what is discarded is counted inside the rebuild's own transaction. Nothing is discarded
  // without a count: an unreadable count or a failed rebuild leaves everything as it is and the server
  // keeps the rebuild owed (the pass does not push meanwhile).
  async function settleTakeover(userId, s, ctx) {
    let own = null;
    if (s.rebuild_owed) {
      if (!inPass(ctx)) {
        try { if (d.requestPass) d.requestPass(); } catch { /* the next pass */ }
        return { go: false, reason: 'rebuild_queued' };
      }
      const tk = await readJson(KEYS.takeover);
      const keep = s.rebuild_mode === 'stale' ? { all: true } : { seq: tk && tk.userId === userId && tk.seq != null ? tk.seq : null };
      let r;
      try { r = await d.rebuild(userId, { inPass: true, keep }); } catch { r = null; }
      if (!r || !r.ok) return { go: false, reason: r && r.reason === 'unreadable' ? 'unreadable' : 'rebuild_failed' };
      own = r.discarded || null;
      await rpc('device_ack', { p_what: 'rebuild' });
      await writeJson(KEYS.takeover, null);
      changed();
    }
    const n = s.notice;
    if (n && n.id) {
      const seen = (await readJson(KEYS.seen)) || [];
      const cur = await readJson(KEYS.notice);
      if (!seen.includes(n.id)) {
        const mine = own && own.count > 0 ? own : null;
        if (!cur || cur.id !== n.id) {
          await writeJson(KEYS.notice, {
            id: n.id, userId,
            device: { platform: n.platform || null, name: n.name || null, brand: n.brand || null },
            lastSentAt: n.last_full_send_at || null,
            own: mine,
          });
        } else if (mine && !cur.own) {
          await writeJson(KEYS.notice, { ...cur, own: mine });
        }
      }
      await rpc('device_ack', { p_what: 'notice' });
      changed();
    }
    return { go: true, outcome: s.rebuild_owed ? 'rebuilt' : 'normal' };
  }

  async function onActive(userId, s, ctx) {
    remember(userId, 'active');
    const ask = await readJson(KEYS.ask);
    if (ask) { await writeJson(KEYS.ask, null); changed(); }
    const v = await readJson(KEYS.verdict);
    if (v && v.userId === userId) { await writeJson(KEYS.verdict, null); changed(); }
    if (s.rebuild_owed || s.notice) return settleTakeover(userId, s, ctx);
    const tk = await readJson(KEYS.takeover);
    if (tk && tk.userId === userId) { await writeJson(KEYS.takeover, null); changed(); }
    return { go: true, outcome: 'normal' };
  }

  // The keep point of a takeover this phone started and never settled (KEYS.takeover), or null.
  async function openTakeoverSeq(userId) {
    const tk = await readJson(KEYS.takeover);
    return tk && tk.userId === userId && tk.seq != null && Number.isFinite(Number(tk.seq)) ? Number(tk.seq) : null;
  }
  // Screen 4's count is what "Use here" would discard (round 3): with an unsettled takeover, only the
  // rows from before its point (claim keeps the lower point); without one, every unsent row (a fresh
  // point keeps nothing that exists now).
  async function askSummary(userId) {
    const seq = await openTakeoverSeq(userId);
    return seq != null ? d.summarize(userId, { keep: { seq } }) : d.summarize(userId);
  }

  // Screen 4 (DL-103) — Gate B H1: with this phone's unsent count, read before either choice.
  async function onAsk(userId, s) {
    remember(userId, 'in_use');
    let summary = null;
    let unknown = false;
    try { summary = await askSummary(userId); } catch { unknown = true; }
    await writeJson(KEYS.ask, { userId, device: s.device || null, summary, unknown });
    changed();
    return { go: false, reason: 'ask' };
  }

  async function handle(userId, s, ctx) {
    await noteVersion(s);
    switch (s.status) {
      case 'active': return onActive(userId, s, ctx);
      case 'replaced': case 'superseded': case 'account_gone':
        await onVerdict(userId, s);
        return { go: false, reason: 'verdict' };
      case 'none': return claim(userId, 'silent', ctx);
      case 'in_use': return onAsk(userId, s);
      default:
        // OD-5: no answer is never a verdict. The pass runs as before; the server's guard still
        // refuses a device that is not the active one, and the rows stay pending.
        return { go: true, reason: 'unknown' };
    }
  }

  // Gate B H2: why a claim got no answer. 'missing' — the migration is not there (or was rolled back):
  // behave as before it, at once; 'server' — the server answered with an error (5xx, permission):
  // after the second time in a row the passes run again (the guard still refuses what it must);
  // 'network' — no answer at all: keep waiting (nothing can sync anyway).
  // Round 2: 42883 means "migration missing" only when the missing function is the device RPC itself
  // (a function used INSIDE it, e.g. pgcrypto's, is a server error); an expired token (PGRST301/303,
  // 401) is waited out like the network — the session refresh brings the answer.
  function errorKind(res, fnName) {
    const e = res && res.error;
    if (!e) return 'server'; // an answer that is not a status
    const code = typeof e.code === 'string' ? e.code : '';
    const text = String(e.message || '');
    if (code === 'PGRST202' || code === 'PGRST203') return 'missing';
    if (code === '42883') return fnName && text.includes(`${fnName}(`) ? 'missing' : 'server';
    if (code === 'PGRST301' || code === 'PGRST303' || e.status === 401 || /jwt expired/i.test(text)) return 'network';
    if (code || (typeof e.status === 'number' && e.status > 0)) return 'server';
    if (/network|fetch|timed? ?out|abort|offline|connection/i.test(`${text} ${e.name || ''}`)) return 'network';
    return 'server';
  }

  // mode: 'signin' (a sign-in the person made on a phone with no session, DL-102), 'use_here'
  // (screen 4), 'silent' (a phone already signed in, no device active yet — DL-103).
  async function claim(userId, mode, ctx) {
    const pending = await readJson(KEYS.claim);
    const mine = pending && pending.userId === userId ? pending : null;
    // No device id this time (the Keychain could not be read): like an older version — nothing is
    // claimed, stored or wiped; the server refuses what needs a device id and the rows stay pending.
    if (!(await deviceArgs())) return { go: true, reason: 'no_device_id' };
    // H3 / round 2: from now on what is changed on this phone is the person's new input (kept by a
    // rebuild): the local change sequence at this moment (lib/changeSeq); a retried pending claim
    // keeps its own first point.
    // Round 3: a takeover this phone started earlier and never settled (a sign-in claim the server
    // never confirmed, then screen 4's "Use here") keeps its point too: the lower of the two, so what
    // the person typed since that sign-in is never discarded (screen 4 counts by the same rule,
    // keepFor below).
    const seqNow = () => { try { return d.changeSeq ? d.changeSeq() : null; } catch { return null; } };
    const earlier = await openTakeoverSeq(userId);
    const fresh = mine && mine.mode === mode && mine.seq != null ? mine.seq : seqNow();
    const keepSeq = fresh != null && earlier != null ? Math.min(fresh, earlier) : (fresh != null ? fresh : earlier);
    if (mode !== 'silent') await writeJson(KEYS.takeover, { userId, seq: keepSeq });
    const { res, noDevice } = await rpc('claim_device', { ...info(), p_app_version: d.appVersion || null, p_mode: mode });
    // No device id this time (the Keychain could not be read): like an older version — nothing is
    // claimed or wiped; the server refuses what needs a device id and the rows stay pending.
    if (noDevice) return { go: true, reason: 'no_device_id' };
    const s = parseStatus(res);
    if (s.status === 'unknown') {
      if (mode === 'silent') return { go: true, reason: 'unknown' };
      const kind = errorKind(res, 'claim_device');
      const fails = kind === 'server' ? ((mine && mine.fails) || 0) + 1 : ((mine && mine.fails) || 0);
      if (kind === 'missing' || fails >= 2) {
        await writeJson(KEYS.claim, null);
        return { go: true, reason: 'claim_unavailable' };
      }
      await writeJson(KEYS.claim, { userId, mode, fails, seq: keepSeq });
      return { go: false, reason: 'claim_pending' };
    }
    await writeJson(KEYS.claim, null);
    if (s.secret && d.secret) { try { await d.secret.set(s.secret); } catch { /* next claim */ } }
    return handle(userId, s, ctx);
  }

  // Gate B M1: one check (or claim) at a time per account on this phone, in the order asked — two
  // checks at once claimed twice (the background secret rotated twice) and rebuilt twice. A check
  // outside a pass never waits for the sync runner, so a pass queued behind it cannot deadlock.
  const queues = new Map();
  function serial(userId, fn) {
    const prev = queues.get(userId) || Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.then(() => {}, () => {});
    queues.set(userId, tail);
    tail.then(() => { if (queues.get(userId) === tail) queues.delete(userId); });
    return run;
  }
  // Auditor race: the sign-in the person just made is noted at once (App, before the sync engine
  // starts); a check that runs before the sign-in's own claim makes that claim itself.
  const explicitIntent = new Map(); // userId -> when noted; forgotten at sign-out and after INTENT_TTL_MS (round 2)
  const intentLive = (userId) => { const at = explicitIntent.get(userId); if (at == null) return false; const age = nowMs() - at; if (age < 0 || age > INTENT_TTL_MS) { explicitIntent.delete(userId); return false; } return true; };
  const explicitClaimed = new Set(); // a check already made the sign-in's claim

  async function gateNow(userId, ctx) {
    if (!userId) return { go: false, reason: 'no_user' };
    if (intentLive(userId)) { explicitIntent.delete(userId); explicitClaimed.add(userId); return claim(userId, 'signin', ctx); }
    const v = await readJson(KEYS.verdict);
    if (v && v.userId === userId) return { go: false, reason: 'verdict' };
    const pending = await readJson(KEYS.claim);
    if (pending && pending.userId === userId) return claim(userId, pending.mode || 'signin', ctx);
    const { res, noDevice } = await rpc('device_status');
    if (noDevice) return { go: true, reason: 'no_device_id' };
    return handle(userId, parseStatus(res), ctx);
  }
  // Every sync pass, every foreground, the cold start (before the import) and after a refusal.
  const gate = (userId, ctx) => serial(userId, () => gateNow(userId, ctx));

  return {
    KEYS,
    gate,
    // The deferred sign-in work: the takeover (DL-102) — unless a check already made it (the race).
    noteExplicitSignIn: (userId) => { if (userId) explicitIntent.set(userId, nowMs()); },
    afterExplicitSignIn: (userId) => serial(userId, () => {
      explicitIntent.delete(userId);
      if (explicitClaimed.has(userId)) { explicitClaimed.delete(userId); return gateNow(userId, 'signin'); }
      return claim(userId, 'signin');
    }),
    useHere: (userId) => serial(userId, () => claim(userId, 'use_here')),

    // Gate B 2026-11-24 (docs/specs/profile-synced.md PS-25): may this phone send an Edit profile edit it
    // kept offline to user_metadata now? Not under screen 2 / 4, and not while a takeover it started is
    // not settled (KEYS.takeover: its rebuild may still discard that edit as the old copy, and until then
    // the edit would overwrite the other phone's newer values). Stored state only, no network; a read
    // error counts as held (never act on a maybe).
    async editsHeld(userId) {
      if (!userId) return true;
      try {
        const v = await kv.getItem(KEYS.verdict);
        if (v && (JSON.parse(v) || {}).userId === userId) return true;
        const a = await kv.getItem(KEYS.ask);
        if (a && (JSON.parse(a) || {}).userId === userId) return true;
      } catch { return true; }
      return (await openTakeoverSeq(userId)) != null;
    },

    async load() {
      return {
        verdict: await readJson(KEYS.verdict),
        ask: await readJson(KEYS.ask),
        notice: await readJson(KEYS.notice),
        takeover: await readJson(KEYS.takeover), // a takeover this phone started and has not settled (hold for the notice)
        update: await readJson(KEYS.update),
      };
    },

    // OD-6: a "Taken" from a notification after the verdict is counted too: the count is taken
    // again from the database (not wiped yet) whenever the notice is shown.
    // The same for screen 4's count (Gate B H1); a count that could not be read is tried again
    // (screen 2 offers its wipe only with a count — never a wipe without one).
    async refreshVerdict(userId) {
      const ask = await readJson(KEYS.ask);
      if (ask && (!userId || ask.userId === userId)) {
        try { await writeJson(KEYS.ask, { ...ask, summary: await askSummary(ask.userId), unknown: false }); } catch { /* keep */ }
      }
      const v = await readJson(KEYS.verdict);
      if (!v || (userId && v.userId !== userId)) return v;
      try {
        const summary = await d.summarize(v.userId);
        // Review fix: write back only if the stored verdict is still the one counted (a "Continue"
        // may have cleared it, or a newer one replaced it, while the count ran).
        const cur = await readJson(KEYS.verdict);
        if (cur && cur.userId === v.userId && cur.at === v.at) await writeJson(KEYS.verdict, { ...cur, summary, unknown: false });
      } catch { /* keep what was counted */ }
      return readJson(KEYS.verdict);
    },

    // After "Continue" wiped and signed the phone out.
    async finishVerdict() { await writeJson(KEYS.verdict, null); await writeJson(KEYS.notice, null); changed(); },

    async dismissNotice() {
      const n = await readJson(KEYS.notice);
      if (n && n.id) {
        const seen = (await readJson(KEYS.seen)) || [];
        await writeJson(KEYS.seen, [...seen.filter((x) => x !== n.id), n.id].slice(-20));
      }
      await writeJson(KEYS.notice, null);
      changed();
    },

    // A deliberate sign-out: nothing of this account's device state stays for the next one.
    async clearOnSignOut() {
      explicitIntent.clear();
      explicitClaimed.clear();
      await writeJson(KEYS.ask, null);
      await writeJson(KEYS.claim, null);
      await writeJson(KEYS.notice, null);
      await writeJson(KEYS.takeover, null);
      try { if (d.secret) await d.secret.remove(); } catch { /* best effort */ }
      changed();
    },

    // DL-108: a normal sign-out (nothing unsent) releases the account. → true when released.
    async release(_userId) {
      const { res } = await rpc('release_device');
      return !!(res && !res.error && res.data && res.data.released === true);
    },

    // The pass left nothing unsent: the server stamps this phone's last full backup.
    async markSent(userId) {
      const { res } = await rpc('device_mark_sent');
      const at = res && !res.error && res.data && res.data.at;
      if (at) await writeJson(KEYS.backup, { userId, at });
      return at || null;
    },
    async lastFullBackup(userId) {
      const b = await readJson(KEYS.backup);
      return b && b.userId === userId ? b.at : null;
    },

    // OD-7: the check before any profile / user_metadata write (the database cannot refuse those).
    // Allowed while this phone's own sign-in is being settled (the Apple name is written at once).
    async metadataAllowed(userId, { explicit = false } = {}) {
      if (!userId) return true;
      const v = await readJson(KEYS.verdict);
      if (v && v.userId === userId) return false;
      const ask = await readJson(KEYS.ask);
      if (ask && ask.userId === userId) return false;
      if (explicit) return true;
      const pending = await readJson(KEYS.claim);
      if (pending && pending.userId === userId) return true;
      if (last.userId === userId && nowMs() - last.at >= 0 && nowMs() - last.at < STATUS_FRESH_MS) {
        return !(isVerdict(last.status) || last.status === 'in_use');
      }
      const { res, noDevice } = await rpc('device_status');
      if (noDevice) return true;
      const s = parseStatus(res);
      if (isVerdict(s.status)) { await onVerdict(userId, s); return false; }
      if (s.status === 'in_use') { await handle(userId, s); return false; }
      if (s.status !== 'unknown') remember(userId, s.status);
      return true;
    },

    // OD-16: the Android background run, with no session refresh — by this phone's secret.
    // → 'replaced' | 'active' | 'unknown'
    // A-197 review: in the same per-account queue as checks and claims, so a late answer never
    // re-marks a phone the person just reclaimed with "Use here".
    backgroundCheck(userId) {
      return serial(userId, async () => {
        let secret = null;
        try { secret = d.secret ? await d.secret.get() : null; } catch { secret = null; }
        if (!secret || !d.rpcAnon) return 'unknown';
        // Review fix: no stored session (signed out / wiped) → nothing to store a verdict for.
        try { if (d.hasStoredSession && !(await d.hasStoredSession(userId))) return 'unknown'; } catch { return 'unknown'; }
        let res;
        try { res = await d.rpcAnon('device_status_by_secret', { p_secret: secret }); } catch { return 'unknown'; }
        const s = parseStatus(res);
        // Gate B LOW: the answer must name this phone's account (a secret is never trusted alone).
        if (!userId || s.user_id !== userId) return 'unknown';
        if (s.status === 'replaced') {
          // The server's word is the verdict even if storing it fails: the reminders still go (nit, review of 84d92cc2).
          try { await onVerdict(userId, s); } catch { try { if (d.cancelReminders) await d.cancelReminders(); } catch { /* the next open shows the notice */ } }
          return 'replaced';
        }
        return s.status === 'active' ? 'active' : 'unknown';
      });
    },

    // OD-10 / DL-85: a session ended without a sign-out (token refresh refused) while this phone
    // still holds the account's data: if the server confirms the account no longer exists, the
    // deletion path runs. → true when the account is gone.
    async checkAccountGone(ownerId) {
      if (!ownerId || !d.rpcAnon) return false;
      let res;
      try { res = await d.rpcAnon('account_exists', { p_user: ownerId }); } catch { return false; }
      if (!res || res.error || res.data !== false) return false;
      await onVerdict(ownerId, { status: 'account_gone' }, { sessionEnded: true });
      return true;
    },
  };
}

// The stored session belongs to this account only when its user id is the one asked about.
function storedSessionIsFor(user, uid) { return !!(user && user.id && user.id === uid); }

module.exports = { createDeviceFlow, KEYS, storedSessionIsFor };
