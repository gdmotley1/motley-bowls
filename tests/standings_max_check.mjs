// The most each person can still finish with, on the Standings (Grant, 2026-12-28).
import assert from 'node:assert/strict'
import { bracketLeft, bracketStandings, overallStandings } from '../src/lib/bracket.js'
import { SLOTS } from '../src/lib/mock.js'
import { weekScore } from '../src/lib/weekScore.js'

const all = SLOTS.reduce((t, s) => t + s.points, 0)
assert.equal(all, 280)
assert.equal(bracketLeft(SLOTS, []), 280)

// Every round-one game final: 40 points are gone from the pot, whoever called them.
const r1 = SLOTS.filter((s) => s.round === 'R1')
const results = r1.map((s) => ({ round: 'R1', winner: s.team_a, loser: s.team_b }))
assert.equal(bracketLeft(SLOTS, results), 240)

// Three bowls worth 1 to 3: one final, one live, one to come.
const game = (id, locked, winner_abbr = null) => ({ game_id: id, locked, winner_abbr })
const games = [game(1, true, 'A'), game(2, true), game(3, false)]
const roster = [1, 2, 3].map((id) => ({ id, name: `P${id}` }))
const pick = (player_id, game_id, pick_abbr, confidence) => ({ player_id, game_id, pick_abbr, confidence })
const rows = [pick(1, 1, 'A', 3), pick(1, 2, 'C', 1), pick(2, 1, 'B', 3), pick(2, 2, 'C', 2), pick(3, 1, 'A', 1), pick(3, 2, 'C', 3)]
const score = weekScore(games, rows, roster)

// P1 called every round-one game, P2 called none, P3 has no bracket row at all.
const br = bracketStandings(SLOTS, [
  { id: 1, name: 'P1', picks: Object.fromEntries(r1.map((s) => [s.slot, s.team_a])) },
  { id: 2, name: 'P2', picks: Object.fromEntries(r1.map((s) => [s.slot, s.team_b])) },
], results)
const by = Object.fromEntries(overallStandings(score.players, br, 240).map((p) => [p.id, p]))
assert.deepEqual([by[1].points, by[1].max], [43, 6 + 40 + 240])
assert.deepEqual([by[2].points, by[2].max], [0, 3 + 0 + 240]) // lost their 3
assert.deepEqual([by[3].points, by[3].max], [1, 6 + 0 + 240]) // open rounds count unpicked

// With everything decided, max is exactly the points.
const win = Object.fromEntries(SLOTS.map((s) => [s.slot, null]))
const done = []
for (const s of [...SLOTS].sort((a, b) => a.ord - b.ord)) {
  const a = s.team_a ?? win[s.feed_a]
  const b = s.team_b ?? win[s.feed_b]
  win[s.slot] = a
  done.push({ round: s.round, winner: a, loser: b })
}
assert.equal(bracketLeft(SLOTS, done), 0)
const over = weekScore(games.map((g) => ({ ...g, locked: true, winner_abbr: 'C' })), [...rows, pick(1, 3, 'C', 2), pick(2, 3, 'D', 1), pick(3, 3, 'C', 2)], roster)
for (const p of overallStandings(over.players, bracketStandings(SLOTS, [], done), 0)) assert.equal(p.max, p.points)
console.log('ok')
