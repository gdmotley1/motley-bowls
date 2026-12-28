/**
 * The Playoff bracket's rules, kept out of the screen so the gate can test them.
 *
 * The slots themselves come from the database (bowl_bracket_slots, migration 003) so the
 * server and the phone agree on who can play whom. This file only knows how to walk them.
 */

/* The twelve teams, as ESPN seeded them. School names come from the team library when it
   has loaded; these are the fallback so the bracket never shows a bare abbreviation. */
export const TEAMS = {
  UGA: { id: 61, seed: 1, school: 'Georgia' },
  UTAH: { id: 254, seed: 2, school: 'Utah' },
  ND: { id: 87, seed: 3, school: 'Notre Dame' },
  WAKE: { id: 154, seed: 4, school: 'Wake Forest' },
  TEX: { id: 251, seed: 5, school: 'Texas' },
  TENN: { id: 2633, seed: 6, school: 'Tennessee' },
  MIA: { id: 2390, seed: 7, school: 'Miami' },
  BYU: { id: 252, seed: 8, school: 'BYU' },
  IU: { id: 84, seed: 9, school: 'Indiana' },
  TTU: { id: 2641, seed: 10, school: 'Texas Tech' },
  IOWA: { id: 2294, seed: 11, school: 'Iowa' },
  BOIS: { id: 68, seed: 12, school: 'Boise State' },
}

/* Two words each, so the four tabs are one size and centred (Grant, 2026-12-11). */
export const ROUNDS = [
  { id: 'R1', top: 'First', bottom: 'round', title: 'First round' },
  { id: 'QF', top: 'Quarter', bottom: 'finals', title: 'Quarterfinals' },
  { id: 'SF', top: 'Semi', bottom: 'finals', title: 'Semifinals' },
  { id: 'F', top: 'Title', bottom: 'game', title: 'National title' },
]

/**
 * The bracket as it really stands, from the finished games: the two teams in each slot
 * where known and each slot's winner. Since 2026-12-11 the Playoff is picked one round at a
 * time (James, through Grant), so a pick is always on two real teams, never a guess at who
 * will get there. results: [{ round, winner, loser }].
 */
export function bracketWorld(slots, results) {
  const teams = {}
  const winner = {}
  for (const s of [...slots].sort((x, y) => x.ord - y.ord)) {
    const a = s.team_a ?? winner[s.feed_a] ?? null
    const b = s.team_b ?? winner[s.feed_b] ?? null
    teams[s.slot] = [a, b]
    const r = a && b && results.find((x) => x.round === s.round && (x.winner === a || x.winner === b))
    if (r) winner[s.slot] = r.winner
  }
  return { teams, winner }
}

/** A round opens once every game of the round before it is final. The first is always open. */
export function roundOpen(slots, world, round) {
  const i = ROUNDS.findIndex((r) => r.id === round)
  if (i <= 0) return true
  const prev = ROUNDS[i - 1].id
  return slots.filter((s) => s.round === prev).every((s) => world.winner[s.slot])
}

/** A slot is shut from its kickoff on, whatever the server last said. */
export const slotLocked = (s, at = Date.now()) =>
  !!s.locked || (!!s.locks_at && at >= Date.parse(s.locks_at))

/** How many of a round's games still need a pick. */
export const leftIn = (slots, picks, round) =>
  slots.filter((s) => s.round === round && !picks[s.slot]).length

/**
 * What a bracket has earned and could still earn.
 *
 * A pick in a round is right when that team won a game in that round. Every team plays at
 * most once a round and a pick can only sit in its own half, so no game mapping is needed.
 * A pick is dead once its team has lost anywhere. results: [{ round, winner, loser }].
 */
export function scoreBracket(slots, picks, results) {
  const won = new Set(results.map((r) => `${r.round}:${r.winner}`))
  const out = new Set(results.map((r) => r.loser))
  let points = 0
  let max = 0
  let correct = 0
  let decided = 0
  const marks = {}
  for (const s of slots) {
    const p = picks?.[s.slot]
    if (!p) continue
    if (won.has(`${s.round}:${p}`)) {
      points += s.points
      max += s.points
      correct += 1
      decided += 1
      marks[s.slot] = 'right'
    } else if (out.has(p)) {
      decided += 1
      marks[s.slot] = 'wrong'
    } else {
      max += s.points
    }
  }
  return { points, max, correct, decided, marks }
}

/**
 * Playoff points still to be won, the same for everyone: every slot without a winner. Not
 * scoreBracket's max, which only counts picks it can see. Rounds are picked one at a time
 * and other people's picks are hidden until kickoff, so an open slot with no visible pick
 * is still points that person can get.
 */
export function bracketLeft(slots, results) {
  const { winner } = bracketWorld(slots, results)
  return slots.reduce((t, s) => (winner[s.slot] ? t : t + s.points), 0)
}

/** Everyone's brackets ranked by points, ties sharing a rank (the pool has no tiebreaker). */
export function bracketStandings(slots, entries, results) {
  const rows = entries
    .map((e) => ({ ...e, ...scoreBracket(slots, e.picks || {}, results) }))
    .sort((a, b) => b.points - a.points || b.max - a.max || a.name.localeCompare(b.name))
  rows.forEach((r, i) => {
    r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1
  })
  return rows
}

/**
 * The overall standings: bowl confidence points plus bracket points, March Madness style,
 * 10 / 20 / 40 / 80 a correct pick and no confidence (Grant, 2026-12-11). Bracket picks
 * count in the record too, once their game is decided. players is weekScore's list;
 * bracketRows is bracketStandings' (empty before the lock, when nobody's bracket can have
 * earned anything yet). Ties share a rank: the pool has no tiebreaker.
 *
 * max is the most each person can still finish with: their bowl max from weekScore, their
 * bracket points, and left (bracketLeft).
 */
export function overallStandings(players, bracketRows, left = 0) {
  const br = new Map((bracketRows || []).map((r) => [r.id, r]))
  const rows = players
    .map((p) => {
      const b = br.get(p.id)
      return {
        ...p,
        bowl: p.points,
        bracket: b?.points || 0,
        points: p.points + (b?.points || 0),
        max: p.max + (b?.points || 0) + left,
        correct: p.correct + (b?.correct || 0),
        played: p.played + (b?.decided || 0),
      }
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
  rows.forEach((r, i) => {
    r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1
  })
  return rows
}
