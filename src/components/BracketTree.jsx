import { Fragment } from 'react'
import { TEAMS } from '../lib/bracket.js'
import { logoSrc } from '../lib/logoSrc.js'

/**
 * The whole Playoff as a real bracket, left to right into the Champs box: the gold
 * broadcast bracket Grant picked on 2026-12-19, after he sent a CFP graphic to copy the
 * structure of ("clean it up ... make it look like a shipped finished product").
 *
 * Four equal columns, logos only: no names and no scores ("that way it's not squished").
 * Every box is filled in its school's color. The seed sits in a dark tab on the left.
 *
 * Once a game is final its winner's box gets a gold edge and the line out of the game
 * lights: green where you had the winner, gold where you didn't. The loser goes grey there
 * and only there. Your pick wears a green check or a red cross once its game is decided,
 * and a gold outline while it is still to play.
 *
 * Labels stay short: a first-round game carries a tag only while it is live (red, the
 * clock) or still to come (12/19 7:30); a quarterfinal carries its bowl, plus the date
 * until it is played ("Peach 1/1", then "Peach"). The champion's box sits under a small
 * gold CHAMPS banner (Grant: "just do the champ little banner and show the logo"). No
 * legend under it ("we don't need that at all").
 *
 * Laid out in px on the 346px inside of the hero card at 390 wide (measured 2026-12-19).
 */

const GOLD = '#e9b949'
const GREEN = '#2fd67b'
const IDLE = '#2f3846'
const W = 76 // every column
const X = [0, 90, 180, 270]
const H = 30 // a box
const QH = 112 // one quarterfinal's block
const HG = 26 // the gap between the two halves
const QF = ['QFA', 'QFB', 'QFC', 'QFD']
// Where a school's library color reads wrong on a box: Notre Dame's came out gold, and
// Grant wants their navy (2026-12-19).
const BOX_COLOR = { ND: '#0c2340' }

