import { TEAMS } from '../lib/bracket.js'
import { logoSrc } from '../lib/logoSrc.js'

/**
 * The whole Playoff as a bracket drawn in lines, left to right into the CFP logo: option B
 * of four (Grant, 2026-12-12, "Definitely B", with the logo in place of a drawn trophy).
 *
 * Each spot shows the team that is really there once its game is final, else your pick, else
 * a question mark.
 *
 * Gold flow, option 1A (Grant, 2026-12-18, "1A with 5"): once a game is final its winner
 * moves on along a gold line whoever picked them, so you can follow every team through the
 * bracket. Where you had that winner the line is green. No dashed lines. Your pick in a
 * played game wears a green ring and a check, or a red ring and a cross; the team that lost
 * that game goes dim there and only there. A game still to play keeps the old look: your
 * pick ringed gold, the line it would travel lit gold.
 *
 * One SVG on a 320-wide box. Taller since 2026-12-19 (bigger logos, more room between
 * games) so it fills the first screen now the round pager sits down with the games.
 */

const W = 320
const H = 470
const R = 15
// Two teams in a game sit 38 apart: a picked team's gold ring reaches R + 4.5, so two
// rings side by side still clear each other (Grant, 2026-12-12: Georgia cut Indiana's off).
const GAP = 50
const GOLD = '#ffd25e'
const GREEN = '#3dff8f'
const RED = '#ff3b30'
const RING = { open: GOLD, right: GREEN, wrong: RED }
const DIM = '#3a414c'
const base = import.meta.env.BASE_URL

// Quarterfinal order, each with the first-round game that feeds it.
const QF = ['QFA', 'QFB', 'QFC', 'QFD']

