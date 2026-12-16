-- Motley/Posada: late joiners get the auto-pick too. Paste into the Supabase SQL Editor
-- of project lugxthfaksdjmvxepryt. Safe to re-run.
--
-- Grant, 2026-12-16: Nicole joined an hour after the Salute to Veterans Bowl kicked off,
-- so 006 gave her nothing on it and the standings had her 1-0 while everyone else had
-- two games. Now every entry gets the favorite, at its lowest unused value, on every bowl
-- that has kicked off and that it has not picked, whenever it joined. Only the
-- "e.created_at <= g.kickoff" line of 006 is gone; the rest is identical.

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

-- Fill anyone already owed a pick right now rather than in up to five minutes.
select bowl_apply_auto_picks();
