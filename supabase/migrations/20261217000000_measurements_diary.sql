-- Measurements diary (founder 2026-12-16 panel 3bfeeb86 = B; docs/specs/diario-medicoes.md DM-22, DM-24; approved
-- picture docs/design/diario-medicoes.html, signed 2026-12-17).
--
-- STATUS: NOT APPLIED (needs founder pode)
--
-- Additive only: nine nullable columns on public.diary_entries, three check constraints, one index. Nothing is dropped,
-- rewritten or deleted; every existing glucose, meal and note row stays readable and unchanged (a row before this file has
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
-- Depends on public.diary_entries (20261211000000_insulin_diary.sql, APPLIED 2026-12-12).
--
-- ROLLBACK (only before any phone wrote a measurement; they are user data), in this order:
--   drop index if exists public.diary_entries_protocol_ref_idx;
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

-- 3. Index for the remedy link (a person's measurements of one protocol).
create index if not exists diary_entries_protocol_ref_idx on public.diary_entries (user_id, protocol_ref) where protocol_ref is not null;

commit;

-- PostgREST picks up the new columns on a schema reload.
notify pgrst, 'reload schema';
