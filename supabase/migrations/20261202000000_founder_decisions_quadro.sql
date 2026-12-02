-- Admin panel — "Decisões" as a board (Kanban) + instant notice to the owning Claude session
-- (founder 2026-12-02: "105 A, pode construir e publicar"; spec docs/specs/decisoes-quadro.md, design
-- docs/specs/desenhos/decisoes-quadro.html). On top of the founder_decisions migrations of 2026-11-24/25 (applied).
--
-- STATUS: APPLIED 2026-12-02 in production (supabase_migrations.schema_migrations 20261202221308
-- founder_decisions_quadro), as one migration, after the founder's "105 A, pode construir e publicar" in the panel
-- session. Do not apply again. Tests: __tests__/admDecisionsBoardApi.test.js (QD-8).
--
-- What it does:
--   1. founder_decisions.started_at (a session started the decided work → column "Em execução") and
--      founder_decisions.position (order inside a column, set by the founder when he drags).
--   2. public.founder_decision_messages: the conversation of each card. author 'evandro' (written only through
--      founder_decision_message_add, from the panel API) or 'app' / 'adm' / 'ads' (a Claude session, by SQL).
--      read_at = when the founder saw a session's message (the gold dot). RLS on, no policy, service_role SELECT only.
--   3. founder_decision_signal_keys.topic: the Realtime channel of that session's key, random (about 244 bits),
--      never derived from the hash. A session's listener asks for it with its own key through
--      founder_decisions_channel(p_token); nobody else can learn it.
--   4. founder_decision_notify(id, event): realtime.send to the channel of every active key of the card's session.
--      Payload: id, sort, origem, event, at. No text. Called by every write the founder makes: save, message, move
--      to Feito (Tarefa sua), order, and "Avisar as sessões".
--   5. founder_decision_save: also accepts 'depois' from a decided card that no session started yet (spec §1), and a
--      choice that matches an option written as {key, label} ("A) label"), as the app session writes them.
--   6. founder_decision_done (Tarefa sua → Feito, by the founder) and founder_decision_order (position).
--   All functions: security definer, service_role only (the panel API), except founder_decisions_channel
--   (anon, like founder_decisions_signal: wrong key → null).

begin;

-- 1
alter table public.founder_decisions add column if not exists started_at timestamptz;
alter table public.founder_decisions add column if not exists position real;

-- 2
create table if not exists public.founder_decision_messages (
  id bigserial primary key,
  decision_id uuid not null references public.founder_decisions (id) on delete cascade,
  at timestamptz not null default now(),
  author text not null check (author in ('evandro', 'app', 'adm', 'ads')),
  body text not null check (char_length(body) between 1 and 4000),
  read_at timestamptz
);
create index if not exists founder_decision_messages_decision on public.founder_decision_messages (decision_id, at);
create index if not exists founder_decision_messages_unread on public.founder_decision_messages (decision_id) where author <> 'evandro' and read_at is null;
alter table public.founder_decision_messages enable row level security;
revoke all on table public.founder_decision_messages from public, anon, authenticated, service_role;
grant select on table public.founder_decision_messages to service_role;
revoke all on sequence public.founder_decision_messages_id_seq from public, anon, authenticated, service_role;

-- 3
alter table public.founder_decision_signal_keys add column if not exists topic text;
update public.founder_decision_signal_keys
   set topic = 'fd-' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
 where topic is null;
