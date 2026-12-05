-- Server reminders hardening (delta council 1.3.2, backend engineer, 2026-12-05;
-- docs/review/council-1.3.2/delta-2026-12-05-backend-engineer.md). Applied with the founder's go, before the
-- switch leaves dry run. Test: __tests__/serverRemindersHardening.test.js.

-- SR-16: a sign-out that could not remove this phone's token (offline, forced) leaves it on the phone; the next
-- start forgets it here. Signed out (auth.uid() null) every row of that token goes; signed in, every row of it
-- except the caller's own (a second account on the same phone gets only its own reminders). The plan row goes
-- with the token (reminder_device_plans references push_tokens on delete cascade). Knowing a token only lets
-- someone stop pushes to that phone until it registers again; it reveals nothing.
create or replace function public.forget_push_token(p_token text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare n integer;
begin
  if p_token is null or length(p_token) < 10 or length(p_token) > 200 then return 0; end if;
  delete from public.push_tokens where expo_token = p_token and (auth.uid() is null or user_id <> auth.uid());
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.forget_push_token(text) from public;
grant execute on function public.forget_push_token(text) to anon, authenticated;

-- SR-24 (delta council QA): test accounts get real pushes while the switch stays in dry run for everyone else.
alter table public.app_flags add column if not exists test_users uuid[] not null default '{}';

-- SR-17: "covering" only while the sender really runs (a run in the last 5 minutes), not from the switch alone:
-- if the function stops (a redeploy that turned verify_jwt on refuses the cron call), phones see they are not
-- covered at their next report and keep the AD-87 A fallback by themselves.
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
  running boolean;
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
  select enabled, dry_run, test_users into f from public.app_flags where name = 'send_reminders';
  select exists (select 1 from public.send_reminder_runs where ran_at > now() - interval '5 minutes') into running;
  return jsonb_build_object('accepted', true, 'covering', coalesce(f.enabled, false) and running and (not coalesce(f.dry_run, true) or uid = any(coalesce(f.test_users, '{}'::uuid[]))));
end;
$$;
revoke all on function public.report_reminder_plan(jsonb) from public, anon;
grant execute on function public.report_reminder_plan(jsonb) to authenticated;

-- SR-20: the report is written only through report_reminder_plan (it checks the token is the caller's iPhone);
-- no direct insert or update path. Read and delete of one's own row stay.
drop policy if exists "own plan insert" on public.reminder_device_plans;
drop policy if exists "own plan update" on public.reminder_device_plans;
