import assert from 'node:assert/strict'
import { boardLists } from '../src/lib/boardOrder.js'
const g = (game_id, kickoff, locked, winner_abbr = null) => ({ game_id, kickoff, locked, winner_abbr })
const rows = [
  g(5, '2026-12-26T17:00Z', false),
  g(1, '2026-12-15T22:30Z', true, 'TLSA'),
  g(4, '2026-12-24T19:30Z', false),
  g(3, '2026-12-24T00:30Z', true),
  g(2, '2026-12-23T22:30Z', true, 'AFA'),
  g(6, '2026-12-24T02:00Z', true),
]
const ids = (l) => l.map((x) => x.game_id)
const out = boardLists(rows)
assert.deepEqual(ids(out.games), [3, 6, 4, 5])
assert.deepEqual(ids(out.results), [2, 1])
assert.deepEqual(ids(rows), [5, 1, 4, 3, 2, 6]) // the caller's array is left alone
// a live game that ends moves over, to the top of Results
assert.deepEqual(ids(boardLists(rows.map((x) => (x.game_id === 3 ? { ...x, winner_abbr: 'STAN' } : x))).results), [3, 2, 1])
// a late kickoff (locked by schedule) never sinks under an upcoming one
assert.deepEqual(boardLists([]), { games: [], results: [] })
console.log('ok')
