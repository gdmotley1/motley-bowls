-- Motley Bowl Pick'em: the Playoff bracket.
--
-- Option 1 of four Grant was shown on 2026-12-11 ("okay well do 1"): round by round, a tab
-- per round, tap the winner and your winner moves on. The whole bracket is filled in before
-- the first round kicks off and locks there, all eleven games at once (Grant, 2026-12-10).
-- Scoring is 1 / 2 / 4 / 8 points for the first round, quarterfinals, semifinals and title.
--
-- Same rules as the bowl card: the tables deny the anon key everything, every read and
-- write goes through a SECURITY DEFINER function with a session token, and nobody sees
-- anyone else's bracket until the lock has passed. Nothing here touches a family table.

create table if not exists bowl_bracket_slots (
  slot    text primary key,          -- R1A..R1D, QFA..QFD, SFA, SFB, F
  round   text not null check (round in ('R1', 'QF', 'SF', 'F')),
  ord     int  not null,             -- feeders always have a lower ord
  team_a  text,                      -- a team already in the slot (R1 both sides, a QF bye)
  team_b  text,
  feed_a  text references bowl_bracket_slots(slot),  -- else the winner of this slot
  feed_b  text references bowl_bracket_slots(slot),
  points  int  not null,
  label   text not null,
  kickoff timestamptz,
  check ((team_a is null) <> (feed_a is null)),
  check ((team_b is null) <> (feed_b is null))
);

create table if not exists bowl_bracket_picks (
  entry_id  int  not null references bowl_entries(id) on delete cascade,
  slot      text not null references bowl_bracket_slots(slot),
  pick_abbr text not null,
  primary key (entry_id, slot)
);

alter table bowl_bracket_slots enable row level security;
alter table bowl_bracket_picks enable row level security;
revoke all on bowl_bracket_slots, bowl_bracket_picks from anon, authenticated;

-- The 2026 bracket as ESPN seeded it: 1 Georgia, 2 Utah, 3 Notre Dame and 4 Wake Forest
-- wait in the quarterfinals. Inserted in ord order so every feeder exists first.
insert into bowl_bracket_slots (slot, round, ord, team_a, team_b, feed_a, feed_b, points, label, kickoff) values
  ('R1A', 'R1', 1, 'IU',   'BYU',  null,  null,  1, 'At BYU',               '2026-12-19 01:00+00'),
  ('R1B', 'R1', 2, 'BOIS', 'TEX',  null,  null,  1, 'At Texas',             '2026-12-19 20:30+00'),
  ('R1C', 'R1', 3, 'TTU',  'MIA',  null,  null,  1, 'At Miami',             '2026-12-20 00:30+00'),
  ('R1D', 'R1', 4, 'IOWA', 'TENN', null,  null,  1, 'At Tennessee',         '2026-12-19 17:00+00'),
  ('QFA', 'QF', 5, 'UGA',  null,   null,  'R1A', 2, 'Peach Bowl',           '2027-01-01 21:00+00'),
  ('QFB', 'QF', 6, 'WAKE', null,   null,  'R1B', 2, 'Rose Bowl',            '2027-01-02 01:00+00'),
  ('QFC', 'QF', 7, 'UTAH', null,   null,  'R1C', 2, 'Fiesta Bowl',          '2026-12-31 00:30+00'),
  ('QFD', 'QF', 8, 'ND',   null,   null,  'R1D', 2, 'Cotton Bowl',          '2027-01-01 17:00+00'),
  ('SFA', 'SF', 9, null,   null,   'QFA', 'QFB', 4, 'Semifinal',            null),
  ('SFB', 'SF', 10, null,  null,   'QFC', 'QFD', 4, 'Semifinal',            null),
  ('F',   'F',  11, null,  null,   'SFA', 'SFB', 8, 'National Championship','2027-01-26 00:30+00')
on conflict (slot) do update set
  round = excluded.round, ord = excluded.ord, team_a = excluded.team_a, team_b = excluded.team_b,
  feed_a = excluded.feed_a, feed_b = excluded.feed_b, points = excluded.points,
  label = excluded.label, kickoff = excluded.kickoff;

