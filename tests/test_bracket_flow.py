"""Grant, 2026-12-18, "1A with 5": the bracket lights every winner's path gold, green where
you had them, with no dashed lines; and each Playoff game lists who took each side."""
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


def read(*p):
    with open(os.path.join(ROOT, *p), encoding='utf-8') as fh:
        return fh.read()


def test_tree_lights_the_winner_gold_and_your_right_pick_green():
    tree = read('src', 'components', 'BracketTree.jsx')
    assert "picks[slot] === w ? GREEN : GOLD" in tree  # winner's leg: green if yours, else gold
    assert "strokeDasharray" not in tree.replace('strokeDasharray="3 3"', '')  # only the ? spot is dashed
    assert "RING = { open: GOLD, right: GREEN, wrong: RED }" in tree
    assert "{badges}" in tree
    # grey under gold, never over it, and one rounded line per path (2026-12-18, "looks chopped")
    assert tree.index("{dim}") < tree.index("{lit}") < tree.index("{spots}")
    assert 'strokeLinejoin="round"' in tree and "Q${xm}" in tree  # the check or cross, drawn over the logos
    # a team is dimmed only in the game it lost, not everywhere after
    assert "const lost = new Set()" not in tree and "winner[slot] !== abbr" in tree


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


def test_the_app_loads_as_it_did_before_2026_12_19():
    # Grant, 2026-12-19: after opening on Standings (with, then without, an animation) the
    # tab bar scrolled with the page on his iPhone. "Revert the load to back what it was."
    # App.jsx is byte for byte the 4d9059a^ version: the Bowls card, then the Board once
    # games are under way. No opening animation anywhere.
    app = read('src', 'App.jsx')
    assert "useState('picks')" in app and "setTab('board')" in app
    assert "useState('standings')" not in app and 'is-opening' not in app
    css = read('src', 'app.css')
    assert '.splash.is-leaving' not in css and 'open-tabbar' not in css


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
