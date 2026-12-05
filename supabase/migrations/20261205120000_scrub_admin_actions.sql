-- Delta council 1.3.2 (regulatory, 2026-12-05): the free-text reason and the result are cleared too.
-- Founder panel 229 (ed079067) A, 2026-12-05: when an account is deleted, the admin panel's action log keeps
-- the action (actor, time, action, status) but loses the before/after copies of the person's data.
-- service_role only reads admin_actions_log, so delete-user calls this security-definer function.
create or replace function public.scrub_admin_actions_for_user(p_user_id uuid)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with s as (
    update public.admin_actions_log set before = null, after = null, reason = null, result = null
    where user_id = p_user_id and (before is not null or after is not null or reason is not null or result is not null)
    returning 1
  )
  select count(*)::integer from s;
$$;

revoke all on function public.scrub_admin_actions_for_user(uuid) from public, anon, authenticated;
grant execute on function public.scrub_admin_actions_for_user(uuid) to service_role;
