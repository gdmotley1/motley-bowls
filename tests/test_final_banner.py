"""A finished bowl on the Board wears the winner's banner (Grant, 2026-12-18: "4 easily").

The old top of a final was three stacked rows, the bowl, FINAL alone on a line and the
spread, with the whole corner over the scores empty. Now the banner carries the bowl, FINAL
and "<school> wins 44-34" in the winner's colors, and the spread sits in a footer under the
picks with UPSET beside it when the underdog won. He asked for it clean with no weird
text, so the winner line is one size on every tile: measured over all 139 schools at 375px,
the widest ("Georgia College wins 100-99") is 313px of 319.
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


def test_a_final_renders_the_banner_not_the_old_header():
    assert "if (done) return <FinalTile" in BOARD
    final = BOARD[BOARD.index("function FinalTile"):]
    final = final[: final.index("\n}\n")]
    assert 'className="jb-banner"' in final and "schoolPanel(t," in final
    assert "jb-game__hd" not in final and "jb-pill" not in final  # no FINAL chip alone on a row
    assert 'data-game={game.game_id}' in final  # the strip's Next game button still finds it
    # FINAL shares the bowl's row, so the winner line has the whole width
    top = final[final.index("jb-banner__top"): final.index("jb-banner__win")]
    assert "jb-banner__bowl" in top and "jb-banner__final" in top
    assert "wins ${ws}–${ls}" in final


def test_the_winner_line_is_one_size_and_never_cut():
    win = rule(".jb-banner__win")
    assert "font-size: 25px" in win and "white-space: nowrap" in win
    assert "text-overflow" not in win  # it fits; an ellipsis would hide a school
    assert ".jb-banner__win.is-" not in CSS  # no per-tile step-downs
    assert "winFit" not in BOARD
    assert "flex: none" in rule(".jb-banner__final")


def test_spread_and_upset_move_to_the_footer():
    final = BOARD[BOARD.index("function FinalTile"):]
    assert "game.winner_abbr !== game.favorite_abbr" in final and "!!game.favorite_abbr" in final
    assert '<footer className="jb-foot">' in final and "(line || upset) &&" in final
    assert "margin-left: auto" in rule(".jb-upset")


def test_nothing_on_the_banner_is_tiny():
    for sel in (".jb-banner__bowl", ".jb-banner__win", ".jb-banner__final", ".jb-foot", ".jb-upset"):
        size = int(re.search(r"font-size: (\d+)px", rule(sel)).group(1))
        assert size >= 13, sel
