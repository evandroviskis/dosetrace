-- Insulin and glucose diary (founder 2026-12-11; docs/specs/diario-insulina.md, plan
-- docs/specs/diario-insulina-plano.md section 2; approved picture docs/design/diario-insulina.html).
--
-- STATUS: APPLIED to production 2026-12-12 (founder "pode aplicar a migração", panel ef553940; verified: 3 protocol columns, dose_logs.diary_entry_id, diary_entries RLS + 4 policies + 2 triggers, dt_pre_request lists diary_entries, purge blanks the new columns).
-- Additive only: three nullable columns and one new table; no data is changed. The app works before and
-- after it:
--   - protocols.is_insulin / insulin_kind are regular columns sent on every protocol push, NULL included
--     (lib/syncMappers CLEARABLE_COLUMNS). While the cloud lacks one it answers PGRST204 and the write is
--     retried without it; a value (an insulin) stays on the phone (optional_pending) and is re-sent once the
--     column exists; a NULL (not an insulin) is never re-sent.
--   - dose_logs.diary_entry_id is optional (sent only when set, retried without it on PGRST204).
--   - public.diary_entries is a LATE table (lib/syncCore LATE_TABLES): before it exists the app answers
--     "table not found" (PGRST205 / 42P01) with "not there yet" — the diary keeps working offline, its rows
--     wait pending, and every other table, the full import and the A-119 rebuild go on as before
--     (__tests__/insulinDiarySync.test.js "DI-31").
--
-- ORDER (read before applying): apply AFTER 20261124000100_account_profile.sql and
-- 20261124000200_protocol_copper.sql. Section 4 replaces public.dt_pre_request with the body of
-- 20261124000100_account_profile.sql (the newest list: ... lab_prefs, account_profile) plus diary_entries,
-- and section 3 replaces public.protocols_blank_purged with the body of 20261124000200_protocol_copper.sql
-- plus the two new columns. If either of those two runs AFTER this file, run this file again (it is
-- re-runnable) or diary_entries drops out of the device guard / the purge blanks.
-- Diff the live bodies first, read-only:
--   select pg_get_functiondef('public.dt_pre_request'::regproc);
--   select pg_get_functiondef('public.protocols_blank_purged'::regproc);
-- 20261206080000_pre_request_denied_rpc_guard.sql only wraps dt_pre_request (dt_pre_request_guard calls it),
-- so it needs nothing here.
--
-- Health data (LGPD art. 11, GDPR art. 9): owner-only RLS, the device guard, ON DELETE CASCADE from the
-- account, and supabase/functions/delete-user names diary_entries (__tests__/dv011DeleteUserLiveTables).
-- Nothing here is read by the admin panel (supabase_admin_rpcs.sql / web/adm.html read dose_logs counts only).
--
-- Re-runnable: one transaction; "if not exists" on columns, table and indexes; constraints, policies and
-- triggers dropped if they exist before they are created; functions replaced.
-- Depends on public.set_updated_at() (exists in production; reality_check_open and lab_prefs use it).
--
-- ROLLBACK (only before any phone wrote here; the rows are user data), in this order:
--   run section 4 of 20261124000100_account_profile.sql again (dt_pre_request without diary_entries);
--   run section 3 of 20261124000200_protocol_copper.sql again (protocols_blank_purged without the columns);
--   drop table if exists public.diary_entries;
--   alter table public.dose_logs drop column if exists diary_entry_id;
--   alter table public.protocols drop constraint if exists protocols_insulin_kind_check;
--   alter table public.protocols drop constraint if exists protocols_is_insulin_check;
--   alter table public.protocols drop constraint if exists protocols_insulin_no_reminder_check;
--   alter table public.protocols drop column if exists insulin_no_reminder;
--   alter table public.protocols drop column if exists insulin_kind;
--   alter table public.protocols drop column if exists is_insulin;

begin;

