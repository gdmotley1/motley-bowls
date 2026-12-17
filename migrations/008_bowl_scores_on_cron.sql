-- Motley/Posada: bowls grade themselves. Paste into the Supabase SQL Editor of project
-- lugxthfaksdjmvxepryt. Safe to re-run.
--
-- Grant, 2026-12-17. Until now only scripts/sync_bowls.py --push, run by hand, wrote
-- scores and winners, and it had not run since Dec 11. When ESPN also started refusing
-- the app's live request, the Board and Standings froze on the first night's games.
-- This puts a durable copy of every result in bowl_games with nothing outside Supabase:
--
--   bowl-scores-request  every 5 minutes  asks ESPN, one request per ET day that still
--                                          has a kicked-off bowl without a winner
--   bowl-scores-collect  every minute      reads ESPN's answers and writes the scores,
--                                          status and, once final, the winner
--
-- One request per day because ESPN answers a dates=A-B range with a 400. pg_net makes
-- the request in the background, so the collect job picks the answer up a minute later.
-- A graded row is never touched again, so a winner can never be overwritten.
--
-- It also carries 007's late-joiner auto-pick, word for word, so this one paste is
-- enough whether or not 007 went in.

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ------------------------------------------------------------------ late joiners (007)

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

-- ------------------------------------------------------------------ grading

create table if not exists bowl_score_requests (
  request_id  bigint      primary key,
  day         text        not null,
  created_at  timestamptz not null default now()
);
alter table bowl_score_requests enable row level security;
revoke all on bowl_score_requests from anon, authenticated;

create or replace function bowl_request_scores()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare d text; n int := 0;
begin
  -- An answer that never came is not worth waiting on past the next few runs.
  delete from bowl_score_requests where created_at < now() - interval '30 minutes';
  for d in
    select distinct to_char(g.kickoff at time zone 'America/New_York', 'YYYYMMDD')
      from bowl_games g
     where g.kickoff <= now() and g.winner_abbr is null
     order by 1
     limit 10
  loop
    insert into bowl_score_requests (request_id, day)
    values (net.http_get(
              url := 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&dates=' || d,
              timeout_milliseconds := 20000),
            d);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function bowl_collect_scores()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare r record; body jsonb; ev jsonb; comp jsonb; st jsonb; hs int; aw int; n int := 0;
begin
  for r in
    select q.request_id, resp.status_code, resp.content
      from bowl_score_requests q
      join net._http_response resp on resp.id = q.request_id
  loop
    body := null;
    if r.status_code = 200 and r.content is not null then
      begin
        body := r.content::jsonb;
      exception when others then
        body := null;            -- not JSON: drop it, the next run asks again
      end;
    end if;

    for ev in select value from jsonb_array_elements(coalesce(body -> 'events', '[]'::jsonb))
    loop
      comp := ev -> 'competitions' -> 0;
      st := comp -> 'status' -> 'type';
      continue when coalesce(st ->> 'state', 'pre') = 'pre';
      select nullif(c ->> 'score', '')::int into hs
        from jsonb_array_elements(comp -> 'competitors') c where c ->> 'homeAway' = 'home';
      select nullif(c ->> 'score', '')::int into aw
        from jsonb_array_elements(comp -> 'competitors') c where c ->> 'homeAway' = 'away';
      -- The winner is read off our own row's abbreviations, by score, the way the app
      -- does it, so a spelling difference at ESPN can never name a team nobody picked.
      update bowl_games g set
        home_score    = hs,
        away_score    = aw,
        state         = st ->> 'state',
        status_detail = coalesce(st ->> 'shortDetail', st ->> 'detail', g.status_detail),
        winner_abbr   = case
                          when coalesce((st ->> 'completed')::boolean, false)
                               and hs is not null and aw is not null and hs <> aw
                          then case when hs > aw then g.home_abbr else g.away_abbr end
                        end,
        updated_at    = now()
       where g.id = (ev ->> 'id')::bigint
         and g.winner_abbr is null;
      if found then n := n + 1; end if;
    end loop;

    delete from bowl_score_requests where request_id = r.request_id;
  end loop;
  return n;
end $$;

revoke all on function bowl_request_scores() from public, anon, authenticated;
revoke all on function bowl_collect_scores() from public, anon, authenticated;

-- ------------------------------------------------------------------ scheduling

-- Scheduling by name replaces a job rather than adding a second. The family pool's jobs
-- are 'autopick-at-kickoff' and nothing else; these never touch it.
select cron.schedule('bowl-scores-request', '*/5 * * * *', $job$select bowl_request_scores()$job$);
select cron.schedule('bowl-scores-collect', '* * * * *', $job$select bowl_collect_scores()$job$);

-- Ask now rather than in up to five minutes.
select bowl_request_scores();
