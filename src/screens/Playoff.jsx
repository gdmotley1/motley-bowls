import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import { Portal, Rank, Sheet, Spinner } from '../components/ui.jsx'
import Matchup from '../components/Matchup.jsx'
import BracketTree from '../components/BracketTree.jsx'
import Mark from '../components/Mark.jsx'
import { ScoreRow } from './Board.jsx'
import { kickoffLabel } from '../lib/format.js'
import { schoolPanel } from '../lib/schoolField.js'
import { useTeams } from '../lib/teams.js'
import { usePlayoffResults } from '../lib/usePlayoffResults.js'
import { usePlayoffGames } from '../lib/playoffGames.js'
import { useRanks } from '../lib/useRanks.js'
import { ROUNDS, TEAMS, bracketWorld, leftIn, roundOpen, scoreBracket, slotLocked } from '../lib/bracket.js'

/**
 * The Playoff bracket, round by round: option 1 of four (Grant, 2026-12-11, "okay well do 1").
 *
 * A tab per round, each the same size and centred. Tap the winner of each game and that
 * team moves into the next round. The whole bracket is filled before the first round and
 * locks at its first kickoff; the server enforces that (migration 003), this screen only
 * stops offering the taps. No leaderboard: the Standings tab already has it (Grant,
 * 2026-12-19), so the tab opens on the bracket and its round pager.
 *
 * Every tap saves, a moment later, so closing the app halfway loses nothing.
 *
 * From kickoff each game card lists who took each side (option 5), and the bracket above
 * lights every winner's path gold, green where you had them (option 1A, 2026-12-18).
 */

const PANEL = '#2a2f37'

