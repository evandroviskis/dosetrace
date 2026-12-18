'use strict';
// The ONE builder of the home-screen widget's snapshot (docs/specs/widget-plano.md section 2; contract:
// docs/specs/widget-snapshot.md, lib/widgetSchema.js). Pure: the app reads the data (lib/widgetBridge.js) and hands
// it in; nothing here touches the phone. It reuses the app's own rules and writes no dose rule of its own:
// Today's slot choice (lib/dosePageState cardPlan, A-78), the early-dose guard (lib/earlyDose, 2 h), the supply
// numbers (lib/supplyLow), the draw units (lib/doseMath computeDraw), the curve numbers (lib/widgetLevel, from
// lib/serumModel). Discreet mode (default) writes time and units and NO compound name or volume (WG-5); the
// snapshot never carries an email, account id, token, weight, lab, glucose value or note (WG-23).
const { WIDGET_VERSION } = require('./widgetSchema');
const { effectiveKind } = require('./widgetSettings');
const { cardPlan, daySlots } = require('./dosePageState');
const { isEarlyTake } = require('./earlyDose');
const { isInsulinProtocol } = require('./insulinFlag');
const { needsSiteQuestion } = require('./siteQuestion');
const { computeDraw, parseDecimal, formatML, trimZeros } = require('./doseMath');
const { supplyState, bottleState, daysOfSupply } = require('./supplyLow');
const { formatTime } = require('./timeFormat');
const { formatNumber, unitText, WEEKDAYS_LONG } = require('./localeFormat');
const { protocolDisplayName } = require('./protocolName');
const { displayColor } = require('./protocolColors');
const { localISO } = require('./localDate');
const { curveEntryOf } = require('./serumModel');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const HORIZON_DAYS = 7;
const LEVEL_HORIZON_HOURS = 48; // R11: an expired Premium shows the level at most this long
const MAX_ENTRIES = 96;
const FAST_HALF_LIFE_HOURS = 12; // quarter-hour entries below this half-life (lib/curveWindow's 12 h line; 32 + 48 + now = 81 of MAX_ENTRIES)
const FAST_QUARTER_HOURS = 8; // a fast compound moves every few minutes: quarter-hour entries for this long
const UNDO_MS = 10 * 60 * 1000; // how long "Dose concluida / Desfazer" stays (WG-10)
const TODAY_ROWS = 4;
const LEVEL_FIT = 3; // the medium size shows up to 3 compounds; the small one shows the first
const BASE = 'dosetrace://widget/';

const fill = (s, o) => Object.keys(o || {}).reduce((acc, k) => acc.split(`{${k}}`).join(String(o[k])), String(s == null ? '' : s));
const startOfDay = (ms, plusDays = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays, 0, 0, 0, 0).getTime(); };
const clock24 = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// A fixed-length tag that stands for the data owner without being the account id (WG-23: no account id in the
// snapshot). Two 32-bit FNV-1a hashes, hex.
function ownerTag(id) {
  const s = String(id == null ? '' : id);
  let a = 0x811c9dc5; let b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ s.charCodeAt(s.length - 1 - i), 0x811c9dc5) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

