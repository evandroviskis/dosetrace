-- Fourth session on the "Decisões" board: Website (the site-with-login session; card adm 111,
-- docs/specs/decisoes-quadro.md §7). APPLIED 2026-12-06 (schema_migrations 20261206045825) with the founder's own
-- "111 pode publicar" given to the panel session, through apply_migration (it wraps the transaction).
-- Only the list of sessions changes: the four checks and the two functions that name the sessions.
-- founder_decision_notify already follows the card's origem; Nina's inbox stays Ads only.
-- The Website signal key is created after applying (sha256 only), outside this file.

alter table public.founder_decisions drop constraint if exists founder_decisions_origem_check;
alter table public.founder_decisions add constraint founder_decisions_origem_check check (origem in ('app', 'adm', 'ads', 'website'));

alter table public.founder_decision_pings drop constraint if exists founder_decision_pings_origem_check;
alter table public.founder_decision_pings add constraint founder_decision_pings_origem_check check (origem is null or origem in ('app', 'adm', 'ads', 'website'));

alter table public.founder_decision_signal_keys drop constraint if exists founder_decision_signal_keys_label_check;
alter table public.founder_decision_signal_keys add constraint founder_decision_signal_keys_label_check check (label in ('app', 'adm', 'ads', 'website'));

alter table public.founder_decision_messages drop constraint if exists founder_decision_messages_author_check;
alter table public.founder_decision_messages add constraint founder_decision_messages_author_check check (author in ('evandro', 'app', 'adm', 'ads', 'website'));

-- The panel's only notice write (same as 20261125000000, with website). p_origem null = all sessions.
create or replace function public.founder_decision_ping(p_actor uuid, p_origem text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  n int;
  t0 timestamptz;
  p public.founder_decision_pings;
begin
  if p_actor is null then raise exception 'actor required'; end if;
  if p_origem is not null and p_origem not in ('app', 'adm', 'ads', 'website') then return jsonb_build_object('state', 'bad_origem'); end if;
  perform pg_advisory_xact_lock(hashtextextended('founder_decision_pings:' || p_actor::text, 0));
  select count(*), min(at) into n, t0 from public.founder_decision_pings where actor = p_actor and at > now() - interval '1 hour';
  if n >= 20 then
    return jsonb_build_object('state', 'limited', 'retry_after', greatest(1, ceil(extract(epoch from (t0 + interval '1 hour' - now())))::int));
  end if;
  insert into public.founder_decision_pings (actor, origem) values (p_actor, p_origem) returning * into p;
  return jsonb_build_object('state', 'sent', 'at', p.at, 'origem', p.origem);
end;
$$;
revoke all on function public.founder_decision_ping(uuid, text) from public, anon, authenticated;
grant execute on function public.founder_decision_ping(uuid, text) to service_role;

-- What the watchers on the Mac read (same as 20261125000000, with website). Numbers and times only.
create or replace function public.founder_decisions_signal(p_token text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $$
declare
  out jsonb := '{}'::jsonb;
  o text;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 200 then return null; end if;
  if not exists (select 1 from public.founder_decision_signal_keys k
                  where k.hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and k.revoked_at is null) then
    return null;
  end if;
  foreach o in array array['app', 'adm', 'ads', 'website'] loop
    out := out || jsonb_build_object(o, jsonb_build_object(
      'aguardando', (select count(*) from public.founder_decisions d
                      where d.origem = o and d.status in ('aprovado', 'recusado', 'ajustar') and d.executed_at is null),
      'ultima_resposta', (select max(d.decided_at) from public.founder_decisions d
                           where d.origem = o and d.status in ('aprovado', 'recusado', 'ajustar')),
      'ultimo_aviso', (select max(p.at) from public.founder_decision_pings p where p.origem is null or p.origem = o)));
  end loop;
  return out;
end;
$$;
revoke all on function public.founder_decisions_signal(text) from public;
grant execute on function public.founder_decisions_signal(text) to anon, authenticated, service_role;

-- Proof after applying (read only):
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conname in ('founder_decisions_origem_check',
--     'founder_decision_pings_origem_check', 'founder_decision_signal_keys_label_check', 'founder_decision_messages_author_check');
--   select public.founder_decision_ping(gen_random_uuid(), 'x');   -- {"state": "bad_origem"} (nothing written)
-- Back out: the same four checks and two functions as in 20261124020000 / 20261125000000 / 20261202000000
-- (only after moving any website rows back to app).