export default function Playoff({ me, onNavigate }) {
  // Open on the bracket as last seen (api.peek), then the server's (2026-12-14).
  const [data, setData] = useState(() => api.peek('bracket') ?? null)
  const [picks, setPicks] = useState(() => api.peek('bracket')?.mine || {})
  const [round, setRound] = useState('R1')
  const [status, setStatus] = useState(null) // 'saving' | 'saved' | error text
  const [error, setError] = useState(null)
  const [champ, setChamp] = useState(null) // the abbr just picked to win it all
  const timer = useRef(null)
  const pending = useRef({}) // picks waiting to be sent
  const tapped = useRef({}) // every pick made on this visit, so a late refresh cannot undo one
  const teams = useTeams()
  // String both sides: the library's ids are strings and TEAMS' are numbers, and a strict
  // match found nothing, so every picked panel fell back to grey (Grant, 2026-12-12).
  const teamOf = useCallback((id) => teams?.find((t) => String(t.id) === String(id)), [teams])
  const [preview, setPreview] = useState(null) // the slot whose matchup sheet is open
  const ranks = useRanks()

  useEffect(() => {
    let alive = true
    api
      .getBracket()
      .then((d) => {
        if (!alive) return
        setData(d)
        // A tap made in the moment before this answered is already on its way up; keep it.
        setPicks({ ...(d.mine || {}), ...pending.current, ...tapped.current })
      })
      .catch((e) => alive && setError(friendly(e)))
    return () => {
      alive = false
      clearTimeout(timer.current)
    }
  }, [])

  const results = usePlayoffResults(data)

  // Each tap is one game's pick. Taps close together go up as one save.
  const save = useCallback((slotId, abbr) => {
    pending.current = { ...pending.current, [slotId]: abbr }
    clearTimeout(timer.current)
    setStatus('saving')
    timer.current = setTimeout(() => {
      const batch = pending.current
      pending.current = {}
      api
        .saveBracket(batch)
        .then(() => setStatus('saved'))
        .catch((e) => setStatus(friendly(e)))
    }, 500)
  }, [])

  // Open on the round being played now: the newest one that has opened.
  const world = useMemo(() => (data ? bracketWorld(data.slots, results) : null), [data, results])
  const espnGames = usePlayoffGames(data?.slots, world)
  const opened = useRef(false)
  useEffect(() => {
    if (!world || opened.current) return
    opened.current = true
    const live = [...ROUNDS].reverse().find((r) => roundOpen(data.slots, world, r.id))
    setRound(live.id)
  }, [world, data])

  if (error) return <p className="err">{error}</p>
  if (!data) return <Spinner />

  const { slots, locked } = data
  const shown = picks
  const marks = locked ? scoreBracket(slots, shown, results).marks : {}
  const games = slots.filter((s) => s.round === round)
  const meta = ROUNDS.find((r) => r.id === round)
  const prevRound = ROUNDS[ROUNDS.findIndex((r) => r.id === round) - 1]
  const open = roundOpen(slots, world, round)
  const stillOpen = games.filter((s) => !slotLocked(s))
  const left = stillOpen.filter((s) => !picks[s.slot]).length
  const pts = games[0]?.points

  const onPick = (slot, abbr) => {
    if (slotLocked(slot) || !open) return
    const next = { ...picks, [slot.slot]: abbr }
    tapped.current = { ...tapped.current, [slot.slot]: abbr }
    setPicks(next)
    save(slot.slot, abbr)
    // Picking the title game crowns your champion. Tapping the same team again keeps it,
    // so only a new champion celebrates.
    if (slot.round === 'F' && next[slot.slot] === abbr && picks[slot.slot] !== abbr) setChamp(abbr)
  }

  return (
    <div className="jb bracket">
      {champ && (
        <Champion
          abbr={champ}
          teamOf={teamOf}
          onClose={() => setChamp(null)}
          onStandings={() => {
            setChamp(null)
            onNavigate?.('standings')
          }}
        />
      )}
      <div className="jb-wall">
        {/* No "Bracket 4/4 picked" strip: the bracket is the star (Grant, 2026-12-13). */}

        {/* Option 1's hero with option B's bracket, the lines your picks travel lit gold,
            running into the Playoff's own logo (Grant, 2026-12-12: "Definitely B"). */}
        <div className="br-hero">
          <p className="br-hero__kick">College Football Playoff</p>
          <h2>The bracket</h2>
          <BracketTree
            slots={slots}
            world={world}
            picks={shown}
            games={espnGames}
            colorOf={(abbr) => schoolPanel(teamOf(TEAMS[abbr]?.id), PANEL)}
          />
        </div>

        {/* The round pager sits with the games it steps through, below the bracket, not under
            the bracket's title where it read as a control for the bracket (Grant, 2026-12-19).
            The bracket is bigger and has the first screen to itself. */}
        <RoundPager rounds={ROUNDS} round={round} slots={slots} shown={shown} world={world} pts={pts}
                    onRound={setRound} />
        <p className="br-hint">
          {!open
            ? `Opens once every ${prevRound.title.toLowerCase()} game is final. Then you pick this round.`
            : stillOpen.length === 0
                ? 'Winners move on in gold, green where you had them. A cross is a miss.'
                : round === 'F'
                  ? 'Pick your national champion. It locks at kickoff.'
                  : 'Pick the winner of each game. Each one locks at kickoff.'}
        </p>

        <div className="br-games">
          {inPlayOrder(games, espnGames).map((s) => (
            <SlotCard
              key={s.slot}
              slot={s}
              slots={slots}
              picks={shown}
              world={world}
              open={open}
              mark={marks[s.slot]}
              locked={slotLocked(s)}
              teamOf={teamOf}
              onPick={onPick}
              game={espnGames[s.slot]}
              onPreview={() => setPreview(s.slot)}
              entries={data.entries}
              me={me}
            />
          ))}
        </div>

        {open && stillOpen.length > 0 && (
          <div className={`br-foot${left > 0 ? '' : ' is-done'}`} aria-live="polite">
            <span className="br-foot__count num">
              {games.length - stillOpen.length + stillOpen.filter((x) => picks[x.slot]).length}/{games.length}
            </span>
            <span className="br-foot__text">
              {left > 0 ? `${left} to pick` : 'All picked'}
              <small>
                {status === 'saving'
                  ? 'Saving…'
                  : status && status !== 'saved'
                    ? status
                    : 'Saved. Change any pick until kickoff.'}
              </small>
            </span>
          </div>
        )}

      </div>

      <Sheet open={!!preview} onClose={() => setPreview(null)} label="Matchup preview" flush>
        {preview && espnGames[preview] && (
          <Matchup
            key={preview}
            game={espnGames[preview]}
            ranks={ranks}
            picked={shown[preview]}
            onChoose={
              slotLocked(slots.find((x) => x.slot === preview))
                ? undefined
                : (_g, abbr) => onPick(slots.find((x) => x.slot === preview), abbr)
            }
          />
        )}
      </Sheet>
    </div>
  )
}

/* The Playoff seed by ESPN team id, the number every Playoff card shows beside a team.
   A finished game's rows are the Board's, which read the AP poll; handed this instead
   they show the seed (Grant, 2026-12-19: "BYU is number 10" on the 8 seed, AP #10). */