const ET = { timeZone: 'America/New_York' }
const md = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { ...ET, month: 'numeric', day: 'numeric' }) : '')
const hm = (iso) =>
  new Date(iso).toLocaleTimeString('en-US', { ...ET, hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '')

export default function BracketTree({ slots, world, picks, games = {}, colorOf = () => '#1c2027' }) {
  if (!world) return null
  const bySlot = Object.fromEntries(slots.map((s) => [s.slot, s]))
  const winner = world.winner
  const els = []
  const add = (el) => els.push(<Fragment key={els.length}>{el}</Fragment>)

  // The line out of a game: green if you had its winner, gold if not, grey until it is played.
  const lineOf = (slot) => (!winner[slot] ? IDLE : picks[slot] === winner[slot] ? GREEN : GOLD)

  // A bracket joint: two box centres at x into one point at xr.
  const elbow = (x, y1, y2, xr, color) => {
    const mx = x + Math.round((xr - x) / 2)
    const mid = Math.round((y1 + y2) / 2)
    add(<i className="bt-ln" style={{ left: x, top: y1 - 1, width: mx - x + 2, height: y2 - y1 + 2, borderColor: color }} />)
    add(<i className="bt-ln bt-ln--h" style={{ left: mx, top: mid - 1, width: xr - mx, background: color }} />)
  }

  // A team's box in game `slot`; `note` fills an empty one.
  const box = (x, y, abbr, slot, note = '') => {
    if (!abbr) {
      add(<div className="bt-box is-empty" style={{ left: x, top: y }}>{note}</div>)
      return
    }
    const t = TEAMS[abbr]
    const w = slot ? winner[slot] : null
    const lost = !!w && w !== abbr
    const mine = !!slot && picks[slot] === abbr
    const mark = !mine ? null : !w ? 'open' : w === abbr ? 'right' : 'wrong'
    add(
      <div
        className={`bt-box${w === abbr ? ' is-won' : ''}${lost ? ' is-out' : ''}${mark ? ` is-${mark}` : ''}`}
        style={{ left: x, top: y, '--bt-team': lost ? undefined : BOX_COLOR[abbr] || colorOf(abbr) }}
      >
        <span className="bt-seed">{t?.seed}</span>
        <img src={logoSrc(`${t?.id}-dark`)} alt={t?.school || abbr} />
        {(mark === 'right' || mark === 'wrong') && (
          <span className={`bt-mark is-${mark}`} aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 16 16">
              {mark === 'right'
                ? <path d="M3.5 8.5l3 3 6-7" stroke="#06140c" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                : <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />}
            </svg>
          </span>
        )}
      </div>,
    )
  }

  const sfY = []
  QF.forEach((qf, q) => {
    const top = q * QH + (q >= 2 ? HG : 0)
    const r1 = bySlot[qf]?.feed_b
    const [a, b] = world.teams[r1] || []
    const ya = top + 40
    const yb = top + 74
    // The first-round tag: only while live or still to come; a check says it is over.
    const g = games[r1]
    const s1 = bySlot[r1]
    if (!winner[r1]) {
      const live = !!g && g.state === 'in'
      add(
        <span className={`bt-tag${live ? ' is-live' : ''}`} style={{ left: X[0], top: top + 20 }}>
          {live ? <><i />{g.status_detail || 'Live'}</> : s1?.kickoff ? `${md(s1.kickoff)} ${hm(s1.kickoff)}` : ''}
        </span>,
      )
    }
    elbow(X[0] + W, ya + H / 2, yb + H / 2, X[1], lineOf(r1))
    box(X[0], ya, a, r1)
    box(X[0], yb, b, r1)

    // The quarterfinal: the team with the bye on top, the first-round winner under it.
    const by = top + 8
    const wy = (ya + yb) / 2
    const s = bySlot[qf]
    const bowl = (s?.label || '').replace(/ Bowl$/, '')
    add(<span className="bt-bowl" style={{ left: X[1], top: by - 17 }}>{winner[qf] ? bowl : `${bowl} ${md(s?.kickoff)}`}</span>)
    const [bye, up] = world.teams[qf] || []
    elbow(X[1] + W, by + H / 2, wy + H / 2, X[2], lineOf(qf))
    box(X[1], by, bye, qf)
    box(X[1], wy, up, qf, 'Winner')
    sfY.push((by + wy) / 2 + H / 2)
  })

  const fY = ['SFA', 'SFB'].map((sf, k) => {
    const y1 = sfY[2 * k]
    const y2 = sfY[2 * k + 1]
    const [t1, t2] = world.teams[sf] || []
    // The semifinal's date over it until it is played, as the quarterfinals carry theirs.
    const s = bySlot[sf]
    const bowl = / Bowl$/.test(s?.label || '') ? s.label.replace(/ Bowl$/, '') : ''
    const when = winner[sf] ? bowl : `${bowl} ${md(s?.kickoff)}`.trim()
    if (when) add(<span className="bt-bowl" style={{ left: X[2], top: y1 - H / 2 - 17 }}>{when}</span>)
    elbow(X[2] + W, y1, y2, X[3], lineOf(sf))
    box(X[2], y1 - H / 2, t1, sf, '–')
    box(X[2], y2 - H / 2, t2, sf, '–')
    return (y1 + y2) / 2
  })

  // The final: both finalists in the last column, joined through the Champs box between them.
  const mid = (fY[0] + fY[1]) / 2
  const cx = X[3] + W / 2 - 1
  const rail = lineOf('F')
  add(<i className="bt-ln bt-ln--v" style={{ left: cx, top: fY[0] + H / 2, height: mid - fY[0] - H - 22, background: rail }} />)
  add(<i className="bt-ln bt-ln--v" style={{ left: cx, top: mid + H / 2, height: fY[1] - mid - H, background: rail }} />)
  const [f1, f2] = world.teams.F || []
  box(X[3], fY[0] - H / 2, f1, 'F', '–')
  box(X[3], fY[1] - H / 2, f2, 'F', '–')
  add(<span className="bt-champs" style={{ left: X[3] - 4, top: mid - H / 2 - 20 }}>Champs</span>)
  box(X[3], mid - H / 2, winner.F || null, 'F', md(bySlot.F?.kickoff))

  return (
    <div className="bt" role="img" aria-label="The Playoff bracket">
      <div className="bt-heads" aria-hidden="true">
        {['First round', 'Quarters', 'Semis', 'Final'].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <div className="bt-tree" style={{ height: 4 * QH + HG }}>
        {els}
      </div>
    </div>
  )
}