function makeText(ctx) {
  const { t, language, timeFormat } = ctx;
  const time = (ms) => formatTime(clock24(ms), language, timeFormat);
  const when = (slotMs, T) => {
    const d0 = startOfDay(T);
    if (slotMs >= d0 && slotMs < d0 + DAY) return t('widget_when_today');
    if (slotMs >= startOfDay(T, 1) && slotMs < startOfDay(T, 2)) return t('widget_when_tomorrow');
    const names = WEEKDAYS_LONG[language] || WEEKDAYS_LONG.en;
    return names[new Date(slotMs).getDay()];
  };
  const plural = (base, n, params = {}) => fill(t(`${base}_${n === 1 ? 'one' : 'other'}`), { n: formatNumber(n, language, { trim: true, grouping: false }), ...params });
  const num = (n) => formatNumber(n, language, { digits: 1, trim: true, grouping: false });
  // The user's own typed dose and the draw volume are shown as the app shows them, never rounded to one decimal.
  const exact = (n) => formatNumber(n, language, { trim: true, grouping: false });
  const mlText = (ml) => formatNumber(trimZeros(formatML(ml)), language, { grouping: false });
  // The dose as the syringe / bottle needs it. null for an insulin (units only once a dose is logged, WG-16).
  const doseParts = (p, vial) => {
    if (isInsulinProtocol(p)) return { units: null, volume: null, dose: null };
    let draw = null;
    if ((p.type === 'recon' && vial) || p.type === 'rtu') {
      try {
        draw = computeDraw({ type: p.type, amount: p.amount, water: p.water, dose: p.dose, doseUnit: p.dose_unit, unit: p.unit, concentration: p.concentration, concentrationUnit: p.concentration_unit, syringe_size: p.syringe_size });
      } catch { draw = null; }
    }
    const drawn = draw && draw.valid && !draw.unitMismatch && draw.drawUnits;
    const dv = parseDecimal(p.dose);
    const dose = dv > 0 && p.dose_unit ? `${exact(dv)} ${unitText(p.dose_unit, language)}` : null;
    if (drawn) {
      const units = plural('widget_units', Math.round(Number(draw.drawUnits) * 10) / 10);
      const ml = Number(draw.rawML);
      return { units, volume: ml > 0 ? `${mlText(ml)} mL` : null, dose, syringe: true };
    }
    return { units: dose, volume: null, dose, syringe: false };
  };
  return { time, when, plural, num, doseParts, fill, t };
}

// ── the next dose, chosen like Today's card ────────────────────────────────────────────────────────
function openSlots(protocols, logs, T) {
  const out = [];
  for (const p of protocols) {
    let cp = null;
    try { cp = cardPlan({ protocol: p, logs, nowMs: T }); } catch { cp = null; }
    if (cp && cp.next && Number.isFinite(cp.next.slotMs)) out.push({ p, slotMs: cp.next.slotMs, ti: cp.next.ti, dayKey: cp.dayKey });
  }
  return out.sort((a, b) => a.slotMs - b.slotMs || a.p.id - b.p.id);
}

// The next open dose at moment T: today's open slots first (Today's own cards), else the first day ahead.
function nextDose(protocols, logs, T) {
  const today = openSlots(protocols, logs, T);
  if (today.length) return pickFirst(today, true);
  for (let d = 1; d <= 14; d++) {
    const list = openSlots(protocols, [], startOfDay(T, d) + 60000);
    if (list.length) return pickFirst(list, false);
  }
  return null;
}
function pickFirst(list, isToday) {
  const first = list[0];
  const same = list.filter((c) => c.slotMs === first.slotMs);
  return { ...first, same, isToday };
}

function secretUrl(name, q, ctx, open = false) {
  const parts = [`pid=${encodeURIComponent(q.pid)}`, `day=${q.day}`, `ti=${q.ti}`, `slot=${q.slot}`, `o=${ctx.owner}`, `s=${ctx.secret}`];
  if (name === 'conclude') parts.push(`g=${q.undoGen || 0}`);
  if (name === 'conclude' && open) parts.push('m=o'); // drawn as open: the tap only opens the app, on both platforms (widget-snapshot.md: mode 'open')
  if (name === 'undo') parts.push(`rec=${encodeURIComponent(q.rec || '')}`);
  return `${BASE}${name}?${parts.join('&')}`;
}
const pidOf = (p) => String(p.remote_id || p.client_id || '');
const undoKey = (pid, day, ti) => `${pid}|${day}|${ti}`;
const openAction = (name) => ({ url: `${BASE}${name}`, mode: 'open' });