const SEEDS = new Map(Object.values(TEAMS).map((t) => [String(t.id), t.seed]))

/**
 * A round's games in the order they are played (Grant, 2026-12-19): anything live on top,
 * the earliest kickoff first when two are on at once, then the games still to come by
 * kickoff, then the finals. "If something is live, put it at the top."
 */
export function inPlayOrder(slots, espnGames) {
  const kick = (s) => Date.parse(espnGames[s.slot]?.kickoff || s.kickoff || s.locks_at || '') || Infinity
  const stage = (s) => {
    const g = espnGames[s.slot]
    if (!g) return 1
    if (g.state === 'post') return 2
    if (g.state === 'in') return 0
    return 1
  }
  return slots
    .map((s, i) => ({ s, i }))
    .sort((a, b) => stage(a.s) - stage(b.s) || kick(a.s) - kick(b.s) || a.i - b.i)
    .map((x) => x.s)
}

/** "Peach Bowl", "First round", "Semifinal", "National Championship". */
function slotTitle(slot) {
  const l = slot.label || ''
  if (/Bowl$/.test(l)) return l
  if (slot.round === 'R1') return 'First round'
  return l || ROUNDS.find((r) => r.id === slot.round)?.title || ''
}

/** The line beside the time: the round under a bowl's name, the host on a campus game. */
function slotRound(slot) {
  const l = slot.label || ''
  if (slot.round === 'R1') return l.replace(/^At /, 'at ')
  if (/Bowl$/.test(l)) return { QF: 'Quarterfinal', SF: 'Semifinal', F: 'Title game' }[slot.round] || ''
  return 'CFP'
}