export default function BracketTree({ slots, world, picks, colorOf = () => '#1c2027' }) {
  if (!world) return null
  const bySlot = Object.fromEntries(slots.map((s) => [s.slot, s]))
  const winner = world.winner
  // Who stands in the spot a slot's winner moves on to: the real winner, else your pick.
  const out = (slot) => winner[slot] || picks[slot] || null
  // How your pick in a game stands: right, wrong, or still to play.
  const markOf = (slot) => (!picks[slot] ? null : !winner[slot] ? 'open' : winner[slot] === picks[slot] ? 'right' : 'wrong')

  // Grey lines first and lit ones after, so a winner's path is never painted over by the
  // grey half of its joint (Grant, 2026-12-18: "looks chopped ... gray bits over the line").
  const dim = []
  const lit = []
  const spots = []
  const badges = []
  const leg = (d, color) => {
    const on = color !== DIM
    ;(on ? lit : dim).push(
      <path key={`${on ? 'l' : 'd'}${(on ? lit : dim).length}`} d={d} stroke={color} strokeWidth="2.5" fill="none"
            strokeLinecap="round" strokeLinejoin="round" filter={on ? 'url(#br-glow)' : undefined} />,
    )
  }
  // A team's leg into the joint, as one line with rounded corners, then on to the next spot
  // when it is the one going through.
  const C = 5
  const path = (x1, y, xm, ym, x2) => {
    const dy = ym > y ? C : -C
    const into = `M${x1} ${y}H${xm - C}Q${xm} ${y} ${xm} ${y + dy}V${ym - dy}`
    return x2 == null ? `${into}V${ym}` : `${into}Q${xm} ${ym} ${xm + C} ${ym}H${x2}`
  }
  // One game's lines: each team's leg into the middle, then on to the next spot. Only the
  // team going on (the winner, or your pick while it is still to play) lights its leg.
  const join = (slot, x1, ya, yb, x2, ta, tb) => {
    const xm = (x1 + x2) / 2
    const ym = (ya + yb) / 2
    const w = winner[slot]
    const on = w || picks[slot]
    const color = w ? (picks[slot] === w ? GREEN : GOLD) : GOLD
    const through = !!on && (on === ta || on === tb)
    for (const [t, y] of [[ta, ya], [tb, yb]]) {
      if (through && t === on) leg(path(x1, y, xm, ym, x2), color)
      else leg(path(x1, y, xm, ym, null), DIM)
    }
    if (!through) leg(`M${xm} ${ym}H${x2}`, DIM)
    return ym
  }
  // A team in game `slot`. `from` is the game that put it here, for your pick still to play.
  const spot = (x, y, abbr, slot, { seed = false, from = null } = {}) => {
    const t = TEAMS[abbr]
    const k = spots.length
    if (!abbr) {
      spots.push(
        <g key={k}>
          <circle cx={x} cy={y} r={R} fill="#14171c" stroke="#4d5562" strokeWidth="1.5" strokeDasharray="3 3" />
          <text x={x} y={y + 5} textAnchor="middle" className="brt-q">?</text>
        </g>,
      )
      return
    }
    const mine = !!slot && picks[slot] === abbr
    const mark = mine ? markOf(slot) : from && picks[from] === abbr && !winner[from] ? 'open' : null
    const beaten = !!slot && !!winner[slot] && winner[slot] !== abbr
    spots.push(
      <g key={k} opacity={beaten ? (mine ? 0.55 : 0.38) : 1}>
        {mark && <circle cx={x} cy={y} r={R + 3.5} fill="none" stroke={RING[mark]} strokeWidth="2" filter="url(#br-glow)" />}
        {/* A pick fills with its school's color, never white: white washed the logo out. */}
        <circle cx={x} cy={y} r={R} fill={mark ? colorOf(abbr) : '#1c2027'} stroke={mark ? 'none' : '#333a45'} strokeWidth="1.5" />
        <image
          href={logoSrc(`${t.id}-dark`)}
          x={x - R * 0.78}
          y={y - R * 0.78}
          width={R * 1.56}
          height={R * 1.56}
        />
        {seed && (
          <text x={x + R + 7} y={y + 5} className="brt-seed">
            {t.seed}
          </text>
        )}
      </g>,
    )
    // The check or cross sits on top, at full strength even on a dimmed logo.
    if (mark === 'right' || mark === 'wrong') {
      badges.push(
        <g key={k} className={`brt-badge is-${mark}`} transform={`translate(${x + R - 2} ${y - R + 2})`}>
          <circle r="7.5" fill={RING[mark]} stroke="#0b0d10" strokeWidth="2" />
          {mark === 'right'
            ? <path d={'M-4.5 0.5 L-1.5 3.5 L4.5 -3'} stroke="#04210f" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            : <path d={'M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5'} stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />}
        </g>,
      )
    }
  }

  const qfMid = []
  QF.forEach((qf, i) => {
    const r1 = bySlot[qf]?.feed_b
    const [a, b] = world.teams[r1] || []
    const ya = 40 + i * 120
    const yb = ya + GAP
    spot(16, ya, a, r1, { seed: true })
    spot(16, yb, b, r1, { seed: true })
    const ym = join(r1, 52, ya, yb, 62, a, b)
    // the quarterfinal: the first-round winner over the team with the bye
    const w = out(r1)
    const bye = world.teams[qf]?.[0]
    spot(80, ym - GAP / 2, w, qf, { from: r1 })
    spot(80, ym + GAP / 2, bye, qf)
    qfMid.push(join(qf, 99, ym - GAP / 2, ym + GAP / 2, 122, w, bye))
  })
  const sfMid = ['SFA', 'SFB'].map((sf, k) => {
    const y1 = qfMid[2 * k]
    const y2 = qfMid[2 * k + 1]
    const t1 = out(QF[2 * k])
    const t2 = out(QF[2 * k + 1])
    spot(140, y1, t1, sf, { from: QF[2 * k] })
    spot(140, y2, t2, sf, { from: QF[2 * k + 1] })
    return join(sf, 159, y1, y2, 178, t1, t2)
  })
  const f1 = out('SFA')
  const f2 = out('SFB')
  spot(196, sfMid[0], f1, 'F', { from: 'SFA' })
  spot(196, sfMid[1], f2, 'F', { from: 'SFB' })
  const fy = join('F', 215, sfMid[0], sfMid[1], 228, f1, f2)

  // The football mark only, no CFP lettering (Grant, 2026-12-12), centred in its space.
  const LOGO_H = 112
  const LOGO_W = LOGO_H * (57 / 74)
  const LOGO_X = (228 + W) / 2
  return (
    <svg className="brt" viewBox={`-6 0 ${W + 6} ${H}`} role="img" aria-label="Your Playoff bracket">
      <defs>
        <filter id="br-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="br-halo">
          <stop offset="0" stopColor="#ffc440" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ffc440" stopOpacity="0" />
        </radialGradient>
      </defs>
      {[
        [22, 'First'],
        [80, 'Quarters'],
        [140, 'Semis'],
        [196, 'Title'],
      ].map(([x, t]) => (
        <text key={t} x={x} y={14} textAnchor="middle" className="brt-round">
          {t}
        </text>
      ))}
      {dim}
      {lit}
      {spots}
      {badges}
      <circle cx={LOGO_X} cy={fy} r={(W - 228) / 2} fill="url(#br-halo)" />
      <image href={`${base}cfp-mark.svg`} x={LOGO_X - LOGO_W / 2} y={fy - LOGO_H / 2} width={LOGO_W} height={LOGO_H} />
    </svg>
  )
}
