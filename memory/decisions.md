# Decision Log

Locked calls. Each states the decision, **Why**, and **How to apply**.

## The card is the bowls; the Playoff is a bracket on its own tab

One confidence card of every non-Playoff bowl (36 for 2026-27), points 1 to N each used
once. The Playoff is picked one round at a time (below), later rounds worth more, on the
Playoff tab and linked from the bottom of the bowl card. Grant, 2026-12-10.

**Why:** James (Grant's dad) asked for the family's paper bowl pick'em plus a bracket. Keeping
Playoff games off the card means no game is ever scored twice.

**How to apply:** `bowl_games.playoff` splits them. Every card RPC filters `not playoff`.
Never put a Playoff game on the card. The bracket's layout and pick flow are designed WITH
Grant: show options, build nothing until he picks.

## Open entries: name plus 4-digit PIN, no join code

Anyone with the link taps Join, types a name and a PIN. Names are unique ignoring case and
spacing. Admins (Grant and James) can reset a PIN or remove an entry. Grant, 2026-12-10.

**Why:** the extended family is an unknown number of people; fixed seats do not fit.

**How to apply:** `is_admin` is set by hand in SQL after they join, never by the join flow:
`update bowl_entries set is_admin = true where name in ('Grant', 'James');`

## Picks lock per bowl at kickoff, and there are no auto-picks

Enforced in Postgres (`bowl_save_picks`, `bowl_get_board`), the same rule that outranks
everything in Motley Pick'em. A bowl you did not pick before kickoff scores 0. Grant, 2026-12-10.

**Why:** people join late. Filling in picks they never made would be wrong for strangers'
cards in a way it is not for four family seats.

**How to apply:** a late joiner ranks only the open bowls and gets the highest values not
already spent; the lowest values go unused. Never add `apply_auto_picks` here.

## Same Supabase project as Motley Pick'em, everything prefixed bowl_

**Why:** no new account or keys five days before the first bowl, and the family's free
project has room. Additive only: nothing here reads or writes `players`, `picks`, etc.

**How to apply:** every table, index and function starts `bowl_` or `_bowl_`; the gate
fails otherwise. DDL is pasted by Grant in the SQL Editor (no tool reaches it). The build
reads `VITE_` vars from `../cfb-pickem/.env` via Vite's `envDir` when this folder has none.

## Served from gdmotley1.github.io/motley-bowls, same origin as the family app

**Why:** separate link, as Grant asked. Same origin means a shared localStorage and
CacheStorage, so the session key is `bowl.token` and the service worker deletes only
`bowl-` caches. The family app's worker still deletes `bowl-` caches when it updates
(it clears every name not its own); harmless, they refill.

## The Playoff bracket is option 1, round by round, scored 10 / 20 / 40 / 80

Picked 2026-12-11 ("okay well do 1") off four layouts
(https://claude.ai/artifact/VdCV3N4LQi6ueGw4hNcgzH): a tab per round, four tabs one size
and centred ("make sure those tabs ... are uniform and centered and fit"), tap the winner
and it moves on. Scored March Madness style, 10 / 20 / 40 / 80 a correct pick, max 280
("score it like march madness would", migration 004, replacing 003's 1 / 2 / 4 / 8). Bracket
points add to the Standings total at face value, no confidence, and bracket picks join the
record once decided ("count it towards their record too"). The Board stays bowls only.

**How to apply:** the slots live in `bowl_bracket_slots` (migration 003) and in `SLOTS` in
`src/lib/mock.js`; the gate holds them equal. A pick is right when its team won a game in
that round, so later rounds need no game ids.

**One round at a time since 2026-12-11** (James, through Grant): "the bowl games everybody
can pick at once, but for the playoffs ... everyone picks each round", and the next round
opens "once the first round is over". A round opens when every game of the round before is
final (the phone decides that, from ESPN); every pick is between the two real teams and
locks at its own game's kickoff, hidden from everyone else until then, like a bowl pick.
Both are in SQL, migration 005. Picks a player skips score nothing: there is no auto-pick
on the bracket. Picking the title game still pops the National champions celebration.
