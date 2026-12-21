import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as api from '../lib/api.js'
import { fetchMatchup } from '../lib/matchup.js'
import {
  cfpPreview,
  fetchCfpPreviews,
  fetchPreviews,
  lastBowl,
  lastGameLine,
  lastMeeting,
  seriesLine,
} from '../lib/previews.js'
import Led from './Led.jsx'
import Mark from './Mark.jsx'
import { Rank, Spinner } from './ui.jsx'
import { bowlName, kickoffLabel, tvLabel } from '../lib/format.js'
import { pairPanels, schoolPanel } from '../lib/schoolField.js'
import { useTeams } from '../lib/teams.js'
import { rankOf } from '../lib/useRanks.js'

/**
 * What a game looks like before you pick it, on the jumbotron.
 *
 * Built for one question only: how confident should I be? That is why ESPN's Matchup
 * Predictor is the biggest number on the sheet. In a confidence pool "ESPN says 98%"
 * decides whether a game is your 20 or your 14, which is more use than any single team
 * statistic.
 *
 * The look is Grant's, picked over three rounds on 2026-09-13: the Board's jumbotron, the
 * two teams as trading cards (option 8 of 10), TV, spread and O/U as three labelled tiles,
 * then the win probability as two big LED numbers and this season as a column of chips
 * per team (option 1 of 2). School colors stay on the probability bar only: he called the
 * first version's team boxes, lit in school colors, weird.
 *
 * Everything here is display. None of it reaches Postgres, none of it grades a pick, and
 * if ESPN is unreachable the sheet says so and the pick flow carries on unaffected.
 *
 * Deliberately absent: player leaders. ESPN's `leaders` block on a game summary is empty
 * until the game has been played, at which point it holds that game's box score rather
 * than season form, so it is worthless as a preview. Season leaders live on a different
 * endpoint that needs a reference hop per athlete, which belongs in the sync job rather
 * than on a phone. Checked 2026-09-04.
 */

const PANEL = '#2a2f37' // a school with no colors in the library, lit the Board's grey

const pctLabel = (pct) => {
  const n = Math.max(0, Math.min(100, pct))
  return `${n >= 10 ? Math.round(n) : n.toFixed(1)}%`
}

const Check = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true">
    <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round"
          strokeLinejoin="round" />
  </svg>
)

