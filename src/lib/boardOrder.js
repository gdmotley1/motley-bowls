/**
 * The Board's two lists (Grant, 2026-12-23): Games is what is on now, then what is still
 * to come, soonest first; Results is every final, the latest kickoff first. Expects rows
 * with the live score already laid over them, so a game changes lists the moment it ends.
 */
const at = (g) => new Date(g.kickoff).getTime()
const soonest = (a, b) => at(a) - at(b) || a.game_id - b.game_id

export function boardLists(games) {
  const open = games.filter((g) => !g.winner_abbr).sort(soonest)
  return {
    games: [...open.filter((g) => g.locked), ...open.filter((g) => !g.locked)],
    results: games.filter((g) => g.winner_abbr).sort((a, b) => soonest(b, a)),
  }
}
