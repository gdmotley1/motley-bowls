import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import { Avatar, IconLock, Portal, Rank, Sheet, Spinner } from '../components/ui.jsx'
import Matchup from '../components/Matchup.jsx'
import BracketTree from '../components/BracketTree.jsx'
import Led from '../components/Led.jsx'
import Mark from '../components/Mark.jsx'
import { kickoffLabel } from '../lib/format.js'
import { schoolPanel } from '../lib/schoolField.js'
import { useTeams } from '../lib/teams.js'
import { usePlayoffResults } from '../lib/usePlayoffResults.js'
import { usePlayoffGames } from '../lib/playoffGames.js'
import { useRanks } from '../lib/useRanks.js'
import { ROUNDS, TEAMS, bracketStandings, bracketWorld, leftIn, roundOpen, scoreBracket, slotLocked } from '../lib/bracket.js'

/**
 * The Playoff bracket, round by round: option 1 of four (Grant, 2026-12-11, "okay well do 1").
 *
 * A tab per round, each the same size and centred. Tap the winner of each game and that
 * team moves into the next round. The whole bracket is filled before the first round and
 * locks at its first kickoff; the server enforces that (migration 003), this screen only
 * stops offering the taps. Once locked, a leaderboard sits on top and tapping anyone on it
 * shows their bracket, right and wrong marked.
 *
 * Every tap saves, a moment later, so closing the app halfway loses nothing.
 */

const PANEL = '#2a2f37'

export default function Playoff({ me, onNavigate }) {
  const [data, setData] = useState(null)
  const [picks, setPicks] = useState({})
  const [round, setRound] = useState('R1')
  const [viewing, setViewing] = useState(null) // an entry id, once locked
  const [status, setStatus] = useState(null) // 'saving' | 'saved' | error text
  const [error, setError] = useState(null)
  const [allRows, setAllRows] = useState(false)
  const [champ, setChamp] = useState(null) // the abbr just picked to win it all
  const timer = useRef(null)
  const pending = useRef({}) // picks waiting to be sent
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
        setPicks(d.mine || {})
      })
      .catch((e) => alive && setError(friendly(e)))
    return () => {
      alive = false
      clearTimeout(timer.current)
    }
  }, [])

  const results = usePlayoffResults(data)
  const standings = useMemo(
    () => (data?.locked ? bracketStandings(data.slots, data.entries, results) : null),
    [data, results],
  )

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
  const whose = locked && viewing && viewing !== me?.id ? data.entries.find((e) => e.id === viewing) : null
  const shown = whose ? whose.picks || {} : picks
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
        <div className="jb-strip">
          <span>Bracket</span>
          <span className="num">
            {slots.every((x) => slotLocked(x)) ? (
              <>
                <IconLock size={13} /> Locked
              </>
            ) : (
              (() => {
                // Out of the games you can pick so far: the rounds that have opened.
                const live = slots.filter((x) => roundOpen(slots, world, x.round))
                return `${live.filter((x) => picks[x.slot]).length}/${live.length} picked`
              })()
            )}
          </span>
        </div>

        {locked && standings && (
          <section className="jb-panel jb-panel--crowd" aria-label="Bracket leaderboard">
            <h2 className="jb-title">Bracket leaderboard</h2>
            {standings.length === 0 && <p className="jb-names">Nobody filled out a bracket.</p>}
            {standings.filter((p, i) => allRows || i < 5 || p.id === me?.id).map((p) => (
              <button
                key={p.id}
                className={`jb-row br-row${p.rank === 1 && p.points > 0 ? ' is-lead' : ''}${
                  (whose?.id ?? me?.id) === p.id ? ' is-viewing' : ''
                }`}
                style={{ '--jb-team': schoolPanel(teamOf(p.team_id), p.color) }}
                onClick={() => setViewing(p.id)}
                aria-label={`See ${p.name}'s bracket`}
              >
                <span className="jb-rank num">{p.rank}</span>
                <Avatar name={p.name} color={p.color} teamId={p.team_id} size={30} />
                <span className="jb-who">
                  <b>
                    {p.name}
                    {p.id === me?.id && <i className="jb-you">You</i>}
                  </b>
                  <span className="num">
                    {p.correct}-{p.decided - p.correct}
                  </span>
                </span>
                <Led className="jb-pts">{p.points}</Led>
              </button>
            ))}
            {/* The extended family is a long list; the top five and you, unless asked. */}
            {standings.length > 6 && (
              <button className="jb-more" onClick={() => setAllRows((v) => !v)}>
                {allRows ? 'Show the top five' : `See all ${standings.length}`}
              </button>
            )}
          </section>
        )}

        <div className="br-tabs" role="tablist" aria-label="Rounds">
          {ROUNDS.map((r) => {
            const n = slots.filter((s) => s.round === r.id).length
            const done = n - leftIn(slots, shown, r.id)
            const isOpen = roundOpen(slots, world, r.id)
            return (
              <button
                key={r.id}
                role="tab"
                aria-selected={round === r.id}
                className={`br-tab${round === r.id ? ' is-on' : ''}`}
                onClick={() => setRound(r.id)}
              >
                <span className="br-tab__name">
                  {r.top}
                  <br />
                  {r.bottom}
                </span>
                <span className="br-tab__count num">{isOpen ? `${done} of ${n}` : 'Soon'}</span>
              </button>
            )
          })}
        </div>

        {/* Option 1's hero with option B's bracket, the lines your picks travel lit gold,
            running into the Playoff's own logo (Grant, 2026-12-12: "Definitely B"). */}
        <div className="br-hero">
          <p className="br-hero__kick">College Football Playoff</p>
          <h2>{whose ? `${whose.name}: ${meta.title}` : meta.title}</h2>
          <p className="br-hero__sub">
            {!open
              ? `Opens once every ${prevRound.title.toLowerCase()} game is final. Then you pick this round.`
              : whose
                ? 'Gold is their pick. A check is a winner, a cross is a miss.'
                : stillOpen.length === 0
                  ? `Gold is your pick. A check is a winner, a cross is a miss.${locked ? ' Tap anyone above to see theirs.' : ''}`
                  : round === 'F'
                    ? 'Pick your national champion. It locks at kickoff.'
                    : 'Pick the winner of each game. Each one locks at kickoff.'}
          </p>
          <BracketTree slots={slots} world={world} picks={shown} />
          <p className="br-hero__pts">
            {pts} {pts === 1 ? 'point' : 'points'} for each {meta.title.toLowerCase().replace(/s$/, '')} pick
          </p>
        </div>

        <div className="br-games">
          {games.map((s) => (
            <SlotCard
              key={s.slot}
              slot={s}
              slots={slots}
              picks={shown}
              world={world}
              open={open}
              mark={marks[s.slot]}
              locked={slotLocked(s) || !!whose}
              teamOf={teamOf}
              onPick={onPick}
              game={espnGames[s.slot]}
              onPreview={() => setPreview(s.slot)}
            />
          ))}
        </div>

        {open && !whose && stillOpen.length > 0 && (
          <div className="br-foot">
            {left > 0 ? (
              <p className="br-left">{left} still to pick in this round</p>
            ) : (
              <p className="br-done">All picked. You can change a pick until its game kicks off.</p>
            )}
            <p className="br-status" aria-live="polite">
              {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status}
            </p>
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
              slotLocked(slots.find((x) => x.slot === preview)) || !!whose
                ? undefined
                : (_g, abbr) => onPick(slots.find((x) => x.slot === preview), abbr)
            }
          />
        )}
      </Sheet>
    </div>
  )
}

