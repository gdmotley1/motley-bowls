/**
 * An in-memory stand-in for the bowl_ RPCs, for building and showing the UI with no
 * database. Same names, same row shapes, same refusals, so a screen that works here
 * works against Supabase.
 *
 * ?demo=1                 the real bowl card, nothing kicked off, a dozen made-up entries
 * ?demo=1&at=2026-12-27   pretend it is that date: earlier bowls are locked, revealed and
 *                         graded with invented scores, so the Board has something to show
 *
 * Nothing here is ever written anywhere but this tab's memory.
 */

/* Schools for the demo players, as real players pick one at sign-up: the standings and the
   Board show logos, not initials. One is left without, as someone who skipped would be. */
const DEMO_TEAMS = ['164', '61', '333', '57', '2', '245', '228', '99', '251', '194', '30', null]
const FAKE = ['Grant', 'James', 'Parker', 'Nicole', 'Aunt Sue', 'Uncle Rick', 'Cousin Jake',
  'Mamaw', 'Tyler M', 'Brooke', 'Dale', 'Kaylee']
const COLORS = ['#B85C1F', '#1F6F4A', '#2E5C8A', '#8A2E4F', '#6B4FA0', '#A07A1F',
  '#1F7A80', '#9E3B2E', '#4A6B1F', '#5C5C8A', '#80601F', '#2E7A5C']

const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null
const AT = params?.get('at') ? new Date(`${params.get('at')}T12:00:00-05:00`).getTime() : null
const now = () => AT ?? Date.now()

/* A seeded random, so a reload shows the same demo. */
function rng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

let state = null

/* bowl_bracket_slots as migrations 003, 004 and 005 leave it. tests/test_smoke.py holds the two equal. */
export const SLOTS = [
  { slot: 'R1A', round: 'R1', ord: 1, team_a: 'IU', team_b: 'BYU', feed_a: null, feed_b: null, points: 10, label: 'At BYU', kickoff: '2026-12-19T01:00:00Z' },
  { slot: 'R1B', round: 'R1', ord: 2, team_a: 'BOIS', team_b: 'TEX', feed_a: null, feed_b: null, points: 10, label: 'At Texas', kickoff: '2026-12-19T20:30:00Z' },
  { slot: 'R1C', round: 'R1', ord: 3, team_a: 'TTU', team_b: 'MIA', feed_a: null, feed_b: null, points: 10, label: 'At Miami', kickoff: '2026-12-20T00:30:00Z' },
  { slot: 'R1D', round: 'R1', ord: 4, team_a: 'IOWA', team_b: 'TENN', feed_a: null, feed_b: null, points: 10, label: 'At Tennessee', kickoff: '2026-12-19T17:00:00Z' },
  { slot: 'QFA', round: 'QF', ord: 5, team_a: 'UGA', team_b: null, feed_a: null, feed_b: 'R1A', points: 20, label: 'Peach Bowl', kickoff: '2027-01-01T21:00:00Z' },
  { slot: 'QFB', round: 'QF', ord: 6, team_a: 'WAKE', team_b: null, feed_a: null, feed_b: 'R1B', points: 20, label: 'Rose Bowl', kickoff: '2027-01-02T01:00:00Z' },
  { slot: 'QFC', round: 'QF', ord: 7, team_a: 'UTAH', team_b: null, feed_a: null, feed_b: 'R1C', points: 20, label: 'Fiesta Bowl', kickoff: '2026-12-31T00:30:00Z' },
  { slot: 'QFD', round: 'QF', ord: 8, team_a: 'ND', team_b: null, feed_a: null, feed_b: 'R1D', points: 20, label: 'Cotton Bowl', kickoff: '2027-01-01T17:00:00Z' },
  { slot: 'SFA', round: 'SF', ord: 9, team_a: null, team_b: null, feed_a: 'QFA', feed_b: 'QFB', points: 40, label: 'Semifinal', kickoff: '2027-01-15T00:30:00Z' },
  { slot: 'SFB', round: 'SF', ord: 10, team_a: null, team_b: null, feed_a: 'QFC', feed_b: 'QFD', points: 40, label: 'Semifinal', kickoff: '2027-01-15T00:30:00Z' },
  { slot: 'F', round: 'F', ord: 11, team_a: null, team_b: null, feed_a: 'SFA', feed_b: 'SFB', points: 80, label: 'National Championship', kickoff: '2027-01-26T00:30:00Z' },
]
const SEED = { UGA: 1, UTAH: 2, ND: 3, WAKE: 4, TEX: 5, TENN: 6, MIA: 7, BYU: 8, IU: 9, TTU: 10, IOWA: 11, BOIS: 12 }
const sideOf = (s, p) => [s.team_a ?? p[s.feed_a], s.team_b ?? p[s.feed_b]]
/* Fill a bracket slot by slot, the better seed winning about two times in three. */
function fillBracket(r) {
  const p = {}
  for (const s of SLOTS) {
    const [a, b] = sideOf(s, p)
    const [hi, lo] = SEED[a] < SEED[b] ? [a, b] : [b, a]
    p[s.slot] = r() < 0.66 ? hi : lo
  }
  return p
}

