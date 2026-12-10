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
    id: i + 1, name, pin: '1234', is_admin: i < 2, color: COLORS[i % COLORS.length], team_id: null,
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

  state = { games, entries, picks, sessions: new Map() }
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
    s.entries.push({ id, name, pin: p_pin, is_admin: false, color: COLORS[id % COLORS.length], team_id: null })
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
    return s.games.map((g) => {
      const pk = s.picks.find((p) => p.entry_id === e.id && p.game_id === g.id)
      return {
        game_id: g.id, bowl: g.bowl, kickoff: g.kickoff, locked: locked(g),
        home_id: g.home_id, home_abbr: g.home_abbr, home_school: g.home_school, home_score: g.home_score,
        away_id: g.away_id, away_abbr: g.away_abbr, away_school: g.away_school, away_score: g.away_score,
        neutral_site: g.neutral_site, tv: g.tv, venue: g.venue, spread_line: g.spread_line,
        over_under: g.over_under, favorite_abbr: g.favorite_abbr, underdog_abbr: g.underdog_abbr,
        state: g.state, status_detail: g.status_detail, winner_abbr: g.winner_abbr,
        my_pick: pk?.pick_abbr ?? null, my_confidence: pk?.confidence ?? null, my_auto: false,
      }
    })
  },

  bowl_get_board: (s, { p_token }) => {
    me(s, p_token)
    const out = []
    for (const g of s.games) {
      if (!locked(g)) continue
      for (const p of s.picks.filter((x) => x.game_id === g.id)) {
        const e = s.entries.find((x) => x.id === p.entry_id)
        if (!e) continue
        const correct = g.winner_abbr ? p.pick_abbr === g.winner_abbr : null
        out.push({
          game_id: g.id, player_id: e.id, player_name: e.name, player_color: e.color,
          pick_abbr: p.pick_abbr, confidence: p.confidence, auto: false, correct,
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
