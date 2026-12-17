-- Measurements diary (founder 2026-12-16 panel 3bfeeb86 = B; docs/specs/diario-medicoes.md DM-22, DM-24; approved
-- picture docs/design/diario-medicoes.html, signed 2026-12-17).
--
-- STATUS: APPLIED 2026-12-17 to production (founder 42990449 = A); 14 old tombstones blanked, 19 live rows unchanged.
--
-- Additive only: 8 nullable columns on public.diary_entries (no index), three check constraints, and one blanking trigger
-- for deleted entries (section 3). Nothing is dropped or deleted; every existing glucose, meal and note row stays readable and unchanged (a row before this file has
-- kind NULL = a glucose / insulin entry, exactly as today). Re-runnable: "if not exists" on columns and the index,
-- constraints dropped if they exist before they are created.
--
-- The measurements are NEW COLUMNS of diary_entries (not a new table), so everything that already covers the table covers
-- them: owner-only RLS (4 policies), the updated_at trigger, the A-119 device guard, the dt_pre_request list, the tombstone
-- (removed_at: the app never hard-deletes), ON DELETE CASCADE from the account and supabase/functions/delete-user
-- (__tests__/dv011DeleteUserLiveTables). Nothing here is read by the admin panel.
--
-- Columns (all nullable):
--   kind          NULL (glucose / insulin entry, as before) | 'pressure' | 'other'
--   systolic, diastolic, pulse   blood pressure in mmHg and the pulse in bpm (pulse optional), as typed
--   other_name, other_value, other_unit   "Outra medida": the name, the value (TEXT, exactly as typed, "36,8") and the unit
--   protocol_ref  the cloud id (uuid as text) of the protocol the measurement is tied to; NO foreign key on purpose:
--                 archiving or deleting that protocol never deletes the measurement (it then reads as "no remedy")
--
-- The app works before and after it (lib/syncMappers OPTIONAL_COLUMNS / CLEARABLE_COLUMNS for diary_entries): while the
-- cloud lacks a column it answers PGRST204 and the write is retried without it; a glucose / insulin entry keeps
-- syncing, a measurement stays on the phone (optional_pending) and goes up once the columns exist (__tests__/
-- measurementsSync.test.js "DM-24").
--
-- Delete forever for the diary (founder rule: a deleted entry keeps no health value in the cloud): the app deletes a diary
-- row only by tombstone (removed_at set, lib/syncCore.js), so section 3 adds diary_entries_blank_removed, the same idea as
-- protocols_blank_purged (20261211000000): whenever removed_at is not null, every typed column is set to NULL and only
-- id, user_id, logged_at, removed_at, created_at and updated_at stay, so the delete still syncs. Old tombstones are blanked
-- by one touch of the rows. The blanked row passes every check (all of them accept NULL). A phone that pulls a blanked
-- row skips NULL optional columns and hides the row by removed_at (lib/syncCore.js applyOptionalColumns).
--
-- Depends on public.diary_entries (20261211000000_insulin_diary.sql, APPLIED 2026-12-12).
--
-- ROLLBACK (only before any phone wrote a measurement; they are user data), in this order:
--   drop trigger if exists diary_entries_blank_removed on public.diary_entries;
--   drop function if exists public.diary_entries_blank_removed();
--   alter table public.diary_entries drop constraint if exists diary_entries_kind_check;
--   alter table public.diary_entries drop constraint if exists diary_entries_pressure_check;
--   alter table public.diary_entries drop constraint if exists diary_entries_other_check;
--   alter table public.diary_entries drop column if exists protocol_ref, drop column if exists other_unit,
--     drop column if exists other_value, drop column if exists other_name, drop column if exists pulse,
--     drop column if exists diastolic, drop column if exists systolic, drop column if exists kind;

begin;

-- 0. Order guard: the table must exist (20261211000000_insulin_diary.sql). Stops the whole transaction with a clear
--    message, so nothing is changed.
do $$
begin
  if to_regclass('public.diary_entries') is null then
    raise exception 'measurements_diary: apply 20261211000000_insulin_diary.sql first (public.diary_entries is missing)';
  end if;
end
$$;

-- 1. The columns.
alter table public.diary_entries add column if not exists kind text;
alter table public.diary_entries add column if not exists systolic numeric;
alter table public.diary_entries add column if not exists diastolic numeric;
alter table public.diary_entries add column if not exists pulse numeric;
alter table public.diary_entries add column if not exists other_name text;
alter table public.diary_entries add column if not exists other_value text;
alter table public.diary_entries add column if not exists other_unit text;
alter table public.diary_entries add column if not exists protocol_ref text;

-- 2. Checks. They only describe what the app writes; none reads a meaning into a number (no range, no limit above).
--    A pressure row has both numbers above zero (the pulse, when given, too); an "other" row has a name and a value.
alter table public.diary_entries drop constraint if exists diary_entries_kind_check;
alter table public.diary_entries add constraint diary_entries_kind_check
  check (kind is null or kind in ('pressure', 'other'));
alter table public.diary_entries drop constraint if exists diary_entries_pressure_check;
alter table public.diary_entries add constraint diary_entries_pressure_check
  check (kind is distinct from 'pressure' or (systolic > 0 and diastolic > 0 and (pulse is null or pulse > 0)));
alter table public.diary_entries drop constraint if exists diary_entries_other_check;
alter table public.diary_entries add constraint diary_entries_other_check
  check (kind is distinct from 'other' or (coalesce(btrim(other_name), '') <> '' and coalesce(btrim(other_value), '') <> ''));

-- 3. Delete forever: a tombstoned entry loses every typed column (glucose, insulin link text, meal, note and the
--    measurements). id, user_id, logged_at (not null), removed_at and the timestamps stay so the delete syncs.
create or replace function public.diary_entries_blank_removed()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if new.removed_at is not null then
    new.glucose_value := null; new.glucose_unit := null; new.meal := null; new.note := null;
    new.kind := null; new.systolic := null; new.diastolic := null; new.pulse := null;
    new.other_name := null; new.other_value := null; new.other_unit := null; new.protocol_ref := null;
  end if;
  return new;
end;
$$;

drop trigger if exists diary_entries_blank_removed on public.diary_entries;
create trigger diary_entries_blank_removed before insert or update on public.diary_entries
  for each row execute function public.diary_entries_blank_removed();

-- Tombstones written before this file: one touch fires the trigger.
update public.diary_entries set removed_at = removed_at where removed_at is not null;

commit;

-- PostgREST picks up the new columns on a schema reload.
notify pgrst, 'reload schema';
