-- Motley Bowl Pick'em, initial schema.
-- Paste into the Supabase SQL Editor of the pick'em project and run once. Safe to re-run.
--
-- Lives in the SAME database as Motley Pick'em, so every object here is prefixed bowl_
-- and nothing touches players, sessions, weeks, games or picks. Additive only.
--
-- SECURITY MODEL, the same as the main app's 001_init.sql:
-- no Supabase Auth; sign-in is an entry name plus a 4-digit PIN. Every table denies the
-- anon key everything (RLS on, no policies) and every read and write goes through a
-- SECURITY DEFINER function taking a session token. The two rules that must never be
-- client-side live here and nowhere else:
--   1. a pick cannot be written once its game has kicked off
--   2. you cannot see anyone else's pick until that game has kicked off
--
-- Differences from the family pool, all decided by Grant on 2026-12-10:
--   * entries are open: anyone with the link types a name and a PIN (no fixed seats)
--   * the card is every bowl in bowl_games where playoff = false (36 in 2026-27), so
--     confidence runs 1..N with N the number of bowls, not 20
--   * NO auto-picks. Someone who joins late, or forgets a game, just scores 0 on it.
--     That also means a card can be short of N picks; values stay distinct.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table if not exists bowl_entries (
  id            serial      primary key,
  name          text        not null,
  pin_hash      text        not null,
  is_admin      boolean     not null default false,
  color         text        not null,
  team_id       text,
  created_at    timestamptz not null default now(),
  failed_tries  smallint    not null default 0,
  locked_until  timestamptz
);
-- One "Uncle Bob", however it is capitalised or spaced.
create unique index if not exists bowl_entries_name
  on bowl_entries (lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));

create table if not exists bowl_sessions (
  token_hash  text        primary key,
  entry_id    int         not null references bowl_entries(id) on delete cascade,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);

create table if not exists bowl_games (
  id            bigint      primary key,              -- ESPN event id
  season        smallint    not null,
  bowl          text        not null,                 -- "Rose Bowl", from ESPN's notes
  playoff       boolean     not null default false,   -- CFP games: the bracket, never the card
  round         text,                                 -- playoff only: R1, QF, SF, F
  home_id       text        not null,
  away_id       text        not null,
  home_abbr     text        not null,
  away_abbr     text        not null,
  home_school   text,
  away_school   text,
  kickoff       timestamptz not null,
  neutral_site  boolean     not null default true,
  tv            text,
  venue         text,
  spread_line   numeric(4,1),
  over_under    numeric(5,1),
  favorite_abbr text,
  underdog_abbr text,
  state         text        not null default 'pre',
  home_score    smallint,
  away_score    smallint,
  winner_abbr   text,
  status_detail text,
  updated_at    timestamptz not null default now()
);
create index if not exists bowl_games_kick on bowl_games(kickoff);

create table if not exists bowl_picks (
  entry_id    int         not null references bowl_entries(id) on delete cascade,
  game_id     bigint      not null references bowl_games(id)   on delete cascade,
  pick_abbr   text        not null,
  confidence  smallint    not null check (confidence >= 1),
  updated_at  timestamptz not null default now(),
  primary key (entry_id, game_id)
);
create unique index if not exists bowl_picks_one_value
  on bowl_picks(entry_id, confidence);

alter table bowl_entries  enable row level security;
alter table bowl_sessions enable row level security;
alter table bowl_games    enable row level security;
alter table bowl_picks    enable row level security;
revoke all on bowl_entries, bowl_sessions, bowl_games, bowl_picks from anon, authenticated;

-- ---------------------------------------------------------------- helpers

create or replace function _bowl_entry_for(p_token text)
returns bowl_entries language sql stable security definer set search_path = public, extensions as $$
  select e.* from bowl_sessions s join bowl_entries e on e.id = s.entry_id
  where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

create or replace function _bowl_new_session(p_entry int)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare tok text;
begin
  tok := encode(gen_random_bytes(32), 'hex');
  insert into bowl_sessions (token_hash, entry_id)
    values (encode(digest(tok, 'sha256'), 'hex'), p_entry);
  return tok;
end $$;

-- How many games are on the card: the bowls, never the Playoff.
create or replace function _bowl_card_size()
returns int language sql stable security definer set search_path = public, extensions as $$
  select count(*)::int from bowl_games where not playoff
$$;

-- ---------------------------------------------------------------- sign-in surface

-- Public: the name tiles on the sign-in screen. Never returns pin_hash. Shapes the rows
-- the way the family app's list_seats does, so the copied screens read them unchanged.
create or replace function bowl_list_entries()
returns table (id int, name text, is_admin boolean, claimed boolean, color text, team_id text)
language sql stable security definer set search_path = public, extensions as $$
  select e.id, e.name, e.is_admin, true, e.color, e.team_id
    from bowl_entries e order by lower(e.name)
$$;

