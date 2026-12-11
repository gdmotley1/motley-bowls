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
  const [error, setError] = useState(null)
  const teams = useTeams()
  const teamOf = useCallback((id) => teams?.find((t) => t.id === id), [teams])

  useEffect(() => {
    let alive = true
    Promise.all([api.getSlate(), api.getBoard(), api.listEntries()])
      .then(([s, b, e]) => {
        if (!alive) return
        setSlate(s)
        setRows(b)
        setRoster(e)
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

  if (error) return <p className="err">{error}</p>
  if (!score) return <Spinner />

  const lead = score.best
  const started = score.graded > 0

  return (
    <div className="jb standings">
      <div className="jb-strip">
        <span>Standings</span>
        <span className="num">
          {score.graded}/{score.slateSize} final
        </span>
      </div>

      {!started && (
        <p className="notice">
          Points start counting when the first bowl goes final, Tuesday night. Everyone is
          level until then.
        </p>
      )}

      {/* A list, not cards, so it still reads with thirty entries (Grant, 2026-12-11). The
          rows are the Board's leaderboard rows, with the record and how far behind under
          the name. */}
      <section className="jb-panel jb-panel--crowd st-list" aria-label="Standings">
        {score.players.map((p) => (
          <div
            key={p.id}
            className={`jb-row st-row${started && p.points === lead ? ' is-lead' : ''}${p.id === me?.id ? ' is-me' : ''}`}
            style={{ '--jb-team': schoolPanel(teamOf(p.team_id), p.color) }}
          >
            <span className="jb-rank num">{p.rank}</span>
            <Avatar name={p.name} color={p.color} teamId={p.team_id} size={34} />
            <span className="jb-who">
              <b>
                {p.name}
                {p.id === me?.id && <i className="jb-you">You</i>}
              </b>
              <span className="num">
                {p.correct}-{p.played - p.correct}
                {' · '}
                {/* "Leader" for first, never "0 behind". */}
                {p.points === lead ? 'Leader' : `${lead - p.points} behind`}
              </span>
            </span>
            <Led className="jb-pts">{p.points}</Led>
          </div>
        ))}
      </section>
    </div>
  )
}
