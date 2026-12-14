-- Motley/Posada: a bowl you have not picked by kickoff is filled with the FAVORITE, at
-- the LOWEST point value you have not used. Paste into the Supabase SQL Editor of project
-- lugxthfaksdjmvxepryt. Safe to re-run.
--
-- Grant, 2026-12-14: "if someone joined and hasnt made picks they get the favorite w least
-- amount of points they have available each time". This reverses the call of 2026-12-10
-- (no auto-picks) and matches the family pool's rule (its migration 005).
--
-- Who it fills: entries that existed when that bowl kicked off. Someone who joins after a
-- bowl has started gets nothing on it, so nobody banks points on a game that may already
-- be over. With no line posted there is no favorite, and it falls back to the home team.
--
-- Runs on pg_cron every five minutes, so a missed bowl is filled within five minutes of
-- kickoff without waiting on anything outside Supabase.

alter table bowl_picks add column if not exists auto boolean not null default false;

create or replace function bowl_apply_auto_picks()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare r record; v_conf smallint; n_card int; n int := 0;
begin
  n_card := _bowl_card_size();
  if n_card = 0 then return 0; end if;
  for r in
    select g.id as game_id, e.id as entry_id,
           coalesce(g.favorite_abbr, g.home_abbr) as pick
      from bowl_games g
      cross join bowl_entries e
      left join bowl_picks pk on pk.game_id = g.id and pk.entry_id = e.id
     where not g.playoff
       and g.kickoff <= now()
       and e.created_at <= g.kickoff
       and pk.entry_id is null
     order by g.kickoff, g.id, e.id
  loop
    select min(c) into v_conf
      from generate_series(1, n_card) c
     where c not in (select confidence from bowl_picks where entry_id = r.entry_id);
    -- CONTINUE, not EXIT: one entry with nothing left must not stop everyone else.
    continue when v_conf is null;
    insert into bowl_picks (entry_id, game_id, pick_abbr, confidence, auto, updated_at)
      values (r.entry_id, r.game_id, r.pick, v_conf, true, now())
    on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function bowl_apply_auto_picks() from public, anon, authenticated;

-- The two readers now say which picks were filled in, so the app can mark them "auto".
-- Identical to 001 apart from pk.auto where 001 had a literal false.
create or replace function bowl_get_slate(p_token text)
returns table (
  game_id bigint, bowl text, kickoff timestamptz, locked boolean,
  home_id text, home_abbr text, home_school text, home_score smallint,
  away_id text, away_abbr text, away_school text, away_score smallint,
  neutral_site boolean, tv text, venue text, spread_line numeric, over_under numeric,
  favorite_abbr text, underdog_abbr text, state text, status_detail text, winner_abbr text,
  my_pick text, my_confidence smallint, my_auto boolean
) language plpgsql stable security definer set search_path = public, extensions as $$
declare me bowl_entries;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  return query
    select g.id, g.bowl, g.kickoff, (g.kickoff <= now()),
           g.home_id, g.home_abbr, g.home_school, g.home_score,
           g.away_id, g.away_abbr, g.away_school, g.away_score,
           g.neutral_site, g.tv, g.venue, g.spread_line, g.over_under,
           g.favorite_abbr, g.underdog_abbr, g.state, g.status_detail, g.winner_abbr,
           pk.pick_abbr, pk.confidence, coalesce(pk.auto, false)
      from bowl_games g
      left join bowl_picks pk on pk.game_id = g.id and pk.entry_id = me.id
     where not g.playoff
     order by g.kickoff, g.id;
end $$;

create or replace function bowl_get_board(p_token text)
returns table (
  game_id bigint, player_id int, player_name text, player_color text,
  pick_abbr text, confidence smallint, auto boolean, correct boolean, points smallint
) language plpgsql stable security definer set search_path = public, extensions as $$
declare me bowl_entries;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  return query
    select g.id, e.id, e.name, e.color, pk.pick_abbr, pk.confidence, pk.auto,
           case when g.winner_abbr is null then null else pk.pick_abbr = g.winner_abbr end,
           case when g.winner_abbr is null then null
                when pk.pick_abbr = g.winner_abbr then pk.confidence
                else 0::smallint end
      from bowl_picks pk
      join bowl_games g   on g.id = pk.game_id and not g.playoff
      join bowl_entries e on e.id = pk.entry_id
     where g.kickoff <= now()          -- the visibility rule, enforced here and nowhere else
     order by g.kickoff, e.id;
end $$;

-- ------------------------------------------------------------------ scheduling

create extension if not exists pg_cron;

-- Scheduling by name replaces the job rather than adding a second, which keeps this file
-- safe to re-run. The family pool's job is 'autopick-at-kickoff'; this one is separate.
select cron.schedule('bowl-autopick-at-kickoff', '*/5 * * * *', $job$select bowl_apply_auto_picks()$job$);

-- Fill anything already past kickoff right now rather than in up to five minutes.
select bowl_apply_auto_picks();
