import { liveDown } from './espn.js'
import { useEffect, useState } from 'react'
import { TEAMS } from './bracket.js'

/**
 * The ESPN game behind each Playoff slot whose two teams are known, shaped like a bowl row
 * so the Matchup sheet can open on it (Grant, 2026-12-12: "there's no matchups for those").
 *
 * The bracket slots carry no ESPN id, and the quarterfinals onward are not in the database
 * at all, so each slot is found on ESPN's scoreboard for its kickoff date by its two teams.
 * A slot ESPN has not listed yet simply has no Matchup button.
 */

const SCOREBOARD =
  'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard'

const etDate = (iso) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).replace(/-/g, '')

const ABBR_BY_ID = Object.fromEntries(Object.entries(TEAMS).map(([abbr, t]) => [String(t.id), abbr]))

/** One scoreboard event as the game row the Matchup sheet reads, or null if not our two. */
export function toGame(ev, a, b) {
  const comp = ev?.competitions?.[0]
  const sides = comp?.competitors || []
  const abbrs = sides.map((c) => ABBR_BY_ID[String(c.team?.id)])
  if (!(abbrs.includes(a) && abbrs.includes(b))) return null
  const side = (h) => sides.find((c) => c.homeAway === h)
  const home = side('home')
  const away = side('away')
  const homeAbbr = ABBR_BY_ID[String(home.team.id)]
  const awayAbbr = ABBR_BY_ID[String(away.team.id)]
  // ESPN's line reads "BYU -1.5"; the sheet wants the favorite and the number apart.
  const odds = comp.odds?.[0] || {}
  const m = /^([A-Z&]+)\s+-([\d.]+)$/.exec(odds.details || '')
  const fav = m && ABBR_BY_ID[String(sides.find((c) => c.team?.abbreviation === m[1])?.team?.id)]
  return {
    favorite_abbr: fav || null,
    spread_line: fav ? Number(m[2]) : null,
    over_under: odds.overUnder ?? null,
    game_id: Number(ev.id),
    id: Number(ev.id),
    home_id: String(home.team.id),
    away_id: String(away.team.id),
    home_abbr: homeAbbr,
    away_abbr: awayAbbr,
    home_school: TEAMS[homeAbbr]?.school,
    away_school: TEAMS[awayAbbr]?.school,
    kickoff: ev.date,
    tv: comp.broadcasts?.[0]?.names?.[0] || null,
    neutral_site: !!comp.neutralSite,
    // For the sign over the cards: ESPN's note names the round and the bowl it is played in.
    bowl: comp.notes?.[0]?.headline || 'College Football Playoff',
    venue: comp.venue?.fullName || null,
    // The score, for the game cards (Grant, 2026-12-19: "show the live score instead of
    // just the check mark"). Null until kickoff.
    state: comp.status?.type?.state || ev.status?.type?.state || 'pre',
    status_detail: comp.status?.type?.shortDetail || ev.status?.type?.shortDetail || null,
    down: liveDown(comp),
    home_score: score(home),
    away_score: score(away),
  }
}

const score = (c) => (c?.score == null || c.score === '' ? null : Number(c.score))

// How often to look again while a Playoff game is being played.
const LIVE_MS = 30000

export function usePlayoffGames(slots, world) {
  const [games, setGames] = useState({})
  const [tick, setTick] = useState(0)
  const want = (slots || []).filter((s) => {
    const [a, b] = world?.teams[s.slot] || []
    return a && b && s.kickoff
  })
  const key = want.map((s) => `${s.slot}:${world.teams[s.slot].join('-')}:${s.kickoff}`).join('|')

  useEffect(() => {
    if (!key) return undefined
    let alive = true
    let timer
    const days = [...new Set(want.map((s) => etDate(s.kickoff)))]
    Promise.all(
      days.map((d) =>
        fetch(`${SCOREBOARD}?groups=80&dates=${d}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : { events: [] }))
          .catch(() => ({ events: [] })),
      ),
    ).then((res) => {
      const events = res.flatMap((r) => r.events || [])
      const out = {}
      for (const s of want) {
        const [a, b] = world.teams[s.slot]
        for (const ev of events) {
          const g = toGame(ev, a, b)
          if (g) {
            out[s.slot] = g
            break
          }
        }
      }
      if (!alive) return
      setGames(out)
      // Keep the scores live: look again while any game is on, or has kicked off and is
      // not final yet (ESPN can lag a minute flipping a game to "in").
      const now = Date.now()
      const on = Object.values(out).some(
        (g) => g.state === 'in' || (g.state === 'pre' && Date.parse(g.kickoff) <= now),
      )
      if (on) timer = setTimeout(() => setTick((t) => t + 1), LIVE_MS)
    })
    return () => {
      alive = false
      clearTimeout(timer)
    }
    // `key` stands for slots and world: it changes exactly when a slot's teams do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  return games
}
