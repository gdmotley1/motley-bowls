import Coach from './components/Coach.jsx'
import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import * as api from './lib/api.js'
import { newBuildAvailable } from './lib/version.js'
import TeamPicker from './components/TeamPicker.jsx'
import { loadTeams, useTeams } from './lib/teams.js'
import ProfileCard from './components/ProfileCard.jsx'
import SignIn from './screens/SignIn.jsx'
import Picks from './screens/Picks.jsx'
import Board from './screens/Board.jsx'
import Playoff from './screens/Playoff.jsx'
import Standings from './screens/Standings.jsx'
import Entries from './screens/Entries.jsx'
import { Avatar, IconBoard, IconPicks, IconSeason, IconTrophy, Sheet } from './components/ui.jsx'

/**
 * Motley Bowl Pick'em: the postseason, open to the extended family.
 *
 * Copied from Motley Pick'em and cut down to one card. Three tabs: the bowl card, the
 * Board (leaderboard and every bowl), and the Playoff bracket. The bracket is linked from
 * the bottom of the bowl card too, which is what Grant's dad asked for.
 */
const TABS = [
  { id: 'picks', label: 'Bowls', Icon: IconPicks },
  { id: 'board', label: 'Board', Icon: IconBoard },
  { id: 'standings', label: 'Standings', Icon: IconSeason },
  { id: 'playoff', label: 'Playoff', Icon: IconTrophy },
]

