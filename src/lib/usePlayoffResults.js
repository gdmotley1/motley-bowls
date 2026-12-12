import { useEffect, useMemo, useState } from 'react'
import { fetchPlayoffResults, playoffResults } from './espn.js'

/**
 * Every finished Playoff game, from the database and straight from ESPN. Since 2026-12-11
 * the rounds open off these (one round at a time), so it runs as soon as the bracket has
 * loaded, not only once something locks. Shared by the Playoff tab and the Standings, so the
 * two can never disagree. Polls every five minutes while open.
 */
export function usePlayoffResults(bracket) {
  const [espn, setEspn] = useState(null)

  useEffect(() => {
    if (!bracket) return undefined
    let alive = true
    let known = new Map()
    let t = null
    const tick = async () => {
      try {
        known = await fetchPlayoffResults(known)
        if (alive) setEspn(known)
      } catch {
        /* the database's results stand */
      }
      if (alive) t = setTimeout(tick, 300000)
    }
    tick()
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [!!bracket])

  return useMemo(() => playoffResults(bracket?.results || [], espn), [bracket, espn])
}
