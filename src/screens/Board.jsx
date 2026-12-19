import { useEffect, useMemo, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import PickNudge from '../components/PickNudge.jsx'
import Led from '../components/Led.jsx'
import Mark from '../components/Mark.jsx'
import { IconLock, Rank, Spinner } from '../components/ui.jsx'
import { withLive } from '../lib/espn.js'
import { weekScore } from '../lib/weekScore.js'
import { useLiveScores } from '../lib/useLiveScores.js'
import { rankOf, useRanks } from '../lib/useRanks.js'
import { bowlName, dateRangeLabel, kickoffLabel } from '../lib/format.js'
import { useTeams } from '../lib/teams.js'
import { pairPanels, schoolPanel } from '../lib/schoolField.js'

/**
 * Everyone's picks, revealed game by game as each one kicks off, on the jumbotron.
 *
 * The look is direction 1 of the six Grant was shown on 2026-09-12 ("its phenomenal"): a
 * stadium LED wall, with a glowing leaderboard, every game as a tile lit in the schools'
 * colors, big numbers made of LED dots, and a crawl of the finals along the bottom. His one
 * change: each pick shows the logo of the team picked, not the player's own avatar.
 *
 * The server decides what is visible: get_board only returns rows for games where
 * kickoff has passed. Nothing here filters for secrecy, so there is no way for the
 * client to leak an unplayed pick.
 *
 * Since 2026-09-28 it steps back through the weeks that have been played, which Grant
 * asked for. The week being viewed is local to this screen, never App's `weekId`: that one
 * is shared with Picks and Setup, and dragging them back a week would mean settling an
 * argument on the Board and then finding the whole slate locked on Picks. It resets on its
 * own when the tab changes, because App unmounts the screen.
 */
export default function Board({ me, onNavigate }) {
  // Open on what this tab last showed, then refresh it (api.peek, 2026-12-14).
  const [slate, setSlate] = useState(() => api.peek('slate') ?? null)
  const [rows, setRows] = useState(() => api.peek('board') ?? null)
  const [roster, setRoster] = useState(() => api.peek('entries') ?? null)
  const [error, setError] = useState(null)
  const teams = useTeams()

  useEffect(() => {
    let alive = true
    Promise.all([api.getSlate(), api.getBoard(), api.listEntries()])
      .then(([s, b, entries]) => {
        if (!alive) return
        setSlate(s)
        setRows(b)
        setRoster(entries)
      })
      .catch((e) => alive && setError(friendly(e)))
    return () => {
      alive = false
    }
  }, [])

  const live = useLiveScores(slate)
  const ranks = useRanks()

  /* Score, status and winner come from ESPN once a game is under way, so a final fills in
     everyone's points the moment it happens. `withLive` defers to a database winner. */
  const games = useMemo(() => {
    if (!slate) return null
    if (!live) return slate
    return slate.map((g) => withLive(g, live))
  }, [slate, live])

  const byGame = useMemo(() => {
    const m = new Map()
    for (const r of rows || []) {
      if (!m.has(r.game_id)) m.set(r.game_id, [])
      m.get(r.game_id).push(r)
    }
    return m
  }, [rows])

  const score = useMemo(
    () => (games && rows && roster ? weekScore(games, rows, roster) : null),
    [games, rows, roster],
  )

  if (error) return <p className="err">{error}</p>
  if (!games || !rows || !roster) return <Spinner />

  const teamOf = (id) => teams?.find((t) => t.id === id)

  if (!games.length)
    return (
      <div className="jb">
        <div className="jb-wall">
          <div className="jb-strip"><span>Bowl season</span></div>
          <section className="jb-empty">
            <h2>No bowls yet</h2>
            <p>The bowl games have not been loaded yet. Check back soon.</p>
          </section>
        </div>
      </div>
    )

  const finals = games.filter((g) => g.winner_abbr)
  const dates = dateRangeLabel(games.map((g) => g.kickoff))
  /* Every bowl stays where it was, in kickoff order, finals included. They used to sink to
     the bottom and the family took them for gone (Grant, 2026-12-16: "most people will
     assume theyre gone, even i did"). */
  const ordered = [...games].sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff) || a.game_id - b.game_id)
  /* The first bowl not yet final, live ones included: where Next game scrolls to. Shown
     only once something is final, since before that the first tile already is the next. */
  const next = finals.length > 0 ? ordered.find((g) => !g.winner_abbr) : null

  return (
    <div className="jb">
      <div className="jb-wall">
        <PickNudge games={games} onGo={() => onNavigate?.('picks')} />
        <div className="jb-strip">
          {/* Option 2B (Grant, 2026-12-16): once a game is final the count moves left and a
              Next game button takes the right, because finals stay at the top and people
              scrolled past them thinking the rest were gone. Before the first final and
              after the last, the dates are back. */}
          {next ? (
            <span className="num">
              {score.graded}/{score.slateSize} final
            </span>
          ) : (
            <span>{dates || 'Bowl season'}</span>
          )}
          {score.playing > 0 && (
            <span className="jb-onair">
              <i />
              {score.playing} live
            </span>
          )}
          {next ? (
            <button type="button" className="jb-next" onClick={() => jumpTo(next.game_id)}>
              Next game
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12l7 7 7-7" />
              </svg>
            </button>
          ) : (
            <span className="num">
              {score.graded}/{score.slateSize} final
            </span>
          )}
        </div>

        <section className="jb-games" aria-label="Games">
          {ordered.map((g) => (
            <GameTile
              key={g.game_id}
              game={g}
              picks={byGame.get(g.game_id) || []}
              roster={roster}
              me={me}
              ranks={ranks}
              teamOf={teamOf}
            />
          ))}
        </section>
      </div>

      {finals.length > 0 && <Crawl games={finals} />}
    </div>
  )
}