export default function App() {
  const [me, setMe] = useState(undefined) // undefined = still checking
  // The app opens on Standings, every time (Grant, 2026-12-19). It used to start on the
  // Bowls card and jump to the Board once the card loaded, which flashed one screen and
  // then another on every fresh open.
  const [tab, setTab] = useState('standings')
  // The first moments after the splash: the header drops in, the tab bar rises, the page
  // lifts. Only on open, never on a tab switch.
  const [opening, setOpening] = useState(true)
  const [menu, setMenu] = useState(false)
  const [picker, setPicker] = useState(false)
  const [welcome, setWelcome] = useState(false)
  const [entries, setEntries] = useState(false)
  const [cardSize, setCardSize] = useState(null)
  const [stale, setStale] = useState(false)
  const teams = useTeams()
  const myTeam = me && teams?.find((t) => String(t.id) === String(me.team_id))

  useEffect(() => {
    loadTeams()
    api.whoami().then((p) => setMe(p ?? null))
  }, [])

  // The splash steps back rather than vanishing, with the app already drawn beneath it.
  // Removed on a timer, not on transitionend, so a tab opened in the background (where
  // transitions pause) still loses it.
  useEffect(() => {
    if (me === undefined) return undefined
    const el = document.getElementById('splash')
    el?.classList.add('is-leaving')
    const gone = setTimeout(() => el?.remove(), 520)
    const settled = setTimeout(() => setOpening(false), 1100)
    return () => {
      clearTimeout(gone)
      clearTimeout(settled)
    }
  }, [me])

  /* The header's game count. Where to land is no longer decided here: always Standings. */
  useEffect(() => {
    if (!me) return
    api
      .getSlate()
      .then((rows) => setCardSize(rows.length))
      .catch(() => {})
  }, [me])

  useEffect(() => {
    let done = false
    const check = () => {
      if (done) return
      newBuildAvailable().then((yes) => {
        if (yes) {
          done = true
          setStale(true)
        }
      })
    }
    check()
    const onShow = () => {
      if (!document.hidden) check()
    }
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('focus', onShow)
      window.removeEventListener('pageshow', onShow)
    }
  }, [])

  // Picking a school is part of signing up (Grant, 2026-12-11). Anyone without one is
  // asked right after they join or sign in, and again each time the app opens until they pick.
  useEffect(() => {
    if (!me || me.team_id) return
    const key = `bowl.teamAsked.${me.id}`
    // Once each time the app is opened, until they pick: a skip used to be remembered
    // forever, and the standings filled up with initials where the family app has logos.
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {
      return
    }
    setWelcome(true)
    setPicker(true)
  }, [me])

  const signOut = useCallback(async () => {
    await api.signOut()
    setMenu(false)
    setMe(null)
    setTab('standings')
  }, [])

  if (me === undefined) return null

  async function pickTeam(teamId) {
    await api.setMyTeam(teamId)
    setMe((p) => (p ? { ...p, team_id: teamId } : p))
  }

  if (me === null) return <SignIn onSignedIn={setMe} />

  return (
    <div className={`app${opening ? ' is-opening' : ''}`} data-skin="jumbo">
      <header className="apphdr">
        <div>
          <span className="apphdr__title">Motley/Posada</span>
          <span className="apphdr__week">
            {tab === 'playoff' ? 'Playoff bracket' : cardSize ? `${cardSize} bowls` : ' '}
          </span>
        </div>
        <button className="apphdr__me" onClick={() => setMenu(true)}>
          <Avatar name={me.name} color={me.color} teamId={me.team_id} size={24} />
          <span className="apphdr__name">{me.name}</span>
        </button>
      </header>

      {/* No AnimatePresence: its exits never complete under React 19 (see the family
          app's CLAUDE.md). The new screen animates in on a fresh key. */}
      <main className="app__body">
        <motion.div
          key={tab}
          initial={opening ? { opacity: 0, y: 28, scale: 0.985 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            opening
              ? { duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }
              : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
          }
          className="app__page"
        >
          {tab === 'picks' && <Picks me={me} weekId={0} onNavigate={setTab} />}
          {tab === 'board' && <Board me={me} onNavigate={setTab} />}
          {tab === 'standings' && <Standings me={me} />}
          {tab === 'playoff' && <Playoff me={me} onNavigate={setTab} />}
          {/* The first-visit walkthrough for this tab; nothing once it has been seen. */}
          <Coach tab={tab} me={me} />
        </motion.div>
      </main>

      <nav className="tabbar" aria-label="Main" style={{ gridTemplateColumns: `repeat(${TABS.length}, 1fr)` }}>
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            className={`tabbar__btn${tab === id ? ' is-on' : ''}`}
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {stale && (
        <button className="update" onClick={() => window.location.reload()}>
          A newer version is ready. Tap to update.
        </button>
      )}

      {/* Your trading card, then the choices as real rows; no Done, the X closes it
          (Grant, 2026-12-13: the old sheet was a logo and three loose lines of text). */}
      <Sheet open={menu} onClose={() => setMenu(false)} label="Account">
        {menu && <ProfileCard me={me} />}
        <div className="prow-list">
          <button
            className="prow"
            onClick={() => {
              setMenu(false)
              setPicker(true)
            }}
          >
            <span className="prow__ic" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6z" /></svg>
            </span>
            <span className="prow__txt">
              {me.team_id ? 'Change your logo' : 'Pick your logo'}
              {myTeam && <small>{myTeam.school}</small>}
            </span>
            <span className="prow__chev" aria-hidden="true">›</span>
          </button>
          {me.is_admin && (
            <button
              className="prow"
              onClick={() => {
                setMenu(false)
                setEntries(true)
              }}
            >
              <span className="prow__ic" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <circle cx="9" cy="8" r="3.2" />
                  <path d="M3 19c.6-3.5 3-5 6-5s5.4 1.5 6 5M16 5.5a3 3 0 010 5.6M18 14.5c1.6.6 2.6 2 3 4.5" />
                </svg>
              </span>
              <span className="prow__txt">
                Manage entries
                <small>Everyone in the pool, reset a PIN</small>
              </span>
              <span className="prow__chev" aria-hidden="true">›</span>
            </button>
          )}
        </div>
        <button className="prow-out" onClick={signOut}>
          Sign out and switch player
        </button>
      </Sheet>

      <Sheet open={entries} onClose={() => setEntries(false)} label="Manage entries">
        {entries && <Entries me={me} />}
      </Sheet>

      <TeamPicker
        open={picker}
        welcome={welcome}
        current={me.team_id}
        onClose={() => {
          setPicker(false)
          setWelcome(false)
        }}
        onPick={pickTeam}
      />
    </div>
  )
}
