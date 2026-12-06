-- Publication day 1.3.2 (2026-12-05): deleting a throwaway account that had a premium_grant row answered 500,
-- "violates check constraint admin_actions_log_reason_check": premium_* rows must keep a reason of 1..200
-- characters, so "reason = null" broke account deletion for every account the panel ever granted Premium to.
-- premium_* rows now get a fixed neutral reason (no personal data); message_* and resend_confirmation keep null.
-- Only rows that still hold data are touched, so the function can run again safely.
create or replace function public.scrub_admin_actions_for_user(p_user_id uuid)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with s as (
    update public.admin_actions_log set before = null, after = null,
      reason = case when action like 'premium\_%' then 'account deleted' else null end,
      result = null
    where user_id = p_user_id
      and (before is not null or after is not null or result is not null
           or reason is distinct from (case when action like 'premium\_%' then 'account deleted' else null end))
    returning 1
  )
  select count(*)::integer from s;
$$;

revoke all on function public.scrub_admin_actions_for_user(uuid) from public, anon, authenticated;
grant execute on function public.scrub_admin_actions_for_user(uuid) to service_role;
