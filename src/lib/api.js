/**
 * The only place the app talks to the outside world.
 *
 * Every call is a Postgres RPC, never a table read. The bowl_ tables deny the anon key
 * everything, so the kickoff lock and the pick-visibility rule cannot be bypassed from the
 * browser. See migrations/001_bowl_init.sql.
 *
 * The screens were copied from Motley Pick'em, which loads a slate by week id. The bowl
 * card is one card for the whole postseason, so the week arguments those screens still
 * pass are accepted and ignored.
 *
 * With no Supabase env vars, or ?demo=1, it runs on an in-memory mock built from
 * static/data/bowls.json, so the UI can be built and shown before the database has it.
 */
import { createClient } from '@supabase/supabase-js'
import * as mock from './mock.js'
import { logoSrc, warmLogos } from './logoSrc.js'

const URL = import.meta.env.VITE_SUPABASE_URL
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY

const demoParam =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('demo') === '1'

export const MOCK = demoParam || import.meta.env.VITE_MOCK === '1' || !URL || !ANON

const sb = MOCK ? null : createClient(URL, ANON, { auth: { persistSession: false } })

/* Its own key, so a phone signed in to the family pool on the same origin keeps both. */
const TOKEN_KEY = MOCK ? 'bowl.demo.token' : 'bowl.token'
export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
const setToken = (t) => {
  try {
    t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* the session just will not persist */
  }
  forget() // a different person on this phone never sees the last one's card
}

/* ------------------------------------------------------------------ last seen

   What each read last returned, so a tab opens on it at once and the network refreshes
   it underneath, instead of a spinner on every tab switch (Grant, 2026-12-14: "never show
   white or blank"). It holds only what this session was already sent, keyed to its
   token, so it can never show a pick RLS had not revealed: the lock and the reveal stay
   in Postgres, and every screen still asks the server each time it opens.

   Kept in localStorage so a cold launch opens on the last Board too. Bump CACHE_V if a
   read's shape changes, or a new build would draw the old shape for a second. The demo
   keeps nothing, so ?at= dates never bleed into each other. */
const CACHE_KEY = 'bowl.lastSeen'
const CACHE_V = 1
let lastSeen = null
function shelf() {
  if (lastSeen) return lastSeen
  lastSeen = { v: CACHE_V, owner: null, data: {} }
  if (MOCK) return lastSeen
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
    if (raw && raw.v === CACHE_V && raw.data) lastSeen = raw
  } catch {
    /* unreadable: start empty */
  }
  return lastSeen
}
function forget() {
  lastSeen = { v: CACHE_V, owner: null, data: {} }
  try {
    localStorage.removeItem(CACHE_KEY)
  } catch {
    /* nothing kept */
  }
}
/** The last answer to a read, for this signed-in person, or undefined. */
export function peek(name) {
  const s = shelf()
  return s.owner === getToken() ? s.data[name] : undefined
}
function remember(name, value) {
  const s = shelf()
  if (s.owner !== getToken()) {
    s.owner = getToken()
    s.data = {}
  }
  s.data[name] = value
  if (!MOCK) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(s))
    } catch {
      /* full or private mode: the memory copy still serves this session */
    }
  }
  return value
}
const kept = (name, promise) => promise.then((v) => remember(name, v))

function unwrap({ data, error }) {
  if (error) {
    const msg = (error.message || 'Something went wrong')
      .replace(/^.*?violates row-level security.*$/i, 'Not allowed')
      .replace(/^.*bowl_entries_name.*$/i, 'That name is taken. Tap it to sign in, or add a last initial.')
      .replace(/\s*\(SQLSTATE.*\)$/, '')
    throw new Error(msg)
  }
  return data
}

const rpc = (fn, args) => (MOCK ? mock.rpc(fn, args) : sb.rpc(fn, args).then(unwrap))
const withToken = (args) => ({ p_token: getToken(), ...args })

/* ------------------------------------------------------------------ identity */