export default function Matchup({ game, ranks, picked, onChoose }) {
  const [data, setData] = useState(null)
  // Only ever a yes/no: the render below says one fixed sentence, so keeping the
  // exception's text here just looked like something that reaches the screen.
  const [failed, setFailed] = useState(false)
  const teams = useTeams()
  const panel = (side) => schoolPanel(teams?.find((t) => t.id === game[`${side}_id`]), PANEL)

  useEffect(() => {
    let alive = true
    setData(null)
    setFailed(false)
    fetchMatchup(game.game_id, game.home_id, game.away_id)
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [game.game_id, game.home_id, game.away_id])

  // A game that has kicked off has no odds on the scoreboard any more; take the closing
  // line from ESPN's summary instead, so Spread and O/U never go blank mid-game.
  const line = data?.line
  const lined =
    line && game.spread_line == null && game.over_under == null
      ? {
          ...game,
          favorite_abbr:
            line.favorite_id === String(game.home_id)
              ? game.home_abbr
              : line.favorite_id === String(game.away_id)
                ? game.away_abbr
                : game.favorite_abbr,
          spread_line: line.spread_line,
          over_under: line.over_under,
        }
      : game
  const total = api.totalLabel(lined)

  return (
    <div className="mu jb">
      <div className="mu__strip">
        <h2 className="mu__title">Matchup</h2>
        <span className="mu__kick">{kickoffLabel(game.kickoff)}</span>
      </div>

      <div className="jb-wall">
        <Cards
          game={game}
          ranks={ranks}
          data={data}
          failed={failed}
          picked={picked}
          teams={teams}
          onChoose={onChoose}
        />

        {/* Win probability first, above the TV, spread and O/U tiles (Grant, 2026-12-12). */}
        {data && (
        <section className="mu__sec">
          <h4 className="mu__h">{data.live ? 'Live win probability' : 'ESPN win probability'}</h4>
          {data.winProb ? (
            <>
              <div className="mu__odds">
                {['away', 'home'].map((side) => (
                  <div
                    key={side}
                    className={`mu__pct mu__pct--${side}${picked === game[`${side}_abbr`] ? ' is-mine' : ''}`}
                  >
                    <span className="mu__abbr">
                      {game[`${side}_abbr`]}
                      {picked === game[`${side}_abbr`] && <Check />}
                    </span>
                    <Led>{pctLabel(data.winProb[side])}</Led>
                    {/* Live, each side's number at kickoff sits under its live one. */}
                    {data.atKickoff && (
                      <span className="mu__was">
                        Kickoff <b className="num">{pctLabel(data.atKickoff[side])}</b>
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div className="mu__split" aria-hidden="true">
                {['away', 'home'].map((side) => (
                  <i
                    key={side}
                    style={{
                      flexGrow: Math.max(0.5, data.winProb[side]),
                      '--jb-team': panel(side),
                    }}
                  />
                ))}
              </div>
            </>
          ) : (
            /* Not an error. ESPN stops publishing a projection once a game is final,
               the same way it drops the odds block. */
            <p className="mu__msg">No projection for this game.</p>
          )}
        </section>
        )}

        {/* The three things you check before a pick, each labelled, each the same size. */}
        <div className="mu__stats">
          <div className="mu__stat">
            <span className="mu__statk">TV</span>
            <b className="mu__statv">{game.tv ? tvLabel(game.tv) : '-'}</b>
          </div>
          <div className="mu__stat">
            <span className="mu__statk">Spread</span>
            <b className="mu__statv num">{api.spreadLabel(lined)}</b>
          </div>
          <div className="mu__stat">
            <span className="mu__statk">O/U</span>
            <b className="mu__statv num">{total ? total.replace('O/U ', '') : '-'}</b>
          </div>
        </div>

        <Preview game={game} />

        {failed && (
          <section className="mu__sec">
            <p className="mu__msg">Could not reach ESPN for this one. The line above still stands.</p>
          </section>
        )}

        {!data && !failed && (
          <div className="mu__loading">
            <Spinner />
          </div>
        )}

        {data && (
          <>

            {(data.lastFive.away.length > 0 || data.lastFive.home.length > 0) && (
              <section className="mu__sec">
                {/* Not "Last 5" any more. It only ever shows this season now, so in
                    September it is legitimately one or two games and a heading promising
                    five would be the thing that is wrong. */}
                <h4 className="mu__h">This season</h4>
                <div className="mu__tape">
                  <Form abbr={game.away_abbr} games={data.lastFive.away} />
                  <Form abbr={game.home_abbr} games={data.lastFive.home} />
                </div>
              </section>
            )}

            {/* Sits below the form and above the venue so the sheet runs numbers, then
                form, then words, then where. Hidden entirely when ESPN wrote nothing,
                which is most games that are not on a network. */}
            {data.story && (
              <section className="mu__sec">
                <h4 className="mu__h">ESPN preview</h4>
                <p className="mu__story">{data.story}</p>
              </section>
            )}

            {(data.venue || data.weather) && (
              <section className="mu__sec">
                <h4 className="mu__h">Where</h4>
                <p className="mu__where">
                  <span>{data.venue}</span>
                  {data.weather ? (
                    <span className="mu__wx num">
                      {`${Math.round(data.weather.temp)}°`}
                      {Number.isFinite(data.weather.precip)
                        ? ` · ${Math.round(data.weather.precip)}% rain`
                        : ''}
                    </span>
                  ) : null}
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/**
 * The two teams as trading cards, away on the left, every part of one card the same as
 * the other: the logo on a lit stage, the school on a name bar, AP rank and record along
 * the foot. Your pick is the gold card.
 *
 * With `onChoose` each card is a button that picks that team, the same as its panel on
 * the Picks list (Grant, 2026-10-28). Without it, which is how a kicked-off game opens,
 * the cards are display only. The lock itself is still Postgres's.
 *
 * Both names share one size. If either would wrap, both step down together, twice at most,
 * and a name still too long after that wraps, balanced. The test is the text's own line
 * boxes: a range over a text node returns one rect per line.
 */
function Cards({ game, ranks, data, failed, picked, teams, onChoose }) {
  const sides = ['away', 'home'].map((side) => {
    const id = game[`${side}_id`]
    const abbr = game[`${side}_abbr`]
    const team = teams?.find((t) => t.id === id)
    return {
      side,
      id,
      abbr,
      school: team?.school || game[`${side}_school`] || abbr,
      rank: rankOf(ranks, id) ?? game[`${side}_rank`],
      record: data?.records?.[side] || null,
      mine: picked === abbr,
    }
  })

  /* Only ever steps down. The sheet is keyed on the game, so a new game is a new mount; and
     resetting here raced the step, because React flushes this component's passive effects
     before rendering the update the layout effect asked for. */
  const ref = useRef(null)
  const [fit, setFit] = useState(0)
  const bowl = bowlName(game)
  const home = sides[1].school
  const place = game.neutral_site
    ? game.venue
    : [`at ${home}`, game.venue].filter(Boolean).join(' · ')
  const names = sides.map((s) => s.school).join('|')
  useLayoutEffect(() => {
    const lines = (el) => {
      const range = document.createRange()
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const tops = []
      while (walk.nextNode()) {
        range.selectNodeContents(walk.currentNode)
        for (const box of range.getClientRects()) tops.push(box.top)
      }
      tops.sort((a, b) => a - b)
      return tops.filter((t, i) => i === 0 || t - tops[i - 1] > 8).length
    }
    const check = () => {
      if (!ref.current) return
      const wraps = [...ref.current.querySelectorAll('.mu__cardname')].some((el) => lines(el) > 1)
      if (wraps) setFit((f) => (f < 2 ? f + 1 : f))
    }
    check()
    // The first sheet of a session can open before the lettering has loaded.
    document.fonts?.ready.then(check)
  }, [fit, names])

  return (
    <div ref={ref} className={`mu__head${fit ? ` is-fit${fit}` : ''}`}>
      {/* Option C (Grant, 2026-12-13): the bowl hangs over both cards like an arena sign, a
          gold VS diamond sits between them, and a campus game tags its cards AWAY and HOME
          instead of an @. */}
      {bowl && (
        <div className="mu__sign">
          <b>{bowl}</b>
          {place && <small>{place}</small>}
        </div>
      )}
      <div className="mu__pair">
      {sides.map((s) => {
        const Card = onChoose ? 'button' : 'div'
        const tap = onChoose
          ? {
              type: 'button',
              onClick: () => onChoose(game, s.abbr),
              'aria-pressed': s.mine,
              'aria-label': `Pick ${s.school}`,
            }
          : {}
        return (
          <Card key={s.side} className={`mu__card${s.mine ? ' is-mine' : ''}`} {...tap}>
            <span className="mu__stage">
              <Mark id={s.id} abbr={s.abbr} size={100} />
              {!game.neutral_site && (
                <span className={`mu__side${s.side === 'home' ? ' is-home' : ''}`}>
                  {s.side === 'home' ? 'Home' : 'Away'}
                </span>
              )}
              {s.mine && (
                <span className="mu__ribbon">
                  <Check />
                  Your pick
                </span>
              )}
            </span>
            <span className="mu__cardname">{s.school}</span>
            <span className="mu__cardstats">
              <span>
                <i>AP rank</i>
                {s.rank ? (
                  <b>
                    <Rank n={s.rank} />
                  </b>
                ) : (
                  <b className="mu__nil">-</b>
                )}
              </span>
              <span>
                <i>Record</i>
                {/* Reserved while the fetch is out, so the card does not grow when it lands.
                    Week 1 records are legitimately "0-0". */}
                {s.record ? (
                  <b className="num">{s.record}</b>
                ) : (
                  <b className={failed || data ? 'mu__nil' : undefined}>{failed || data ? '-' : ' '}</b>
                )}
              </span>
            </span>
          </Card>
        )
      })}
      <span className="mu__vs" aria-hidden="true">
        <b>VS</b>
      </span>
      </div>
    </div>
  )
}

/** One column per team, a chip per game this season, oldest at the top. */
function Form({ abbr, games }) {
  return (
    <div className="mu__col">
      <span className="mu__colhead">{abbr}</span>
      {games.length ? (
        games.map((g, i) => (
          <span key={i} className="mu__game">
            <b className={`mu__res mu__res--${g.result === 'W' ? 'w' : 'l'}`}>{g.result}</b>
            <span className="mu__score num">{g.score || ''}</span>
            <span className="mu__opp">
              {g.away ? '@' : 'vs\u00a0'}
              {g.opponent || '?'}
            </span>
          </span>
        ))
      ) : (
        <span className="mu__none">No games yet</span>
      )}
    </div>
  )
}

/**
 * The preview, from static/data/previews.json: the researched blurb, the all-time series,
 * each team's points and season leaders from ESPN, each team's last bowl game, and fun facts. Every
 * part hides itself when there is nothing confirmed to say. No date, time or record here:
 * the sheet already shows them (Grant, 2026-12-12).
 */
function Preview({ game }) {
  const [all, setAll] = useState(null)
  const teams = useTeams()
  useEffect(() => {
    let alive = true
    Promise.all([fetchPreviews(), fetchCfpPreviews()]).then(([bowls, cfp]) => alive && setAll({ bowls, cfp }))
    return () => {
      alive = false
    }
  }, [])
  // A bowl by its ESPN event; a Playoff game by its two teams, so a semifinal written
  // before it was set shows the moment it is (Grant, 2026-12-19).
  const p = all && (all.bowls?.[String(game.game_id ?? game.id)] || cfpPreview(all.cfp, game))
  if (!p) return null
  const story = p.story || {}
  const name = { away: game.away_school || game.away_abbr, home: game.home_school || game.home_abbr }
  const sides = ['away', 'home']
  const series = seriesLine(story.series, name.away, name.home)
  const last = lastMeeting(story.series)
  const bowls = sides.map((s) => lastBowl(story.bowls?.[s]))
  const ser = story.series
  const wins = ser ? [ser.away_wins, ser.home_wins] : [0, 0]
  const colors = pairPanels(...sides.map((s) => teams?.find((t) => t.id === game[`${s}_id`])))
  const tape = p.tape || {}
  const hasTape = sides.every((s) => tape[s]?.games)

  return (
    <>
      {story.blurb && (
        <section className="mu__sec">
          <h4 className="mu__h">Preview</h4>
          <p className="mu__story pv__blurb">{story.blurb}</p>
        </section>
      )}

      {series && (
        <section className="mu__sec">
          <h4 className="mu__h">All-time series</h4>
          {/* Tug of war: each school's wins at its end over a bar in its colors, so the
              record can't be mistaken for a score (Grant, 2026-12-13). */}
          {ser?.meetings > 0 && (
            <div className="pv-tug">
              <div className="pv-tug__ends">
                {sides.map((s, i) => (
                  <span key={s} className={`pv-tug__end${wins[i] > wins[1 - i] ? ' is-lead' : ''}`}>
                    <Mark id={game[`${s}_id`]} abbr={game[`${s}_abbr`]} size={40} />
                    <b className="num">{wins[i]}</b>
                    <small>{wins[i] === 1 ? 'win' : 'wins'}</small>
                  </span>
                ))}
              </div>
              <div className="pv-tug__bar" aria-hidden="true">
                {sides.map((s, i) =>
                  wins[i] > 0 ? <i key={s} style={{ flexGrow: wins[i], background: colors[i] }} /> : null,
                )}
              </div>
            </div>
          )}
          <p className={ser?.meetings > 0 ? 'pv-tug__say' : 'pv__big'}>{series}</p>
          {last && <p className="pv__sub">{last}</p>}
        </section>
      )}

      {hasTape && (
        <section className="mu__sec">
          <h4 className="mu__h">Tale of the tape</h4>
          <div className="pv__tape">
            <span className="pv__team">{game.away_abbr}</span>
            <span />
            <span className="pv__team">{game.home_abbr}</span>
            {[
              ['ppg', 'Points per game'],
              ['papg', 'Allowed per game'],
            ].map(([k, label]) => (
              <Row key={k} label={label} a={tape.away[k]} h={tape.home[k]} low={k === 'papg'} />
            ))}
          </div>
        </section>
      )}

      {p.lastGame && sides.some((s) => p.lastGame[s]) && (
        <section className="mu__sec">
          <h4 className="mu__h">Last time out</h4>
          {/* Each team's latest game, the round, the result and its leaders, from ESPN and
              rebuilt daily: more current than the season (Grant, 2026-12-19). One grid, so
              the two teams' rows line up however long a line runs. */}
          <div className="mu__bowls pv-last">
            {sides.map((s, i) => (
              <span key={`t${s}`} className="pv__team" style={{ gridColumn: i + 1, gridRow: 1 }}>
                {name[s]}
              </span>
            ))}
            {sides.map((s, i) => (
              <b key={`b${s}`} className="pv__name" style={{ gridColumn: i + 1, gridRow: 2 }}>
                {p.lastGame[s]?.label || '-'}
              </b>
            ))}
            {sides.map((s, i) => (
              <span key={`r${s}`} className="pv__line num" style={{ gridColumn: i + 1, gridRow: 3 }}>
                {(lastGameLine(p.lastGame[s]) || '').replace(/ (\d+)-(\d+)$/, '\u00a0$1\u2011$2')}
              </span>
            ))}
            {sides.map((s, i) => (
              <ul key={`l${s}`} className="pv-last__leaders" style={{ gridColumn: i + 1, gridRow: 4 }}>
                {(p.lastGame[s]?.leaders || []).map((l) => (
                  <li key={l.kind}>
                    <small>{l.kind}</small>
                    <b>{l.name}</b>
                    <span className="num">{l.line}</span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </section>
      )}

      {bowls.some(Boolean) && (
        <section className="mu__sec">
          <h4 className="mu__h">Last bowl game</h4>
          {/* One grid for both teams, so the bowl names share a row and the results share
              the next, however long either name runs (Grant, 2026-12-13). */}
          <div className="mu__bowls">
            {sides.map((s, i) => (
              <span key={`t${s}`} className="pv__team" style={{ gridColumn: i + 1, gridRow: 1 }}>
                {name[s]}
              </span>
            ))}
            {sides.map((s, i) => (
              <b key={`b${s}`} className="pv__name" style={{ gridColumn: i + 1, gridRow: 2 }}>
                {bowls[i] ? bowls[i].title : '-'}
              </b>
            ))}
            {sides.map((s, i) => (
              <span key={`r${s}`} className="pv__line num" style={{ gridColumn: i + 1, gridRow: 3 }}>
                {/* the score never splits across lines: "30-" / "17" read as broken */}
                {(bowls[i]?.result || '').replace(/ (\d+)-(\d+)$/, '\u00a0$1\u2011$2')}
              </span>
            ))}
          </div>
        </section>
      )}

      {story.facts?.length > 0 && (
        <section className="mu__sec">
          <h4 className="mu__h">Fun facts</h4>
          <ul className="pv__facts">
            {story.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** One tale-of-the-tape line; the better number is lit (higher scored, lower allowed). */
function Row({ label, a, h, low }) {
  const best = a === h ? null : (low ? a < h : a > h) ? 'a' : 'h'
  return (
    <>
      <b className={`pv__num num${best === 'a' ? ' is-best' : ''}`}>{a.toFixed(1)}</b>
      <span className="pv__label">{label}</span>
      <b className={`pv__num num${best === 'h' ? ' is-best' : ''}`}>{h.toFixed(1)}</b>
    </>
  )
}