// ── the views ───────────────────────────────────────────────────────────────────────────────────────
function nextView(ctx, tx, T) {
  const { protocols, logs, vials, discreet } = ctx;
  const c = nextDose(protocols, logs, T);
  const actions = { today: openAction('today') };
  if (!c) {
    return { view: { kind: 'next', state: 'empty', icon: 'syringe', title: tx.t('widget_title_next'), body: tx.t('widget_empty_next') }, actions, lock: { label: tx.t('widget_lock_none') } };
  }
  const lock = { time: tx.time(c.slotMs), label: fill(tx.t('widget_lock_label'), { time: tx.time(c.slotMs) }), title: tx.t('widget_title_next') };
  const vial = vials[c.p.id] || null;
  const ambiguous = c.same.length > 1;
  const view = { kind: 'next', state: 'ok', icon: 'syringe', title: tx.t('widget_title_next'), time: tx.time(c.slotMs), when: tx.when(c.slotMs, T) };
  if (ambiguous) {
    const names = c.same.map((x) => protocolDisplayName(x.p, tx.t));
    view.detail = discreet ? tx.fill(tx.t('widget_multi_doses'), { n: c.same.length }) : names.join(', ');
    if (!discreet) view.name = names.join(', ');
  } else {
    const parts = tx.doseParts(c.p, vial);
    const name = protocolDisplayName(c.p, tx.t);
    if (discreet) {
      const d = parts.syringe && parts.units ? tx.fill(tx.t('widget_on_syringe'), { units: parts.units }) : parts.units;
      if (d) view.detail = d;
    } else {
      view.name = name;
      if (!isInsulinProtocol(c.p)) view.detail = name; // an insulin has no fixed dose: the name shows once, no detail line
      const vol = [parts.volume, parts.units].filter(Boolean).join(' · ');
      if (vol) view.volume = vol;
    }
  }
  if (c.isToday) {
    const early = isEarlyTake(c.slotMs, T);
    const pid = pidOf(c.p);
    const direct = !ambiguous && !early && !needsSiteQuestion(c.p.type, c.p) && !isInsulinProtocol(c.p);
    if (ambiguous || early || !pid) {
      // WG-40 / WG-41: the button only opens Today, which asks (early) or lets the person pick (shared time). Also a
      // protocol with no cloud / client id yet (made offline): there is nothing a link could name.
      view.button = { label: tx.t('widget_conclude'), action: 'today', icon: 'check' };
    } else {
      const q = { pid, day: c.dayKey, ti: c.ti, slot: c.slotMs, undoGen: ctx.genFor ? ctx.genFor(pid, c.dayKey, c.ti) : ((ctx.undoGens && ctx.undoGens[undoKey(pid, c.dayKey, c.ti)]) || 0) };
      view.button = { label: tx.t('widget_conclude'), action: 'conclude', icon: 'check' };
      actions.conclude = { url: secretUrl('conclude', q, ctx, !direct), mode: direct ? 'direct' : 'open', q };
    }
  }
  return { view, actions, lock, next: c };
}

function doneView(ctx, tx, T, rec) {
  const base = nextView({ ...ctx }, tx, T);
  const nextText = base.next ? fill(tx.t('widget_next_after'), { when: tx.when(base.next.slotMs, T), time: tx.time(base.next.slotMs) }) : tx.t('widget_empty_next');
  const q = { pid: rec.pid, day: rec.day, ti: rec.ti, slot: rec.slot, rec: rec.rec, undoGen: rec.undoGen || 0 };
  return {
    view: { kind: 'next', state: 'done', icon: 'syringe', title: tx.t('widget_next_done_title'), doneText: fill(tx.t('widget_done_text'), { time: tx.time(rec.at) }), nextText, undo: { label: tx.t('widget_undo'), action: 'undo' } },
    actions: { undo: { url: secretUrl('undo', q, ctx), mode: 'direct', q }, today: openAction('today') },
    lock: base.lock,
  };
}

