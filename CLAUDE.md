# Motley Bowl Pick'em

The Motley family's bowl-season pick'em, open to the extended family: every bowl game on
one confidence card, plus a College Football Playoff bracket tab. Copied from
`../cfb-pickem` (Motley Pick'em, the regular-season pool) and cut down.

Live: https://gdmotley1.github.io/motley-bowls/ · repo `gdmotley1/motley-bowls`.
Deploy with `bash deploy.sh` (publishes `dist/` to `gh-pages`).

**Audience:** Grant's extended family on their phones, any age, an unknown number of
people. James (Grant's dad) and Grant are the admins. If a screen needs explaining, it is wrong.

## The rule that outranks everything

**Locking and pick visibility are enforced in Postgres, never in the browser.** A pick on
a bowl that has kicked off is rejected by `bowl_save_picks`; nobody else's pick is
readable until kickoff (`bowl_get_board`). The anon key ships in the bundle.

And: **this database is shared with Motley Pick'em's live family data.** Every object here
is `bowl_`-prefixed. Never touch `players`, `sessions`, `weeks`, `games` or `picks`.

## Key commands

```bash
python -m pytest tests/ -q                     # the gate
npm run dev -- --port 5174                     # app at /motley-bowls/ (real database)
                                               #   ?demo=1 runs on fake entries, no database
                                               #   ?demo=1&at=2026-12-29 pretends it is that day
npm run build

# ESPN postseason -> bowl_games. --sql writes the paste-able seed, --push upserts live
# (kickoffs, lines, scores, finals) with the service key from ../cfb-pickem/.env.
python scripts/sync_bowls.py --sql migrations/002_bowl_games.sql --json tests/fixtures/bowls_2026.json
python scripts/sync_bowls.py --push

# logos: masters are inputs/logos/*.png (500px); the app ships 256px WebP. The gate runs
# --check, so re-run this after adding or replacing a logo. URLs live in src/lib/logoSrc.js.
python scripts/build_logos.py
```

Then copy `tests/fixtures/bowls_2026.json` to `static/data/bowls.json` (the demo data);
the gate fails if they differ.

## Things that will bite you

**Migrations are pasted by Grant** into the Supabase SQL Editor of project
`lugxthfaksdjmvxepryt`. No tool here can run DDL there. Hand him the one new file.

**Same origin as the family app.** localStorage and CacheStorage are shared with
`/motley-pickem/`, so keys and cache names must stay `bowl`-prefixed.

**Never use framer-motion's `AnimatePresence`** (exits never finish under React 19), and
fixed overlays go through `Portal` in `src/components/ui.jsx`. Both inherited from the
family app; see its CLAUDE.md.

**ESPN returns Playoff slots as TBD** until teams are set. `sync_bowls.py` skips them; re-run
it as rounds fill in.

## Layout

```
bowl-pickem/
  memory/decisions.md   <- locked calls, @-imported below
  docs/handoffs/        <- workstreams in flight (the bracket design)
  src/                  <- React app: screens/ Picks, Board, Playoff, SignIn, Entries
  migrations/           <- 001 schema and RPCs, 002 the bowl games (generated),
                           003-005 the bracket, 006 favorite auto-picks on pg_cron,
                           007 auto-picks for late joiners too, 008 grading on pg_cron
  static/               <- logos (built WebP), icons, manifest, sw.js, data/bowls.json (demo)
  scripts/              <- sync_bowls.py, fetch_slate.py (ESPN helpers, from the family app)
  tests/                <- the gate; fixtures/bowls_2026.json is the saved ESPN pull
```

## Detailed reference

@memory/decisions.md
