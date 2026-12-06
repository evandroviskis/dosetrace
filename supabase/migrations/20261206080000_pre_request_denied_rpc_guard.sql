-- 2026-12-06 (founder "1 a", panel 921f0c3a). Postgres 17.6.1.104, the production image, crashes the whole server
-- (signal 11, supautils) when a role calls a plpgsql function it may not execute; 17.12 only answers "permission
-- denied". Anyone holding the public anon key could take the database down by calling one of the ~60 functions in
-- public that anon/authenticated may not execute. Until production runs 17.12+, PostgREST's pre-request refuses
-- /rpc/<f> for a function the current role cannot execute, before the call, then runs the existing device guard.
-- SECURITY INVOKER on purpose: as definer, current_user would be the owner and nothing would be refused.
create or replace function public.dt_pre_request_guard()
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_path text := regexp_replace(coalesce(current_setting('request.path', true), ''), '^/+', '');
  v_fn text;
begin
  if v_path like 'rpc/%' then
    v_fn := split_part(split_part(v_path, '/', 2), '?', 1);
    if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = v_fn
                 and not has_function_privilege(current_user, p.oid, 'execute')) then
      raise exception using errcode = '42501', message = 'permission denied for function ' || v_fn;
    end if;
  end if;
  perform public.dt_pre_request();
end;
$$;

-- Every role PostgREST switches to runs the pre-request; a role that could not execute the guard itself would hit the
-- very crash it prevents. So it keeps the default execute for PUBLIC and is granted explicitly to all three.
grant execute on function public.dt_pre_request_guard() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request to 'public.dt_pre_request_guard';
notify pgrst, 'reload config';