function todayView(ctx, tx, T) {
  const { protocols, logs, vials, discreet } = ctx;
  const rows = [];
  for (const p of protocols) {
    let cp = null;
    try { cp = cardPlan({ protocol: p, logs, nowMs: T }); } catch { cp = null; }
    if (!cp) continue;
    const parts = tx.doseParts(p, vials[p.id] || null);
    for (const s of cp.slots) {
      const out = s.row && s.row.outcome;
      const status = out === 'Taken' ? 'done' : (out === 'Skipped' || out === 'NoDose') ? 'skipped' : 'pending';
      const r = { time: Number.isFinite(s.slotMs) ? tx.time(s.slotMs) : '', status, statusText: tx.t(status === 'done' ? 'widget_status_done' : status === 'skipped' ? 'widget_status_skipped' : 'widget_status_pending') };
      let detail = parts.units;
      if (isInsulinProtocol(p)) detail = status === 'done' && s.row && s.row.dose_amount != null ? tx.plural('widget_units', Number(s.row.dose_amount)) : null; // WG-16
      if (detail) r.detail = detail;
      if (!discreet) r.name = protocolDisplayName(p, tx.t);
      rows.push({ r, at: Number.isFinite(s.slotMs) ? s.slotMs : Infinity, id: p.id, ins: isInsulinProtocol(p) });
    }
  }
  rows.sort((a, b) => a.at - b.at || a.id - b.id);
  const list = rows.map((x) => x.r);
  const next = nextDose(protocols, logs, T);
  const lock = next ? { time: tx.time(next.slotMs), label: fill(tx.t('widget_lock_label'), { time: tx.time(next.slotMs) }), title: tx.t('widget_title_next') } : { label: tx.t('widget_lock_none') };
  const actions = { today: openAction('today') };
  if (!list.length) return { view: { kind: 'today', state: 'empty', icon: 'list', title: tx.t('widget_title_today'), body: tx.t('widget_today_none') }, actions, lock };
  // DI-22: an insulin has no effect on rings and streaks; Today's ring leaves it out (isInsulinProtocol), so the count and
  // the dots do too. Its row stays in the list (WG-16). Only insulins today: no count, no dots.
  const counted = rows.filter((x) => !x.ins).map((x) => x.r);
  const done = counted.filter((r) => r.status === 'done').length;
  const view = { kind: 'today', state: 'ok', icon: 'list', title: tx.t('widget_title_today'), count: counted.length ? fill(tx.t('widget_today_count'), { done, total: counted.length }) : undefined, dots: counted.length ? counted.slice(0, 8).map((r) => r.status === 'done') : undefined, rowLabel: discreet ? tx.t('widget_row_dose') : undefined };
  const shown = list.length > TODAY_ROWS ? list.slice(0, TODAY_ROWS - 1) : list;
  view.rows = discreet ? shown.map((r) => ({ ...r, name: undefined })).map(stripUndefined) : shown;
  if (list.length > TODAY_ROWS) view.more = fill(tx.t('widget_more'), { n: list.length - shown.length });
  const firstPending = rows.find((x) => x.r.status === 'pending');
  if (firstPending) {
    view.nextTime = firstPending.r.time;
    if (firstPending.r.detail) view.nextDetail = firstPending.r.detail;
    if (!discreet && firstPending.r.name) view.name = firstPending.r.name;
  } else view.body = tx.t('widget_today_all_done');
  if (discreet) view.body = view.body || undefined;
  return { view: stripUndefined(view), actions, lock };
}
function stripUndefined(o) { const out = {}; for (const k of Object.keys(o)) if (o[k] !== undefined) out[k] = o[k]; return out; }

