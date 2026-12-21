import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { Portal } from './ui.jsx'

/**
 * The Spotlight walkthrough (Grant, 2026-12-12, option 1 off the tutorial canvas).
 *
 * The screen dims, a soft gold ring sits on one thing, and a small card says what it is.
 * There is no Next button: a step marked `tap: 'target'` moves on when you tap the lit
 * thing (and the tap goes through to it, so picking a team really picks it); any other
 * step moves on when you tap anywhere. The last step's tap closes it. "Skip" sits in the
 * top corner the whole time and closes it at once.
 *
 * Each tour runs once per entry per phone, the first time its tab opens. It waits for any
 * sheet to close (the team prompt after sign-up) and for its first target to exist, and a
 * step whose target is missing is passed over, so a tour never points at nothing.
 *
 * No opacity animation from 0 anywhere: a backgrounded tab pauses animations and would
 * leave the dim half drawn. The ring and the card move with transitions only.
 */

const TOURS = {
  picks: [
    {
      target: '.grow:not(.is-locked):not(.is-done) .tpick',
      title: 'Tap a team to pick it',
      body: 'Pick who wins every bowl. Straight up, no spread.',
      tap: 'target',
    },
    {
      // Points at the pill but does not open it: a sheet mid-tour would cover the next step.
      target: '.grow:not(.is-locked) .grow__preview',
      title: 'Not sure? Tap Preview',
      body: 'Every bowl has one. It shows the win odds, the spread, the all-time series, each team’s last bowl and a few fun facts.',
    },
    {
      // The counter, not the Rank button: that button sits at the end of a 36-game list,
      // and jumping a new player there would lose their place.
      target: '.choose__top',
      title: 'Pick all 36, then rank them',
      body: 'When this hits 36, the Rank button at the bottom lets you put your surest pick on top. It is worth 36 points, the next 35, down to 1.',
    },
  ],
  /* The ranking screen, the first time it opens. Both steps really move the game, so the
     player has done it once before they read anything else. */
  rank: [
    {
      target: '.rank__list:not(.rank__list--locked) > :nth-child(3) .rankrow__hit',
      title: 'Tap a game to move it',
      body: 'Your surest pick goes on top. Tap this one to pick it up.',
      tap: 'target',
    },
    {
      target: '.rank__list:not(.rank__list--locked) > :first-child .rankrow__hit',
      title: 'Then tap where it goes',
      body: 'Tap any spot and it takes that many points. Do this for any game you want to move.',
      tap: 'target',
      hint: 'Tap here to place it',
    },
  ],
  board: [
    {
      target: '.jb-games > :first-child',
      title: 'The big board',
      body: 'Every bowl, with live scores. Everyone’s picks show once each game kicks off.',
    },
  ],
  standings: [
    {
      target: '.st-list',
      title: 'The standings',
      body: 'Bowl points plus bracket points. Ties share a rank.',
    },
  ],
  playoff: [
    {
      target: '.br-pager',
      title: 'One round at a time',
      body: 'Each Playoff round opens once the one before it is final. A right pick is worth 10, 20, 40, then 80.',
    },
  ],
}

const PAD = 6
const seenKey = (tab, id) => `bowl.coach.${tab}.${id}`

export function coachSeen(tab, id) {
  try {
    return localStorage.getItem(seenKey(tab, id)) === '1'
  } catch {
    return true
  }
}

function markSeen(tab, id) {
  try {
    localStorage.setItem(seenKey(tab, id), '1')
  } catch {
    /* a phone that will not store it just sees the tour again */
  }
}

/** Clears every tour for this entry, so the walkthrough runs again (used by Replay). */
export function resetCoach(id) {
  for (const tab of Object.keys(TOURS)) {
    try {
      localStorage.removeItem(seenKey(tab, id))
    } catch {
      /* nothing to do */
    }
  }
}

const find = (sel) => {
  const el = document.querySelector(sel)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? el : null
}

export default function Coach({ tab, me }) {
  const steps = TOURS[tab]
  const [step, setStep] = useState(-1) // -1: waiting to start
  const [rect, setRect] = useState(null)

  // Start once: the tab is unseen, no sheet is open, and the first target is on screen.
  useEffect(() => {
    setStep(-1)
    setRect(null)
    if (!steps || !me || coachSeen(tab, me.id)) return
    let tries = 0
    const t = setInterval(() => {
      tries += 1
      const sheetOpen = document.querySelector('.sheet__scrim')
      const first = steps.findIndex((s) => find(s.target))
      if (!sheetOpen && first >= 0) {
        clearInterval(t)
        setStep(first)
      } else if (tries > 40) {
        clearInterval(t) // nothing to point at on this visit; try again next time
      }
    }, 250)
    return () => clearInterval(t)
  }, [tab, me, steps])

  const s = step >= 0 ? steps?.[step] : null

  const measure = useCallback(() => {
    if (!s) return
    const el = find(s.target)
    if (!el) return
    const r = el.getBoundingClientRect()
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 })
  }, [s])

  // Bring the target into view, then ring it. Re-measure while it settles.
  useLayoutEffect(() => {
    if (!s) return
    const el = find(s.target)
    if (!el) return
    // Scroll only when the target is off screen, so a step never moves the page for nothing.
    const r0 = el.getBoundingClientRect()
    if (r0.top < 90 || r0.bottom > window.innerHeight - 90) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    measure()
    const ids = [120, 320, 600].map((ms) => setTimeout(measure, ms))
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      ids.forEach(clearTimeout)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [s, measure])

  const finish = useCallback(() => {
    if (me) markSeen(tab, me.id)
    setStep(-2)
  }, [tab, me])

  const next = useCallback(() => {
    let n = step + 1
    while (n < steps.length && !find(steps[n].target)) n += 1
    if (n >= steps.length) finish()
    else setStep(n)
  }, [step, steps, finish])

  const onLayerTap = (e) => {
    if (!s || !rect) return
    if (s.tap === 'target') {
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.left + rect.width &&
        e.clientY >= rect.top &&
        e.clientY <= rect.top + rect.height
      if (!inside) return // only the lit thing moves this step on
      find(s.target)?.click()
      setTimeout(next, 250) // let the pick land and light up before the ring moves
      return
    }
    next()
  }

  if (!s || !rect) return null

  const last = !steps.slice(step + 1).some((x) => find(x.target))
  const below = rect.top + rect.height / 2 < window.innerHeight / 2
  const capStyle = below
    ? { top: Math.min(rect.top + rect.height + 14, window.innerHeight - 190) }
    : { bottom: Math.min(window.innerHeight - rect.top + 14, window.innerHeight - 190) }
  const hint = s.hint ? s.hint : s.tap === 'target' ? 'Tap it to try' : last ? 'Tap anywhere to finish' : 'Tap anywhere to continue'

  return (
    <Portal>
      <div className="coach" onClick={onLayerTap} role="dialog" aria-label={s.title}>
        <div
          className="coach__ring"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
          aria-hidden="true"
        />
        <div className="coach__card" style={capStyle} key={step}>
          <b className="coach__title">{s.title}</b>
          <p className="coach__body">{s.body}</p>
          <span className="coach__hint">
            {steps.length > 1 && (
              <span className="coach__dots" aria-hidden="true">
                {steps.map((_, i) => (
                  <i key={i} className={i === step ? 'is-on' : undefined} />
                ))}
              </span>
            )}
            {hint}
          </span>
        </div>
        <button
          className="coach__skip"
          onClick={(e) => {
            e.stopPropagation()
            finish()
          }}
        >
          {last ? 'Close' : 'Skip'}
        </button>
      </div>
    </Portal>
  )
}
