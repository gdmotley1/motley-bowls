// Runs fetchLiveScores against a fake ESPN that behaves like the real one on 2026-12-16:
// one day at a time works, a date range is a 400. Exits non-zero on any failure.
import { fetchLiveScores } from '../src/lib/espn.js'

const day = (id, home, away) => ({
  id, competitions: [{
    status: { type: { state: 'post', completed: true, shortDetail: 'Final' } },
    competitors: [{ homeAway: 'home', score: String(home) }, { homeAway: 'away', score: String(away) }],
  }],
})
const ESPN = {
  20261215: [day('1', 29, 23), day('2', 44, 35)],
  20261216: [day('3', 38, 7)],
}
const asked = []
globalThis.fetch = async (url) => {
  const d = new URL(url).searchParams.get('dates')
  asked.push(d)
  if (!/^\d{8}$/.test(d)) return { ok: false, status: 400, json: async () => ({ code: 400 }) }
  return { ok: true, status: 200, json: async () => ({ events: ESPN[d] || [] }) }
}

const games = [
  { game_id: 1, kickoff: '2026-12-15T22:30:00Z', winner_abbr: null },
  { game_id: 2, kickoff: '2026-12-16T02:00:00Z', winner_abbr: null }, // 9pm ET on the 15th
  { game_id: 3, kickoff: '2026-12-17T00:30:00Z', winner_abbr: null }, // 7:30pm ET on the 16th
]
const live = await fetchLiveScores(games, null)
const fail = (m) => { console.error('FAIL:', m); process.exit(1) }
if (asked.some((d) => d.includes('-'))) fail(`asked ESPN for a range: ${asked}`)
for (const id of ['1', '2', '3']) if (!live.get(id)?.completed) fail(`no final for game ${id}`)
if (live.get('3').home_score !== 38) fail('wrong score for game 3')

// One day failing must not blank the others.
globalThis.fetch = async (url) => {
  const d = new URL(url).searchParams.get('dates')
  if (d === '20261215') throw new Error('network')
  return { ok: true, status: 200, json: async () => ({ events: ESPN[d] || [] }) }
}
const partial = await fetchLiveScores(games, null)
if (!partial.get('3')?.completed) fail('one bad day blanked the rest')
console.log('ok: one request per day, all three finals, a bad day skipped')
