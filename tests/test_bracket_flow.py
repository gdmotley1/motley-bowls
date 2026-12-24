"""Grant, 2026-12-18, "1A with 5": the bracket lights every winner's path gold, green where
you had them, with no dashed lines; and each Playoff game lists who took each side."""
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


def read(*p):
    with open(os.path.join(ROOT, *p), encoding='utf-8') as fh:
        return fh.read()


def test_tree_lights_the_winner_gold_and_your_right_pick_green():
    # Gold flow kept from 2026-12-18 ("1A with 5") in the gold bracket of 2026-12-19: the line
    # out of a played game is green where you had the winner, gold where you didn't, grey
    # until it is played; your pick wears a check or a cross; the loser greys in that game only.
    tree = read('src', 'components', 'BracketTree.jsx')
    assert "!winner[slot] ? IDLE : picks[slot] === winner[slot] ? GREEN : GOLD" in tree
    assert "mark = !mine ? null : !w ? 'open' : w === abbr ? 'right' : 'wrong'" in tree
    assert "const lost = !!w && w !== abbr" in tree and "const lost = new Set()" not in tree


def test_gold_bracket_is_logos_in_team_colors_with_short_labels_and_no_legend():
    # Grant, 2026-12-19: four equal columns, logos only, no names or scores; every box in its
    # school's color; "Peach 1/1" until played, then "Peach"; a first-round tag only while
    # live or still to come; a small CHAMPS banner; no Moved on / You called it / Missed guide.
    tree = read('src', 'components', 'BracketTree.jsx')
    assert "const W = 76" in tree and "const X = [0, 90, 180, 270]" in tree
    assert "'--bt-team': lost ? undefined : BOX_COLOR[abbr] || colorOf(abbr)" in tree
    assert "winner[qf] ? bowl : `${bowl} ${md(s?.kickoff)}`" in tree
    assert "if (!winner[r1]) {" in tree and 'className="bt-champs"' in tree
    for word in ('Moved on', 'You called it', 'Missed', '_score', 'school}</'):
        assert word not in tree, word
    src = read('src', 'screens', 'Playoff.jsx')
    assert "games={espnGames}" in src and "schoolPanel(teamOf(TEAMS[abbr]?.id), PANEL)}" in src
    # Notre Dame in navy, and each semifinal dated until it is played (Grant, 2026-12-19).
    assert "const BOX_COLOR = { ND: '#0c2340' }" in tree and "BOX_COLOR[abbr] || colorOf(abbr)" in tree
    # the semifinal date inside its empty boxes in grey, like 1/25, never a gold label over them
    assert "const when = md(bySlot[sf]?.kickoff) || '–'" in tree and "box(X[2], y1 - H / 2, t1, sf, when)" in tree
    assert "top: y1 - H / 2 - 17" not in tree


def test_every_played_game_shows_who_took_each_side():
    # Grant, 2026-12-19, "do B": team sections in school colors. No pill tag and no dot
    # before the plus: one plain line, "+20 each" or "No points".
    src = read('src', 'screens', 'Playoff.jsx')
    assert "<Sides " in src and "slotLocked(slot) && a && b" in src  # never before kickoff
    assert "e.picks?.[slot.slot] === abbr" in src  # by the slot id; the object matched nobody
    assert "won={world.winner[slot.slot]}" in src
    assert "`+${slot.points} each`" in src and "'No points'" in src and "Nobody" in src
    sides = src[src.index('function Sides('):]
    sides = sides[:sides.index('\n}\n')]
    assert '\u00b7' not in sides and '&middot;' not in sides and ' · ' not in sides
    assert "schoolPanel(team, PANEL)" in sides and 'className="br-side__wm"' in sides
    # no header (2026-12-19, "Build 1"): no school line; names, then the points at the foot
    assert "br-side__school" not in sides and "br-side__hd" not in sides
    assert sides.index('br-side__names') < sides.index('br-side__score')
    css = read('src', 'app.css')
    block = css[css.index('.br-sides {'):css.index('.br-side__who.is-none')]
    sizes = [int(x) for x in re.findall(r'font-size: (\d+)px', block)]
    assert sizes and min(sizes) >= 13
    assert 'line-through' in block and 'grid-template-columns: 1fr 1fr' in block