export const listEntries = () => kept('entries', rpc('bowl_list_entries', {}))
/** The family app's name for the same list; the copied Board still calls it. */
export const listSeats = listEntries

export async function join(name, pin) {
  const token = await rpc('bowl_join', { p_name: name, p_pin: pin })
  setToken(token)
  return token
}

export async function signIn(entryId, pin) {
  const token = await rpc('bowl_sign_in', { p_entry: entryId, p_pin: pin })
  setToken(token)
  return token
}

export async function whoami() {
  const token = getToken()
  if (!token) return null
  try {
    const rows = await rpc('bowl_whoami', { p_token: token })
    const me = Array.isArray(rows) ? rows[0] : rows
    if (!me) {
      setToken(null)
      return null
    }
    return me
  } catch {
    setToken(null)
    return null
  }
}

export async function signOut() {
  const token = getToken()
  setToken(null)
  if (token) {
    try {
      await rpc('bowl_sign_out', { p_token: token })
    } catch {
      /* gone locally either way */
    }
  }
}

export const setMyTeam = (teamId) => rpc('bowl_set_my_team', withToken({ p_team_id: teamId ?? null }))

/* ------------------------------------------------------------------ the card */

export const getSlate = () =>
  kept('slate', rpc('bowl_get_slate', withToken({}))).then((rows) => {
    warmLogos(rows)
    return rows
  })
export const getBoard = () => kept('board', rpc('bowl_get_board', withToken({})))

/**
 * picks: [{ game_id, pick, confidence }]: every game still open, plus locked picks
 * unchanged. The server rejects anything short of that.
 */
export async function savePicks(_week, picks) {
  const out = await rpc('bowl_save_picks', withToken({ p_picks: picks }))
  // What was just saved is what the next visit should open on, not the card from before.
  const slate = peek('slate')
  if (slate) {
    const by = new Map(picks.map((p) => [p.game_id, p]))
    remember(
      'slate',
      slate.map((g) => {
        const p = by.get(g.game_id)
        return p && !g.locked ? { ...g, my_pick: p.pick, my_confidence: p.confidence } : g
      }),
    )
  }
  return out
}

/* ------------------------------------------------------------------ the bracket */

/** { lock_at, locked, slots, mine, entries (others, only once locked), results } */
export const getBracket = () => kept('bracket', rpc('bowl_get_bracket', withToken({})))
/** picks: { R1A: 'BYU', QFA: 'UGA', ... }. Partial is fine; it replaces what was saved. */
export async function saveBracket(picks) {
  const out = await rpc('bowl_save_bracket', withToken({ p_picks: picks }))
  const b = peek('bracket')
  if (b) remember('bracket', { ...b, mine: { ...(b.mine || {}), ...picks } })
  return out
}

/* ------------------------------------------------------------------ admin */

export const deleteEntry = (entryId) => rpc('bowl_delete_entry', withToken({ p_entry: entryId }))
export const resetPin = (entryId, pin) =>
  rpc('bowl_reset_pin', withToken({ p_entry: entryId, p_pin: pin }))

/* ------------------------------------------------------------------ helpers */

export const logoUrl = (teamId) => logoSrc(teamId)

export function spreadLabel(game) {
  if (game.spread_line === null || game.spread_line === undefined) {
    return game.favorite_abbr ? `${game.favorite_abbr} favored` : 'no line'
  }
  const n = Number(game.spread_line)
  if (!game.favorite_abbr || n === 0) return 'PK'
  return `${game.favorite_abbr} -${n % 1 === 0 ? n : n.toFixed(1)}`
}

export function totalLabel(game) {
  if (game.over_under === null || game.over_under === undefined) return null
  const n = Number(game.over_under)
  if (!Number.isFinite(n)) return null
  return `O/U ${n % 1 === 0 ? n : n.toFixed(1)}`
}

export const isUnderdog = (game, abbr) => !!game.underdog_abbr && game.underdog_abbr === abbr
