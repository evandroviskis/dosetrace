-- Server-sent iPhone reminders (AD-87 B, docs/specs/server-reminders.md; founder 2026-12-05 panel
-- 9a754574 "B: construir agora"). Applied ONLY on the founder's "pode aplicar"; the function
-- supabase/functions/send-reminders is deployed with verify_jwt off (protected by the claim below).
-- The switch starts OFF and in dry run: nothing is sent until app_flags says so.

-- ── Kill switch (SR-19) ─────────────────────────────────────────────────────────────────────────
create table if not exists public.app_flags (
  name text primary key,
  enabled boolean not null default false,
  dry_run boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.app_flags enable row level security; -- no policy: service role only (SR-20)
insert into public.app_flags (name, enabled, dry_run) values ('send_reminders', false, true)
  on conflict (name) do nothing;

-- ── The iPhone's plan report (SR-2) ─────────────────────────────────────────────────────────────
-- One row per token. Moments only: no names, doses or health values (SR-18). Goes with the token
-- (sign-out, dead token, A-119 takeover) and with the account.
create table if not exists public.reminder_device_plans (
  expo_token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text,
  reported_at timestamptz not null default now(),
  accepted_at timestamptz not null default now(),
  timezone text not null,
  language text,
  app_version text,
  permission text not null,
  dose_until jsonb not null default '{}'::jsonb, -- { cloud protocol id: { u: ms planned until (exclusive), l: the phone's local id } }
  summary_until timestamptz,
  food_until timestamptz,
  meal_until timestamptz,
  min_until timestamptz,                          -- the earliest of them: the sender reads only rows past it
  constraint reminder_device_plans_token_fk foreign key (user_id, expo_token)
    references public.push_tokens (user_id, expo_token) on delete cascade,
  constraint reminder_device_plans_language_check check (language is null or language in ('en','es','pt','fr','de','it')),
  constraint reminder_device_plans_permission_check check (permission in ('granted','denied','undetermined')),
  constraint reminder_device_plans_size_check check (pg_column_size(dose_until) < 32768)
);
create index if not exists reminder_device_plans_min_until on public.reminder_device_plans (min_until);
create index if not exists reminder_device_plans_user on public.reminder_device_plans (user_id);
alter table public.reminder_device_plans enable row level security;
drop policy if exists "own plan read" on public.reminder_device_plans;
create policy "own plan read" on public.reminder_device_plans for select to authenticated using (auth.uid() = user_id);
drop policy if exists "own plan insert" on public.reminder_device_plans;
create policy "own plan insert" on public.reminder_device_plans for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "own plan update" on public.reminder_device_plans;
create policy "own plan update" on public.reminder_device_plans for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own plan delete" on public.reminder_device_plans;
create policy "own plan delete" on public.reminder_device_plans for delete to authenticated using (auth.uid() = user_id);

-- The phone's report: accepted only for the caller's own iPhone token; answers whether the server
-- covers this iPhone now (switch on, not in dry run) — the AD-87 A fallback reads it (SR-17).
create or replace function public.report_reminder_plan(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  tok text := p->>'expo_token';
  plat text;
  dose jsonb := coalesce(p->'dose_until', '{}'::jsonb);
  ms_summary bigint := nullif(p->>'summary_until', '')::bigint;
  ms_food bigint := nullif(p->>'food_until', '')::bigint;
  ms_meal bigint := nullif(p->>'meal_until', '')::bigint;
  ms_dose bigint;
  f record;
begin
  if uid is null or tok is null then return jsonb_build_object('accepted', false, 'reason', 'no_user'); end if;
  if jsonb_typeof(dose) <> 'object' then return jsonb_build_object('accepted', false, 'reason', 'bad_report'); end if;
  select platform into plat from public.push_tokens where user_id = uid and expo_token = tok;
  if plat is null then return jsonb_build_object('accepted', false, 'reason', 'no_token'); end if;
  if plat <> 'ios' then return jsonb_build_object('accepted', false, 'reason', 'not_ios'); end if; -- SR-1 / SR-21
  select min((v->>'u')::bigint) into ms_dose from jsonb_each(dose) as e(k, v) where (v->>'u') ~ '^[0-9]{10,15}$';
  insert into public.reminder_device_plans as r (expo_token, user_id, device_id, reported_at, accepted_at, timezone, language, app_version, permission, dose_until, summary_until, food_until, meal_until, min_until)
  values (tok, uid, left(p->>'device_id', 80), now(), now(), left(coalesce(p->>'timezone', 'UTC'), 64), p->>'language', left(p->>'app_version', 20),
          coalesce(p->>'permission', 'undetermined'), dose,
          to_timestamp(ms_summary / 1000.0), to_timestamp(ms_food / 1000.0), to_timestamp(ms_meal / 1000.0),
          to_timestamp(least(ms_dose, ms_summary, ms_food, ms_meal) / 1000.0))
  on conflict (expo_token) do update set
    user_id = excluded.user_id, device_id = excluded.device_id, reported_at = excluded.reported_at, accepted_at = excluded.accepted_at,
    timezone = excluded.timezone, language = excluded.language, app_version = excluded.app_version, permission = excluded.permission,
    dose_until = excluded.dose_until, summary_until = excluded.summary_until, food_until = excluded.food_until,
    meal_until = excluded.meal_until, min_until = excluded.min_until;
  select enabled, dry_run into f from public.app_flags where name = 'send_reminders';
  return jsonb_build_object('accepted', true, 'covering', coalesce(f.enabled, false) and not coalesce(f.dry_run, true));
end;
$$;
revoke all on function public.report_reminder_plan(jsonb) from public, anon;
grant execute on function public.report_reminder_plan(jsonb) to authenticated;

-- ── Send records (SR-13 / SR-18): one per item, no text, pruned after 4 days ────────────────────
create table if not exists public.notification_sends (
  dedupe_key text primary key, -- token hash : kind : protocol id : local day : slot : repeat
  user_id uuid references auth.users(id) on delete cascade,
  expo_token text,
  kind text not null,
  slot_at timestamptz,
  sent_at timestamptz not null default now(),
  ticket_id text,
  receipt_checked boolean not null default false,
  skipped boolean not null default false
);
alter table public.notification_sends add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.notification_sends add column if not exists expo_token text;
alter table public.notification_sends add column if not exists kind text;
alter table public.notification_sends add column if not exists slot_at timestamptz;
alter table public.notification_sends add column if not exists ticket_id text;
alter table public.notification_sends add column if not exists receipt_checked boolean not null default false;
alter table public.notification_sends add column if not exists skipped boolean not null default false;
create index if not exists idx_notification_sends_sent_at on public.notification_sends (sent_at);
create index if not exists idx_notification_sends_user on public.notification_sends (user_id, sent_at);
create index if not exists idx_notification_sends_receipt on public.notification_sends (receipt_checked, sent_at) where ticket_id is not null;
alter table public.notification_sends enable row level security; -- no policy: service role only (SR-20)

-- ── One run at a time, at most one per 50 seconds (SR-13 / SR-20; same pattern as wake-refresh) ──
create table if not exists public.send_reminder_runs (
  id bigserial primary key,
  ran_at timestamptz not null default now()
);
alter table public.send_reminder_runs enable row level security; -- no policy: service role only

create or replace function public.claim_send_reminders()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext('dosetrace-send-reminders'));
  if exists (select 1 from public.send_reminder_runs where ran_at > now() - interval '50 seconds') then
    return false;
  end if;
  insert into public.send_reminder_runs default values;
  delete from public.send_reminder_runs where ran_at < now() - interval '1 day';
  return true;
end;
$$;
revoke all on function public.claim_send_reminders() from public, anon, authenticated;
grant execute on function public.claim_send_reminders() to service_role;

-- ── The reminder switches of many accounts in one read (SR-9) ───────────────────────────────────
-- user_metadata wins while the app still writes it first (docs/specs/profile-synced.md, founder B1);
-- account_profile only fills a key it lacks.
create or replace function public.reminder_prefs(p_users uuid[])
returns table (user_id uuid, silent_mode boolean, dose_reminders boolean, food_reminders boolean,
               persistent_reminders boolean, notif_show_names boolean, food_meals jsonb)
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select u.id,
         coalesce((u.raw_user_meta_data->>'silent_mode')::boolean, (ap.payload->>'silent_mode')::boolean, false),
         coalesce((u.raw_user_meta_data->>'dose_reminders')::boolean, (ap.payload->>'dose_reminders')::boolean, true),
         coalesce((u.raw_user_meta_data->>'food_reminders')::boolean, (ap.payload->>'food_reminders')::boolean, true),
         coalesce((u.raw_user_meta_data->>'persistent_reminders')::boolean, (ap.payload->>'persistent_reminders')::boolean, false),
         coalesce((u.raw_user_meta_data->>'notif_show_names')::boolean, (ap.payload->>'notif_show_names')::boolean, true),
         coalesce(u.raw_user_meta_data->'food_meals', ap.payload->'food_meals')
  from auth.users u
  left join public.account_profile ap on ap.user_id = u.id
  where u.id = any(p_users);
$$;
revoke all on function public.reminder_prefs(uuid[]) from public, anon, authenticated;
grant execute on function public.reminder_prefs(uuid[]) to service_role;

-- ── Every minute (SR-13) ────────────────────────────────────────────────────────────────────────
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule(
  'dosetrace-send-reminders',
  '* * * * *',
  $$ select net.http_post(
       url := 'https://mqfvnqfusqyhqhowfweh.supabase.co/functions/v1/send-reminders',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb
     ); $$
);
