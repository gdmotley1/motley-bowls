import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../lib/api.js'
import { friendly } from '../lib/errors.js'
import { Avatar, IconLock, Rank, Spinner } from '../components/ui.jsx'
import Led from '../components/Led.jsx'
import Mark from '../components/Mark.jsx'
import { kickoffLabel } from '../lib/format.js'
import { schoolPanel } from '../lib/schoolField.js'
import { useTeams } from '../lib/teams.js'
import { fetchPlayoffResults, playoffResults } from '../lib/espn.js'
import { ROUNDS, TEAMS, bracketStandings, choose, leftIn, scoreBracket, sides } from '../lib/bracket.js'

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
  const [espn, setEspn] = useState(null)
  const [allRows, setAllRows] = useState(false)
  const timer = useRef(null)
  const teams = useTeams()
  const teamOf = useCallback((id) => teams?.find((t) => t.id === id), [teams])

  useEffect(() => {
    let alive = true
    api
      .getBracket()
      .then((d) => {
        if (!alive) return
        setData(d)
        setPicks(d.mine || {})
        // Open on the first round that still needs something, so a return visit picks up
        // where you left off.
        const open = ROUNDS.find((r) => leftIn(d.slots, d.mine || {}, r.id) > 0)
        if (open && !d.locked) setRound(open.id)
      })
      .catch((e) => alive && setError(friendly(e)))
    return () => {
      alive = false
      clearTimeout(timer.current)
    }
  }, [])

  // Finals straight from ESPN once the lock has passed, every five minutes while open.
  useEffect(() => {
    if (!data?.locked) return undefined
    let alive = true
    let known = new Map()
    let t = null
    const tick = async () => {
      try {
        known = await fetchPlayoffResults(known)
        if (alive) setEspn(known)
      } catch {
        /* the database's results stand */
      }
      if (alive) t = setTimeout(tick, 300000)
    }
    tick()
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [data?.locked])

  const results = useMemo(() => playoffResults(data?.results || [], espn), [data, espn])
  const standings = useMemo(
    () => (data?.locked ? bracketStandings(data.slots, data.entries, results) : null),
    [data, results],
  )

  const save = useCallback((next) => {
    clearTimeout(timer.current)
    setStatus('saving')
    timer.current = setTimeout(() => {
      api
        .saveBracket(next)
        .then(() => setStatus('saved'))
        .catch((e) => setStatus(friendly(e)))
    }, 500)
  }, [])

  if (error) return <p className="err">{error}</p>
  if (!data) return <Spinner />

  const { slots, locked } = data
  const whose = locked && viewing && viewing !== me?.id ? data.entries.find((e) => e.id === viewing) : null
  const shown = whose ? whose.picks || {} : picks
  const marks = locked ? scoreBracket(slots, shown, results).marks : {}
  const games = slots.filter((s) => s.round === round)
  const meta = ROUNDS.find((r) => r.id === round)
  const nextRound = ROUNDS[ROUNDS.findIndex((r) => r.id === round) + 1]
  const left = leftIn(slots, picks, round)
  const allLeft = slots.filter((s) => !picks[s.slot]).length
  const pts = games[0]?.points

  const onPick = (slot, abbr) => {
    if (locked) return
    const next = choose(slots, picks, slot.slot, abbr)
    setPicks(next)
    save(next)
  }

  return (
    <div className="jb bracket">
      <div className="jb-wall">
        <div className="jb-strip">
          <span>Bracket</span>
          <span className="num">
            {locked ? (
              <>
                <IconLock size={13} /> Locked
              </>
            ) : (
              `${slots.length - allLeft}/${slots.length} picked`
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
                  <span className="num">{p.max} max</span>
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
                <span className="br-tab__count num">
                  {done} of {n}
                </span>
              </button>
            )
          })}
        </div>

        <div className="br-head">
          <h2>{whose ? `${whose.name}: ${meta.title}` : meta.title}</h2>
          <p>
            {locked
              ? whose
                ? 'Gold is their pick. A check is a winner, a cross is a miss.'
                : 'Gold is your pick. A check is a winner, a cross is a miss. Tap anyone above to see theirs.'
              : round === 'R1'
                ? 'Tap the winner of each game. Your winners move on to face the top four seeds.'
                : round === 'F'
                  ? 'Pick your national champion. It locks with the rest of the bracket.'
                  : 'Your winners from the round before are already in. Tap who goes on.'}
          </p>
          <p className="br-scoring">
            {pts} {pts === 1 ? 'point' : 'points'} a game
            {!locked && <> · Locks {kickoffLabel(data.lock_at)}</>}
          </p>
        </div>

        <div className="br-games">
          {games.map((s) => (
            <SlotCard
              key={s.slot}
              slot={s}
              slots={slots}
              picks={shown}
              mark={marks[s.slot]}
              locked={locked}
              teamOf={teamOf}
              onPick={onPick}
            />
          ))}
        </div>

        {!locked && (
          <div className="br-foot">
            {left > 0 ? (
              <p className="br-left">{left} still to pick in this round</p>
            ) : nextRound ? (
              <button className="btn btn--led" onClick={() => setRound(nextRound.id)}>
                Next: {nextRound.title}
              </button>
            ) : allLeft > 0 ? (
              <button
                className="btn btn--led"
                onClick={() => setRound(ROUNDS.find((r) => leftIn(slots, picks, r.id) > 0).id)}
              >
                {allLeft} still to pick
              </button>
            ) : (
              <p className="br-done">Bracket complete. You can change it until it locks.</p>
            )}
            <p className="br-status" aria-live="polite">
              {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status}
            </p>
          </div>
        )}

        <button className="br-back" onClick={() => onNavigate?.('picks')}>
          Back to the bowls
        </button>
      </div>
    </div>
  )
}

function SlotCard({ slot, slots, picks, mark, locked, teamOf, onPick }) {
  const [a, b] = sides(slot, picks)
  const pick = picks[slot.slot]
  const feederLabel = (feed) => {
    const f = slots.find((x) => x.slot === feed)
    const [x, y] = sides(f, picks)
    return x && y ? `Winner of ${x} vs ${y}` : 'Pick the round before first'
  }
  return (
    <article className={`grow br-game${pick ? ' is-done' : ''}${locked ? ' is-locked' : ''}`}>
      <h4 className="grow__bowl">{slot.label}</h4>
      <div className="grow__meta">
        <span className="grow__when">{slot.kickoff ? kickoffLabel(slot.kickoff) : 'Jan 14 or 15'}</span>
        {mark && <span className={`br-mark br-mark--${mark}`}>{mark === 'right' ? 'Winner' : 'Missed'}</span>}
      </div>
      <div className="grow__teams">
        {[
          [a, slot.feed_a],
          [b, slot.feed_b],
        ].map(([abbr, feed], i) =>
          abbr ? (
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
              {feederLabel(feed)}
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
      <Mark id={t.id} abbr={abbr} size={36} />
      <span className="tpick__name">
        <Rank n={t.seed} />
        <span className="tpick__label">{school}</span>
      </span>
      {selected ? (
        <span className="tpick__lamp">{mark === 'right' ? '✓' : mark === 'wrong' ? '✗' : 'Pick'}</span>
      ) : (
        <span className="tpick__slot" aria-hidden="true" />
      )}
    </button>
  )
}
