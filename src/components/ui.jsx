/** Small shared pieces. Kept in one file so the screens stay about their own logic. */
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { markUrl, teamById } from '../lib/teams.js'
import { schoolPanel } from '../lib/schoolField.js'
import { logoSrc } from '../lib/logoSrc.js'

const EXIT_MS = 200

/**
 * Renders into document.body.
 *
 * `position: fixed` resolves against the nearest ancestor with a transform, not the
 * viewport. The screen wrapper is a motion.div that keeps a transform after animating,
 * so a fixed bar inside it anchored to the page instead of the screen and ended up at
 * y=1533 in an 812px viewport. Portalling past that subtree is the fix.
 */
export function Portal({ children }) {
  if (typeof document === 'undefined') return null
  return createPortal(children, document.body)
}

/**
 * Bottom sheet that owns its own mount/unmount.
 *
 * This deliberately does NOT use AnimatePresence. Under React 19 the exit animation
 * never completed, so a closed sheet stayed in the DOM and its full-screen scrim kept
 * swallowing every tap on the page behind it. Here the close is a CSS animation plus a
 * timer we control, so the node is always gone afterwards.
 *
 * Every sheet is on the jumbotron (theme.css gives .sheet the stadium's tokens). `flush`
 * runs the content edge to edge, for the matchup sheet's LED wall.
 *
 * Every sheet also carries its own way out, in a top bar that the content scrolls beneath.
 * Grant got stuck in the matchup sheet on 2026-09-14 ("no back button nothing"): it runs to
 * 92% of the screen, which leaves 67px of scrim on an 844px iPhone, most of it under the
 * status bar, and the grab bar has never been a handle. The close lives here rather than in each sheet so
 * that no sheet, present or future, can be opened without one.
 */
export function Sheet({ open, onClose, label, flush = false, children }) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)

  const finish = useCallback(() => {
    setMounted(false)
    setClosing(false)
  }, [])

  useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
      return undefined
    }
    if (!mounted) return undefined
    setClosing(true)
    // The close is driven by animationend below. This timer is only a safety net: a
    // backgrounded tab throttles timers AND animations, so whichever lands first wins
    // and the sheet can never be left mounted over the page.
    const t = setTimeout(finish, EXIT_MS * 4)
    return () => clearTimeout(t)
  }, [open, mounted, finish])

  // Escape closes, and the page behind must not scroll while a sheet is up.
  useEffect(() => {
    if (!mounted) return undefined
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [mounted, onClose])

  if (!mounted) return null

  return (
    <Portal>
      <div
        className={`sheet__scrim${closing ? ' is-out' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`sheet${flush ? ' sheet--flush' : ''}${closing ? ' is-out' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) finish()
        }}
      >
        <div className="sheet__top">
          <div className="sheet__grab" />
          <button className="sheet__close" onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </div>
        <div className="sheet__body">{children}</div>
      </div>
    </Portal>
  )
}

/** Same reasoning as Sheet: a stuck toast would sit over the tab bar forever. */
export function Toast({ message, onDone, ms = 2600 }) {
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    if (!message) return undefined
    setClosing(false)
    const a = setTimeout(() => setClosing(true), ms)
    const b = setTimeout(() => onDone?.(), ms + EXIT_MS)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
  }, [message, ms, onDone])

  if (!message) return null
  return (
    <Portal>
      <div className={`toast${closing ? ' is-out' : ''}`}>{message}</div>
    </Portal>
  )
}

export function Back({ onClick, label = 'Back' }) {
  return (
    <button className="back" onClick={onClick}>
      <Chevron />
      {label}
    </button>
  )
}

export function Chevron({ dir = 'left', size = 16 }) {
  const d = {
    left: 'M13 4 7 10l6 6',
    right: 'M7 4l6 6-6 6',
    // The Week pager's label is a button that opens a picker, and needs to look like one.
    down: 'M4 7l6 6 6-6',
  }[dir]
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
      <path
        d={d}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}

/**
 * A player's face: their school's mark on a colour it shows up on, or their initial.
 *
 * `teamId` is optional and everything degrades to the initial without it, which matters
 * in three places that all really happen: before static/data/teams.json has loaded, for
 * a player who has not picked a school yet, and for a stored id no longer in the library.
 * The disc keeps the player's own colour in that case, so four people stay distinct.
 *
 * The background and which cut of the mark to use are both read from the library rather
 * than computed here. scripts/build_team_library.py measured every logo against its
 * school's colours to pick them, because a mark drawn in a school's primary colour
 * disappears on a disc of that same colour.
 */