/* The demo's stand-in for bowl_apply_auto_picks() (migration 006): any entry that existed
   at kickoff and has no pick on a bowl that has started gets the favourite, at the lowest
   value it has not used. Seeded entries count as having joined before everything. */
function autoFill(s) {
  const n = s.games.length
  for (const g of [...s.games].sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff))) {
    if (new Date(g.kickoff).getTime() > now()) continue
    for (const e of s.entries) {
      if (e.created_at && e.created_at > new Date(g.kickoff).getTime()) continue
      if (s.picks.some((p) => p.entry_id === e.id && p.game_id === g.id)) continue
      const used = new Set(s.picks.filter((p) => p.entry_id === e.id).map((p) => p.confidence))
      let v = 1
      while (v <= n && used.has(v)) v += 1
      if (v > n) continue
      s.picks.push({ entry_id: e.id, game_id: g.id, pick_abbr: g.favorite_abbr || g.home_abbr, confidence: v, auto: true })
    }
  }
}

async function load() {
  if (state) return state
  const res = await fetch(`${import.meta.env.BASE_URL}data/bowls.json`)
  const all = await res.json()
  const games = all.filter((g) => !g.playoff)
  const rand = rng(7)

  // Invent a final for every game that has "kicked off" under ?at=, favourite winning
  // about two times in three.
  for (const g of games) {
    if (new Date(g.kickoff).getTime() > now()) continue
    const favWins = rand() < 0.66
    const fav = g.favorite_abbr || g.home_abbr
    const winner = favWins ? fav : fav === g.home_abbr ? g.away_abbr : g.home_abbr
    const hi = 24 + Math.floor(rand() * 21)
    const lo = hi - 1 - Math.floor(rand() * 17)
    g.state = 'post'
    g.winner_abbr = winner
    g.home_score = winner === g.home_abbr ? hi : lo
    g.away_score = winner === g.away_abbr ? hi : lo
    g.status_detail = 'Final'
  }

  const entries = FAKE.map((name, i) => ({
    id: i + 1, name, pin: '1234', is_admin: i < 2, color: COLORS[i % COLORS.length], team_id: DEMO_TEAMS[i] ?? null,
  }))

  // Everyone but entry 1 has a full card: favourites mostly, sorted by spread with noise.
  const picks = []
  entries.slice(1).forEach((e, k) => {
    const r = rng(100 + k)
    const sorted = [...games]
      .map((g) => {
        const dog = r() < 0.3
        const fav = g.favorite_abbr || g.home_abbr
        const pick = dog ? (fav === g.home_abbr ? g.away_abbr : g.home_abbr) : fav
        const sure = (dog ? -1 : 1) * Number(g.spread_line || 0) + r() * 8
        return { g, pick, sure }
      })
      .sort((a, b) => b.sure - a.sure)
    sorted.forEach((x, i) =>
      picks.push({ entry_id: e.id, game_id: x.g.id, pick_abbr: x.pick, confidence: games.length - i }),
    )
  })

  // An invented Playoff, finals for any game ?at= passed, and everyone but entry 1 picking
  // each game between the two teams really in it (one round at a time since 2026-12-11).
  const truth = fillBracket(rng(999))
  const brackets = new Map(
    entries.slice(1).map((e, k) => {
      const r = rng(300 + k)
      // Only games that could have been picked by now: the first round, and any game whose
      // round has started.
      const could = SLOTS.filter((x) => x.round === 'R1' || now() >= Date.parse(x.kickoff))
      return [e.id, Object.fromEntries(could.map((x) => [x.slot, sideOf(x, truth)[r() < 0.6 ? 0 : 1]]))]
    }),
  )
  const results = SLOTS.filter((x) => x.kickoff && Date.parse(x.kickoff) <= now()).map((x) => {
    const [a, b] = sideOf(x, truth)
    return { round: x.round, winner: truth[x.slot], loser: truth[x.slot] === a ? b : a }
  })

  state = { games, entries, picks, brackets, results, sessions: new Map() }
  return state
}