/** Scroll a game's tile to just under the sticky header, which the page scrolls beneath. */
function jumpTo(gameId) {
  const tile = document.querySelector(`[data-game="${gameId}"]`)
  if (!tile) return
  const header = document.querySelector('.apphdr')?.getBoundingClientRect().height ?? 0
  const top = tile.getBoundingClientRect().top + window.scrollY - header - 10
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' })
}

/**
 * Fill in correct and points from whatever winner the card has.
 *
 * get_board leaves both null until the database has graded the game, which waits on the
 * sync job. When the live score says it is over, the arithmetic is the same one the
 * server does, so do it here and let the card be right immediately. A row the database
 * has already graded is returned untouched.
 */
function graded(pick, winner) {
  if (!pick || !winner || pick.correct !== null) return pick
  const correct = pick.pick_abbr === winner
  return { ...pick, correct, points: correct ? pick.confidence : 0 }
}

/** The side a pick is on, by abbreviation, so its chip can carry that school's mark. */
const idFor = (game, abbr) => (abbr === game.home_abbr ? game.home_id : abbr === game.away_abbr ? game.away_id : null)

function Odds({ game }) {
  const spread = game.spread_line == null ? null : api.spreadLabel(game)
  const total = api.totalLabel(game)
  if (!spread && !total) return <span className="jb-line" />
  return (
    <span className="jb-line num">
      {spread}
      {spread && total ? ' · ' : ''}
      {total}
    </span>
  )
}