-- 0. Order guard: sections 3 and 4 copy bodies that exist only after 20261124000100_account_profile.sql
--    (public.account_profile) and 20261124000200_protocol_copper.sql (protocols.copper_form, ghk_cu_mg).
--    Applied before them, this file would break the purge trigger (new.copper_form) and the device guard.
--    Stops the whole transaction with a clear message, so nothing is changed.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'protocols' and column_name = 'copper_form') then
    raise exception 'insulin_diary: apply 20261124000200_protocol_copper.sql first (protocols.copper_form is missing)';
  end if;
  if to_regclass('public.account_profile') is null then
    raise exception 'insulin_diary: apply 20261124000100_account_profile.sql first (public.account_profile is missing)';
  end if;
end
$$;

-- 1. protocols.is_insulin (1 = an insulin of the diary; NULL = not an insulin) and protocols.insulin_kind
--    (basal · rapid · premix · other; NULL when not an insulin). Covered by the existing protocols policies
--    ((select auth.uid()) = user_id, 20261103120000). A smallint, not a boolean: the phone stores 1 / NULL.
alter table public.protocols add column if not exists is_insulin smallint;
alter table public.protocols drop constraint if exists protocols_is_insulin_check;
alter table public.protocols add constraint protocols_is_insulin_check check (is_insulin is null or is_insulin = 1);
alter table public.protocols add column if not exists insulin_kind text;
-- insulin_no_reminder: 1 = a habitual time WITHOUT a reminder at it (picture 3b, "Lembrete neste horário" off);
-- NULL = the time reminds as every protocol's time does.
alter table public.protocols add column if not exists insulin_no_reminder smallint;
alter table public.protocols drop constraint if exists protocols_insulin_no_reminder_check;
alter table public.protocols add constraint protocols_insulin_no_reminder_check check (insulin_no_reminder is null or insulin_no_reminder = 1);
alter table public.protocols drop constraint if exists protocols_insulin_kind_check;
alter table public.protocols add constraint protocols_insulin_kind_check
  check (insulin_kind is null or insulin_kind in ('basal', 'rapid', 'premix', 'other'));

-- 2. dose_logs.diary_entry_id — the id of the diary entry a dose was saved with (the entry's client id,
--    which is also its cloud id). Text, nullable, no foreign key: a dose may arrive before its entry (two
--    tables sync in order, and the entry table is late), and a dose whose entry is removed stays a dose.
--    Insulin rows always carry their own dose_amount and dose_unit 'U' (lib/insulinDiaryStore), so the
--    dt_stamp_dose trigger (20261027020000) never stamps them with the protocol's dose.
alter table public.dose_logs add column if not exists diary_entry_id text;

-- 3. Delete forever (AD-67 / DV-221): the blanking trigger also blanks the two protocol columns (the body
--    of 20261124000200_protocol_copper.sql plus is_insulin and insulin_kind); old tombstones are blanked again.
create or replace function public.protocols_blank_purged()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if new.purged_at is not null then
    new.name := ''; new.unit := null; new.amount := null; new.water := null; new.dose := null;
    new.dose_unit := null; new.syringe_size := null; new.concentration := null; new.frequency := null;
    new.reminder_time := null; new.goal := null; new.notes := null; new.note := null;
    new.start_date := null; new.schedule_total := null; new.diluent := null; new.compound_id := null;
    new.vial_valid_days := null; new.serving_strength := null; new.serving_strength_unit := null;
    new.serving_units := null; new.container_units := null; new.units_taken := null;
    new.composition := null; new.history_from := null; new.ended_at := null; new.active := false;
    new.ends_on := null; new.still_going_at := null;
    new.interval_days := 1; new.doses_per_day := 1; new.concentration_unit := 'mg'; new.divisible := null; new.dose_history := null;
    new.schedule_history := null;
    new.unrecorded_unknown := null;
    new.repeat_dose_context := null;
    new.repeat_dose_note := null;
    new.copper_form := null;
    new.ghk_cu_mg := null;
    new.is_insulin := null;
    new.insulin_kind := null;
    new.insulin_no_reminder := null;
    new.deleted_at := coalesce(new.deleted_at, new.purged_at);
  end if;
  return new;