const fail = (msg) => {
  throw new Error(msg)
}
const locked = (g) => new Date(g.kickoff).getTime() <= now()

function me(s, token) {
  const id = s.sessions.get(token)
  return s.entries.find((e) => e.id === id) || fail('Not signed in')
}

function session(s, id) {
  const tok = `demo-${id}-${Math.random().toString(36).slice(2)}`
  s.sessions.set(tok, id)
  // Survive a reload in the demo, the way a real token does.
  try {
    const keep = JSON.parse(sessionStorage.getItem('bowl.demo.sessions') || '{}')
    keep[tok] = id
    sessionStorage.setItem('bowl.demo.sessions', JSON.stringify(keep))
  } catch {
    /* fine */
  }
  return tok
}

function restore(s) {
  try {
    const keep = JSON.parse(sessionStorage.getItem('bowl.demo.sessions') || '{}')
    for (const [t, id] of Object.entries(keep)) s.sessions.set(t, id)
  } catch {
    /* fine */
  }
}

const norm = (n) => n.trim().replace(/\s+/g, ' ')

const HANDLERS = {
  bowl_get_bracket(s, { p_token }) {
    const e = me(s, p_token)
    const shut = new Set(SLOTS.filter((x) => now() >= Date.parse(x.kickoff)).map((x) => x.slot))
    const only = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => shut.has(k)))
    return {
      lock_at: SLOTS.map((x) => x.kickoff).sort()[0],
      locked: shut.size > 0,
      slots: SLOTS.map((x) => ({ ...x, locks_at: x.kickoff, locked: shut.has(x.slot) })),
      mine: s.brackets.get(e.id) || {},
      entries: s.entries
        .filter((x) => Object.keys(only(s.brackets.get(x.id) || {})).length)
        .map((x) => ({ id: x.id, name: x.name, color: x.color, team_id: x.team_id, picks: only(s.brackets.get(x.id)) })),
      results: s.results,
    }
  },
  bowl_save_bracket(s, { p_token, p_picks }) {
    const e = me(s, p_token)
    // The demo's real teams: a slot's two sides once the games before it are final.
    const won = Object.fromEntries(s.results.map((r) => [`${r.round}:${r.winner}`, true]))
    const real = {}
    for (const x of SLOTS) {
      const side = (team, feed) => team ?? (real[feed] || []).find((t) => won[`${SLOTS.find((y) => y.slot === feed).round}:${t}`]) ?? null
      real[x.slot] = [side(x.team_a, x.feed_a), side(x.team_b, x.feed_b)]
    }
    const mine = { ...(s.brackets.get(e.id) || {}) }
    for (const [k, v] of Object.entries(p_picks)) {
      const x = SLOTS.find((y) => y.slot === k)
      if (!x) fail('That game is not in the bracket')
      if (now() >= Date.parse(x.kickoff)) fail('That game has already kicked off')
      const [a, b] = real[k]
      if (a && b ? v !== a && v !== b : !SEED[v]) fail('That team cannot be in that game')
      mine[k] = v
    }
    s.brackets.set(e.id, mine)
    return Object.keys(p_picks).length
  },
  bowl_list_entries: (s) =>
    [...s.entries]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ id: e.id, name: e.name, is_admin: e.is_admin, claimed: true, color: e.color, team_id: e.team_id })),

  bowl_join: (s, { p_name, p_pin }) => {
    const name = norm(p_name || '')
    if (!name) fail('Type your name')
    if (!/^\d{4}$/.test(p_pin)) fail('PIN must be exactly 4 digits')
    if (s.entries.some((e) => e.name.toLowerCase() === name.toLowerCase()))
      fail('That name is taken. Tap it to sign in, or add a last initial.')
    const id = Math.max(0, ...s.entries.map((e) => e.id)) + 1
    s.entries.push({ id, name, pin: p_pin, is_admin: false, color: COLORS[id % COLORS.length], team_id: null, created_at: now() })
    return session(s, id)
  },

  bowl_sign_in: (s, { p_entry, p_pin }) => {
    const e = s.entries.find((x) => x.id === p_entry) || fail('That entry is gone')
    if (e.pin !== p_pin) fail('Wrong PIN')
    return session(s, e.id)
  },

  bowl_whoami: (s, { p_token }) => {
    const e = me(s, p_token)
    return [{ id: e.id, name: e.name, is_admin: e.is_admin, color: e.color, team_id: e.team_id }]
  },

  bowl_sign_out: (s, { p_token }) => {
    s.sessions.delete(p_token)
    return null
  },

  bowl_set_my_team: (s, { p_token, p_team_id }) => {
    me(s, p_token).team_id = p_team_id || null
    return null
  },

  bowl_get_slate: (s, { p_token }) => {
    const e = me(s, p_token)
    autoFill(s)
    return s.games.map((g) => {
      const pk = s.picks.find((p) => p.entry_id === e.id && p.game_id === g.id)
      return {
        game_id: g.id, bowl: g.bowl, kickoff: g.kickoff, locked: locked(g),
        home_id: g.home_id, home_abbr: g.home_abbr, home_school: g.home_school, home_score: g.home_score,
        away_id: g.away_id, away_abbr: g.away_abbr, away_school: g.away_school, away_score: g.away_score,
        neutral_site: g.neutral_site, tv: g.tv, venue: g.venue, spread_line: g.spread_line,
        over_under: g.over_under, favorite_abbr: g.favorite_abbr, underdog_abbr: g.underdog_abbr,
        state: g.state, status_detail: g.status_detail, winner_abbr: g.winner_abbr,
        my_pick: pk?.pick_abbr ?? null, my_confidence: pk?.confidence ?? null, my_auto: !!pk?.auto,
      }
    })
  },

  bowl_get_board: (s, { p_token }) => {
    me(s, p_token)
    autoFill(s)
    const out = []
    for (const g of s.games) {
      if (!locked(g)) continue
      for (const p of s.picks.filter((x) => x.game_id === g.id)) {
        const e = s.entries.find((x) => x.id === p.entry_id)
        if (!e) continue
        const correct = g.winner_abbr ? p.pick_abbr === g.winner_abbr : null
        out.push({
          game_id: g.id, player_id: e.id, player_name: e.name, player_color: e.color,
          pick_abbr: p.pick_abbr, confidence: p.confidence, auto: !!p.auto, correct,
          points: correct == null ? null : correct ? p.confidence : 0,
        })
      }
    }
    return out
  },

  bowl_save_picks: (s, { p_token, p_picks }) => {
    const e = me(s, p_token)
    const n = s.games.length
    const confs = new Set(p_picks.map((p) => p.confidence))
    if (confs.size !== p_picks.length) fail(`Each confidence value from 1 to ${n} can be used once`)
    if (p_picks.some((p) => p.confidence < 1 || p.confidence > n))
      fail(`Each confidence value from 1 to ${n} can be used once`)
    for (const g of s.games)
      if (!locked(g) && !p_picks.some((p) => p.game_id === g.id))
        fail('Pick every game that has not kicked off')
    for (const p of p_picks) {
      const g = s.games.find((x) => x.id === p.game_id) || fail('A submitted game is not on the bowl card')
      if (![g.home_abbr, g.away_abbr].includes(p.pick)) fail('A pick is not one of the two teams in that game')
      if (locked(g)) {
        const old = s.picks.find((x) => x.entry_id === e.id && x.game_id === g.id)
        if (!old) fail('That game already kicked off')
        if (old.pick_abbr !== p.pick || old.confidence !== p.confidence)
          fail('A game that kicked off cannot be changed')
      }
    }
    s.picks = s.picks.filter((x) => x.entry_id !== e.id || locked(s.games.find((g) => g.id === x.game_id)))
    let saved = 0
    for (const p of p_picks) {
      const g = s.games.find((x) => x.id === p.game_id)
      if (locked(g)) continue
      s.picks.push({ entry_id: e.id, game_id: g.id, pick_abbr: p.pick, confidence: p.confidence })
      saved += 1
    }
    return [{ saved, locked: p_picks.length - saved }]
  },

  bowl_delete_entry: (s, { p_token, p_entry }) => {
    const e = me(s, p_token)
    if (!e.is_admin) fail('Only an admin can remove an entry')
    if (p_entry === e.id) fail('You cannot remove your own entry')
    s.entries = s.entries.filter((x) => x.id !== p_entry)
    s.picks = s.picks.filter((x) => x.entry_id !== p_entry)
    return null
  },

  bowl_reset_pin: (s, { p_token, p_entry, p_pin }) => {
    const e = me(s, p_token)
    if (!e.is_admin) fail('Only an admin can reset a PIN')
    if (!/^\d{4}$/.test(p_pin)) fail('PIN must be exactly 4 digits')
    const t = s.entries.find((x) => x.id === p_entry)
    if (t) t.pin = p_pin
    return null
  },
}

export async function rpc(fn, args) {
  const s = await load()
  if (!s.restored) {
    restore(s)
    s.restored = true
  }
  const h = HANDLERS[fn]
  if (!h) throw new Error(`mock: no ${fn}`)
  await new Promise((r) => setTimeout(r, 60))
  return structuredClone(h(s, args || {}))
}