function SlotCard({ slot, slots, picks, world, open, mark, locked, teamOf, onPick, game, onPreview, entries, me }) {
  const [a, b] = world.teams[slot.slot]
  const pick = picks[slot.slot]
  // From kickoff each side shows its score where the pick's check sat (Grant, 2026-12-19):
  // your pick is still the gold panel, so the check said nothing the panel did not.
  const played = !!game && game.state !== 'pre' && game.home_score != null
  const scoreOf = (abbr) => (!played ? null : abbr === game.home_abbr ? game.home_score : game.away_score)
  const final = played && game.state === 'post'
  const lead = played ? (game.home_score > game.away_score ? game.home_abbr : game.away_score > game.home_score ? game.away_abbr : null) : null
  /* A finished game reads exactly as the Bowls tab's Board shows a final: the nameplate
     with FINAL, then each school's lit row and LED score, the loser greyed. It replaced
     the gold pick panels and a green "Winner" tag (Grant, 2026-12-19: "make it look just
     like the other one under the board tab"). Who picked whom below is unchanged. */
  if (final && a && b) {
    const won = world.winner[slot.slot] || lead
    return (
      <article className="jb-game is-final br-final" data-slot={slot.slot}>
        <header className="jb-plate">
          <h4 className="jb-bowl">{slotTitle(slot)}</h4>
          <span className="jb-pill is-final">Final</span>
        </header>
        {['away', 'home'].map((side) => (
          <ScoreRow key={side} game={game} side={side} teamOf={teamOf} ranks={SEEDS} leader={won} done showScore />
        ))}
        <Sides slot={slot} teams={[a, b]} won={world.winner[slot.slot]} entries={entries} me={me} teamOf={teamOf} />
      </article>
    )
  }
  /* A game being played reads as the Board shows one live (Grant, 2026-12-19: "make that
     the style for the game when it looks live"): the round over a red pill with the clock,
     each school's lit row and LED score, an arrow at the leader. The Matchup button stays
     where the Board has the line, because it holds the live win probability. Who picked
     whom below is unchanged. */
  if (played && !final && a && b) {
    return (
      <article className="jb-game is-live br-live" data-slot={slot.slot}>
        <h4 className="jb-bowl">{slotTitle(slot)}</h4>
        <header className="jb-game__hd">
          <span className="jb-pill is-live">
            <i />
            {game.status_detail || 'Live'}
          </span>
          <button
            className="grow__preview"
            onClick={onPreview}
            aria-label={`Matchup preview: ${game.away_abbr} at ${game.home_abbr}`}
          >
            <span className="grow__shine" aria-hidden="true" />
            Preview
            <b aria-hidden="true">&rsaquo;</b>
          </button>
        </header>
        {['away', 'home'].map((side) => (
          <ScoreRow key={side} game={game} side={side} teamOf={teamOf} ranks={SEEDS} leader={lead} showScore />
        ))}
        <Sides slot={slot} teams={[a, b]} won={world.winner[slot.slot]} entries={entries} me={me} teamOf={teamOf} />
      </article>
    )
  }
  return (
    // A game being played looks live, as on the Board: the locked look darkened both teams
    // the moment it kicked off (Grant, 2026-12-19: "doesn't look like the game is live").
    <article className={`grow br-game${pick ? ' is-done' : ''}${locked ? ' is-locked' : ''}${played ? ' is-playing' : ''}`}>
      {/* The bowl is the headline ("Peach Bowl"), the round and the time under it in the
          Bowls tab's gold box. It said "CFP · Quarterfinals" on every card with the bowl in
          small grey type (Grant, 2026-12-13). */}
      <h4 className="grow__bowl br-game__title">{slotTitle(slot)}</h4>
      <div className="br-game__head">
        <div className="br-game__meta">
          <span className={`grow__when${played && !final ? ' is-live' : ''}`}>
            {played
              ? final
                ? 'Final'
                : game.status_detail || 'Live'
              : slot.round === 'SF' && !(a && b)
                ? 'Jan 14 or 15'
                : kickoffLabel(slot.locks_at || slot.kickoff)}
          </span>
          <span className="br-game__round">{slotRound(slot)}</span>
        </div>
        {mark && <span className={`br-mark br-mark--${mark}`}>{mark === 'right' ? 'Winner' : 'Missed'}</span>}
        {game && (
          <button
            className="grow__preview"
            onClick={onPreview}
            aria-label={`Matchup preview: ${game.away_abbr} at ${game.home_abbr}`}
          >
            <span className="grow__shine" aria-hidden="true" />
            Preview
            <b aria-hidden="true">&rsaquo;</b>
          </button>
        )}
      </div>
      <div className="grow__teams">
        {[
          [a, slot.feed_a],
          [b, slot.feed_b],
        ].map(([abbr, feed], i) =>
          abbr && open ? (
            <TeamButton
              key={i}
              abbr={abbr}
              selected={pick === abbr}
              dimmed={!!pick && pick !== abbr}
              mark={pick === abbr ? mark : null}
              score={scoreOf(abbr)}
              behind={played && lead !== null && lead !== abbr && final}
              disabled={locked}
              teamOf={teamOf}
              onClick={() => onPick(slot, abbr)}
            />
          ) : abbr ? (
            // A round still to open shows its teams the way you will pick them, just not yet.
            <TeamButton
              key={i}
              abbr={abbr}
              ahead={startsOn(slot.locks_at || slot.kickoff)}
              disabled
              teamOf={teamOf}
              onClick={() => {}}
            />
          ) : (
            <Ahead key={i} feed={feed} slots={slots} world={world} teamOf={teamOf} />
          ),
        )}
      </div>
      {slotLocked(slot) && a && b && (
        <Sides slot={slot} teams={[a, b]} won={world.winner[slot.slot]} entries={entries} me={me} teamOf={teamOf} />
      )}
    </article>
  )
}

/**
 * Who took whom, team sections (Grant, 2026-12-19, "do B"): each team a tall panel in its
 * school's color with its logo as a watermark, the count huge, everyone who took it in big
 * lettering. No header (option 1 of four, "Build 1"): the school name made the panel read
 * as one long list, and the faded logo already says whose side it is, so the names start
 * at the top beside the count and the points line sits at the bottom. Once final the
 * winner's panel glows green over a plain "+20 each" line and the loser's goes grey,
 * names crossed out, over "No points". No pill and no dot before
 * the plus (his two notes on the mockup). Shown from kickoff, when the server first sends
 * anyone's pick on the game (bowl_get_bracket), never before.
 */