// The protocols that have a vial / stock the widget can count (the Frasco view's own rule; an insulin has none).
function vialItems(ctx) {
  const items = [];
  ctx.protocols.forEach((p) => {
    if (isInsulinProtocol(p)) return;
    const v = ctx.vials[p.id] || null;
    const st = v ? supplyState(v, p) : bottleState(p);
    if (st && st.capacity && st.remaining != null) items.push({ p, st });
  });
  return items;
}

function vialView(ctx, tx, T) {
  const { protocols, discreet } = ctx;
  const items = vialItems(ctx);
  const nextAt = nextDose(protocols, ctx.logs, T);
  const lock = nextAt ? { time: tx.time(nextAt.slotMs), label: fill(tx.t('widget_lock_label'), { time: tx.time(nextAt.slotMs) }), title: tx.t('widget_title_next') } : { label: tx.t('widget_lock_none') };
  const actions = { vial: openAction('vial'), today: openAction('today') };
  if (!items.length) return { view: { kind: 'vial', state: 'empty', icon: 'vial', title: tx.t('widget_title_vial_named'), body: tx.t('widget_vial_none') }, actions, lock };
  // The one closest to running out (fewest days left); the number in the title is its place in the list.
  let bestI = 0;
  items.forEach((it, i) => { if (daysOfSupply(it.st.remaining, it.p) < daysOfSupply(items[bestI].st.remaining, items[bestI].p)) bestI = i; });
  const { p, st } = items[bestI];
  const days = Math.ceil(daysOfSupply(st.remaining, p));
  const view = {
    kind: 'vial', state: 'ok', icon: 'vial',
    title: discreet ? fill(tx.t('widget_title_vial_n'), { n: bestI + 1 }) : tx.t('widget_title_vial_named'),
    remaining: String(st.remaining), remainingCaption: tx.t(st.remaining === 1 ? 'widget_vial_left_one' : 'widget_vial_left_other'),
    bar: Math.max(0, Math.min(1, st.remaining / st.capacity)), days: tx.plural('widget_vial_days', days),
  };
  if (!discreet) view.name = protocolDisplayName(p, tx.t);
  return { view, actions, lock };
}

// The rows the Nivel widget draws, in the saved order: with the curve's Combined total on, the protocols of one active
// substance (two or more in the selection, as the Curve screen groups them) are ONE item at the place of the first.
function levelItems(ctx) {
  const sel = (ctx.level && ctx.level.protocols) || [];
  if (!ctx.level || ctx.level.showCombined === false) return sel.map((p) => ({ members: [p] }));
  const subOf = (p) => { try { const e = curveEntryOf(p); return e && e.substance ? e.substance : null; } catch { return null; } };
  const bySub = new Map();
  for (const p of sel) { const s = subOf(p); if (s) bySub.set(s, [...(bySub.get(s) || []), p]); }
  const items = [];
  const done = new Set();
  for (const p of sel) {
    const s = subOf(p);
    if (s && bySub.get(s).length >= 2) {
      if (done.has(s)) continue;
      done.add(s);
      items.push({ members: bySub.get(s), substance: s });
    } else items.push({ members: [p] });
  }
  return items;
}

