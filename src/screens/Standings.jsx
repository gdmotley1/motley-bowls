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
import { bracketStandings, overallStandings } from '../lib/bracket.js'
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
  const [slate, setSlate] = useState(null)
  const [rows, setRows] = useState(null)
  const [roster, setRoster] = useState(null)
  const [bracket, setBracket] = useState(null)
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
    return overallStandings(score.players, br)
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
  const bracketOn = playoff.length > 0

  const mine = players.find((p) => p.id === me?.id)
  const podium = started ? players.slice(0, 3) : []
  const list = started ? players.slice(3) : players
  const panel = (p) => schoolPanel(teamOf(p.team_id), p.color)
  const record = (p) => `${p.correct}-${p.played - p.correct}`

  return (
    <div className="jb standings">
      <div className="jb-strip">
        <span>Standings</span>
        {/* Before the first final this says when it starts, instead of a yellow box. */}
        <span className="num">{started ? `${score.graded}/${score.slateSize} final` : 'Starts Tuesday'}</span>
      </div>

      {/* How the total is made, in one short line (Grant, 2026-12-12). */}
      <p className="intro__p st-how">
        Your total is bowl points plus bracket points. A right bowl pick scores its rank, 1 to{' '}
        {score.slateSize}. A right bracket pick scores 10, 20, 40 or 80, by round.
      </p>

      {/* Your spot, pinned on top wherever you rank: option D3 (Grant, 2026-12-12). One big
          number, your place a ribbon on the corner, the race to first as a bar. */}
      {mine && !started && <Kickoff mine={mine} slate={slate} />}

      {mine && started && (
        <section className="st-you" style={{ '--jb-team': panel(mine) }} aria-label="Your spot">
          <span className="st-you__ribbon">{ordinal(mine.rank)} place</span>
          <div className="st-you__line">
            <div className="st-you__who">
              <Avatar name={mine.name} color={mine.color} teamId={mine.team_id} size={50} />
              <div>
                <b>{mine.name}</b>
                <span className="num">
                  {record(mine)}
                  <Moved n={moved(mine)} today />
                </span>
              </div>
            </div>
            <Led className="st-you__pts">{mine.points}</Led>
          </div>
          <div className="st-you__race">
            <span>
              {mine.points === lead
                ? players[1] && players[1].points < lead
                  ? `You lead by ${lead - players[1].points}`
                  : 'Tied for 1st'
                : `${lead - mine.points} to catch 1st`}
            </span>
            <div className="st-you__bar">
              <i style={{ width: `${lead > 0 ? Math.round((mine.points / lead) * 100) : 0}%` }} />
            </div>
          </div>
        </section>
      )}

      {podium.length === 3 && (
        <section className="st-podium" aria-label="Top three">
          {[podium[1], podium[0], podium[2]].map((p, k) => (
            <div key={p.id} className={`st-pod st-pod--${[2, 1, 3][k]}${p.id === me?.id ? ' is-me' : ''}`}>
              <Avatar name={p.name} color={p.color} teamId={p.team_id} size={k === 1 ? 64 : 52} />
              <b>{p.name}</b>
              <Led className={`st-pod__pts${k === 1 ? ' is-gold' : ''}`}>{p.points}</Led>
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
                  {p.name}
                  {p.id === me?.id && <i className="jb-you">You</i>}
                </b>
                <span className="num">
                  {record(p)}
                  {bracketOn && ` · +${p.bracket} bracket`}
                  <Moved n={moved(p)} />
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

/**
 * Before the first bowl is final the scores are all zero, so the top card shows what you can
 * still do something about: how many of your bowls are picked, and when the first one kicks
 * off (Grant, 2026-12-13: the "everyone is level" card and its 0 were dinky).
 */
function Kickoff({ mine, slate }) {
  const picked = slate.filter((g) => g.my_pick).length
  const first = slate.map((g) => g.kickoff).filter(Boolean).sort()[0]
  const ms = first ? new Date(first) - Date.now() : 0
  const days = Math.floor(ms / 86400000)
  const hours = Math.floor((ms % 86400000) / 3600000)
  const when = first
    ? new Date(first).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
    : ''
  const all = picked === slate.length
  return (
    <section className="st-you st-kick" aria-label="Before kickoff">
      <span className="st-you__ribbon">{all ? 'All picked' : 'Make your picks'}</span>
      <div className="st-you__line">
        <div className="st-you__who">
          <Avatar name={mine.name} color={mine.color} teamId={mine.team_id} size={50} />
          <div>
            <b>{mine.name}</b>
            <span className="num">
              {picked} of {slate.length} bowls picked
            </span>
          </div>
        </div>
        {ms > 0 && (
          <div className="st-kick__clock">
            <Led className="st-kick__num">{days > 0 ? `${days}d ${hours}h` : `${hours}h`}</Led>
            <small>to kickoff</small>
          </div>
        )}
      </div>
      <div className="st-you__race">
        <span>{first ? `First bowl ${when} ET` : 'Bowls start soon'}</span>
        <div className="st-you__bar">
          <i style={{ width: `${slate.length ? Math.round((picked / slate.length) * 100) : 0}%` }} />
        </div>
      </div>
    </section>
  )
}
