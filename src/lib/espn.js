/**
 * Live scores and live grading, read straight from ESPN by the phone.
 *
 * The database is only ever as fresh as the sync job, and GitHub does not honour the
 * every-15-minutes schedule in .github/workflows/sync.yml: on the Thursday of week 1 it
 * ran at 22:42 and then not again until 00:25, so the Colorado game sat on the board at
 * 0-0 for the whole first half. Rather than fight the scheduler, the client asks ESPN
 * itself. The scoreboard endpoint needs no key, sends CORS headers, and costs nothing.
 *
 * Display only. The winner written to Postgres is still the sync job's to write, and
 * `liveWinner` always defers to it when it is there. If this file fails entirely the
 * board falls back to the last synced score and nothing breaks.
 */

const SCOREBOARD =
  'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard'

/**
 * ESPN files games under their Eastern date, so a Thursday 8pm kickoff is the 3rd even
 * though it is already the 4th in UTC. Taking the UTC date here would miss every night
 * game by a day.
 */
const etDate = (iso) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).replace(/-/g, '')

/**
 * The days still worth asking about: a game that has kicked off and whose result we do
 * not already have, either from the database or from an earlier poll.
 *
 * A final score never changes, so once a day is settled it never needs fetching again.
 * This matters because the payload is not small: gzipped, the whole week is 81KB and a
 * Saturday alone is 64KB, against 12KB for a Thursday night. Asking only for the days
 * still in play keeps a Thursday poll at 12KB and stops the polling altogether once the
 * last game is over.
 */
export function pendingDates(games, previous) {
  const now = Date.now()
  const days = new Set()
  for (const g of games || []) {
    if (!g.kickoff) continue
    if (new Date(g.kickoff).getTime() > now) continue
    if (g.winner_abbr) continue
    if (previous?.get(String(g.game_id))?.completed) continue
    days.add(etDate(g.kickoff))
  }
  return [...days].sort()
}

/**
 * Map of ESPN event id to the live line, keyed as a string, carrying forward everything
 * already known so a narrowed fetch never drops a result we had.
 *
 * `games.id` in Postgres IS the ESPN event id, so the merge is a straight lookup with no
 * matching heuristics. Games that have not kicked off are skipped, so an unplayed game
 * keeps the kickoff time the database gave it rather than showing a meaningless 0-0.
 */
export async function fetchLiveScores(games, previous) {
  const days = pendingDates(games, previous)
  if (!days.length) return previous || new Map()

  /* One request per day, never a range. ESPN answers "dates=20261215-20261216" with a 400
     ("Failed to get events endpoint"), and since that was swallowed below, the Board and
     the Standings froze on 2026-12-16 the moment two days had games outstanding. A day
     that fails is skipped; only all of them failing is an error. */
  const settled = await Promise.allSettled(
    days.map(async (d) => {
      const res = await fetch(`${SCOREBOARD}?groups=80&dates=${d}`)
      if (!res.ok) throw new Error(`ESPN scoreboard ${d}: HTTP ${res.status}`)
      return res.json()
    }),
  )
  const ok = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  if (!ok.length) throw settled[0].reason

  const out = new Map(previous || [])
  for (const ev of ok.flatMap((data) => data.events || [])) {
    const comp = ev.competitions?.[0]
    const status = comp?.status?.type
    if (!comp || !status || status.state === 'pre') continue

    const scoreFor = (side) => {
      const n = Number(comp.competitors?.find((c) => c.homeAway === side)?.score)
      return Number.isFinite(n) ? n : null
    }

    out.set(String(ev.id), {
      away_score: scoreFor('away'),
      home_score: scoreFor('home'),
      // "11:34 - 4th" rather than "11:34 - 4th Quarter": the chip is a phone wide.
      status_detail: status.shortDetail || status.detail || null,
      down: liveDown(comp),
      completed: !!status.completed,
    })
  }
  return out
}

