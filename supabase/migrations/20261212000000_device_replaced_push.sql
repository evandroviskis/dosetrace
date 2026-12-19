-- STATUS: APPLIED 2026-12-19 (founder go in chat, after the 3 functions were deployed; verify_jwt off confirmed on device-replaced-push, no-auth POST = 204; trigger enabled, queue RLS on, anon has no access). Applied without the drop-trigger line (none existed; create or replace trigger).
-- device-replaced-push is deployed (verify_jwt off, supabase/config.toml — CONFIRM at deploy that the
-- deployed function really has verify_jwt off: pg_net sends no auth header, a function that
-- verifies the JWT answers 401 and no push goes), so the first ping finds it.
--
-- One active device, OD-16 iPhone part (founder 2026-12-12, panel 4a360586 "A"): a replaced iPhone keeps
-- firing its already-scheduled local reminders until it is opened (iOS has no background run). At the
-- takeover the server sends ONE silent push (data {type:'device_replaced'}, nothing private) to the
-- replaced iPhone BEFORE its token is gone. The takeover function itself is NOT touched: a trigger on
-- the token delete queues the replaced iPhone's token and pings the edge function (pg_net, no secret —
-- same pattern as wake-refresh). Additive and re-runnable. A push problem never fails the takeover.

create table if not exists public.replaced_push_queue (
  expo_token text primary key,
  platform   text not null,
  queued_at  timestamptz not null default now()
);
-- No policy: only the service role (the edge function) and the trigger below reach it.
alter table public.replaced_push_queue enable row level security;
revoke all on table public.replaced_push_queue from public, anon, authenticated;

create or replace function public.dt_queue_replaced_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Only inside the device claim, only an iPhone token, and only the device THIS takeover replaced
  -- (user_devices.replaced_at was set to the transaction's now() a moment earlier).
  if coalesce(current_setting('dt.in_claim', true), '') <> '1' then return old; end if;
  if old.platform is distinct from 'ios' or old.device_id is null then return old; end if;
  if not exists (select 1 from public.user_devices d
                 where d.user_id = old.user_id and d.device_id = old.device_id and d.replaced_at = now()) then
    return old;
  end if;
  begin
    -- The function empties the queue when it runs; if it never does, rows older than a day go at the next takeover.
    delete from public.replaced_push_queue where queued_at < now() - interval '1 day';
    insert into public.replaced_push_queue (expo_token, platform, queued_at)
    values (old.expo_token, old.platform, now())
    on conflict (expo_token) do update set queued_at = excluded.queued_at;
    -- Sent after the takeover commits; the queue row is committed with it.
    perform net.http_post(
      url := 'https://mqfvnqfusqyhqhowfweh.supabase.co/functions/v1/device-replaced-push',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    );
  exception when others then
    null; -- the iPhone then behaves as before: the next open shows the notice
  end;
  return old;
end;
$$;
revoke all on function public.dt_queue_replaced_push() from public, anon, authenticated;

drop trigger if exists dt_queue_replaced_push on public.push_tokens;
create trigger dt_queue_replaced_push
  before delete on public.push_tokens
  for each row execute function public.dt_queue_replaced_push();