function GameTile({ game, picks, roster, me, ranks, teamOf }) {
  const done = !!game.winner_abbr
  const started = !!game.locked
  const scored = game.home_score != null && game.away_score != null
  const state = done ? 'final' : started ? 'live' : 'soon'
  /* Who is ahead right now: the winner once it is final, the team in front while it is on,
     nobody at a tie or before kickoff. */
  const leader = done
    ? game.winner_abbr
    : started && scored && game.home_score !== game.away_score
      ? game.home_score > game.away_score ? game.home_abbr : game.away_abbr
      : null

  const team = (side) => {
    const abbr = game[`${side}_abbr`]
    const id = game[`${side}_id`]
    const t = teamOf(id)
    const lead = leader === abbr
    const name = t?.school || game[`${side}_school`] || abbr
    // Bowl matchups bring long names ("North Carolina", "James Madison") that the family's
    // slate rarely did; once a score sits beside them they were cut mid-word. Step down.
    const len = name.length + (rankOf(ranks, id) ? 4 : 0)
    const fit = len >= 15 ? ' is-longer' : len >= 11 ? ' is-long' : ''
    return (
      <div
        className={`jb-team${lead ? ' is-lead' : ''}${done && !lead ? ' is-loser' : ''}${scored && started ? '' : ' is-pre'}`}
        style={{ '--jb-team': schoolPanel(t, '#2a2f37') }}
      >
        <Mark id={id} abbr={abbr} size={38} />
        <span className={`jb-school${fit}`}>
          <Rank n={rankOf(ranks, id)} />
          {name}
        </span>
        <span className="jb-arrow" aria-hidden="true" />
        {scored && started ? <Led className="jb-score">{game[`${side}_score`]}</Led> : <span />}
      </div>
    )
  }

  const crowd = (
    <Crowd game={game} picks={picks} roster={roster} me={me} started={started} done={done} leader={leader}
           teamOf={teamOf} />
  )

  if (done) return <FinalTile game={game} team={team} teamOf={teamOf} crowd={crowd} />

  return (
    <article className={`jb-game is-${state}`} data-game={game.game_id}>
      <h4 className="jb-bowl">{bowlName(game)}</h4>
      <header className="jb-game__hd">
        {state === 'final' && <span className="jb-pill is-final">Final</span>}
        {state === 'live' && (
          <span className="jb-pill is-live">
            <i />
            {game.status_detail || 'Live'}
          </span>
        )}
        {state === 'soon' && (
          <span className="jb-pill is-soon">
            <IconLock />
            {kickoffLabel(game.kickoff)}
          </span>
        )}
        <Odds game={game} />
      </header>
      {team('away')}
      {team('home')}
      {crowd}
    </article>
  )
}

/**
 * A finished bowl: the top of the tile is a banner in the winner's colors, with the bowl,
 * who won and the score, and FINAL. Option 4 off a board of five (Grant, 2026-12-18: "4
 * easily"). FINAL shares the bowl's row so the winner gets the full width at one size on
 * every tile: beside a FINAL chip, "Bowling Green wins 38–35" had to shrink to 20px. It
 * replaced three stacked rows, the bowl, a FINAL chip alone on a line and the
 * spread, that left the whole corner over the scores empty. The spread moves to a footer
 * under the picks, beside an UPSET tag when the underdog won.
 */
function FinalTile({ game, team, teamOf, crowd }) {
  const side = game.winner_abbr === game.away_abbr ? 'away' : 'home'
  const other = side === 'away' ? 'home' : 'away'
  const t = teamOf(game[`${side}_id`])
  const name = t?.school || game[`${side}_school`] || game.winner_abbr
  const ws = game[`${side}_score`]
  const ls = game[`${other}_score`]
  const win = ws != null && ls != null ? `${name} wins ${ws}–${ls}` : `${name} wins`
  const upset = !!game.favorite_abbr && game.winner_abbr !== game.favorite_abbr
  const spread = game.spread_line == null ? null : api.spreadLabel(game)
  const total = api.totalLabel(game)
  const line = [spread, total].filter(Boolean).join(' · ')
  return (
    <article className="jb-game is-final" data-game={game.game_id}>
      <header className="jb-banner" style={{ '--jb-team': schoolPanel(t, '#2a2f37') }}>
        <div className="jb-banner__top">
          <h4 className="jb-banner__bowl">{bowlName(game)}</h4>
          <span className="jb-banner__final">Final</span>
        </div>
        <b className="jb-banner__win">{win}</b>
      </header>
      {team('away')}
      {team('home')}
      {crowd}
      {(line || upset) && (
        <footer className="jb-foot">
          <span className="num">{line}</span>
          {upset && <span className="jb-upset">Upset</span>}
        </footer>
      )}
    </article>
  )
}

/**
 * Who took whom, sized for a crowd rather than four seats.
 *
 * Before kickoff: only your own pick (nobody else's is visible, and the server would not
 * send them anyway). After kickoff: how the pool split, your chip, and a tap to see
 * everyone's.
 */