-- The lock: the first first-round kickoff, read from the synced games so a moved kickoff
-- moves the lock with it. The fallback is BYU vs Indiana, Fri 12/18 8pm ET.
create or replace function _bowl_bracket_lock()
returns timestamptz language sql stable security definer set search_path = public, extensions as $$
  select coalesce(
    (select min(kickoff) from bowl_games where playoff and round = 'R1'),
    timestamptz '2026-12-19 01:00+00')
$$;

-- Everything the Playoff tab needs in one call. Other entries' brackets are included only
-- once the lock has passed; before that the list is empty however it is asked for.
create or replace function bowl_get_bracket(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  me bowl_entries;
  lock_at timestamptz := _bowl_bracket_lock();
  is_locked boolean := now() >= lock_at;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;

  return jsonb_build_object(
    'lock_at', lock_at,
    'locked', is_locked,
    'slots', (select coalesce(jsonb_agg(to_jsonb(s) order by s.ord), '[]') from bowl_bracket_slots s),
    'mine', (select coalesce(jsonb_object_agg(p.slot, p.pick_abbr), '{}')
               from bowl_bracket_picks p where p.entry_id = me.id),
    'entries', case when not is_locked then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', e.id, 'name', e.name, 'color', e.color, 'team_id', e.team_id,
               'picks', (select jsonb_object_agg(p.slot, p.pick_abbr)
                           from bowl_bracket_picks p where p.entry_id = e.id))
             order by e.id), '[]')
      from bowl_entries e
      where exists (select 1 from bowl_bracket_picks p where p.entry_id = e.id)) end,
    'results', (select coalesce(jsonb_agg(jsonb_build_object(
                  'round', g.round, 'winner', g.winner_abbr,
                  'loser', case when g.winner_abbr = g.home_abbr then g.away_abbr else g.home_abbr end)), '[]')
                from bowl_games g where g.playoff and g.winner_abbr is not null)
  );
end $$;

-- Save some or all of a bracket: p_picks is {"R1A": "BYU", "QFA": "UGA", ...}. Partial is
-- fine, so nobody loses work by closing the app halfway. Each pick must be one of the two
-- teams that slot can hold given the picks around it, and nothing changes after the lock.
create or replace function bowl_save_bracket(p_token text, p_picks jsonb)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  me bowl_entries;
  s bowl_bracket_slots;
  pick text;
  a text;
  b text;
  n int := 0;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  if now() >= _bowl_bracket_lock() then
    raise exception 'The bracket locked when the first round kicked off';
  end if;
  if jsonb_typeof(coalesce(p_picks, '{}')) <> 'object' then raise exception 'Bad bracket'; end if;
  if exists (select 1 from jsonb_object_keys(p_picks) k
             where k not in (select slot from bowl_bracket_slots)) then
    raise exception 'That game is not in the bracket';
  end if;

  for s in select * from bowl_bracket_slots order by ord loop
    pick := p_picks ->> s.slot;
    continue when pick is null;
    a := coalesce(s.team_a, p_picks ->> s.feed_a);
    b := coalesce(s.team_b, p_picks ->> s.feed_b);
    if a is null or b is null then
      raise exception 'Pick the earlier games first';
    end if;
    if pick not in (a, b) then
      raise exception 'That team cannot be in that game';
    end if;
  end loop;

  delete from bowl_bracket_picks where entry_id = me.id;
  insert into bowl_bracket_picks (entry_id, slot, pick_abbr)
    select me.id, k, v from jsonb_each_text(p_picks) as t(k, v);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function _bowl_bracket_lock()                 from public, anon, authenticated;
revoke all on function bowl_get_bracket(text)               from public;
revoke all on function bowl_save_bracket(text, jsonb)       from public;
grant execute on function bowl_get_bracket(text)            to anon, authenticated;
grant execute on function bowl_save_bracket(text, jsonb)    to anon, authenticated;