function levelView(ctx, tx, T) {
  const lock = lockOf(ctx, tx, T);
  const actions = { today: openAction('today') };
  if (!ctx.premium) {
    return { view: { kind: 'level', state: 'premium', icon: 'star', title: tx.t('widget_title_level'), body: tx.t('widget_level_premium_body'), button: { label: tx.t('widget_level_premium_button'), action: 'premium', icon: 'star' } }, actions: { ...actions, premium: openAction('premium') }, lock };
  }
  const items = levelItems(ctx);
  const rows = [];
  let left = 0; // items with a publishable number that did not fit: "+N na app" never counts a depot-only one
  for (const it of items) {
    const p = it.members[0];
    // A combined total (the Curve screen's, one substance): ONE row with the summed value and curve; the neutral label
    // when the name is hidden. Anything that cannot be summed falls back to one row per compound.
    const tot = it.members.length > 1 && ctx.level.calc.total ? ctx.level.calc.total(it.members, T) : null;
    const list = tot ? [{ p, v: tot, total: it.substance }] : it.members.map((m) => ({ p: m, v: ctx.level.calc(m, T) }));
    let cut = false;
    for (const x of list) {
      if (!x.v) continue;
      if (rows.length >= LEVEL_FIT) { cut = true; break; }
      const row = { color: String(displayColor(x.p.color) || '#185FA5'), value: x.v.value, unit: x.v.unit, of: x.v.of, curve: x.v.curve, nowX: x.v.nowX };
      if (x.total) {
        row.total = true; // the discreet label "Total combinado" is not a compound name (lib/widgetSchema WG-5 skips it)
        row.name = ctx.discreet ? tx.t('curve_combined') : `${tx.t(`substance_${x.total}`)} · ${(ctx.language === 'de' ? tx.t('curve_combined') : String(tx.t('curve_combined')).toLowerCase())}`;
        // The small size has room for "Testosterona · total" (the approved picture), the medium for the whole words.
        if (!ctx.discreet) row.nameShort = `${tx.t(`substance_${x.total}`)} · ${tx.t('widget_level_total_short')}`;
      } else if (!ctx.discreet) row.name = protocolDisplayName(x.p, tx.t);
      rows.push(row);
    }
    if (cut) left++;
  }
  if (!rows.length) return null;
  // One compound with its name on: the line under the value says what the amount is of ("mg" + "de testosterona", as the curve
  // writes the unit; the approved picture). Discreet keeps only the bare unit; several rows keep each compound's name.
  if (rows.length === 1 && !ctx.discreet && !rows[0].total && rows[0].of) rows[0].name = rows[0].of;
  for (const r of rows) delete r.of;
  const view = { kind: 'level', state: 'ok', icon: 'curve', title: tx.t('widget_title_level'), titleShort: tx.t('widget_title_level_pick'), chip: tx.t('widget_level_chip'), levels: rows, caption: tx.t('widget_level_caption'), footnote: tx.t('widget_level_footnote'), footnoteShort: tx.t('widget_level_footnote_short') };
  if (left > 0) view.more = fill(tx.t('widget_level_more'), { n: left });
  return { view, actions, lock };
}

function shortcutsView(ctx, tx, T) {
  const buttons = [{ label: tx.t('widget_food'), action: 'food', icon: 'food' }];
  const actions = { food: openAction('food'), today: openAction('today') };
  // WG-21: the glucose button only exists with the diary (an active insulin protocol).
  if (ctx.protocols.some((p) => isInsulinProtocol(p))) { buttons.push({ label: tx.t('widget_glucose'), action: 'glucose', icon: 'drop' }); actions.glucose = openAction('glucose'); }
  return { view: { kind: 'shortcuts', state: 'ok', icon: 'food', title: tx.t('widget_title_shortcuts'), buttons }, actions, lock: lockOf(ctx, tx, T) };
}

function lockOf(ctx, tx, T) {
  const c = nextDose(ctx.protocols, ctx.logs, T);
  return c ? { time: tx.time(c.slotMs), label: fill(tx.t('widget_lock_label'), { time: tx.time(c.slotMs) }), title: tx.t('widget_title_next') } : { label: tx.t('widget_lock_none') };
}

// Ajustes > Widget (founder 2026-12-18, "se nao tem por que mostrar, a gente nao precisa mostrar"): does this kind have
// anything to show NOW? The widget's own rules, so the screen and the widget never disagree. next / today: an active
// protocol with a dose ahead (the next view is not empty); vial: a protocol with a vial or stock; level: at least one
// compound with a publishable estimate (a free person keeps the row, with its Premium mark: the number is judged as if
// Premium); shortcuts: always.
function kindHasContent(ctx, tx, T, kind) {
  switch (kind) {
    case 'next': case 'today': return !!nextDose(ctx.protocols, ctx.logs, T);
    case 'vial': return vialItems(ctx).length > 0;
    case 'level': return !!(ctx.level && levelView({ ...ctx, premium: true }, tx, T));
    case 'shortcuts': return true;
    default: return false;
  }
}

