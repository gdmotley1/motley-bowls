import { TEAMS } from '../lib/bracket.js'
import { logoSrc } from '../lib/logoSrc.js'

/**
 * The whole Playoff as a bracket drawn in lines, left to right into the CFP logo: option B
 * of four (Grant, 2026-12-12, "Definitely B", with the logo in place of a drawn trophy).
 *
 * Each spot shows the team that is really there once its game is final, else your pick, else
 * a question mark. Your picks wear a gold ring and the lines they travel glow gold, so the
 * path you picked gets brighter as you fill the rounds. A team that lost goes dim.
 *
 * One SVG on a 320-wide box, about one to one on a phone, so 13px text stays 13px.
 */

const W = 320
const H = 346
const R = 13
// Two teams in a game sit 38 apart: a picked team's gold ring reaches R + 4.5, so two
// rings side by side still clear each other (Grant, 2026-12-12: Georgia cut Indiana's off).
const GAP = 38
const GOLD = '#ffd25e'
const DIM = '#3a414c'
const base = import.meta.env.BASE_URL

// Quarterfinal order, each with the first-round game that feeds it.
const QF = ['QFA', 'QFB', 'QFC', 'QFD']

export default function BracketTree({ slots, world, picks, colorOf = () => '#1c2027' }) {
  if (!world) return null
  const bySlot = Object.fromEntries(slots.map((s) => [s.slot, s]))
  const winner = world.winner
  const lost = new Set()
  for (const s of slots) {
    const w = winner[s.slot]
    const [a, b] = world.teams[s.slot] || []
    if (w) lost.add(w === a ? b : a)
  }
  // Who stands in the spot a slot's winner moves on to: the real winner, else your pick.
  const out = (slot) => winner[slot] || picks[slot] || null
  const mine = (slot, abbr) => !!abbr && picks[slot] === abbr

  const lines = []
  const spots = []
  const join = (x1, ya, yb, x2, lit) => {
    const xm = (x1 + x2) / 2
    const ym = (ya + yb) / 2
    lines.push(
      <path
        key={lines.length}
        d={`M${x1} ${ya}H${xm}V${yb}M${x1} ${yb}H${xm}M${xm} ${ym}H${x2}`}
        stroke={lit ? GOLD : DIM}
        strokeWidth="2.5"
        fill="none"
        filter={lit ? 'url(#br-glow)' : undefined}
      />,
    )
    return ym
  }
  const spot = (x, y, abbr, { ring = false, seed = false } = {}) => {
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
    spots.push(
      <g key={k} opacity={lost.has(abbr) ? 0.38 : 1}>
        {ring && <circle cx={x} cy={y} r={R + 3.5} fill="none" stroke={GOLD} strokeWidth="2" filter="url(#br-glow)" />}
        {/* A pick fills with its school's color, never white: white washed the logo out. */}
        <circle cx={x} cy={y} r={R} fill={ring ? colorOf(abbr) : '#1c2027'} stroke={ring ? 'none' : '#333a45'} strokeWidth="1.5" />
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
  }

  const qfMid = []
  QF.forEach((qf, i) => {
    const r1 = bySlot[qf]?.feed_b
    const [a, b] = world.teams[r1] || []
    const ya = 40 + i * 82
    const yb = ya + GAP
    spot(16, ya, a, { ring: mine(r1, a), seed: true })
    spot(16, yb, b, { ring: mine(r1, b), seed: true })
    const ym = join(47, ya, yb, 65, !!picks[r1])
    // the quarterfinal: the first-round winner over the team with the bye
    const w = out(r1)
    const bye = world.teams[qf]?.[0]
    spot(80, ym - GAP / 2, w, { ring: mine(r1, w) || mine(qf, w) })
    spot(80, ym + GAP / 2, bye, { ring: mine(qf, bye) })
    qfMid.push(join(95, ym - GAP / 2, ym + GAP / 2, 125, !!picks[qf]))
  })
  const sfMid = ['SFA', 'SFB'].map((sf, k) => {
    const y1 = qfMid[2 * k]
    const y2 = qfMid[2 * k + 1]
    const t1 = out(QF[2 * k])
    const t2 = out(QF[2 * k + 1])
    spot(140, y1, t1, { ring: mine(QF[2 * k], t1) })
    spot(140, y2, t2, { ring: mine(QF[2 * k + 1], t2) })
    return join(155, y1, y2, 181, !!picks[sf])
  })
  const f1 = out('SFA')
  const f2 = out('SFB')
  spot(196, sfMid[0], f1, { ring: mine('SFA', f1) })
  spot(196, sfMid[1], f2, { ring: mine('SFB', f2) })
  const fy = join(211, sfMid[0], sfMid[1], 228, !!picks.F)

  // The football mark only, no CFP lettering (Grant, 2026-12-12), centred in its space.
  const LOGO_H = 96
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
      {lines}
      {spots}
      <circle cx={LOGO_X} cy={fy} r={(W - 228) / 2} fill="url(#br-halo)" />
      <image href={`${base}cfp-mark.svg`} x={LOGO_X - LOGO_W / 2} y={fy - LOGO_H / 2} width={LOGO_W} height={LOGO_H} />
    </svg>
  )
}
