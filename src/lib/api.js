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
}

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

export const listEntries = () => rpc('bowl_list_entries', {})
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

export const getSlate = () => rpc('bowl_get_slate', withToken({}))
export const getBoard = () => rpc('bowl_get_board', withToken({}))

/**
 * picks: [{ game_id, pick, confidence }]: every game still open, plus locked picks
 * unchanged. The server rejects anything short of that.
 */
export const savePicks = (_week, picks) => rpc('bowl_save_picks', withToken({ p_picks: picks }))

/* ------------------------------------------------------------------ the bracket */

/** { lock_at, locked, slots, mine, entries (others, only once locked), results } */
export const getBracket = () => rpc('bowl_get_bracket', withToken({}))
/** picks: { R1A: 'BYU', QFA: 'UGA', ... }. Partial is fine; it replaces what was saved. */
export const saveBracket = (picks) => rpc('bowl_save_bracket', withToken({ p_picks: picks }))

/* ------------------------------------------------------------------ admin */

export const deleteEntry = (entryId) => rpc('bowl_delete_entry', withToken({ p_entry: entryId }))
export const resetPin = (entryId, pin) =>
  rpc('bowl_reset_pin', withToken({ p_entry: entryId, p_pin: pin }))

/* ------------------------------------------------------------------ helpers */

export const logoUrl = (teamId) => `${import.meta.env.BASE_URL}logos/${teamId}.png`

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
