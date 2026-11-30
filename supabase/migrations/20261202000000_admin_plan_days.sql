-- Admin panel redesign, part 2 (F2): the daily copy of each real account's plan (decision 89, "Sim"), spec
-- docs/specs/redesenho-f2.md section 2 (rows F2-2, F2-3, F2-4), design approved "101 A" (2026-11-30).
-- STATUS: APPLIED 2026-11-30 (schema_migrations 20261130162053 admin_plan_days) with the founder's go ("102 pode").
--
-- What it does (two tables, no function, no policy):
--   1. public.admin_plan_days: one row per UTC day and real account: the plan (pago, trial, cortesia, vitalicio,
--      gratis), the store it comes from and its end. No e-mail, no health data. The row goes with the account
--      (on delete cascade on auth.users).
--   2. public.admin_metric_days: one row per UTC day: MRR in cents, its currency, active paid subscriptions,
--      store free trials, courtesies and real accounts. Written last, after the day's plan rows, so a day with a
--      totals row is a complete copy.
-- Written and read only by the panel's service role (api/adm-snapshot.js writes, api/adm.js?part=plans reads).
-- Test accounts never get a row (admin_is_test, the same rule as the panel).
-- Retention: 400 days. api/adm-snapshot.js deletes older rows of both tables in the same daily run.
-- RLS on, 0 policies, nothing for public / anon / authenticated (42501), service_role only.
-- It changes NO Supabase Auth setting and nothing in the auth schema (the foreign key only points to auth.users).
-- Rollback: bottom of this file.

begin;

create table if not exists public.admin_plan_days (
  day date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  plan text not null check (plan in ('pago', 'trial', 'cortesia', 'vitalicio', 'gratis')),
  store text check (store is null or char_length(store) <= 20),
  expires_at timestamptz,
  primary key (day, user_id)
);
create index if not exists admin_plan_days_user_idx on public.admin_plan_days (user_id);

create table if not exists public.admin_metric_days (
  day date primary key,
  mrr_cents bigint check (mrr_cents is null or mrr_cents >= 0),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  active_subs integer not null default 0 check (active_subs >= 0),
  trials integer not null default 0 check (trials >= 0),
  courtesies integer not null default 0 check (courtesies >= 0),
  real_accounts integer not null default 0 check (real_accounts >= 0),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- access
alter table public.admin_plan_days enable row level security;
alter table public.admin_metric_days enable row level security;
revoke all on table public.admin_plan_days from public, anon, authenticated, service_role;
revoke all on table public.admin_metric_days from public, anon, authenticated, service_role;
-- insert + update for the upsert (a re-run of the same day merges, never duplicates); delete for the 400-day retention.
grant select, insert, update, delete on table public.admin_plan_days to service_role;
grant select, insert, update, delete on table public.admin_metric_days to service_role;

commit;

-- Checks after applying (F2-4):
--   select relrowsecurity from pg_class where oid = 'public.admin_plan_days'::regclass;        -- true
--   select count(*) from pg_policies where tablename in ('admin_plan_days', 'admin_metric_days'); -- 0
--   set role anon; select * from public.admin_plan_days;                                        -- 42501
--   set role authenticated; select * from public.admin_metric_days;                             -- 42501
--   (deleting a test user removes its admin_plan_days rows: on delete cascade)

-- Rollback (only with the founder's go):
-- begin;
-- drop table if exists public.admin_plan_days;
-- drop table if exists public.admin_metric_days;
-- commit;