end;
$$;

-- Tombstones written before this migration.
update public.protocols set name = name where purged_at is not null;

-- 4. public.diary_entries: one row per "Concluir dose" save that has glucose, meal or note, and one per
--    "+ Glicemia" reading. glucose_unit is stamped on each row (never converted). Removing one is a
--    TOMBSTONE (removed_at set, the row stays and syncs), like lab_prefs; the app never deletes a row.
--    Account deletion removes them by ON DELETE CASCADE and supabase/functions/delete-user.
--    RLS: the four owner-only policies, (select auth.uid()) like 20261103120000.
create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_at timestamptz not null,
  glucose_value numeric,
  glucose_unit text,
  meal text,
  note text,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint diary_entries_glucose_value_check check (glucose_value is null or glucose_value > 0),
  constraint diary_entries_glucose_unit_check check (glucose_unit is null or glucose_unit in ('mg/dL', 'mmol/L')),
  constraint diary_entries_unit_with_value_check check ((glucose_value is null) = (glucose_unit is null))
);
create index if not exists diary_entries_user_idx on public.diary_entries (user_id);
create index if not exists diary_entries_user_updated_idx on public.diary_entries (user_id, updated_at, id);
create index if not exists dose_logs_diary_entry_idx on public.dose_logs (diary_entry_id) where diary_entry_id is not null;

alter table public.diary_entries enable row level security;

drop policy if exists "diary_entries select own" on public.diary_entries;
drop policy if exists "diary_entries insert own" on public.diary_entries;
drop policy if exists "diary_entries update own" on public.diary_entries;
drop policy if exists "diary_entries delete own" on public.diary_entries;
create policy "diary_entries select own" on public.diary_entries for select using ((select auth.uid()) = user_id);
create policy "diary_entries insert own" on public.diary_entries for insert with check ((select auth.uid()) = user_id);
create policy "diary_entries update own" on public.diary_entries for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "diary_entries delete own" on public.diary_entries for delete using ((select auth.uid()) = user_id);

drop trigger if exists diary_entries_set_updated_at on public.diary_entries;
create trigger diary_entries_set_updated_at before update on public.diary_entries
  for each row execute function public.set_updated_at();

-- 5. A-119 device guard (20261021010000_one_active_device.sql), only when it is installed: the
--    statement-level write guard, and the pre-request check of reads and writes (the body of
--    20261124000100_account_profile.sql with diary_entries added).
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'dt_device_guard') then
    execute 'drop trigger if exists dt_device_guard on public.diary_entries';
    execute 'create trigger dt_device_guard before insert or update or delete on public.diary_entries for each statement execute function public.dt_device_guard()';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'dt_pre_request')
     and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'dt_require_active_device') then
    execute $fn$
create or replace function public.dt_pre_request()
returns void language plpgsql security definer set search_path = public, pg_temp as $body$
declare
  v_path text := regexp_replace(coalesce(current_setting('request.path', true), ''), '^/+', '');
  v_method text := upper(coalesce(nullif(current_setting('request.method', true), ''), 'GET'));
  v_table text := split_part(split_part(v_path, '?', 1), '/', 1);
begin
  if v_table = any (array['protocols', 'vials', 'dose_logs', 'biomarkers', 'vaccines', 'food_logs', 'reality_checks', 'calc_snapshots', 'calc_targets', 'reality_check_open', 'calc_inputs', 'lab_prefs', 'account_profile', 'diary_entries']) then
    perform public.dt_require_active_device(v_method not in ('GET', 'HEAD'));
  elsif v_table = 'push_tokens' and v_method in ('POST', 'PATCH', 'PUT') then
    perform public.dt_require_active_device(true);
  end if;
end;
$body$;
$fn$;
    execute 'revoke all on function public.dt_pre_request() from public';
    execute 'grant execute on function public.dt_pre_request() to anon, authenticated, service_role';
  end if;
end;
$$;

commit;

-- PostgREST picks up the new columns, the new table and the replaced pre-request body on a schema reload.
notify pgrst, 'reload schema';
