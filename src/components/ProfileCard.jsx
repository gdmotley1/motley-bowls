import { useEffect, useMemo, useState } from 'react'
import * as api from '../lib/api.js'
import { Avatar } from './ui.jsx'
import { withLive } from '../lib/espn.js'
import { useLiveScores } from '../lib/useLiveScores.js'
import { weekScore } from '../lib/weekScore.js'
import { schoolPanel } from '../lib/schoolField.js'
import { useTeams } from '../lib/teams.js'
import { bracketStandings, overallStandings } from '../lib/bracket.js'
import { usePlayoffResults } from '../lib/usePlayoffResults.js'

/**
 * Your trading card at the top of the profile sheet (Grant, 2026-12-13, option A): your
 * logo on a lit stage, your name on a bar in your school's color, and the foot your place,
 * points and record, scored exactly as Standings scores them. Mounted only while the sheet
 * is open, so the live-score poll runs only then.
 */
export default function ProfileCard({ me }) {
  const [data, setData] = useState(() => {
    const slate = api.peek('slate'), rows = api.peek('board'), roster = api.peek('entries')
    return slate && rows && roster ? { slate, rows, roster, bracket: api.peek('bracket') ?? null } : null
  })
  const teams = useTeams()
  useEffect(() => {
    let alive = true
    Promise.all([api.getSlate(), api.getBoard(), api.listEntries(), api.getBracket().catch(() => null)])
      .then(([slate, rows, roster, bracket]) => alive && setData({ slate, rows, roster, bracket }))
      .catch(() => alive && setData(false))
    return () => {
      alive = false
    }
  }, [])

  const live = useLiveScores(data?.slate)
  const playoff = usePlayoffResults(data?.bracket)
  const mine = useMemo(() => {
    if (!data) return null
    const games = live ? data.slate.map((g) => withLive(g, live)) : data.slate
    const score = weekScore(games, data.rows, data.roster)
    const br = data.bracket?.locked ? bracketStandings(data.bracket.slots, data.bracket.entries, playoff) : []
    const started = games.some((g) => g.winner_abbr)
    const p = overallStandings(score.players, br).find((x) => x.id === me.id)
    return p ? { ...p, started } : null
  }, [data, live, playoff, me.id])

  const team = teams?.find((t) => String(t.id) === String(me.team_id))
  const stats = [
    ['Place', mine?.started ? ordinal(mine.rank) : '–'],
    ['Points', mine ? mine.points : '–', true],
    ['Record', mine ? `${mine.correct}-${mine.played - mine.correct}` : '–'],
  ]

  return (
    <section className="pcard" style={{ '--jb-team': schoolPanel(team, me.color || '#3a414c') }}>
      <div className="pcard__stage">
        <Avatar name={me.name} color={me.color} teamId={me.team_id} size={92} />
      </div>
      <div className="pcard__bar">
        <b className={me.name.length > 9 ? 'is-long' : ''}>{me.name}</b>
        {me.is_admin && <span className="pcard__tag">Commish</span>}
      </div>
      <div className="pcard__foot">
        {stats.map(([k, v, gold]) => (
          <div key={k}>
            <small>{k}</small>
            <span className={gold ? 'is-gold' : ''}>{v}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function ordinal(n) {
  const t = n % 100
  if (t >= 11 && t <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`
}
