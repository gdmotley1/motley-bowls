import { useEffect, useMemo, useState } from 'react'
import { fetchPlayoffResults, playoffResults } from './espn.js'

/**
 * Every finished Playoff game, from the database and straight from ESPN, once the bracket
 * has locked. Shared by the Playoff tab and the Standings, which counts bracket points too
 * (Grant, 2026-12-11), so the two can never disagree. Polls every five minutes while open.
 */
export function usePlayoffResults(bracket) {
  const [espn, setEspn] = useState(null)
  const locked = !!bracket?.locked

  useEffect(() => {
    if (!locked) return undefined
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
  }, [locked])

  return useMemo(() => playoffResults(bracket?.results || [], espn), [bracket, espn])
}
