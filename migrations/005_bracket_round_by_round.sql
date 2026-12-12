-- Motley/Posada: the Playoff is picked one round at a time.
--
-- James, through Grant on 2026-12-11: "the bowl games everybody can pick at once, but for
-- the playoffs ... everyone picks each round. So only one round is available each week.
-- And then once the first round is over, then you can select the second round."
--
-- So a bracket pick is now a pick on a real game between two real teams, and it locks at
-- that game's kickoff, exactly like a bowl pick. Nobody sees anyone else's pick on a game
-- until that game has kicked off. Points stay 10 / 20 / 40 / 80 a round (migration 004).
--
-- Which round is open (every game of the round before it final) is the phone's call, from
-- ESPN, because the bowl_games table is only as fresh as the last sync. The rules that
-- matter are here: the lock, the hiding, and that a pick can only be a team that can still
-- be in that game.

-- The semifinals are the Orange and Sugar Bowls (Jan 14 and 15, 7:30pm ET). Which half
-- plays in which is not known until the quarterfinals finish, so both lock at the first
-- one unless the synced games say otherwise.
update bowl_bracket_slots set kickoff = '2027-01-15 00:30+00' where round = 'SF' and kickoff is null;

-- Picks made under the old rules for rounds that have not been played yet were guesses at
-- who would be there. They are dropped; first-round picks stand.
delete from bowl_bracket_picks where slot in (select slot from bowl_bracket_slots where round <> 'R1');

-- Every slot as things stand: the two teams in it where known, its winner where the synced
-- games have one, every team that could still be in it, and when it locks. The kickoff is
-- the synced game's when one matches, else the slot's own.
create or replace function _bowl_bracket_state()
returns table (o_slot text, o_round text, o_a text, o_b text, o_winner text, o_possible text[], o_locks_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  s bowl_bracket_slots;
  won jsonb := '{}';
  poss jsonb := '{}';
  pa text[];
  pb text[];
  a text;
  b text;
  w text;
  k timestamptz;
begin
  for s in select * from bowl_bracket_slots order by ord loop
    a := coalesce(s.team_a, won ->> s.feed_a);
    b := coalesce(s.team_b, won ->> s.feed_b);
    pa := case when a is not null then array[a]
               else array(select jsonb_array_elements_text(coalesce(poss -> s.feed_a, '[]'))) end;
    pb := case when b is not null then array[b]
               else array(select jsonb_array_elements_text(coalesce(poss -> s.feed_b, '[]'))) end;
    select g.winner_abbr into w from bowl_games g
      where g.playoff and g.round = s.round and g.winner_abbr = any(pa || pb) limit 1;
    select min(g.kickoff) into k from bowl_games g
      where g.playoff and g.round = s.round
        and (g.home_abbr = any(pa || pb) or g.away_abbr = any(pa || pb));
    k := coalesce(k, s.kickoff);
    won := won || jsonb_build_object(s.slot, w);
    poss := poss || jsonb_build_object(s.slot, to_jsonb(pa || pb));
    o_slot := s.slot; o_round := s.round; o_a := a; o_b := b; o_winner := w;
    o_possible := pa || pb; o_locks_at := k;
    return next;
  end loop;
end $$;

-- Everything the Playoff tab needs. Each slot carries locks_at and locked. Other entries'
-- picks come back only for games that have kicked off.
create or replace function bowl_get_bracket(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  me bowl_entries;
  shut text[];
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  shut := array(select o_slot from _bowl_bracket_state() where o_locks_at is not null and now() >= o_locks_at);

  return jsonb_build_object(
    'lock_at', (select min(o_locks_at) from _bowl_bracket_state()),
    'locked', cardinality(shut) > 0,
    'slots', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
                'locks_at', st.o_locks_at,
                'locked', st.o_locks_at is not null and now() >= st.o_locks_at) order by s.ord), '[]')
              from bowl_bracket_slots s join _bowl_bracket_state() st on st.o_slot = s.slot),
    'mine', (select coalesce(jsonb_object_agg(p.slot, p.pick_abbr), '{}')
               from bowl_bracket_picks p where p.entry_id = me.id),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', e.id, 'name', e.name, 'color', e.color, 'team_id', e.team_id,
               'picks', (select jsonb_object_agg(p.slot, p.pick_abbr)
                           from bowl_bracket_picks p where p.entry_id = e.id and p.slot = any(shut)))
             order by e.id), '[]')
      from bowl_entries e
      where exists (select 1 from bowl_bracket_picks p where p.entry_id = e.id and p.slot = any(shut))),
    'results', (select coalesce(jsonb_agg(jsonb_build_object(
                  'round', g.round, 'winner', g.winner_abbr,
                  'loser', case when g.winner_abbr = g.home_abbr then g.away_abbr else g.home_abbr end)), '[]')
                from bowl_games g where g.playoff and g.winner_abbr is not null)
  );
end $$;

-- Save picks: p_picks is {"QFA": "UGA"}, one game or several. Each is checked on its own and
-- upserted; nothing else you picked is touched. A game that has kicked off cannot change.
create or replace function bowl_save_bracket(p_token text, p_picks jsonb)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  me bowl_entries;
  st record;
  k text;
  v text;
  n int := 0;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  if jsonb_typeof(coalesce(p_picks, '{}')) <> 'object' then raise exception 'Bad bracket'; end if;

  for k, v in select * from jsonb_each_text(p_picks) loop
    select * into st from _bowl_bracket_state() where o_slot = k;
    if st.o_slot is null then raise exception 'That game is not in the bracket'; end if;
    if st.o_locks_at is not null and now() >= st.o_locks_at then
      raise exception 'That game has already kicked off';
    end if;
    if v is null or not (v = any(st.o_possible)) then
      raise exception 'That team cannot be in that game';
    end if;
    insert into bowl_bracket_picks (entry_id, slot, pick_abbr) values (me.id, k, v)
      on conflict (entry_id, slot) do update set pick_abbr = excluded.pick_abbr;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function _bowl_bracket_state()                from public, anon, authenticated;
revoke all on function bowl_get_bracket(text)               from public;
revoke all on function bowl_save_bracket(text, jsonb)       from public;
grant execute on function bowl_get_bracket(text)            to anon, authenticated;
grant execute on function bowl_save_bracket(text, jsonb)    to anon, authenticated;
