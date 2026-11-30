-- Partner program ("Programa de divulgadores" / "Affiliate program"), docs/specs/divulgadores.md §3, design approved (95).
-- STATUS: APPLIED 2026-11-30 (schema_migrations 20261130080242 divulgadores) with the founder's go ("98 pode").
-- The first real e-mail is still his own tap in his mail app (path A).
--
-- What it does (columns only; no new table, no function, no policy):
--   1. public.creators: email, handle, network, invite_lang, typed in "Cadastrar divulgador" (api/adm-creators.js).
--      network = the platform of the handle (the form's "Rede"; the spec's §3 lists e-mail, @ and language, and the
--      @ needs its network to be shown as "Instagram @ana.rotina"). The e-mail is shown only in the panel, never on a
--      public page (api/creator.js answers the first name only).
--   2. public.creator_links (the invite links; the spec calls them creator_invites): sent_at, opened_at, accepted_at.
--      sent_at  = "Sim, enviei" in the panel (path A: the founder sends from his own mail app);
--      opened_at = first valid view of /divulgadores#i=<token>; accepted_at = the tap on "Quero ser divulgador
--      DoseTrace" (recorded once). Only invite rows carry them.
-- RLS and grants stay as in 20261120000000_creators.sql: RLS on, 0 policies, service_role only (select, update on
-- both tables, which covers the new columns); anon/authenticated get nothing (42501).
-- The code tolerates these columns missing (api/_creatorsData.js tolerant(), api/creator.js inviteFor()).
-- It changes NO Supabase Auth setting and nothing in the auth schema.
-- Rollback: bottom of this file.

begin;

alter table public.creators
  add column if not exists email text check (email is null or (char_length(email) <= 254 and email ~ '^[a-z0-9._+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$')),
  add column if not exists handle text check (handle is null or handle ~ '^@[A-Za-z0-9._-]{1,40}$'),
  add column if not exists network text check (network is null or network in ('instagram','youtube','tiktok','facebook','x','site','outro')),
  add column if not exists invite_lang text check (invite_lang is null or invite_lang in ('pt','en','es','fr','de','it'));

alter table public.creator_links
  add column if not exists sent_at timestamptz,
  add column if not exists opened_at timestamptz,
  add column if not exists accepted_at timestamptz;

alter table public.creator_links drop constraint if exists creator_links_invite_stamps;
alter table public.creator_links add constraint creator_links_invite_stamps
  check (kind = 'invite' or (sent_at is null and opened_at is null and accepted_at is null));

-- Same access as before: RLS on, no policies, nothing for anon/authenticated.
alter table public.creators enable row level security;
alter table public.creator_links enable row level security;
revoke all on table public.creators, public.creator_links from public, anon, authenticated;
grant select, update on public.creators to service_role;
grant select, update on public.creator_links to service_role;

commit;

-- Rollback (only with the founder's go):
-- begin;
-- alter table public.creator_links drop constraint if exists creator_links_invite_stamps;
-- alter table public.creator_links drop column if exists accepted_at, drop column if exists opened_at, drop column if exists sent_at;
-- alter table public.creators drop column if exists invite_lang, drop column if exists network, drop column if exists handle, drop column if exists email;
-- commit;
