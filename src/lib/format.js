/** Display helpers. Everything is shown in the viewer's own timezone. */

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "Sat 3:30 PM" — day plus local time, which is all a picker needs. */
export function kickoffLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const time = d
    .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    .replace(/\s?([AP])M/i, ' $1M')
  // Bowl season runs five weeks, so the weekday alone is ambiguous: "Sat 12/26 2:00 PM".
  return `${DAY[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()} ${time}`
}

/** "5:30 PM" alone, for a card already under its day's heading. */
export function timeLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?([AP])M/i, ' $1M')
}

/**
 * "Saturday, Sep 5" — the heading over a day's games on the Setup screen.
 *
 * Local, like every other label here, so it agrees with the kickoff times underneath it
 * rather than with ESPN's Eastern filing date.
 */
export function dayLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
}

/** "Saturday": the heading over a day's games on the Picks tab, local like the rest. */
export function weekdayLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString([], { weekday: 'long' })
}

/**
 * "Sep 17–19": the days a week's games actually ran, for the strip over the final.
 *
 * Grant, 2026-09-25, picking it off the options board: "for the week just put those date
 * ranges in for the smaller week 3 next to final". The cell used to repeat the week's
 * label, which the pager directly above it already says.
 *
 * One date when every game is on the same day, and both months when a week straddles one
 * ("Sep 30 – Oct 3"). No week of 2026 does: checked against the real calendar, every
 * week's Thursday and Saturday land in the same month. It is here because the ESPN week
 * boundary is a Monday, so a week's window always spans two months somewhere in a season
 * and a Tuesday game would be enough. Local, like every other label here, so it agrees
 * with the kickoff times the rest of the app shows.
 */
export function dateRangeLabel(isos) {
  const days = (isos || [])
    // Boolean first: new Date(null) is the epoch, not an invalid date, and a missing
    // kickoff would come out of here as "Dec 31".
    .filter(Boolean)
    .map((x) => new Date(x))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b)
  if (!days.length) return ''
  const first = days[0]
  const last = days[days.length - 1]
  const mon = (d) => d.toLocaleDateString([], { month: 'short' })
  if (first.toDateString() === last.toDateString()) return `${mon(first)} ${first.getDate()}`
  if (mon(first) === mon(last)) return `${mon(first)} ${first.getDate()}–${last.getDate()}`
  return `${mon(first)} ${first.getDate()} – ${mon(last)} ${last.getDate()}`
}

/** Sort/group key for dayLabel: the local calendar date, as "2026-09-05". */
export function dayKey(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-CA')
}

/**
 * "in 25h", "in 24m", "any moment", "kicked off".
 *
 * Written for a countdown chip that was never built, and unused until the pick nudge
 * shipped on 2026-09-10. Hours run all the way to 48 rather than rolling into days at
 * 24, which is the change the nudge needed: Week 2's first kickoff was 24.8 hours out
 * and "in 1d" is not something anyone can act on, while "in 25h" is.
 *
 * The last minute says "any moment" instead of "in 0m", because a countdown that reaches
 * zero and sits there reads as broken.
 */
export function untilLabel(iso) {
  const ms = new Date(iso).getTime() - Date.now()
  if (Number.isNaN(ms)) return ''
  if (ms <= 0) return 'kicked off'
  const mins = Math.round(ms / 60000)
  if (mins < 1) return 'any moment'
  if (mins < 60) return `in ${mins}m`
  const hrs = Math.round(mins / 60)
  if (hrs < 48) return `in ${hrs}h`
  return `in ${Math.round(hrs / 24)}d`
}

export const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

/**
 * The broadcaster, short enough for the 58px slot on a pick row.
 *
 * Of the twelve networks in a week only "ACC Network" overflowed, ellipsising to
 * "ACC Netw…", which looks like a bug rather than a truncation. These are the networks'
 * own on-air shorthand rather than invented abbreviations.
 */
const TV_SHORT = {
  'ACC Network': 'ACCN',
  'ACC Network Extra': 'ACCNX',
  'SEC Network': 'SECN',
  'SEC Network+': 'SECN+',
  'Big Ten Network': 'BTN',
  'CBS Sports Network': 'CBSSN',
  'ESPN Deportes': 'ESPNDep',
  'Paramount+': 'PARA+',
}

export const tvLabel = (tv) => (tv ? TV_SHORT[tv] || tv : '')

/**
 * Names joined for a heading: "Grant & James", "Grant, Parker & Nicole". Commas, then one
 * ampersand, because two ampersands in a row read like a typo (copy audit, 2026-09-14).
 */
export const ampList = (xs) =>
  xs.length <= 1 ? xs[0] || '' : `${xs.slice(0, -1).join(', ')} & ${xs[xs.length - 1]}`

/* A bowl's sponsor, dropped from the sign over the matchup cards: "Liberty Mutual Music City
   Bowl" reads as "Music City Bowl" (Grant, 2026-12-13). Names where the sponsor IS the bowl
   (Pop-Tarts, ReliaQuest, Duke's Mayo, 68 Ventures, Famous Idaho Potato) are left alone. */
const SPONSORS = [
  'IS4S', 'TransPerfect', 'CURE Auto Insurance', 'Union Home Mortgage', 'Sanders Grossman Law',
  'StaffDNA', 'Radiance Technologies', 'AWM', 'Lockheed Martin', 'San Diego County Credit Union',
  'Isleta', 'Sheraton', 'Bad Boy Mowers', 'Wasabi', 'Freedom Mortgage', 'The Onion', 'JLab',
  'Valero', 'TaxSlayer', 'Liberty Mutual', 'Old El Paso', "Kinder's", 'Ethos', 'SERVPRO',
  'Snoop Dogg', 'AutoZone',
]

/** "Music City Bowl", "CFP First Round", or null when the game has no bowl name. */
export function bowlName(game) {
  const b = game?.bowl
  if (!b) return null
  if (/College Football Playoff|CFP/.test(b)) {
    // "College Football Playoff Quarterfinal at the Rose Bowl Game presented by ..." ->
    // "Rose Bowl · CFP Quarterfinal"
    const round = b.match(/First Round|Quarterfinal|Semifinal|National Championship/)?.[0]
    const host = b.match(/\b(Rose|Sugar|Orange|Cotton|Fiesta|Peach) Bowl\b/)?.[0]
    const cfp = round ? `CFP ${round}` : 'College Football Playoff'
    return host ? `${host} · ${cfp}` : cfp
  }
  const lead = SPONSORS.find((x) => b.startsWith(`${x} `))
  return lead ? b.slice(lead.length + 1) : b
}

/**
 * ESPN's live status as the scorebug's two parts: "1:30 - 2nd" is { quarter: '2nd',
 * clock: '1:30' }. Anything with no clock running ("Halftime", "End of 3rd", "Delayed")
 * comes back whole, as the quarter.
 */
export function clockParts(detail) {
  const m = /^(\d*:\d\d(?:\.\d)?) - (.+)$/.exec((detail || '').trim())
  return m ? { quarter: m[2], clock: m[1] } : { quarter: (detail || '').trim() || 'Live', clock: null }
}
