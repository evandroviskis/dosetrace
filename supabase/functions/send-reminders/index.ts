// send-reminders — server-sent iPhone reminders (AD-87 B, docs/specs/server-reminders.md). Replaces the
// dormant Android sender (rebuild = replace, SR-22).
//
// iPhone has no background run: its reminders end with the window the last app open planned. The
// phone keeps planning that window exactly as before and reports up to which moment it planned each
// kind (report_reminder_plan, lib/notifications.js). Every minute (cron dosetrace-send-reminders) this
// function sends, through Expo push, only what falls AFTER that moment — dose reminders with their
// repeats, the 07:00 morning summary and the food question — with the phone's own rules and words
// (plan.js + shared.gen.js). It only adds: nothing on a phone is ever cancelled from here.
//
// No secret (verify_jwt off): claim_send_reminders() lets it run at most once per 50 seconds, so a
// call from outside can only bring a run a few seconds forward and sends only what is already due.
// app_flags 'send_reminders': enabled (kill switch) and dry_run (counts only, nothing sent).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  EXPO_BATCH, SENDS_KEPT_DAYS, STALE_AFTER_MS, hostIsUtc, deviceEligible, planDevice, dueItems, expoMessage,
  deadTokens, deadFromReceipts, entitlementInfo, foodAccess,
} from './plan.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const chunks = <T>(list: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };
const DAY = 86400000;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

// One transient read error must not fail the whole run: the SAME read (same columns, never a narrower one) is tried
// once more after a short pause, and a second error is an error.
const RETRY_PAUSE_MS = 400;
async function readIn(admin: Row, table: string, cols: string, ids: string[], extra?: (q: Row) => Row): Promise<Row[]> {
  const out: Row[] = [];
  for (const part of chunks(ids, 150)) {
    const once = async () => {
      let q = admin.from(table).select(cols).in('user_id', part);
      if (extra) q = extra(q);
      return await q;
    };
    let { data, error } = await once();
    if (error) {
      await new Promise((r) => setTimeout(r, RETRY_PAUSE_MS));
      ({ data, error } = await once());
    }
    if (error) throw error;
    out.push(...(data || []));
  }
  return out;
}