function Sides({ slot, teams, won, entries, me, teamOf }) {
  const took = (abbr) =>
    (entries || [])
      .filter((e) => e.picks?.[slot.slot] === abbr)
      .map((e) => e.name)
      .sort((x, y) => x.localeCompare(y))
  return (
    <div className="br-sides" aria-label="Who picked whom">
      {teams.map((abbr) => {
        const names = took(abbr)
        const t = TEAMS[abbr] || {}
        const team = teamOf(t.id)
        const school = team?.school || t.school || abbr
        const state = !won ? '' : won === abbr ? ' is-right' : ' is-wrong'
        return (
          <div key={abbr} className={`br-side${state}`} style={{ '--br-side': schoolPanel(team, PANEL) }}
               aria-label={`${school}: ${names.length}`}>
            <Mark id={t.id} abbr={abbr} size={110} className="br-side__wm" />
            <b className="br-side__count num">{names.length}</b>
            <div className="br-side__names">
              {names.length === 0 && <p className="br-side__who is-none">Nobody</p>}
              {names.map((n) => (
                <p key={n} className={`br-side__who${n === me?.name ? ' is-me' : ''}`}>
                  {n}
                </p>
              ))}
            </div>
            {won && <p className="br-side__score">{won === abbr ? `+${slot.points} each` : 'No points'}</p>}
          </div>
        )
      })}
    </div>
  )
}

/** Everyone who could still reach a slot: its winner once known, else both sides' hopefuls. */
function hopefuls(slotId, slots, world) {
  if (world.winner[slotId]) return [world.winner[slotId]]
  const s = slots.find((x) => x.slot === slotId)
  if (!s) return []
  const [a, b] = world.teams[slotId] || []
  return [...(a ? [a] : hopefuls(s.feed_a, slots, world)), ...(b ? [b] : hopefuls(s.feed_b, slots, world))]
}

/* A side not settled yet: the schools that could fill it, as a panel the size of a team's,
   "Indiana or BYU" in both colors, or "Peach Bowl winner" with every logo still alive. */
function Ahead({ feed, slots, world, teamOf }) {
  const who = hopefuls(feed, slots, world)
  const school = (abbr) => teamOf(TEAMS[abbr]?.id)?.school || TEAMS[abbr]?.school || abbr
  const color = (abbr) => schoolPanel(teamOf(TEAMS[abbr]?.id), PANEL)
  // A semifinal is named by its two bowls, so the title game's sides read differently.
  const f = slots.find((x) => x.slot === feed)
  const bowl = (id) => (slots.find((x) => x.slot === id)?.label || '').replace(/ Bowl$/, '')
  const label =
    who.length === 2
      ? `${school(who[0])} or ${school(who[1])}`
      : f?.round === 'SF'
        ? `${bowl(f.feed_a)}/${bowl(f.feed_b)} winner`
        : `${f?.label || 'Earlier'} winner`
  return (
    <div
      className={`tpick br-ahead${who.length === 2 ? ' br-ahead--two' : ''}`}
      style={{ '--ah-a': color(who[0]), '--ah-b': color(who[1] || who[0]) }}
    >
      <span className="br-ahead__logos">
        {who.slice(0, 4).map((abbr) => (
          <Mark key={abbr} id={TEAMS[abbr]?.id} abbr={abbr} size={who.length > 2 ? 24 : 30} />
        ))}
      </span>
      <span className="tpick__name br-ahead__name">
        <span className="tpick__label">{label}</span>
      </span>
    </div>
  )
}

function TeamButton({ abbr, selected, dimmed, mark, disabled, teamOf, onClick, ahead = false, score = null, behind = false }) {
  const t = TEAMS[abbr] || {}
  const team = teamOf(t.id)
  const school = team?.school || t.school || abbr
  return (
    <button
      className={`tpick${selected ? ' is-picked' : ''}${dimmed ? ' is-other' : ''}${mark ? ` is-${mark}` : ''}${ahead ? ' br-soon' : ''}${behind ? ' is-loser' : ''}`}
      style={{ '--jb-team': schoolPanel(team, PANEL) }}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`Pick ${school}`}
    >
      {/* The logo as it is, never on a white disc: that washed it out (Grant, 2026-12-12).
          A pick plays a gold sweep across the panel once, keyed so each new pick replays it. */}
      <Mark id={t.id} abbr={abbr} size={selected ? 42 : 36} />
      {selected && <span className="br-sweep" key={abbr} aria-hidden="true" />}
      <span className="tpick__name">
        <Rank n={t.seed} />
        <span className="tpick__label">{school}</span>
      </span>
      {score != null ? (
        <span className={`br-score num${behind ? ' is-behind' : ''}`}>{score}</span>
      ) : ahead ? (
        <span className="br-soon__tag">{ahead === true ? 'Soon' : `Starts ${ahead}`}</span>
      ) : selected ? (
        // The empty circle fills in: gold with a dark check, then green or red once the
        // game is played. No word, no pill (Grant, 2026-12-14: "Build 1").
        <span className="br-dot" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16">
            {mark === 'wrong'
              ? <path d="M6 6 L18 18 M18 6 L6 18" />
              : <path d="M5 12.5 L10 17.5 L19 7" />}
          </svg>
        </span>
      ) : (
        <span className="tpick__slot" aria-hidden="true" />
      )}
    </button>
  )
}