export function Avatar({ name, color, teamId, size = 26 }) {
  // 0: the dark-ground logo, 1: the school's own pick of logo, 2: initials.
  const [step, setStep] = useState(0)
  const team = step > 1 ? undefined : teamById(teamId)
  const box = { width: size, height: size }

  if (team) {
    // The school's color, darkened so it is never a white disc (Rutgers and Miami list white
    // as their background, and the logo washed out on it: Grant, 2026-12-12).
    return (
      <span className="avatar avatar--team" style={{ ...box, background: schoolPanel(team, '#28313d', 0.12) }}>
        <img
          key={step}
          src={step === 0 ? logoSrc(`${team.id}-dark`) : markUrl(team)}
          alt=""
          width={Math.round(size * 0.72)}
          height={Math.round(size * 0.72)}
          decoding="async"
          onError={() => setStep((n) => n + 1)}
        />
      </span>
    )
  }

  const initials = (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
  return (
    <span
      className="avatar"
      style={{ background: color, ...box, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}

/**
 * A team's AP rank, and nothing at all when it has none.
 *
 * The first version reserved an equal-width slot either way, which is what Grant asked
 * for and looked wrong once it was on real data: fourteen of the twenty games in a week
 * carry exactly one ranked team, so most rows ended up with a number on one side of the
 * matchup and an empty hole on the other, in the same line. Uniform in the strict sense,
 * and it read as a rendering fault.
 *
 * Rows still share a left edge, because the logo beside this is a fixed size and is what
 * actually anchors them. The only thing that moves is the abbreviation, on the side that
 * has a rank.
 */
export function Rank({ n }) {
  if (!n) return null
  return <span className="aprank num">{n}</span>
}

export function Empty({ icon, title, children }) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}

export const Spinner = () => <div className="spinner" role="status" aria-label="Loading" />

export function Screen({ eyebrow, title, sub, children, action }) {
  return (
    <>
      <div className="screen">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <h2 className="h1" style={{ flex: 1 }}>
            {title}
          </h2>
          {action}
        </div>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children}
    </>
  )
}

/* ------------------------------------------------------------------ icons */

/* The Bowls tab: a game ticket with its tear line (Grant, 2026-12-19, option 3 of five).
   It was three lines, which read as a menu. */
export const IconPicks = () => (
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none">
    <path
      d={'M3.5 7.5a1.5 1.5 0 0 1 1.5-1.5h14a1.5 1.5 0 0 1 1.5 1.5V10a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5V14a2 2 0 0 0 0-4Z'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d={'M15 6.5v11'} stroke="currentColor" strokeWidth="2" strokeDasharray="2 2.4" />
  </svg>
)

export const IconBoard = () => (
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none">
    <rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="2" />
    <path d="M3 9.5h18M9 9.5V20" stroke="currentColor" strokeWidth="2" />
  </svg>
)

export const IconTrophy = () => (
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none">
    <path
      d="M7 4h10v5a5 5 0 0 1-10 0V4Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M7 6H4.5v1A3 3 0 0 0 7 10M17 6h2.5v1a3 3 0 0 1-2.5 3M9.5 20h5M12 14v6"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
)

/* The season: a rising line, which is what that tab's form chart draws. */
export const IconSeason = () => (
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none">
    <path d="M4 4v15a1 1 0 0 0 1 1h15" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" />
    <path d="m8 15 3.5-4 3 2.5L20 7" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const IconAdmin = () => (
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none">
    <path
      d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
      stroke="currentColor"
      strokeWidth="2"
    />
    <path
      d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.07A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.54 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.07A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.54a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.07A1.7 1.7 0 0 0 15.1 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.46 9v.07a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.07a1.7 1.7 0 0 0-1.53 1Z"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

export const IconClock = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
    <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

export const IconGrip = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <path
      d="M7 6h.01M13 6h.01M7 10h.01M13 10h.01M7 14h.01M13 14h.01"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </svg>
)

export const IconClose = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none">
    <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.8"
          strokeLinecap="round" />
  </svg>
)

export const IconLock = ({ size = 12 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none">
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.2" stroke="currentColor"
          strokeWidth="2.2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" />
  </svg>
)