function viewAt(ctx, tx, T) {
  switch (ctx.kind) {
    case 'today': return todayView(ctx, tx, T);
    case 'vial': return vialView(ctx, tx, T);
    case 'level': return levelView(ctx, tx, T);
    case 'shortcuts': return shortcutsView(ctx, tx, T);
    default: {
      const rec = ctx.undo;
      if (rec && T >= rec.at && T < rec.at + UNDO_MS) return doneView(ctx, tx, T, rec);
      const n = nextView(ctx, tx, T);
      return { view: n.view, actions: n.actions, lock: n.lock };
    }
  }
}

// The moments the content changes by itself: day starts, every dose time and its "2 h before" (the early guard),
// the end of the Undo state; the level changes every hour.
function boundaries(ctx, now, horizon) {
  const set = new Set();
  if (ctx.kind === 'level') {
    for (let h = 1; h <= LEVEL_HORIZON_HOURS; h++) set.add(now + h * HOUR);
    // Pharmacometrics review of 1.3.3: an hourly entry shows a value up to 59 min old, +19 % high at t1/2 4 h and +100 %
    // at 1 h; +6 % at 12 h. When the fastest compound shown has a t1/2 under 12 h, the first 8 h are every 15 minutes
    // (32 more entries; 32 + 48 + now = 81 stays under MAX_ENTRIES).
    if (fastestShownHours(ctx) < FAST_HALF_LIFE_HOURS) for (let q = 1; q <= FAST_QUARTER_HOURS * 4; q++) set.add(now + q * 15 * 60000);
  } else {
    for (let d = 0; d <= HORIZON_DAYS; d++) {
      if (d >= 1) set.add(startOfDay(now, d));
      const key = localISO(new Date(startOfDay(now, d)));
      for (const p of ctx.protocols) {
        let slots = [];
        try { slots = daySlots({ protocol: p, dayKey: key }); } catch { slots = []; }
        for (const s of slots) if (Number.isFinite(s.slotMs)) { set.add(s.slotMs); set.add(s.slotMs - 2 * HOUR); set.add(s.slotMs + 1); }
      }
    }
    if (ctx.undo && ctx.kind === 'next') set.add(ctx.undo.at + UNDO_MS);
  }
  return [...set].filter((x) => x > now && x < horizon).sort((a, b) => a - b);
}

// The shortest half-life (hours) among the compounds the Nivel widget shows (the first LEVEL_FIT of the selection).
function fastestShownHours(ctx) {
  let min = Infinity;
  for (const p of levelItems(ctx).slice(0, LEVEL_FIT).flatMap((it) => it.members)) {
    let e = null;
    try { e = curveEntryOf(p); } catch { e = null; }
    if (e && e.hours > 0) min = Math.min(min, e.fastHours > 0 ? Math.min(e.hours, e.fastHours) : e.hours);
  }
  return min;
}

function activeProtocols(list) {
  return (list || []).filter((p) => p && p.active !== 0 && p.active !== false && !p.deleted_at && p.sync_status !== 'deleted' && !p.ended_at);
}

function head(input, extra) {
  return {
    v: WIDGET_VERSION, rev: input.rev || 0, gen: input.gen || 0, builtAt: input.now, tz: input.tz || '', theme: ['light', 'dark', 'system'].includes(input.theme) ? input.theme : 'system',
    lang: input.language, premium: !!input.premium, discreet: input.showName !== true, kind: ['next', 'today', 'vial', 'level', 'shortcuts'].includes(input.widgetKind) ? input.widgetKind : 'next',
    secret: input.secret || '', owner: input.owner || '',
    neutral: { title: input.t('widget_neutral_title'), body: input.t('widget_neutral_body') }, busyText: input.t('widget_busy'),
    ...extra,
  };
}