function Crowd({ game, picks, roster, me, started, done, leader, teamOf }) {
  const [open, setOpen] = useState(false)
  if (!started) {
    return (
      <div className="jb-picks">
        <Chip name="You" state="open" abbr={game.my_pick} teamId={idFor(game, game.my_pick)}
              value={game.my_confidence ?? '–'} />
      </div>
    )
  }
  const away = picks.filter((p) => p.pick_abbr === game.away_abbr).length
  const home = picks.filter((p) => p.pick_abbr === game.home_abbr).length
  const missing = roster.length - picks.length
  const mine = graded(picks.find((p) => p.player_id === me?.id), game.winner_abbr)
  const stateOf = (p) =>
    done ? (p.correct ? 'won' : 'lost') : leader ? (p.pick_abbr === leader ? 'ahead' : 'behind') : 'open'

  const ts = [teamOf(game.away_id), teamOf(game.home_id)]
  const colors = pairPanels(ts[0], ts[1])
  const sides = ['away', 'home'].map((side, i) => ({
    n: i ? home : away,
    name: ts[i]?.school || game[`${side}_school`] || game[`${side}_abbr`],
    color: colors[i],
  }))

  return (
    <div className="jb-crowd">
      {/* How the pool split, as a bar in the two schools' colors with the count and the
          school at each end (Grant, 2026-12-13: "2 took ISU" read as tiny shorthand). */}
      <div className="jb-split">
        <div className="jb-split__lbl">
          <span><b className="num">{sides[0].n}</b> picked {sides[0].name}</span>
          {missing > 0 && <small className="jb-split__miss">{missing} no pick</small>}
          <span><b className="num">{sides[1].n}</b> picked {sides[1].name}</span>
        </div>
        <div className="jb-split__bar" aria-hidden="true">
          {sides.map((x, i) => (
            <i key={i} style={{ flexGrow: x.n, background: x.color }} />
          ))}
        </div>
      </div>
      {/* Your pick and the way to everyone's, on one row. */}
      <div className="jb-mine">
        {mine ? (
          <Chip name="You" state={stateOf(mine)} abbr={mine.pick_abbr} teamId={idFor(game, mine.pick_abbr)}
                value={stateOf(mine) === 'won' ? `+${mine.points}` : mine.confidence} auto={mine.auto} />
        ) : (
          <Chip name="You" state="none" />
        )}
        {picks.length > 0 && (
          <button className="jb-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? 'Hide picks' : 'Everyone\u2019s picks'}
            <span className={`jb-more__chev${open ? ' is-open' : ''}`} aria-hidden="true">›</span>
          </button>
        )}
      </div>
      {open && (
        <div className="jb-picks jb-picks--all">
          {[...picks]
            .map((p) => graded(p, game.winner_abbr))
            .sort((a, b) => b.confidence - a.confidence)
            .map((p) => (
              <Chip key={p.player_id} name={p.player_name} state={stateOf(p)} abbr={p.pick_abbr}
                    teamId={idFor(game, p.pick_abbr)} auto={p.auto}
                    value={stateOf(p) === 'won' ? `+${p.points}` : p.confidence} />
            ))}
        </div>
      )}
    </div>
  )
}

/**
 * One player's pick on one game: the picked school's mark, whose pick it is, and the
 * points. A win shows what it banked; everything else shows the wager, never a minus.
 */
function Chip({ name, state, abbr, teamId, value, auto }) {
  if (state === 'hidden')
    return (
      <span className="jb-pick is-hidden">
        <span className="jb-lock"><IconLock /></span>
        <span className="jb-pick__who">{name}</span>
        <b>Locked</b>
      </span>
    )
  if (state === 'none' || (state === 'open' && !abbr))
    return (
      <span className="jb-pick is-none">
        <span className="jb-lock">–</span>
        <span className="jb-pick__who">{name}</span>
        <b>No pick</b>
      </span>
    )
  return (
    <span className={`jb-pick is-${state}`}>
      <Mark id={teamId} abbr={abbr} size={26} />
      <span className="jb-pick__who">
        {name}
        {auto && <i className="jb-auto">auto</i>}
      </span>
      <b className="num">{value}</b>
    </span>
  )
}

/** The finals so far, crawling along the bottom of the wall. */
function Crawl({ games }) {
  const run = games.map((g) => `${g.away_abbr} ${g.away_score ?? ''}  ${g.home_abbr} ${g.home_score ?? ''}`).join('   ◆   ')
  return (
    <div className="jb-crawl" aria-label="Final scores">
      <span className="jb-crawl__k">Final</span>
      <div className="jb-crawl__win">
        <div className="jb-crawl__run">
          <span>{run}</span>
          <span aria-hidden="true">{run}</span>
        </div>
      </div>
    </div>
  )
}
