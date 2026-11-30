-- Admin panel redesign, part 2 (F2-9): the funnel step opens Contas filtered on exactly the people stuck there.
-- admin_accounts rows (anonymous today: created day, test flag, platform signals, the funnel flags) gain the account
-- id, so api/adm.js can tell which Contas row (admin_accounts_list, already carries ids for the admin) stopped at
-- which step. The ids stay on the server: api/adm.js deletes the admin_accounts rows before answering and sends
-- only the counts and, on each Contas row, the steps it is stuck at. No new field, no other change.
-- Design approved "101 A" (2026-11-30, docs/specs/desenhos/redesenho-f2.html).
-- STATUS: APPLIED 2026-11-30 (schema_migrations 20261130162120 admin_accounts_id) with the founder's go ("102 pode").
-- the two steps the Contas rows already answer (confirmed, onboarding) and "not measured" for protocol and dose.
-- Same grants as before: service_role only. Nothing in the auth schema changes.
-- Rollback: re-run the previous body (supabase_admin_rpcs.sql in git history, without the 'id' key).

begin;

create or replace function public.admin_accounts()
 returns jsonb
 language sql
 security definer
 set search_path to 'public', 'auth'
as $$
  select jsonb_build_object(
    'accounts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'c', to_char(u.created_at at time zone 'UTC', 'YYYY-MM-DD'),
        't', public.admin_is_test(u.email),
        'apple', coalesce(u.raw_app_meta_data->>'provider', '') = 'apple',
        'ev', coalesce((select jsonb_agg(distinct lower(a.properties->>'platform'))
                          from public.analytics_events a
                         where a.user_id = u.id and a.properties ? 'platform'), '[]'::jsonb),
        'pu', coalesce((select jsonb_agg(distinct lower(p.platform))
                          from public.push_tokens p
                         where p.user_id = u.id and p.platform is not null), '[]'::jsonb),
        'ua', coalesce((select jsonb_agg(distinct x.k) from (
                          select case when s.user_agent ~* '(okhttp|android)' then 'android'
                                      when s.user_agent ~* '(cfnetwork|darwin)' then 'ios' end as k
                            from auth.sessions s where s.user_id = u.id) x
                         where x.k is not null), '[]'::jsonb),
        'e', (u.email_confirmed_at is not null or u.last_sign_in_at is not null),
        'o', coalesce(u.raw_user_meta_data ? 'onboarded_at', false),
        'pr', exists (select 1 from public.protocols pr where pr.user_id = u.id and pr.deleted_at is null),
        'd', exists (select 1 from public.dose_logs dl where dl.user_id = u.id),
        'w', coalesce((select jsonb_agg(distinct ((date_trunc('week', e.created_at at time zone 'UTC')::date
                                                  - date_trunc('week', u.created_at at time zone 'UTC')::date) / 7))
                         from public.analytics_events e
                        where e.user_id = u.id
                          and e.created_at >= date_trunc('week', u.created_at at time zone 'UTC') at time zone 'UTC'), '[]'::jsonb)
      ))
      from auth.users u), '[]'::jsonb),
    'protocols_live', (select count(*) from public.protocols p join auth.users u on u.id = p.user_id where p.deleted_at is null and not public.admin_is_test(u.email))
  );
$$;

revoke execute on function public.admin_accounts() from public, anon, authenticated;
grant execute on function public.admin_accounts() to service_role;

commit;
