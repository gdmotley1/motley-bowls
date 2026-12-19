"""A finished bowl on the Board has a nameplate on top (Grant, 2026-12-18, option 1).

The old top of a final was three stacked rows, the bowl, FINAL alone on a line and the
spread, with the whole corner over the scores empty. Now one row carries the bowl on the
left and FINAL on the right, and the spread sits in a footer under the picks with UPSET
beside it when the underdog won.

Option 4 shipped first, a banner in the winner's colors reading "Fresno St wins 25-23",
and came out the same day: "you could just look and see that". Nothing on top of a final
repeats the score. Measured over all 36 bowls at 375px: every name on one line (the widest,
"Famous Idaho Potato Bowl", is 223px) and every nameplate 32px tall.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOARD = (ROOT / "src/screens/Board.jsx").read_text(encoding="utf-8")
CSS = (ROOT / "src/app.css").read_text(encoding="utf-8")


def rule(sel):
    m = re.search(re.escape(sel) + r" \{.*?\}", CSS, re.S)
    assert m, sel
    return m.group(0)


def final_tile():
    src = BOARD[BOARD.index("function FinalTile"):]
    return src[: src.index("\n}\n")]


def test_a_final_has_one_nameplate_row():
    assert "if (done) return <FinalTile" in BOARD
    final = final_tile()
    plate = final[final.index('<header className="jb-plate">'): final.index("</header>")]
    assert 'className="jb-bowl"' in plate and 'className="jb-pill is-final"' in plate
    assert "jb-game__hd" not in final  # not the stacked header
    assert 'data-game={game.game_id}' in final  # the strip's Next game button still finds it
    assert "justify-content: space-between" in rule(".jb-plate")
    assert "flex: none" in rule(".jb-plate .jb-pill")


def test_the_score_is_not_repeated_on_top():
    final = final_tile()
    assert "wins" not in final and "_score`]" not in final
    assert "jb-banner" not in BOARD and ".jb-banner" not in CSS


def test_spread_and_upset_move_to_the_footer():
    final = final_tile()
    assert "game.winner_abbr !== game.favorite_abbr" in final and "!!game.favorite_abbr" in final
    assert '<footer className="jb-foot">' in final and "(line || upset) &&" in final
    assert "margin-left: auto" in rule(".jb-upset")


def test_nothing_on_a_final_is_tiny():
    for sel in (".jb-plate .jb-bowl", ".jb-foot", ".jb-upset"):
        size = int(re.search(r"font-size: (\d+)px", rule(sel)).group(1))
        assert size >= 13, sel