function SlotCard({ slot, picks, world, open, mark, locked, teamOf, onPick, game, onPreview }) {
  const [a, b] = world.teams[slot.slot]
  const pick = picks[slot.slot]
  const name = (abbr) => teamOf(TEAMS[abbr]?.id)?.school || TEAMS[abbr]?.school || abbr
  const feederLabel = (feed) => {
    const [x, y] = world.teams[feed] || []
    return x && y ? `Winner of ${name(x)} vs ${name(y)}` : 'Winner of the round before'
  }
  return (
    <article className={`grow br-game${pick ? ' is-done' : ''}${locked ? ' is-locked' : ''}`}>
      <div className="br-game__head">
        <div>
          <h4 className="br-game__kick">
            CFP · {ROUNDS.find((r) => r.id === slot.round)?.title}
          </h4>
          <p className="br-game__when">
            {slot.round === 'SF' && !(a && b) ? 'Jan 14 or 15' : kickoffLabel(slot.locks_at || slot.kickoff)}
            {slot.label ? ` · ${slot.label.replace(/^At /, 'at ')}` : ''}
          </p>
        </div>
        {mark && <span className={`br-mark br-mark--${mark}`}>{mark === 'right' ? 'Winner' : 'Missed'}</span>}
        {game && (
          <button
            className="grow__preview"
            onClick={onPreview}
            aria-label={`Matchup preview: ${game.away_abbr} at ${game.home_abbr}`}
          >
            <span className="grow__shine" aria-hidden="true" />
            Matchup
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
              disabled={locked}
              teamOf={teamOf}
              onClick={() => onPick(slot, abbr)}
            />
          ) : (
            <div key={i} className="br-tbd">
              {abbr ? name(abbr) : feederLabel(feed)}
            </div>
          ),
        )}
      </div>
    </article>
  )
}

function TeamButton({ abbr, selected, dimmed, mark, disabled, teamOf, onClick }) {
  const t = TEAMS[abbr] || {}
  const team = teamOf(t.id)
  const school = team?.school || t.school || abbr
  return (
    <button
      className={`tpick${selected ? ' is-picked' : ''}${dimmed ? ' is-other' : ''}${mark ? ` is-${mark}` : ''}`}
      style={{ '--jb-team': schoolPanel(team, PANEL) }}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`Pick ${school}`}
    >
      {selected && <span className="br-yours">Your pick</span>}
      {/* Picked, the school's own logo sits on a white disc so it reads on its color. */}
      {selected && t.id ? (
        <span className="br-disc">
          <img src={`${import.meta.env.BASE_URL}logos/${t.id}.png`} width={30} height={30} alt="" />
        </span>
      ) : (
        <Mark id={t.id} abbr={abbr} size={36} />
      )}
      <span className="tpick__name">
        <Rank n={t.seed} />
        <span className="tpick__label">{school}</span>
      </span>
      {selected ? (
        <span className="tpick__lamp">{mark === 'right' ? '✓' : mark === 'wrong' ? '✗' : '✓'}</span>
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
