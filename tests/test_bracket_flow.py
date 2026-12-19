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
    block = css[css.index('.br-sides {'):css.index('.br-all {')]
    sizes = [int(x) for x in re.findall(r'font-size: (\d+)px', block)]
    assert sizes and min(sizes) >= 13
    assert 'line-through' in block and 'grid-template-columns: 1fr 1fr' in block


def test_the_leaderboard_opens_with_a_gold_see_full_standings_bar():
    # Grant, 2026-12-19: option 1's gold bar, worded "see full standings" because it opens
    # the table, not anyone's bracket.
    src = read('src', 'screens', 'Playoff.jsx')
    assert 'className="br-all"' in src and "'See full standings'" in src
    assert 'See all ${standings.length}' not in src and 'className="jb-more"' not in src
    css = read('src', 'app.css')
    bar = css[css.index('.br-all {'):css.index('.br-all__chev {')]
    assert 'width: 100%' in bar and '#ffd25e' in bar