def test_the_playoff_tab_has_no_leaderboard():
    # Grant, 2026-12-19: "Just remove the leaderboard. It's redundant of the standings tab."
    # The tab opens on the bracket and its round pager.
    src = read('src', 'screens', 'Playoff.jsx')
    assert 'Bracket leaderboard' not in src and 'bracketStandings' not in src
    assert 'br-all' not in src and 'setViewing' not in src
    assert src.index('className="br-hero"') < src.index('<RoundPager')
    css = read('src', 'app.css')
    assert '.br-all {' not in css and '.br-row.is-viewing' not in css

def test_a_game_in_progress_keeps_its_line_and_shows_live_win_odds():
    # Grant, 2026-12-19: the Matchup sheet for Indiana at BYU showed no win probability or
    # spread. ESPN drops both at kickoff; the summary keeps the closing line (pickcenter) and
    # a live probability (winprobability). Fixture: ESPN's summary, 3rd quarter, BYU 28-14.
    import json
    import subprocess
    js = ("import {readFileSync} from 'node:fs';"
          "import {normalise} from './src/lib/matchup.js';"
          "const d=JSON.parse(readFileSync('tests/fixtures/summary_live_iu_byu.json','utf8'));"
          "console.log(JSON.stringify(normalise(d,'252','84')))")
    out = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT,
                         capture_output=True, text=True, check=True).stdout
    r = json.loads(out)
    assert r['live'] is True and round(r['winProb']['home'], 1) == 88.8
    # And where it stood at kickoff, the log's first entry (Grant, 2026-12-19).
    assert round(r['atKickoff']['home'], 1) == 89.4 and round(r['atKickoff']['away'], 1) == 10.6
    assert 'data.atKickoff[side]' in read('src', 'components', 'Matchup.jsx')
    assert r['line'] == {'favorite_id': '252', 'spread_line': 1.5, 'over_under': 43.5}
    mu = read('src', 'components', 'Matchup.jsx')
    assert 'api.spreadLabel(lined)' in mu and "'Live win probability'" in mu


def test_playoff_cards_show_the_score_from_kickoff():
    # Grant, 2026-12-19: "show the live score instead of just the check mark".
    src = read('src', 'screens', 'Playoff.jsx')
    assert 'score={scoreOf(abbr)}' in src and 'className={`br-score num' in src
    games = read('src', 'lib', 'playoffGames.js')
    assert 'home_score: score(home)' in games and 'setTick' in games  # refreshes while live


def test_the_app_opens_on_the_board():
    # Grant, 2026-12-23: "instead of going to standings, it should go to board like it was
    # before". It starts there: no jump after the card loads, no opening animation.
    app = read('src', 'App.jsx')
    assert "useState('board')" in app and "'standings')" not in app and app.count("setTab('board')") == 1
    assert 'is-opening' not in app and 'is-leaving' not in app


def test_the_bowls_tab_is_a_ticket():
    # Grant, 2026-12-19: option 3 of five, a ticket with its tear line.
    ui = read('src', 'components', 'ui.jsx')
    icon = ui[ui.index('export const IconPicks'):ui.index('export const IconBoard')]
    assert 'strokeDasharray="2 2.4"' in icon and 'M5 7h14M5 12h14M5 17h8' not in icon


def test_the_pager_sits_with_the_games_and_live_games_stay_lit():
    # Grant, 2026-12-19: the round pager under the bracket's title read as a control for the
    # bracket, and a live game's teams looked faded.
    src = read('src', 'screens', 'Playoff.jsx')
    hero = src[src.index('className="br-hero"'):src.index('<RoundPager')]
    assert '<BracketTree' in hero and 'meta.title' not in hero and 'br-hero__sub' not in hero
    assert src.index('<RoundPager') < src.index('className="br-hint"') < src.index('className="br-games"')
    assert "played ? ' is-playing' : ''" in src
    css = read('src', 'app.css')
    assert '.br-game.is-playing .tpick.is-other { filter: none; }' in css
