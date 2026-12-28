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

## Picks lock per bowl at kickoff; a missed bowl gets the favorite at your lowest value

Locking is enforced in Postgres (`bowl_save_picks`, `bowl_get_board`), the same rule that
outranks everything in Motley Pick'em. Since 2026-12-14, a bowl you have not picked by
kickoff is filled with the favorite (home team if there is no line) at the LOWEST point
value you have not used. Grant: "if someone joined and hasnt made picks they get the
favorite w least amount of points they have available each time". This reverses his
2026-12-10 call of no auto-picks, and matches the family pool.

**Why:** the family pool works this way, and an empty card for someone who joined and
forgot is worse than a cheap favorite.

**How to apply:** `bowl_apply_auto_picks()` in `migrations/006_bowl_autopick.sql`, on
pg_cron every five minutes as job `bowl-autopick-at-kickoff` (never touch the family job
`autopick-at-kickoff`). Since 2026-12-16 (migration 007) it fills every entry, whenever
it joined: Nicole joined an hour into the first bowl, got nothing on it, and the standings
had her 1-0 against everyone else's two games. Grant: "update it so she will". The app marks these picks "auto".
The Playoff bracket gets the favorite too since 2026-12-18 (migration 009, below).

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
Both are in SQL, migration 005. A Playoff game nobody picked by kickoff gets its favorite
(Grant, 2026-12-18: "same as the bowl picks"), from `bowl_apply_bracket_auto_picks()` in
migration 009 on pg_cron job `bowl-bracket-autopick-at-kickoff`; games still to play stay
open. Indiana at BYU kicked off before 009 existed, so its five missing picks were filled
by hand that night, with Indiana, the favorite in our database. ESPN's closing line had
flipped to BYU -1.5 after the last sync, so on 2026-12-19 Grant had the five auto-picks
(and only those) switched to BYU: "If the favorite was BYU, give them BYU. Only for those
that did not select manually." The favorite means the closing line; our stored one can
lag it. Picking the title game still pops the National champions celebration.

## The Playoff tab's look, as Grant picked it on 2026-12-18 and 19

**Bracket lines (option 1A):** once a game is final its winner moves on along a gold line,
green where you had them; your pick wears a green check or red cross; the team that lost
dims only in that game. Each lit path is one rounded line drawn over the grey ones.

**Who took whom (option B, then "Build 1"):** under every game from kickoff, a tall panel
per team in its school color, the logo a faded watermark, the count huge in the top
corner, the names in big lettering with no school name above them, and one plain line at
the foot: "+N each" in green or "No points" in grey. No pill, no dot before the plus.

**See full standings:** the leaderboard's See all button is a full-width gold bar with
those words, because it opens the table, not anyone's bracket.

**Why:** chosen off option boards at phone size. He turned down every reshaping of the
bracket lines on 2026-12-19 (logo to logo, flowing curves, a rigid broadcast bracket):
"just leave it as is. It's fine." Do not reopen the bracket's geometry unasked.

**How to apply:** `BracketTree.jsx`, `Sides` and the `br-all` bar in `Playoff.jsx`;
`tests/test_bracket_flow.py` holds all three. Mock options by dropping markup into the
demo page (`?demo=1&at=2027-01-10`) at 390 wide, not in a standalone page: the real fonts
and colors are what he judges.

## The Board opens the app, with Games and Results behind a switch

Grant, 2026-12-23, option 2 of three ("build 2"): a gold two-way switch at the top of the
Board, where Next game was. Games is live first, then upcoming, soonest first. Results is
the finals only, newest first, with its count always showing. The app opens on the Board,
reversing the 2026-12-19 call to open on Standings.

**Why:** 12 finals sat above the live game. Finals sank to the bottom until 2026-12-16 and
"most people will assume theyre gone"; a visible Results button keeps them in sight.

**How to apply:** `boardLists` in `src/lib/boardOrder.js` decides both lists, checked by
`tests/board_order_check.mjs`. With every bowl final it opens on Results. The opening tab is
the starting state in `App.jsx`, never a jump after load (iPhone scrolling trouble followed
the 2026-12-19 change, cause never found).

## A live game is a dark scorebug

Grant, 2026-12-23, option 5 of four (numbered 4 to 7): both team rows locked into one block
with the quarter, clock, down and ball spot in a bar underneath, "Live" in plain red text on
the nameplate and the spread at the foot. He disliked the red pill round the clock, and the
mockup's white clock box: "that does not go with the app at all".

**How to apply:** `LiveBug` and `LivePlate` in `Board.jsx`, used by the Board and the Playoff
tab. No light surfaces on it. The clock is
plain grey in the quarter's lettering (option 8 of five; he passed on glowing gold digits), and
at halftime HALFTIME takes the whole bar. The down comes from ESPN's
`situation`, which is blank between plays; leave that side empty, never the TV channel
("no idea what CW is").

## The profile sheet's rows carry no icons

Grant, 2026-12-23, option 15 of four: under the gold card, your team's real logo and school
name with a gold Change button. The row it replaced had a shield icon ("That looks like AI
slop"). Manage entries (admins only) is a plain button.

**How to apply:** `.pteam` in `App.jsx`; `tests/test_smoke.py` fails on any svg in the sheet.

## Max points are a quiet line on the Standings

Grant, 2026-12-28, option 1 of four (https://claude.ai/artifact/4zsNPGfe87Ju7iVsvwZwVq): the
most each person can still finish with. In the list it follows the record ("16-11 · 795 max")
and the up or down arrow moved beside the name; on the podium it is a gold line under the record.

**Why:** he passed on the max under the big number, on bars, and on a switch that re-ranks.

**How to apply:** `max` in `overallStandings` is bowl max, bracket points, and `bracketLeft`,
which counts every undecided Playoff game for everyone. Never use `scoreBracket`'s max: it skips
games with no visible pick and comes out too low. The line shows for everyone or no one, and goes
away once nothing is left to win. `tests/standings_max_check.mjs` holds the math.