alter table public.founder_decision_signal_keys
  alter column topic set default ('fd-' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  alter column topic set not null;
create unique index if not exists founder_decision_signal_keys_topic on public.founder_decision_signal_keys (topic);

create or replace function public.founder_decisions_channel(p_token text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $$
declare
  k public.founder_decision_signal_keys;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 200 then return null; end if;
  select * into k from public.founder_decision_signal_keys
   where hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and revoked_at is null;
  if not found then return null; end if;
  return jsonb_build_object('label', k.label, 'topic', k.topic);
end;
$$;
revoke all on function public.founder_decisions_channel(text) from public;
grant execute on function public.founder_decisions_channel(text) to anon, authenticated, service_role;

-- 4
create or replace function public.founder_decision_notify(p_id uuid, p_event text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  d public.founder_decisions;
  t text;
begin
  select * into d from public.founder_decisions where id = p_id;
  if not found then return; end if;
  for t in select topic from public.founder_decision_signal_keys where label = d.origem and revoked_at is null loop
    begin
      perform realtime.send(jsonb_build_object('id', d.id, 'sort', d.sort, 'origem', d.origem, 'event', p_event, 'at', now()),
                            'decisao', t, false);
    exception when others then null; -- a notice never blocks the founder's save
    end;
  end loop;
end;
$$;
revoke all on function public.founder_decision_notify(uuid, text) from public, anon, authenticated, service_role;

-- "Avisar as sessões" also goes out on the channels (origem null = all three).
create or replace function public.founder_decision_ping_notify()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  t text;
begin
  for t in select topic from public.founder_decision_signal_keys
            where revoked_at is null and (new.origem is null or label = new.origem) loop
    begin
      perform realtime.send(jsonb_build_object('event', 'aviso', 'origem', new.origem, 'at', new.at), 'decisao', t, false);
    exception when others then null;
    end;
  end loop;
  return new;
end;
$$;
revoke all on function public.founder_decision_ping_notify() from public, anon, authenticated, service_role;
drop trigger if exists founder_decision_pings_notify on public.founder_decision_pings;
create trigger founder_decision_pings_notify after insert on public.founder_decision_pings
  for each row execute function public.founder_decision_ping_notify();

-- 5
create or replace function public.founder_decision_option_ok(p_options jsonb, p_choice text)
 returns boolean
 language sql
 immutable
 set search_path to 'public'
as $$
  select coalesce(p_options ? p_choice, false) or exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(p_options) = 'array' then p_options else '[]'::jsonb end) e
     where jsonb_typeof(e) = 'object'
       and (e ->> 'label' = p_choice or coalesce(e ->> 'key', '') || ') ' || coalesce(e ->> 'label', '') = p_choice));
$$;
revoke all on function public.founder_decision_option_ok(jsonb, text) from public, anon, authenticated;

create or replace function public.founder_decision_save(p_id uuid, p_actor uuid, p_status text, p_choice text, p_note text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  r public.founder_decisions;
  n int;
  t0 timestamptz;
  v_choice text;
  v_note text;
begin
  if p_id is null or p_actor is null then raise exception 'id and actor required'; end if;
  if p_status is null or p_status not in ('aprovado', 'recusado', 'ajustar', 'depois', 'pendente') then
    return jsonb_build_object('state', 'bad_status');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('founder_decisions:' || p_actor::text, 0));
  select count(*), min(at) into n, t0 from public.founder_decision_events where actor = p_actor and at > now() - interval '1 hour';
  if n >= 60 then
    return jsonb_build_object('state', 'limited', 'retry_after', greatest(1, ceil(extract(epoch from (t0 + interval '1 hour' - now())))::int));
  end if;
  select * into r from public.founder_decisions where id = p_id for update;
  if not found then return jsonb_build_object('state', 'unknown'); end if;
  if r.executed_at is not null then return jsonb_build_object('state', 'executed', 'executed_at', r.executed_at); end if;
  if r.status = 'alterando' then return jsonb_build_object('state', 'reworking', 'rework_at', r.rework_at); end if;
  -- "Guardar para depois": from Aguarda, or from Decidido while no session started the work (board, 2026-12-02).
  if p_status = 'depois' and not (r.status = 'pendente' or (r.status in ('aprovado', 'recusado', 'ajustar') and r.started_at is null)) then
    return jsonb_build_object('state', 'bad_transition');
  end if;
  if p_status = 'pendente' and r.status <> 'depois' then return jsonb_build_object('state', 'bad_transition'); end if;
  v_choice := nullif(btrim(coalesce(p_choice, '')), '');
  if p_status in ('depois', 'pendente') then v_choice := null; end if;
  if v_choice is not null and not public.founder_decision_option_ok(r.options, v_choice) then return jsonb_build_object('state', 'bad_choice'); end if;
  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if p_status = 'pendente' then v_note := null; end if;
  if v_note is not null and char_length(v_note) > 4000 then return jsonb_build_object('state', 'bad_note'); end if;
  if p_status = 'depois' then
    update public.founder_decisions
       set status = 'depois', choice = null, note = v_note, decided_at = null, later_at = now()
     where id = p_id
     returning * into r;
  elsif p_status = 'pendente' then
    update public.founder_decisions
       set status = 'pendente', choice = null, note = null, decided_at = null, later_at = null
     where id = p_id
     returning * into r;
  else
    update public.founder_decisions
       set status = p_status, choice = v_choice, note = v_note, decided_at = now(), later_at = null
     where id = p_id
     returning * into r;
  end if;
  insert into public.founder_decision_events (decision_id, actor, status, choice, note)
    values (p_id, p_actor, p_status, v_choice, v_note);
  perform public.founder_decision_notify(p_id, 'resposta');
  return jsonb_build_object('state', 'saved', 'id', r.id, 'status', r.status, 'choice', r.choice, 'note', r.note, 'decided_at', r.decided_at, 'later_at', r.later_at);
end;
$$;
revoke all on function public.founder_decision_save(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.founder_decision_save(uuid, uuid, text, text, text) to service_role;

-- The founder writes on a card (from the panel API only). 100 an hour.
create or replace function public.founder_decision_message_add(p_id uuid, p_actor uuid, p_body text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  n int;
  t0 timestamptz;
  v text;
  m public.founder_decision_messages;
begin
  if p_id is null or p_actor is null then raise exception 'id and actor required'; end if;
  v := btrim(coalesce(p_body, ''));
  if char_length(v) < 1 or char_length(v) > 4000 then return jsonb_build_object('state', 'bad_body'); end if;
  perform pg_advisory_xact_lock(hashtextextended('founder_decision_messages:' || p_actor::text, 0));
  select count(*), min(at) into n, t0 from public.founder_decision_messages where author = 'evandro' and at > now() - interval '1 hour';
  if n >= 100 then
    return jsonb_build_object('state', 'limited', 'retry_after', greatest(1, ceil(extract(epoch from (t0 + interval '1 hour' - now())))::int));
  end if;
  if not exists (select 1 from public.founder_decisions where id = p_id) then return jsonb_build_object('state', 'unknown'); end if;
  insert into public.founder_decision_messages (decision_id, author, body) values (p_id, 'evandro', v) returning * into m;
  update public.founder_decisions set updated_at = now() where id = p_id;
  perform public.founder_decision_notify(p_id, 'mensagem');
  return jsonb_build_object('state', 'saved', 'id', m.id, 'at', m.at);
end;
$$;
revoke all on function public.founder_decision_message_add(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.founder_decision_message_add(uuid, uuid, text) to service_role;

-- Opening a card marks the sessions' messages as seen by the founder.
create or replace function public.founder_decision_messages_seen(p_id uuid)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $$
  update public.founder_decision_messages set read_at = now() where decision_id = p_id and author <> 'evandro' and read_at is null;
$$;
revoke all on function public.founder_decision_messages_seen(uuid) from public, anon, authenticated;
grant execute on function public.founder_decision_messages_seen(uuid) to service_role;

-- 6. "Tarefa sua" done by the founder himself (only kind 'tarefa', not yet executed).
create or replace function public.founder_decision_done(p_id uuid, p_actor uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  r public.founder_decisions;
begin
  if p_id is null or p_actor is null then raise exception 'id and actor required'; end if;
  select * into r from public.founder_decisions where id = p_id for update;
  if not found then return jsonb_build_object('state', 'unknown'); end if;
  if r.kind <> 'tarefa' then return jsonb_build_object('state', 'bad_transition'); end if;
  if r.executed_at is not null then return jsonb_build_object('state', 'executed', 'executed_at', r.executed_at); end if;
  update public.founder_decisions
     set status = case when status in ('pendente', 'depois', 'alterando') then 'aprovado' else status end,
         decided_at = coalesce(decided_at, now()), later_at = null, rework_at = null,
         executed_at = now(), executed_note = coalesce(executed_note, 'Feito pelo senhor (quadro).')
   where id = p_id returning * into r;
  insert into public.founder_decision_events (decision_id, actor, status, choice, note) values (p_id, p_actor, 'aprovado', r.choice, 'Feito pelo senhor (quadro).');
  perform public.founder_decision_notify(p_id, 'feito');
  return jsonb_build_object('state', 'saved', 'id', r.id, 'executed_at', r.executed_at);
end;
$$;
revoke all on function public.founder_decision_done(uuid, uuid) from public, anon, authenticated;
grant execute on function public.founder_decision_done(uuid, uuid) to service_role;

-- Order inside a column (the founder dragged a card up or down). No notice: nothing to execute.
create or replace function public.founder_decision_order(p_id uuid, p_actor uuid, p_position real)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
begin
  if p_id is null or p_actor is null or p_position is null or p_position <> p_position then return jsonb_build_object('state', 'bad_position'); end if;
  update public.founder_decisions set position = p_position where id = p_id;
  if not found then return jsonb_build_object('state', 'unknown'); end if;
  return jsonb_build_object('state', 'saved');
end;
$$;
revoke all on function public.founder_decision_order(uuid, uuid, real) from public, anon, authenticated;
grant execute on function public.founder_decision_order(uuid, uuid, real) to service_role;

commit;

-- Proof after applying (read only; expected values on the right):
--   select count(*) from pg_policies where tablename = 'founder_decision_messages';                     -- 0
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_name = 'founder_decision_messages' and grantee in ('anon', 'authenticated', 'service_role'); -- service_role SELECT only
--   select public.founder_decisions_channel('x');                                                       -- null
--   select public.founder_decisions_channel(repeat('x', 40));                                           -- null
--   select count(*) from public.founder_decision_signal_keys where topic is null;                       -- 0
-- Sessions write on a card by SQL (their own origem as author):
--   insert into public.founder_decision_messages (decision_id, author, body) values ('<id>', 'app', $q$texto$q$);
-- Session started the decided work:  update public.founder_decisions set started_at = now() where id = '<id>';
--
-- Rollback (one transaction):
--   begin;
--   drop trigger if exists founder_decision_pings_notify on public.founder_decision_pings;
--   drop function if exists public.founder_decision_ping_notify();
--   drop function if exists public.founder_decision_order(uuid, uuid, real);
--   drop function if exists public.founder_decision_done(uuid, uuid);
--   drop function if exists public.founder_decision_messages_seen(uuid);
--   drop function if exists public.founder_decision_message_add(uuid, uuid, text);
--   drop function if exists public.founder_decisions_channel(text);
--   drop table if exists public.founder_decision_messages;
--   -- then re-run the founder_decision_save of 20261125000000_founder_decisions_depois_avisos.sql
--   drop function if exists public.founder_decision_notify(uuid, text);
--   drop function if exists public.founder_decision_option_ok(jsonb, text);
--   drop index if exists public.founder_decision_signal_keys_topic;
--   alter table public.founder_decision_signal_keys drop column if exists topic;
--   alter table public.founder_decisions drop column if exists position;
--   alter table public.founder_decisions drop column if exists started_at;
--   commit;