// The neutral snapshot: no data of any account (sign-out, replaced phone, nothing to show). WG-26.
function neutralSnapshot(input) {
  return { ...head(input, {}), premium: false, entries: [], horizonMs: input.now };
}

// input: { now (ms), tz, protocols (active rows), logs (dose rows, the whole curve look-back: CURVE_LOG_LOOKBACK_DAYS of lib/widgetRuntime), vials (active vial rows), premium,
//          showName, widgetKind, theme, language, timeFormat, owner (ownerTag), secret, rev, gen, undo, undoGens, genFor(pid, day, ti) -> the version of that slot's Concluir links (optional),
//          level: { protocols, calc } (lib/widgetLevel), t (the app's translate function) }
function makeCtx(input) {
  const protocols = activeProtocols(input.protocols);
  const vials = {};
  for (const v of input.vials || []) if (v && v.protocol_id != null && v.active !== 0) vials[v.protocol_id] = v;
  const ctx = { ...head(input, {}), protocols, logs: input.logs || [], vials, level: input.level, undo: input.undo || null, undoGens: input.undoGens || {}, genFor: input.genFor };
  ctx.t = input.t; ctx.language = input.language; ctx.timeFormat = input.timeFormat;
  return ctx;
}

const KIND_ORDER = ['next', 'today', 'vial', 'level', 'shortcuts'];
// The kinds Ajustes > Widget lists for this person, in the list's order (same input as buildWidgetSnapshot; level is
// needed for 'level' to count).
function availableKinds(input) {
  const ctx = makeCtx(input);
  const tx = makeText(ctx);
  return KIND_ORDER.filter((k) => kindHasContent(ctx, tx, input.now, k));
}

function buildWidgetSnapshot(input) {
  const now = input.now;
  const ctx = makeCtx(input);
  const tx = makeText(ctx);
  // The saved choice has no content any more (e.g. the vial was finished, the compound has no estimate, no protocol): the
  // widget shows what Ajustes > Widget shows (effectiveKind): the next dose, else Atalhos. A live "Concluido" (undo)
  // keeps the next view.
  const undoLive = !!ctx.undo && now >= ctx.undo.at && now < ctx.undo.at + UNDO_MS;
  if (!(ctx.kind === 'next' && undoLive)) ctx.kind = effectiveKind(ctx.kind, (k) => kindHasContent(ctx, tx, now, k));
  const horizon = ctx.kind === 'level' && ctx.premium ? now + LEVEL_HORIZON_HOURS * HOUR : now + HORIZON_DAYS * DAY;
  const cuts = ctx.kind === 'level' && !ctx.premium ? [] : boundaries(ctx, now, horizon);
  const moments = [now, ...cuts].slice(0, MAX_ENTRIES);
  const horizonMs = cuts.length + 1 > MAX_ENTRIES ? cuts[MAX_ENTRIES - 1] : horizon;
  const entries = [];
  let prev = null;
  for (const T of moments) {
    const r = viewAt(ctx, tx, T);
    if (!r) return neutralSnapshot(input); // the level has nothing to show (no saved selection with a curve)
    const body = JSON.stringify({ view: r.view, lock: r.lock, actions: r.actions });
    if (body === prev) continue;
    prev = body;
    entries.push({ from: T, view: r.view, lock: r.lock, actions: r.actions });
  }
  return { ...head(input, {}), kind: ctx.kind, horizonMs, entries };
}

module.exports = { availableKinds, buildWidgetSnapshot, neutralSnapshot, ownerTag, UNDO_MS, HORIZON_DAYS, MAX_ENTRIES, LEVEL_FIT, LEVEL_HORIZON_HOURS, activeProtocols, undoKey, pidOf };
