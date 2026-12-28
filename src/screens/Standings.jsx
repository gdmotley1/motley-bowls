import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import { Avatar, Spinner } from '../components/ui.jsx'
import Led from '../components/Led.jsx'
import { withLive } from '../lib/espn.js'
import { useLiveScores } from '../lib/useLiveScores.js'
import { weekScore } from '../lib/weekScore.js'
import { schoolPanel } from '../lib/schoolField.js'
import { useTeams } from '../lib/teams.js'
import { bracketLeft, bracketStandings, overallStandings } from '../lib/bracket.js'
import { usePlayoffResults } from '../lib/usePlayoffResults.js'

/**
 * The bowl standings. First built as Motley Pick'em's trading cards (Grant, 2026-12-11:
 * "make a standings tab like we had in ours"), then made a list the same day so it holds
 * however many join ("can we make the standings a list? that way if more people join").
 *
 * Scored exactly as the Board's leaderboard is, by weekScore over the revealed picks with
 * ESPN's live finals laid on top, so the two tabs can never disagree on a rank. Ties share
 * a rank and the gold row: the pool has no tiebreaker.
 */
export default function Standings({ me }) {
  // Open on what this tab last showed, then refresh it (api.peek, 2026-12-14).
  const [slate, setSlate] = useState(() => api.peek('slate') ?? null)
  const [rows, setRows] = useState(() => api.peek('board') ?? null)
  const [roster, setRoster] = useState(() => api.peek('entries') ?? null)
  const [bracket, setBracket] = useState(() => api.peek('bracket') ?? null)
  const [error, setError] = useState(null)
  const teams = useTeams()
  // String both sides: the library's ids are strings, an entry's team_id may be a number.
  const teamOf = useCallback((id) => teams?.find((t) => String(t.id) === String(id)), [teams])

  useEffect(() => {
    let alive = true
    Promise.all([api.getSlate(), api.getBoard(), api.listEntries(), api.getBracket().catch(() => null)])
      .then(([s, b, e, br]) => {
        if (!alive) return
        setSlate(s)
        setRows(b)
        setRoster(e)
        setBracket(br)
      })
      .catch((e) => alive && setError(friendly(e)))
    return () => {
      alive = false
    }
  }, [])

  const live = useLiveScores(slate)
  const games = useMemo(() => (slate && live ? slate.map((g) => withLive(g, live)) : slate), [slate, live])
  const score = useMemo(
    () => (games && rows && roster ? weekScore(games, rows, roster) : null),
    [games, rows, roster],
  )

  const playoff = usePlayoffResults(bracket)
  const players = useMemo(() => {
    if (!score) return null
    const br = bracket?.locked ? bracketStandings(bracket.slots, bracket.entries, playoff) : []
    return overallStandings(score.players, br, bracket ? bracketLeft(bracket.slots, playoff) : 0)
  }, [score, bracket, playoff])

  // Where everyone stood before today's finals, for the "up 2 today" on each name: the same
  // scoring with every game that kicked off today (Eastern) put back to unplayed.
  const before = useMemo(() => {
    if (!games || !rows || !roster || !players) return null
    const today = etDay(new Date().toISOString())
    const earlier = games.map((g) =>
      g.winner_abbr && etDay(g.kickoff) === today ? { ...g, winner_abbr: null } : g,
    )
    if (earlier.every((g, i) => g === games[i])) return null
    const br = bracket?.locked ? bracketStandings(bracket.slots, bracket.entries, playoff) : []
    return new Map(overallStandings(weekScore(earlier, rows, roster).players, br).map((p) => [p.id, p.rank]))
  }, [games, rows, roster, players, bracket, playoff])
  const moved = (p) => (before?.has(p.id) ? before.get(p.id) - p.rank : 0)

  if (error) return <p className="err">{error}</p>
  if (!score || !players) return <Spinner />

  const lead = players[0]?.points ?? 0
  const started = score.graded > 0 || playoff.length > 0

  const mine = players.find((p) => p.id === me?.id)
  const podium = started ? players.slice(0, 3) : []
  const list = started ? players.slice(3) : players
  const panel = (p) => schoolPanel(teamOf(p.team_id), p.color)
  // The most each person can still finish with (Grant, 2026-12-28, option 1 of four: a quiet
  // line). For everyone or no one, and gone once there is nothing left to win.
  const showMax = started && players.some((p) => p.max > p.points)
  const record = (p) => `${p.correct}-${p.played - p.correct}`

  return (
    <div className="jb standings">
      {/* Option B (Grant, 2026-12-13): a title, not a boxed strip, over one light per bowl
          that fills in gold as each goes final. */}
      <div className="jb-strip st-strip">
        <div className="st-strip__top">
          <h2>Standings</h2>
          <span className="num">{started ? `${score.graded} of ${score.slateSize} final` : 'Starts Tuesday'}</span>
        </div>
        <div
          className="st-strip__lights"
          style={{ gridTemplateColumns: `repeat(${score.slateSize}, 1fr)` }}
          aria-hidden="true"
        >
          {Array.from({ length: score.slateSize }, (_, k) => (
            <i key={k} className={k < score.graded ? 'is-on' : undefined} />
          ))}
        </div>
      </div>

      {/* Your scorebug: option B, a TV lower third (Grant, 2026-12-13). The strip sits above
          it as before, and the points note under it is the break before the leaderboard. */}
      {mine && (
        <ScoreBug
          mine={mine}
          color={panel(mine)}
          stats={
            started
              ? [
                  ['Place', ordinal(mine.rank).toUpperCase()],
                  ['Points', mine.points, true],
                  ['Record', record(mine)],
                  mine.points === lead
                    ? ['Lead', players[1] ? `+${lead - players[1].points}` : '—']
                    : ['Back', lead - mine.points],
                ]
              : kickoffStats(slate)
          }
        />
      )}

      {/* How the total is made, in one short line (Grant, 2026-12-12). */}
      <p className="intro__p st-how">
        Your total is bowl points plus bracket points. A right bowl pick scores its rank, 1 to{' '}
        {score.slateSize}. A right bracket pick scores 10, 20, 40 or 80, by round.
      </p>

      {podium.length === 3 && (
        <section className="st-podium" aria-label="Top three">
          {[podium[1], podium[0], podium[2]].map((p, k) => (
            <div key={p.id} className={`st-pod st-pod--${[2, 1, 3][k]}${p.id === me?.id ? ' is-me' : ''}`}>
              <Avatar name={p.name} color={p.color} teamId={p.team_id} size={k === 1 ? 64 : 52} />
              <b>{p.name}</b>
              <Led className={`st-pod__pts${k === 1 ? ' is-gold' : ''}`}>{p.points}</Led>
              {/* The record the list rows carry, which the top three had no way to see
                  (Grant, 2026-12-17). */}
              <span className="st-pod__rec num">
                {record(p)}
                <Moved n={moved(p)} />
              </span>
              {showMax && <span className="st-pod__max num">{p.max} max</span>}
              <div className="st-pod__step num">{p.rank}</div>
            </div>
          ))}
        </section>
      )}

      {/* A list, not cards, so it still reads with thirty entries (Grant, 2026-12-11). */}
      {list.length > 0 && (
        <section className="jb-panel jb-panel--crowd st-list" aria-label="Standings">
          {list.map((p) => (
            <div
              key={p.id}
              className={`jb-row st-row${started && p.points === lead ? ' is-lead' : ''}${p.id === me?.id ? ' is-me' : ''}`}
              style={{ '--jb-team': panel(p) }}
            >
              <span className="jb-rank num">{p.rank}</span>
              <Avatar name={p.name} color={p.color} teamId={p.team_id} size={46} />
              <span className="jb-who">
                <b>
                  <span className="st-name">{p.name}</span>
                  {p.id === me?.id && <i className="jb-you">You</i>}
                  <Moved n={moved(p)} />
                </b>
                <span className="num">
                  {/* The record counts Playoff picks and the points include them, so no
                      "+20 bracket" note (Grant, 2026-12-19: "we don't need that"). */}
                  {record(p)}
                  {showMax && ` · ${p.max} max`}
                </span>
              </span>
              <Led className="jb-pts">{p.points}</Led>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

const etDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

function ordinal(n) {
  const t = n % 100
  if (t >= 11 && t <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`
}

/** Places gained or lost since this morning, green up or red down. Nothing when unchanged. */
function Moved({ n, today = false }) {
  if (!n) return null
  return (
    <b className={`st-move ${n > 0 ? 'is-up' : 'is-down'}`}>
      {n > 0 ? '▲' : '▼'}
      {Math.abs(n)}
      {today && <i> today</i>}
    </b>
  )
}

/** Before the first final: your picks made, time to the first kickoff, and its day. */
function kickoffStats(slate) {
  const picked = slate.filter((g) => g.my_pick).length
  const first = slate.map((g) => g.kickoff).filter(Boolean).sort()[0]
  const ms = first ? new Date(first) - Date.now() : 0
  const days = Math.floor(ms / 86400000)
  const hours = Math.floor((ms % 86400000) / 3600000)
  const day = first
    ? new Date(first).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' }).toUpperCase()
    : '—'
  return [
    ['Picked', `${picked}/${slate.length}`, true],
    ['Kickoff', ms > 0 ? (days > 0 ? `${days}D ${hours}H` : `${hours}H`) : 'NOW'],
    ['First bowl', day],
  ]
}

/**
 * A broadcast lower third: your name on a slab in your school's color with the logo breaking
 * out of its top, and one gold strip of equal stats under it. No giant numbers stacked on
 * each other (Grant, 2026-12-13, option B).
 */
function ScoreBug({ mine, color, stats }) {
  const long = mine.name.length > 9
  return (
    <section className="st-bug" style={{ '--jb-team': color }} aria-label="Your spot">
      <div className="st-bug__slab">
        <span className="st-bug__logo">
          <Avatar name={mine.name} color={mine.color} teamId={mine.team_id} size={66} />
        </span>
        <b className={long ? 'is-long' : ''}>{mine.name}</b>
      </div>
      <div className="st-bug__stats">
        {stats.map(([label, value, gold]) => (
          <div key={label}>
            <small>{label}</small>
            <b className={`num${gold ? ' is-gold' : ''}`}>{value}</b>
          </div>
        ))}
      </div>
    </section>
  )
}