// Gold confetti, worked out once so it does not reshuffle on every render.
const CONFETTI = Array.from({ length: 70 }, (_, i) => {
  const r = (n) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453
    return x - Math.floor(x)
  }
  return {
    left: `${(r(1) * 100).toFixed(1)}%`,
    delay: `${(r(2) * 1.2).toFixed(2)}s`,
    dur: `${(2.4 + r(3) * 1.8).toFixed(2)}s`,
    drift: `${Math.round((r(4) - 0.5) * 120)}px`,
    spin: `${Math.round(360 + r(5) * 720)}deg`,
    w: `${Math.round(6 + r(6) * 6)}px`,
    shade: ['#ffe27a', '#f5c542', '#e0a52a', '#fff4c4', '#c98a12'][i % 5],
  }
})

/** The pop-up for crowning your national champion. */
function Champion({ abbr, teamOf, onClose, onStandings }) {
  const t = TEAMS[abbr] || {}
  const team = teamOf(t.id)
  const school = team?.school || t.school || abbr
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <Portal>
      <div className="champ" role="dialog" aria-modal="true" aria-label={`National champions: ${school}`}>
        <button className="champ__scrim" aria-label="Close" onClick={onClose} />
        <div className="champ__confetti" aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              style={{
                left: c.left,
                width: c.w,
                background: c.shade,
                animationDelay: c.delay,
                animationDuration: c.dur,
                '--drift': c.drift,
                '--spin': c.spin,
              }}
            />
          ))}
        </div>
        <div className="champ__card" style={{ '--jb-team': schoolPanel(team, PANEL) }}>
          <div className="champ__rays" aria-hidden="true" />
          <span className="champ__kicker">Your pick</span>
          <div className="champ__logo">
            <Mark id={t.id} abbr={abbr} size={112} />
          </div>
          <span className="champ__title">National champions</span>
          <span className="champ__school">{school}</span>
          <button className="btn btn--led champ__go" onClick={onStandings}>
            See standings
          </button>
          <button className="champ__stay" onClick={onClose}>
            Back to my bracket
          </button>
        </div>
      </div>
    </Portal>
  )
}

/** "12/27", the day a game kicks off in Eastern time; "Soon" stands in when it is not set. */
function startsOn(iso) {
  if (!iso) return true
  return new Date(iso).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'America/New_York' })
}

/** The round you are on between two arrows, its first day and games, and a dot per round. */
function RoundPager({ rounds, round, slots, shown, world, pts, onRound }) {
  const at = rounds.findIndex((r) => r.id === round)
  const r = rounds[at]
  const these = slots.filter((x) => x.round === r.id)
  const first = these.map((x) => x.locks_at || x.kickoff).filter(Boolean).sort()[0]
  const day = first
    ? new Date(first).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })
    : null
  const n = these.length
  const each = pts ? ` · ${pts} pts each` : ''
  const sub = roundOpen(slots, world, r.id)
    ? `${n - leftIn(slots, shown, r.id)} of ${n} picked${each}`
    : `${day ? `${day} · ` : ''}${n} ${n === 1 ? 'game' : 'games'}${each}`
  const go = (k) => rounds[k] && onRound(rounds[k].id)
  return (
    <nav className="br-pager" aria-label="Rounds">
      <div className="br-pager__bar">
        <button className="br-pager__ar" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous round">
          &lsaquo;
        </button>
        <div className="br-pager__mid" aria-live="polite">
          <b>{r.title}</b>
          <small className="num">{sub}</small>
          <span className="br-pager__dots">
            {rounds.map((x, k) => (
              <button
                key={x.id}
                className={k === at ? 'is-on' : undefined}
                onClick={() => go(k)}
                aria-label={x.title}
                aria-current={k === at ? 'true' : undefined}
              />
            ))}
          </span>
        </div>
        <button
          className="br-pager__ar"
          onClick={() => go(at + 1)}
          disabled={at === rounds.length - 1}
          aria-label="Next round"
        >
          &rsaquo;
        </button>
      </div>
    </nav>
  )
}
