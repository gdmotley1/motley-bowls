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
    src = read('src', 'screens', 'Playoff.jsx')
    assert "<Sides " in src and "slotLocked(slot) && a && b" in src  # never before kickoff
    assert "+{slot.points}" in src and "Nobody" in src
    assert "e.picks?.[slot.slot] === abbr" in src  # by the slot id; the object matched nobody
    assert "won={world.winner[slot.slot]}" in src
    css = read('src', 'app.css')
    block = css[css.index('.br-sides {'):css.index('.br-side__who.is-none')]
    sizes = [int(x) for x in re.findall(r'font-size: (\d+)px', block)]
    assert sizes and min(sizes) >= 13
    assert 'line-through' in block and 'grid-template-columns: 1fr 1fr' in block
