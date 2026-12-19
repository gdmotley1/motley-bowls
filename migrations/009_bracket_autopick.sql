-- Motley/Posada: a Playoff game you have not picked by kickoff is filled with the FAVORITE,
-- the same rule as the bowls (006, 007). Paste into the Supabase SQL Editor of project
-- lugxthfaksdjmvxepryt. Safe to re-run.
--
-- Grant, 2026-12-18: "make it so everyone else gets the favorite for the college football
-- picks, same as the bowl picks if they didn't make a pick ... still make it to where they
-- can pick the others that haven't kicked off." Only a game that has kicked off is filled;
-- every game still to play stays open.
--
-- Who it fills: every entry with no pick on that game, whenever it joined (as 007). Only
-- once both teams are known, so a game is never filled before its round has opened. The
-- favorite comes from that game's row in bowl_games; with no line it falls back to the
-- home team, as the bowls do.
--
-- Runs on pg_cron every five minutes, beside the bowls' job.

alter table bowl_bracket_picks add column if not exists auto boolean not null default false;

create or replace function bowl_apply_bracket_auto_picks()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  with due as (
    select st.o_slot as slot,
           (select coalesce(g.favorite_abbr, g.home_abbr)
              from bowl_games g
             where g.playoff and g.round = st.o_round
               and g.home_abbr in (st.o_a, st.o_b) and g.away_abbr in (st.o_a, st.o_b)
             order by g.kickoff limit 1) as pick,
           st.o_a, st.o_b
      from _bowl_bracket_state() st
     where st.o_a is not null and st.o_b is not null
       and st.o_locks_at is not null and st.o_locks_at <= now()
  ), ins as (
    insert into bowl_bracket_picks (entry_id, slot, pick_abbr, auto)
    select e.id, d.slot, d.pick, true
      from due d
      cross join bowl_entries e
     where d.pick in (d.o_a, d.o_b)
       and not exists (select 1 from bowl_bracket_picks p where p.entry_id = e.id and p.slot = d.slot)
    on conflict (entry_id, slot) do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;

revoke all on function bowl_apply_bracket_auto_picks() from public, anon, authenticated;

-- Indiana at BYU (R1A) kicked off before this existed. Its five missing picks were filled
-- with Indiana, the favorite, by hand on 2026-12-18 (entries 10, 13, 14, 15, 17); mark
-- them as the auto-picks they are.
update bowl_bracket_picks set auto = true
 where slot = 'R1A' and pick_abbr = 'IU' and entry_id in (10, 13, 14, 15, 17);

create extension if not exists pg_cron;

-- Scheduling by name replaces the job rather than adding a second, so this stays re-runnable.
select cron.schedule('bowl-bracket-autopick-at-kickoff', '*/5 * * * *',
                     $job$select bowl_apply_bracket_auto_picks()$job$);

-- Fill anything already past kickoff right now rather than in up to five minutes.
select bowl_apply_bracket_auto_picks();
