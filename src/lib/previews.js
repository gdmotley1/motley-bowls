/**
 * The matchup previews: static/data/previews.json, built by scripts/build_previews.py.
 * ESPN's season leaders and points per game, plus the researched history (blurb, all-time
 * series, bowl records, fun facts), every fact of which carries two sources in
 * inputs/previews/. One fetch per app load, shared by every sheet.
 */
let pending = null

export function fetchPreviews() {
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}data/previews.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => {
        pending = null
        return {}
      })
  }
  return pending
}

/** "South Carolina leads 15-5", "Series tied 3-3-1", or "First meeting". */
export function seriesLine(s, away, home) {
  if (!s) return null
  if (s.meetings === 0) return 'First ever meeting'
  const t = s.ties ? ` (${s.ties} tie${s.ties > 1 ? 's' : ''})` : ''
  if (s.away_wins === s.home_wins) return `Series tied, ${s.away_wins} wins each${t}`
  const [lead, hi, lo] =
    s.away_wins > s.home_wins ? [away, s.away_wins, s.home_wins] : [home, s.home_wins, s.away_wins]
  // Never "leads 2-0": it read as a game score (Grant, 2026-12-13).
  if (lo === 0 && !s.ties) {
    if (hi === 1) return `${lead} won the only meeting`
    if (hi === 2) return `${lead} has won both meetings`
    return `${lead} has won all ${hi} meetings`
  }
  return `${lead} has won ${hi} of ${s.meetings}${t}`
}

/** "Last met in 2021: South Carolina won 20-17" (in the Gator Bowl, when it was one). */
export function lastMeeting(s) {
  const l = s?.last
  if (!l) return null
  return `Last met in ${l.season}: ${l.winner} won ${l.score}${l.bowl ? ` in the ${l.bowl}` : ''}`
}

/** "2023 Birmingham Bowl" over "Lost to Virginia Tech 41-24". */
export function lastBowl(l) {
  if (!l) return null
  if (l.label) return { title: l.label, result: null }
  const verb = l.result === 'W' ? 'Beat' : l.result === 'T' ? 'Tied' : 'Lost to'
  return { title: `${l.season} ${l.bowl}`, result: `${verb} ${l.opponent} ${l.score}` }
}

/**
 * The Playoff previews: static/data/cfp_previews.json, built by
 * scripts/build_cfp_previews.py, rebuilt every day through the Playoff. Keyed by the PAIR
 * of teams rather than an ESPN event, so a semifinal written before it was set is there the
 * moment it is. No-store: a day-old copy is the thing this file exists to avoid.
 */
let cfpPending = null

export function fetchCfpPreviews() {
  if (!cfpPending) {
    cfpPending = fetch(`${import.meta.env.BASE_URL}data/cfp_previews.json`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => {
        cfpPending = null
        return {}
      })
  }
  return cfpPending
}

/**
 * One Playoff game's preview, turned to the game's away and home sides so it reads exactly
 * like a bowl's. Null when the pair has no write-up yet.
 */
export function cfpPreview(all, game) {
  const ids = [String(game.away_id), String(game.home_id)]
  const key = [...ids].sort((x, y) => Number(x) - Number(y)).join('-')
  const p = all?.pairs?.[key]
  if (!p) return null
  const [away, home] = ids
  const s = p.series
  const team = (id) => all.teams?.[id] || {}
  return {
    tape: { away: team(away).tape, home: team(home).tape },
    lastGame: { away: team(away).last, home: team(home).last },
    story: {
      blurb: p.blurb,
      series: s && {
        meetings: s.meetings,
        away_wins: s.wins[away] ?? 0,
        home_wins: s.wins[home] ?? 0,
        ties: s.ties,
        last: s.last,
      },
      facts: p.facts || [],
    },
  }
}

/** "Beat Indiana 31-21" / "Lost to Ohio State 28-14", from a last-game record. */
export function lastGameLine(l) {
  if (!l) return null
  return `${l.result === 'W' ? 'Beat' : 'Lost to'} ${l.opponent} ${l.score}`
}
