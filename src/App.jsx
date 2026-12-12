import Coach from './components/Coach.jsx'
import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import * as api from './lib/api.js'
import { newBuildAvailable } from './lib/version.js'
import TeamPicker from './components/TeamPicker.jsx'
import { loadTeams } from './lib/teams.js'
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
  // Before the first bowl there is nothing on the Board, so a new phone lands on the
  // card. Once games are under way, the Board is where the action is.
  const [tab, setTab] = useState('picks')
  const [menu, setMenu] = useState(false)
  const [picker, setPicker] = useState(false)
  const [welcome, setWelcome] = useState(false)
  const [entries, setEntries] = useState(false)
  const [cardSize, setCardSize] = useState(null)
  const [stale, setStale] = useState(false)

  useEffect(() => {
    loadTeams()
    api.whoami().then((p) => setMe(p ?? null))
  }, [])

  useEffect(() => {
    if (me !== undefined) document.getElementById('splash')?.remove()
  }, [me])

  /* The header's game count, and where to land: the Board once anything has kicked off. */
  useEffect(() => {
    if (!me) return
    api
      .getSlate()
      .then((rows) => {
        setCardSize(rows.length)
        if (rows.some((g) => g.locked) && rows.every((g) => g.my_pick || g.locked)) setTab('board')
      })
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
    setTab('picks')
  }, [])

  if (me === undefined) return null

  async function pickTeam(teamId) {
    await api.setMyTeam(teamId)
    setMe((p) => (p ? { ...p, team_id: teamId } : p))
  }

  if (me === null) return <SignIn onSignedIn={setMe} />

  return (
    <div className="app" data-skin="jumbo">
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
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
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

      <Sheet open={menu} onClose={() => setMenu(false)} label="Account">
        <div style={{ display: 'grid', placeItems: 'center', gap: 10, marginBottom: 6 }}>
          <Avatar name={me.name} color={me.color} teamId={me.team_id} size={56} />
          <h2 className="sheet__title">{me.name}</h2>
        </div>
        <p className="sheet__sub">{me.is_admin ? 'Commissioner' : 'In the pool'}</p>
        <button
          className="btn btn--ghost"
          onClick={() => {
            setMenu(false)
            setPicker(true)
          }}
        >
          {me.team_id ? 'Change your logo' : 'Pick your logo'}
        </button>
        {me.is_admin && (
          <button
            className="btn btn--ghost"
            onClick={() => {
              setMenu(false)
              setEntries(true)
            }}
          >
            Manage entries
          </button>
        )}
        <button className="btn btn--led" onClick={() => setMenu(false)}>
          Done
        </button>
        <button className="btn btn--ghost" onClick={signOut}>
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
