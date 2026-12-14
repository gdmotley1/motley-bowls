/**
 * "You have games to pick, and here is when they lock."
 *
 * Option A2 from outputs/feature-board.html, chosen by Grant on 2026-09-10. The app had
 * never asked anyone to do anything: no badge, no deadline, no reminder. The state that
 * made the case was live at the time, with Week 2 published, the first kickoff 24.8 hours
 * away and 0 of 80 picks submitted.
 *
 * Two things it deliberately does NOT do. It never counts a game that has already kicked
 * off, because that one is gone and telling you about it is only a reproach. And it never
 * appears once you are done, so finishing your card is what makes it disappear.
 */
import { useEffect, useState } from 'react'
import { untilLabel } from '../lib/format.js'

/* Under this the bar switches to the urgent treatment and counts in minutes. Two hours
   is roughly "you could still be doing something else"; below it, you cannot. */
const URGENT_MS = 2 * 60 * 60 * 1000

/**
 * The soonest kickoff among games you can still pick, and how many there are.
 *
 * Locked games are excluded on both counts. `my_pick` comes straight off get_slate, so
 * this is the server's view of what you have done rather than anything the client
 * inferred.
 */
export function pendingPicks(games) {
  const all = games || []
  const open = all.filter((g) => !g.locked && !g.my_pick)
  if (!open.length) return null
  const deadline = open.reduce(
    (min, g) => (min === null || g.kickoff < min ? g.kickoff : min),
    null,
  )
  /* Whether the week is under way at all, which is only ever used to choose a word:
     "first kickoff" is wrong once Thursday night has been and gone. */
  return { count: open.length, deadline, started: all.some((g) => g.locked) }
}

/**
 * Since 2026-12-14 (Grant picked option 1 of four, "Build 1"): a black bar inside the
 * scoreboard, built like the rest of the Board, in place of the pale gold card that sat
 * above it. The count is in big letters, the kickoff line is readable, and the only
 * control is the gold Pick button. No icon and no X: it goes away when your card is full.
 */
export default function PickNudge({ games, onGo }) {
  const pending = pendingPicks(games)
  const deadline = pending?.deadline ?? null

  /* Re-render on a timer so the countdown is alive rather than fixed at whatever it said
     when the screen mounted. Thirty seconds is under the resolution of every label it can
     produce. */
  const [, tick] = useState(0)
  useEffect(() => {
    if (!deadline) return undefined
    const id = setInterval(() => tick((n) => n + 1), 30000)
    return () => clearInterval(id)
  }, [deadline])

  if (!pending) return null

  const urgent = new Date(deadline).getTime() - Date.now() <= URGENT_MS

  return (
    <div className={`nudge${urgent ? ' nudge--urgent' : ''}`} role="status">
      <span className="nudge__text">
        <span className="nudge__head">
          {pending.count} {pending.count === 1 ? 'bowl' : 'bowls'} to pick
        </span>
        <span className="nudge__sub num">
          {/* The countdown only. The clock time wrapped onto a second line on a 375px
              phone, and the first tile right underneath already shows it. */}
          {urgent ? 'Locks' : pending.started ? 'Next kickoff' : 'First kickoff'}{' '}
          <b>{untilLabel(deadline)}</b>
        </span>
      </span>
      <button className="nudge__go" onClick={onGo}>
        Pick
      </button>
    </div>
  )
}
