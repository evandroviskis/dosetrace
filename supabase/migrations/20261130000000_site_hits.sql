-- Site visits and store-button taps per day and origin — docs/specs/download-page.md §3, founder approved 2026-11-30.
-- STATUS: APPLIED 2026-11-30 (schema_migrations 20261130063740 site_hits) with the founder's "92 pode, com o QR".
--
-- What it does:
--   1. public.site_hits: one counter per (UTC day, page, origin, creator, campaign, event, device). Nothing else:
--      no IP, no user agent, no cookie, no referrer, no time of day, no person. Written only by site_hit().
--      RLS on, NO policies: anon/authenticated get nothing (42501). service_role (api/adm.js) may only SELECT.
--   2. site_hit(...): the ONLY write path, executable by service_role only (api/hit.js). It adds 1 to the counter.
--      - origin outside the fixed list → 'outro';
--      - p_creator = a creator slug or code: a live creator (active, or a test creator not ended, the same rule as
--        creator_go) → origin 'criador' with its id; unknown or paused → the other origin, or 'outro' when the
--        creator was the only source;
--      - campaign outside [a-z0-9_-]{0,32} → ''; more than 200 distinct campaigns in one day → '' for the new ones;
--      - page outside the list → 'outra'; device outside the list → 'desktop'; event outside the list → nothing.
-- It changes NO Supabase Auth setting and nothing in the auth schema.
-- Rollback: bottom of this file.

begin;

create table if not exists public.site_hits (
  day date not null,
  page text not null check (page in ('/','/download','/privacy','outra')),
  origin text not null check (origin in ('tiktok','instagram','facebook','youtube','x','reddit','threads','email','site','google','bing','outro_site','direto','qr','outro','criador')),
  creator_id uuid references public.creators(id) on delete cascade,
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,32}$'),
  event text not null check (event in ('visit','click_ios','click_android')),
  device text not null check (device in ('ios','android','desktop')),
  n int not null default 0 check (n >= 0),
  check ((origin = 'criador') = (creator_id is not null))
);
-- One row per key; a missing creator counts as the zero uuid so the key stays unique.
create unique index if not exists site_hits_key on public.site_hits
  (day, page, origin, (coalesce(creator_id, '00000000-0000-0000-0000-000000000000'::uuid)), campaign, event, device);
create index if not exists site_hits_day on public.site_hits (day);

create or replace function public.site_hit(p_page text, p_event text, p_origin text, p_creator text, p_campaign text, p_device text)
 returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_page text := case when p_page in ('/','/download','/privacy') then p_page else 'outra' end;
  v_origin text := lower(coalesce(p_origin, ''));
  v_slug text := split_part(lower(coalesce(p_creator, '')), '-', 1);
  v_creator uuid;
  v_campaign text := lower(coalesce(p_campaign, ''));
  v_device text := case when p_device in ('ios','android','desktop') then p_device else 'desktop' end;
begin
  if p_event is null or p_event not in ('visit','click_ios','click_android') then return; end if;
  if v_origin <> '' and v_origin not in ('tiktok','instagram','facebook','youtube','x','reddit','threads','email','site','google','bing','outro_site','direto','qr') then
    v_origin := 'outro';
  end if;
  if v_slug <> '' then
    if v_slug ~ '^[a-z0-9]{3,12}$' then
      select c.id into v_creator from public.creators c
        where c.slug = v_slug and (c.status = 'active' or (c.is_test and c.status <> 'ended'));
    end if;
    if v_creator is not null then v_origin := 'criador';
    elsif v_origin = '' then v_origin := 'outro';
    end if;
  end if;
  if v_origin = '' then v_origin := 'direto'; end if;
  if v_campaign !~ '^[a-z0-9_-]{0,32}$' then v_campaign := ''; end if;
  if v_campaign <> ''
     and not exists (select 1 from public.site_hits h where h.day = v_day and h.campaign = v_campaign)
     and (select count(distinct h.campaign) from public.site_hits h where h.day = v_day and h.campaign <> '') >= 200 then
    v_campaign := '';
  end if;
  insert into public.site_hits (day, page, origin, creator_id, campaign, event, device, n)
    values (v_day, v_page, v_origin, v_creator, v_campaign, p_event, v_device, 1)
    on conflict (day, page, origin, (coalesce(creator_id, '00000000-0000-0000-0000-000000000000'::uuid)), campaign, event, device)
    do update set n = public.site_hits.n + 1;
end; $$;

-- ---------------------------------------------------------------- grants
alter table public.site_hits enable row level security;
revoke all on table public.site_hits from public, anon, authenticated, service_role;
grant select on public.site_hits to service_role;
revoke all on function public.site_hit(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.site_hit(text, text, text, text, text, text) to service_role;

commit;

-- Rollback (only with the founder's go):
-- begin;
-- drop function if exists public.site_hit(text, text, text, text, text, text);
-- drop table if exists public.site_hits;
-- commit;