create or replace function bowl_join(p_name text, p_pin text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_name text; v_id int;
  palette text[] := array['#B85C1F','#1F6F4A','#2E5C8A','#8A2E4F','#6B4FA0','#A07A1F',
                          '#1F7A80','#9E3B2E','#4A6B1F','#5C5C8A','#80601F','#2E7A5C'];
begin
  v_name := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if length(v_name) = 0 then raise exception 'Type your name'; end if;
  if length(v_name) > 24 then raise exception 'Keep your name under 24 letters'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be exactly 4 digits'; end if;
  if (select count(*) from bowl_entries) >= 200 then
    raise exception 'The pool is full';
  end if;
  if exists (select 1 from bowl_entries
              where lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = lower(v_name)) then
    raise exception 'That name is taken. Tap it to sign in, or add a last initial.';
  end if;

  insert into bowl_entries (name, pin_hash, color)
  values (v_name, crypt(p_pin, gen_salt('bf')),
          palette[1 + (select count(*) from bowl_entries) % array_length(palette, 1)])
  returning id into v_id;
  return _bowl_new_session(v_id);
end $$;

create or replace function bowl_sign_in(p_entry int, p_pin text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare rec bowl_entries;
begin
  select * into rec from bowl_entries where id = p_entry;
  if rec.id is null then raise exception 'That entry is gone'; end if;
  if rec.locked_until is not null and rec.locked_until > now() then
    raise exception 'Too many wrong PINs. Try again in a minute.';
  end if;
  if rec.pin_hash = crypt(p_pin, rec.pin_hash) then
    update bowl_entries set failed_tries = 0, locked_until = null where id = p_entry;
    return _bowl_new_session(p_entry);
  end if;
  update bowl_entries
     set failed_tries = failed_tries + 1,
         locked_until = case when failed_tries + 1 >= 5
                             then now() + interval '1 minute' else null end
   where id = p_entry;
  raise exception 'Wrong PIN';
end $$;

-- Volatile on purpose: it writes last_seen. See the family app's 004_whoami_volatile.sql.
create or replace function bowl_whoami(p_token text)
returns table (id int, name text, is_admin boolean, color text, team_id text)
language plpgsql security definer set search_path = public, extensions as $$
declare me bowl_entries;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  update bowl_sessions set last_seen = now()
    where token_hash = encode(digest(p_token, 'sha256'), 'hex');
  return query select me.id, me.name, me.is_admin, me.color, me.team_id;
end $$;

create or replace function bowl_sign_out(p_token text)
returns void language sql security definer set search_path = public, extensions as $$
  delete from bowl_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

create or replace function bowl_set_my_team(p_token text, p_team_id text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me bowl_entries;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  update bowl_entries set team_id = nullif(btrim(coalesce(p_team_id, '')), '') where id = me.id;
end $$;

-- ---------------------------------------------------------------- reads

-- The bowl card with my own picks attached. Nobody else's picks are here.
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
           pk.pick_abbr, pk.confidence, false
      from bowl_games g
      left join bowl_picks pk on pk.game_id = g.id and pk.entry_id = me.id
     where not g.playoff
     order by g.kickoff, g.id;
end $$;

-- Everyone's picks, for games that have kicked off only. Named player_* so the family
-- app's Board reads it unchanged.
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
    select g.id, e.id, e.name, e.color, pk.pick_abbr, pk.confidence, false,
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

-- ---------------------------------------------------------------- writing picks

-- p_picks is [{"game_id":123,"pick":"UGA","confidence":36}, ...]: one row for EVERY game
-- that has not kicked off, plus any locked game you already hold a pick on, unchanged.
-- Confidence values are distinct and within 1..card size. A locked game you never picked
-- is simply absent: no auto-fill here.
create or replace function bowl_save_picks(p_token text, p_picks jsonb)
returns table (saved int, locked int) language plpgsql
security definer set search_path = public, extensions as $$
declare
  me bowl_entries;
  n_card   int;
  n_sent   int;
  n_games  int;
  n_confs  int;
  v_min    int;
  v_max    int;
  n_lock   int := 0;
  n_save   int := 0;
  r record;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null then raise exception 'Not signed in'; end if;
  n_card := _bowl_card_size();
  if n_card = 0 then raise exception 'The bowl card is not set yet'; end if;

  select count(*), count(distinct i.game_id), count(distinct i.confidence),
         min(i.confidence), max(i.confidence)
    into n_sent, n_games, n_confs, v_min, v_max
    from jsonb_to_recordset(p_picks) as i(game_id bigint, pick text, confidence smallint);

  if n_sent = 0 then raise exception 'No picks were sent'; end if;
  if n_games <> n_sent then raise exception 'The same game was submitted twice'; end if;
  if n_confs <> n_sent or v_min < 1 or v_max > n_card then
    raise exception 'Each confidence value from 1 to % can be used once', n_card;
  end if;

  if exists (
      select 1 from jsonb_to_recordset(p_picks) as i(game_id bigint, pick text, confidence smallint)
        left join bowl_games g on g.id = i.game_id and not g.playoff
       where g.id is null) then
    raise exception 'A submitted game is not on the bowl card';
  end if;

  if exists (
      select 1 from jsonb_to_recordset(p_picks) as i(game_id bigint, pick text, confidence smallint)
        join bowl_games g on g.id = i.game_id
       where i.pick not in (g.home_abbr, g.away_abbr)) then
    raise exception 'A pick is not one of the two teams in that game';
  end if;

  -- Every game still open must be on the card: a full card or nothing.
  if exists (
      select 1 from bowl_games g
       where not g.playoff and g.kickoff > now()
         and g.id not in (select i.game_id
                            from jsonb_to_recordset(p_picks)
                              as i(game_id bigint, pick text, confidence smallint))) then
    raise exception 'Pick every game that has not kicked off';
  end if;

  -- A locked game may only be sent exactly as stored, and only if you have a pick on it.
  for r in
    select i.game_id, i.pick, i.confidence, pk.pick_abbr, pk.confidence as old_conf
      from jsonb_to_recordset(p_picks) as i(game_id bigint, pick text, confidence smallint)
      join bowl_games g on g.id = i.game_id
      left join bowl_picks pk on pk.game_id = i.game_id and pk.entry_id = me.id
     where g.kickoff <= now()
  loop
    n_lock := n_lock + 1;
    if r.pick_abbr is null then
      raise exception 'That game already kicked off';
    end if;
    if r.pick is distinct from r.pick_abbr or r.confidence is distinct from r.old_conf then
      raise exception 'A game that kicked off cannot be changed';
    end if;
  end loop;

  -- A value already banked on a locked game cannot be reused on an open one.
  if exists (
      select 1 from jsonb_to_recordset(p_picks) as i(game_id bigint, pick text, confidence smallint)
        join bowl_games g on g.id = i.game_id and g.kickoff > now()
        join bowl_picks pk on pk.entry_id = me.id and pk.confidence = i.confidence
        join bowl_games lg on lg.id = pk.game_id and lg.kickoff <= now()) then
    raise exception 'That point value is already used on a game that kicked off';
  end if;

  delete from bowl_picks pk using bowl_games g
   where pk.entry_id = me.id and g.id = pk.game_id and g.kickoff > now();

  insert into bowl_picks (entry_id, game_id, pick_abbr, confidence, updated_at)
  select me.id, i.game_id, i.pick, i.confidence, now()
    from jsonb_to_recordset(p_picks) as i(game_id bigint, pick text, confidence smallint)
    join bowl_games g on g.id = i.game_id
   where g.kickoff > now();
  get diagnostics n_save = row_count;

  return query select n_save, n_lock;
end $$;

-- ---------------------------------------------------------------- admin

-- Removes a junk or duplicate entry and everything it picked. Admins only, and never
-- yourself, so the last admin cannot lock everybody out by accident.
create or replace function bowl_delete_entry(p_token text, p_entry int)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me bowl_entries;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null or not me.is_admin then raise exception 'Only an admin can remove an entry'; end if;
  if p_entry = me.id then raise exception 'You cannot remove your own entry'; end if;
  delete from bowl_entries where id = p_entry;
end $$;

-- Forgotten PIN: an admin sets a new one and tells them.
create or replace function bowl_reset_pin(p_token text, p_entry int, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me bowl_entries;
begin
  me := _bowl_entry_for(p_token);
  if me.id is null or not me.is_admin then raise exception 'Only an admin can reset a PIN'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be exactly 4 digits'; end if;
  update bowl_entries set pin_hash = crypt(p_pin, gen_salt('bf')), failed_tries = 0,
                          locked_until = null where id = p_entry;
  delete from bowl_sessions where entry_id = p_entry;
end $$;

-- ---------------------------------------------------------------- grants

revoke all on function _bowl_entry_for(text)    from public, anon, authenticated;
revoke all on function _bowl_new_session(int)   from public, anon, authenticated;
revoke all on function _bowl_card_size()        from public, anon, authenticated;
revoke all on function bowl_join(text, text)    from public;
revoke all on function bowl_sign_in(int, text)  from public;

grant execute on function bowl_list_entries()                 to anon, authenticated;
grant execute on function bowl_join(text, text)               to anon, authenticated;
grant execute on function bowl_sign_in(int, text)             to anon, authenticated;
grant execute on function bowl_whoami(text)                   to anon, authenticated;
grant execute on function bowl_sign_out(text)                 to anon, authenticated;
grant execute on function bowl_set_my_team(text, text)        to anon, authenticated;
grant execute on function bowl_get_slate(text)                to anon, authenticated;
grant execute on function bowl_get_board(text)                to anon, authenticated;
grant execute on function bowl_save_picks(text, jsonb)        to anon, authenticated;
grant execute on function bowl_delete_entry(text, int)        to anon, authenticated;
grant execute on function bowl_reset_pin(text, int, text)     to anon, authenticated;
