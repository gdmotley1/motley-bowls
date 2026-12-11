# Handoff: Bowl Pick'em + Playoff bracket (opened 2026-12-10)

James (Grant's dad) asked for a postseason version open to the extended family. A separate
app and link from Motley Pick'em, copied from its framework.

## Locked by Grant, 2026-12-10

- **Bowl card = the 36 non-Playoff bowls only.** One card, confidence 1 to 36, each value
  used once. Playoff games are never on it, so no game is scored twice.
- **Playoff tab = a full bracket up front**, champion included, filled before the first
  round (first kickoff Fri Dec 18, 8pm ET, BYU v IU). Later rounds score more. Link to it at
  the bottom of the bowl pick'em screen. Layout and pick flow are to be designed WITH Grant:
  show options first, build nothing until he picks.
- **Bowl picks lock per game at kickoff**, enforced in Postgres like the main app. Someone
  who joins late simply misses games already played. **No auto-fill** for missed games here
  (unlike the main app's favorite rule): unknown entrants should not get picks they never made.
- **Entries: type your name + a 4-digit PIN** to join. No join code. Seats 1 and 2 of the
  main app (Grant, James) are admins and can delete junk entries.

## Confirmed 2026-12-10 ("Yes, start it")

- New folder `bowl-pickem/`, new public repo and GitHub Pages URL, same stack (Vite, React,
  jumbotron skin, ESPN scoreboard with `seasontype=3`).
- Backend: new `bowl_` tables and RPCs in the SAME free Supabase project
  (`lugxthfaksdjmvxepryt`). Purely additive, never touches `players`/`picks`, so no new
  account or keys. Grant pastes the migration, as always.

## Calendar (ESPN, pulled 2026-12-10)

- First bowl: Salute to Veterans Bowl, Tue Dec 15, 5:30pm ET (TLSA v KENN). The bowl card
  must be live before then.
- CFP first round Dec 18-19, quarterfinals Dec 30 to Jan 1, semis Jan 14-15, title Jan 25.

## State, end of 2026-12-10

- Bowl card, Board (crowd-sized leaderboard, pick split per bowl, expandable picks),
  join/sign-in, admin entries sheet: built and checked in `?demo=1` at 375px.
- `migrations/001_bowl_init.sql` and `002_bowl_games.sql` written, parse clean; NOT yet
  pasted. Nothing deployed until they are.
- After they are pasted: probe `bowl_list_entries` over REST, deploy, Grant and James join,
  then run the `is_admin` update in memory/decisions.md.
- Results: the Board grades from ESPN live in the browser. `sync_bowls.py --push` writes
  finals to the database; nothing runs it on a schedule yet.
- Playoff tab is a placeholder. Next: show Grant bracket options before building.

## Do NOT

- Paste or run anything against `players`, `picks`, `weeks`, `games`, `sessions`.
- Build the bracket before Grant picks a direction.

## Update 2026-12-11

- SQL first went into the wrong Supabase project (ihcgsmlvnjmerziwvsqo); Grant dropped it
  there and re-ran it in lugxthfaksdjmvxepryt. Verified over REST: 36 bowls + 4 Playoff,
  RPCs answer, anon cannot read tables. A throwaway entry joined, was refused a short card,
  repeated points and a wrong team, saved 36 picks, saw an empty board, then was deleted.
- Deployed to gh-pages (dist index-CFe8bQcd.js). Pages enabled on gh-pages.
- Next: Grant and James join, then the is_admin update. Then bracket options.