async function rcLookup(secret: string | undefined, userId: string, nowMs: number) {
  if (!secret) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${secret}` }, signal: ctrl.signal });
    if (!res.ok) return null; // unknown: the phone's rule keeps the plan
    return entitlementInfo(await res.json(), nowMs);
  } catch { return null; } finally { clearTimeout(timer); }
}

Deno.serve(async (_req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const counts: Row = { devices: 0, due: 0, sent: 0, skipped: 0, failed: 0, pruned: 0, receipts: 0, accessUnknown: 0, stale: 0, byKind: {} };
  try {
    if (!hostIsUtc()) return json({ ok: false, skipped: 'host_tz' });
    const { data: claimed, error: claimErr } = await admin.rpc('claim_send_reminders');
    if (claimErr) throw claimErr;
    if (!claimed) return json({ ok: true, skipped: 'too_soon' });
    // select('*'): a column added later (test_users) can never make this read fail and turn the sender off.
    const { data: flag } = await admin.from('app_flags').select('*').eq('name', 'send_reminders').maybeSingle();
    if (!flag || flag.enabled !== true) return json({ ok: true, skipped: 'off' }); // kill switch (SR-19)
    const dry = flag.dry_run !== false;
    // SR-24: in dry run, the test accounts listed here get real pushes; everyone else is only counted.
    const testUsers = new Set<string>(Array.isArray(flag.test_users) ? flag.test_users : []);
    const nowMs = Date.now();

    // Receipts of earlier sends: a token Apple says is gone is deleted with its report (SR-15).
    if (!dry) {
      const { data: rows } = await admin.from('notification_sends').select('dedupe_key, expo_token, ticket_id')
        .not('ticket_id', 'is', null).eq('receipt_checked', false).lt('sent_at', new Date(nowMs - 15 * 60000).toISOString()).limit(1000);
      for (const part of chunks(rows || [], 300)) {
        try {
          const resp = await fetch('https://exp.host/--/api/v2/push/getReceipts', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ids: part.map((r) => r.ticket_id) }) });
          const out = resp.ok ? await resp.json() : null;
          if (!out) continue;
          const dead = deadFromReceipts(part, out.data || {});
          if (dead.length) { await admin.from('push_tokens').delete().in('expo_token', dead); counts.pruned += dead.length; }
          await admin.from('notification_sends').update({ receipt_checked: true }).in('dedupe_key', part.map((r) => r.dedupe_key));
          counts.receipts += part.length;
        } catch { /* read again next minute */ }
      }
      await admin.from('notification_sends').delete().lt('sent_at', new Date(nowMs - SENDS_KEPT_DAYS * DAY).toISOString());
    }

    // SR-19: only reports whose earliest "planned until" has passed (usually none).
    // SR-25: and only reports younger than 30 days — an iPhone whose app was not opened for 30 days gets
    // nothing more (counted, never read: stale rows, oldest min_until first, would otherwise fill the limit).
    const staleIso = new Date(nowMs - STALE_AFTER_MS).toISOString();
    const [{ data: plans, error: planErr }, { count: staleCount }] = await Promise.all([
      admin.from('reminder_device_plans')
        .select('expo_token, user_id, device_id, timezone, language, permission, dose_until, summary_until, food_until, meal_until, reported_at')
        .lte('min_until', new Date(nowMs).toISOString()).gt('reported_at', staleIso).eq('permission', 'granted').order('min_until', { ascending: true }).limit(2000),
      admin.from('reminder_device_plans').select('expo_token', { count: 'exact', head: true })
        .lte('reported_at', staleIso).eq('permission', 'granted'),
    ]);
    if (planErr) throw planErr;
    counts.stale = staleCount || 0;
    if (!plans || !plans.length) return json({ ok: true, dry, ...counts });
    const userIds = [...new Set(plans.map((p) => p.user_id))];

    const tokens = await readIn(admin, 'push_tokens', 'user_id, expo_token, platform', userIds);
    const platformOf = new Map(tokens.map((t) => [`${t.user_id}|${t.expo_token}`, t.platform]));
    const active = new Map((await readIn(admin, 'account_devices', 'user_id, active_device', userIds)).map((r) => [r.user_id, r.active_device]));
    const devices = plans.filter((d) => deviceEligible({ device: d, platform: platformOf.get(`${d.user_id}|${d.expo_token}`), activeDevice: active.get(d.user_id) || null }));
    counts.devices = devices.length;
    if (!devices.length) return json({ ok: true, dry, ...counts });
    const ids = [...new Set(devices.map((d) => d.user_id))];

    const { data: prefRows, error: prefErr } = await admin.rpc('reminder_prefs', { p_users: ids });
    if (prefErr) throw prefErr;
    const prefs = new Map<string, Row>((prefRows || []).map((r: Row) => [r.user_id, r]));
    // Insulin diary (DI-23): is_insulin and insulin_no_reminder exist in production (migration 20261211000000);
    // any read error is an error (no silent retry without them: that would remind a no-reminder insulin as a normal dose).
    const protocolCols = 'id, user_id, name, compound_id, type, dose, dose_unit, reminder_time, interval_days, schedule_total, start_date, created_at, active, deleted_at, ended_at';
    const activeOnly = (q: Row) => q.eq('active', true).is('deleted_at', null).is('purged_at', null); // SR-6: ended / deleted / purged get nothing
    const protocols: Row[] = await readIn(admin, 'protocols', protocolCols + ', is_insulin, insulin_no_reminder', ids, activeOnly);
    const logs = await readIn(admin, 'dose_logs', 'user_id, protocol_id, logged_at, outcome', ids, (q) => q.gte('logged_at', new Date(nowMs - 3 * DAY).toISOString()));
    const open = new Map((await readIn(admin, 'reality_check_open', 'user_id, start_date', ids, (q) => q.is('stopped_at', null))).map((r) => [r.user_id, r.start_date]));
    const foodIds = ids.filter((u) => open.has(u) && prefs.get(u)?.food_reminders !== false);
    const foodRows = foodIds.length ? await readIn(admin, 'food_logs', 'user_id, entry_date, created_at, kcal, protein_g, source', foodIds, (q) => q.gte('entry_date', new Date(nowMs - 3 * DAY).toISOString().slice(0, 10))) : [];
    const markers = foodIds.length ? await readIn(admin, 'food_logs', 'user_id, entry_date', foodIds, (q) => q.eq('source', 'free_start')) : [];

    const by = <T extends Row>(rows: T[]) => { const m = new Map<string, T[]>(); for (const r of rows) { if (!m.has(r.user_id)) m.set(r.user_id, []); m.get(r.user_id)!.push(r); } return m; };
    const protocolsBy = by(protocols); const logsBy = by(logs); const foodBy = by(foodRows); const markersBy = by(markers);

    // Already claimed sends of these devices (the claim below is the real guard; this keeps runs light).
    const sentKeys = new Set<string>();
    const recent = await readIn(admin, 'notification_sends', 'user_id, dedupe_key', ids, (q) => q.gte('sent_at', new Date(nowMs - 2 * DAY).toISOString()));
    for (const r of recent) sentKeys.add(r.dedupe_key);

    const rcCache = new Map<string, Row | null>();
    const work: { device: Row; item: Row }[] = [];
    const skips: { device: Row; item: Row }[] = [];
    for (const device of devices) {
      const u = device.user_id;
      const p = prefs.get(u) || {};
      const rows = foodBy.get(u) || [];
      const food = open.has(u) ? {
        rcStart: open.get(u),
        closedDays: rows.filter((r) => r.source === 'day_closed').map((r) => String(r.entry_date).slice(0, 10)),
        entries: rows.filter((r) => !['not_recorded', 'day_closed', 'free_start', 'ate_nothing'].includes(r.source)),
        access: null as Row | null,
      } : null;
      const args = { device, protocols: protocolsBy.get(u) || [], logs: logsBy.get(u) || [], prefs: p, food, nowMs };
      let due = dueItems(planDevice(args), nowMs, sentKeys);
      // Premium is read from RevenueCat only for an account a food question is due for now.
      if (food && due.send.some((i: Row) => i.kind === 'food' || i.kind === 'meal')) {
        if (!rcCache.has(u)) rcCache.set(u, await rcLookup(Deno.env.get('REVENUECAT_SECRET_KEY'), u, nowMs));
        const rc = rcCache.get(u);
        let firstTyped = null;
        const mk = (markersBy.get(u) || []).map((r) => String(r.entry_date).slice(0, 10));
        if (!mk.length) {
          const { data: first } = await admin.from('food_logs').select('entry_date, created_at').eq('user_id', u)
            .not('source', 'in', '(not_recorded,day_closed,free_start)').order('created_at', { ascending: true }).limit(1);
          firstTyped = (first && first[0]) || null;
        }
        food.access = foodAccess({ rc, rcStart: open.get(u), markerDays: mk, firstTyped, tz: device.timezone, nowMs });
        if (!food.access) counts.accessUnknown++; // the phone's rule: unknown keeps the plan
        due = dueItems(planDevice(args), nowMs, sentKeys);
      }
      for (const item of due.send) work.push({ device, item });
      for (const item of due.skip) skips.push({ device, item });
    }
    counts.due = work.length;
    for (const w of work) counts.byKind[w.item.kind] = (counts.byKind[w.item.kind] || 0) + 1;
    if (dry) {
      if (!testUsers.size) return json({ ok: true, dry, ...counts }); // SR-23: what it would send, nothing sent
      // SR-24: only the test accounts' items go on; the counts above stay those of everyone.
      const keep = (w: { device: Row; item: Row }) => testUsers.has(w.device.user_id);
      work.splice(0, work.length, ...work.filter((w) => testUsers.has(w.device.user_id)));
      skips.splice(0, skips.length, ...skips.filter(keep));
    }

    const rec = (w: { device: Row; item: Row }, skipped = false) => ({
      dedupe_key: w.item.key, user_id: w.device.user_id, expo_token: w.device.expo_token, kind: w.item.kind,
      slot_at: new Date(w.item.momentMs).toISOString(), sent_at: new Date(nowMs).toISOString(), skipped,
    });
    // The earlier items of a slot a later one replaces are recorded, never sent (SR-14).
    for (const part of chunks(skips, 200)) {
      await admin.from('notification_sends').upsert(part.map((w) => rec(w, true)), { onConflict: 'dedupe_key', ignoreDuplicates: true });
      counts.skipped += part.length;
    }
    // One send record per item, claimed BEFORE sending (SR-13): an overlapping run finds it taken.
    const claimedWork: { device: Row; item: Row }[] = [];
    for (const part of chunks(work, 200)) {
      const { data: got, error } = await admin.from('notification_sends').upsert(part.map((w) => rec(w)), { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('dedupe_key');
      if (error) throw error;
      const mine = new Set((got || []).map((r: Row) => r.dedupe_key));
      claimedWork.push(...part.filter((w) => mine.has(w.item.key)));
    }
    const dead: string[] = [];
    for (const part of chunks(claimedWork, EXPO_BATCH)) {
      const slice = part.map((w) => expoMessage(w.item, w.device.expo_token, nowMs));
      let tickets: Row[] = [];
      try {
        const resp = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(slice), signal: AbortSignal.timeout(20000) });
        const out = await resp.json().catch(() => null);
        tickets = resp.ok ? (out?.data || []) : [];
      } catch { tickets = []; }
      dead.push(...deadTokens(slice, tickets));
      const release: string[] = [];
      for (let i = 0; i < part.length; i++) {
        const tk = tickets[i];
        if (tk && tk.status === 'ok') {
          counts.sent++;
          if (tk.id) await admin.from('notification_sends').update({ ticket_id: tk.id }).eq('dedupe_key', part[i].item.key);
        } else if (!(tk && tk.details && tk.details.error === 'DeviceNotRegistered')) {
          release.push(part[i].item.key); // not accepted: released, tried again next minute until it expires (SR-14)
          counts.failed++;
        }
      }
      if (release.length) await admin.from('notification_sends').delete().in('dedupe_key', release);
    }
    if (dead.length) { await admin.from('push_tokens').delete().in('expo_token', [...new Set(dead)]); counts.pruned += new Set(dead).size; }
    // Counts only — never a token, a user id, a name or a text in the logs (SR-18).
    return json({ ok: true, dry, ...counts });
  } catch (err) {
    console.error('[send-reminders] error', (err as Error)?.name || 'error');
    return json({ ok: false }, 500);
  }
});