/**
 * The winner to show: whatever the database has graded, else what the final score says.
 *
 * Returns null while a game is unfinished, so callers never have to guess. Deliberately
 * returns the abbreviation off the game row rather than off the ESPN payload, so a
 * difference in how the two spell a team can never produce a winner that matches nobody's
 * pick. A tie returns null; college football does not have them, and inventing a winner
 * from one would be worse than showing nothing.
 */
export function liveWinner(game, live) {
  if (game.winner_abbr) return game.winner_abbr
  const l = live?.get(String(game.game_id))
  if (!l?.completed) return null
  if (l.home_score == null || l.away_score == null) return null
  if (l.home_score === l.away_score) return null
  return l.home_score > l.away_score ? game.home_abbr : game.away_abbr
}

/**
 * The down and where the ball is, for the live scorebug: { down: '2nd & 8', spot: 'UNM 47' }.
 * ESPN drops it between plays, on kickoffs and at the half, so null is normal.
 */
export function liveDown(comp) {
  const s = comp?.situation
  if (!(s?.down > 0) || !s.shortDownDistanceText) return null
  return { down: s.shortDownDistanceText, spot: s.possessionText || null }
}

/** A game row with the live score, status and winner laid over the database values. */
export function withLive(game, live) {
  const l = live?.get(String(game.game_id))
  if (!l) return game
  return {
    ...game,
    away_score: l.away_score ?? game.away_score,
    home_score: l.home_score ?? game.home_score,
    status_detail: l.status_detail || game.status_detail,
    down: l.down ?? null,
    winner_abbr: liveWinner(game, live),
  }
}

/* ------------------------------------------------------------------ the Playoff */

/* The Eastern dates the 2026 Playoff is played on. Only days already reached are asked for. */
const PLAYOFF_DAYS = ['20261218', '20261219', '20261230', '20261231', '20270101', '20270114', '20270115', '20270125']

const roundOf = (headline = '') =>
  /national championship/i.test(headline) ? 'F'
    : /semifinal/i.test(headline) ? 'SF'
      : /quarterfinal/i.test(headline) ? 'QF'
        : /first round/i.test(headline) ? 'R1'
          : null

/**
 * Every finished Playoff game straight from ESPN: [{ round, winner, loser }], by
 * abbreviation, the same shape bowl_get_bracket returns from the database. Quarterfinals
 * onward are not in the database at all until their teams are known, so the bracket is
 * graded here first and the database only ever confirms it. A day with every game final
 * is kept in `settled` and never fetched again.
 */
export async function fetchPlayoffResults(settled = new Map()) {
  const today = etDate(new Date().toISOString())
  const days = PLAYOFF_DAYS.filter((d) => d <= today && !settled.has(d))
  const out = new Map(settled)
  for (const day of days) {
    const res = await fetch(`${SCOREBOARD}?seasontype=3&groups=80&dates=${day}`)
    if (!res.ok) continue
    const data = await res.json()
    const finals = []
    let open = false
    for (const ev of data.events || []) {
      const comp = ev.competitions?.[0]
      const round = roundOf(comp?.notes?.[0]?.headline)
      if (!comp || !round) continue
      if (!comp.status?.type?.completed) {
        open = true
        continue
      }
      const [w, l] = [...(comp.competitors || [])].sort((a, b) => (b.winner ? 1 : 0) - (a.winner ? 1 : 0))
      if (w?.winner) finals.push({ round, winner: w.team?.abbreviation, loser: l?.team?.abbreviation })
    }
    out.delete(`${day}:live`)
    out.set(open ? `${day}:live` : day, finals)
  }
  return out
}

/** Flatten fetchPlayoffResults and the database's own results into one list, deduped. */
export function playoffResults(fromDb = [], fromEspn) {
  const seen = new Set()
  const all = [...fromDb]
  for (const list of fromEspn?.values() || []) all.push(...list)
  return all.filter((r) => {
    const key = `${r.round}:${r.winner}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
