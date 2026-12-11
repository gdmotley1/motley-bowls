import { useEffect, useMemo, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import { Avatar, Spinner } from '../components/ui.jsx'
import Led from '../components/Led.jsx'
import { withLive } from '../lib/espn.js'
import { useLiveScores } from '../lib/useLiveScores.js'
import { weekScore } from '../lib/weekScore.js'

/**
 * The bowl standings as trading cards, the same cards as Motley Pick'em's Season tab
 * (Grant, 2026-12-11: "make a standings tab like we had in ours").
 *
 * Scored exactly as the Board's leaderboard is, by weekScore over the revealed picks with
 * ESPN's live finals laid on top, so the two tabs can never disagree on a rank. Ties share
 * a rank and a gold card: the pool has no tiebreaker.
 */
export default function Standings({ me }) {
  const [slate, setSlate] = useState(null)
  const [rows, setRows] = useState(null)
  const [roster, setRoster] = useState(null)
  const [error, setError] = useState(null)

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

      <div className="scards">
        {score.players.map((p) => (
          <div key={p.id} className={`scard${started && p.points === lead ? ' is-lead' : ''}`}>
            <span className="scard__stage">
              <span className="scard__rank num">{p.rank}</span>
              <Avatar name={p.name} color={p.color} teamId={p.team_id} size={64} />
            </span>
            <span className="scard__name">
              {p.name}
              {p.id === me?.id && <i className="jb-you">You</i>}
            </span>
            <span className="scard__pts">
              <Led>{p.points}</Led>
            </span>
            <span className="scard__foot">
              <span>
                <i className="scard__k">Record</i>
                <b className="num">
                  {p.correct}-{p.played - p.correct}
                </b>
              </span>
              <span>
                <i className="scard__k">Behind</i>
                {/* A dash for first, never a zero: first is who everyone is measured from. */}
                <b className="num">{p.points === lead ? '-' : lead - p.points}</b>
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
