"""Two Bowls-tab bugs fixed 2026-12-14.

1. The point range a late joiner sees. With 5 bowls kicked off, picks are worth 36 down
   to 6, but the screen said "rank them 31 to 1" and "the bottom 1".
2. The bottom button ("N still to pick", "Rank my N picks", "Lock in my picks") was
   position: sticky, which never pins in this app because the document scrolls, not
   .app__body. It sat at the end of an 8,000px list.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PICKS = (ROOT / "src/screens/Picks.jsx").read_text(encoding="utf-8")
CSS = (ROOT / "src/app.css").read_text(encoding="utf-8")


def test_values_stop_at_the_number_of_bowls_left():
    block = PICKS[PICKS.index("const availableValues = useMemo"):]
    block = block[: block.index("}, [games, locked])")]
    assert "slice(0, games.length - locked.length)" in block


def test_intro_reads_the_real_range():
    assert "rank them {total} to 1" not in PICKS
    assert re.search(r"rank them \{availableValues\[0\]\} to", PICKS)


def test_bottom_button_is_pinned_not_sticky():
    body = re.search(r"\n\.stickycta \{(.*?)\}", CSS, re.S).group(1)
    assert "position: fixed" in body
    assert "sticky" not in body
    # Every use goes through a Portal, so the animated screen wrapper cannot anchor it.
    for m in re.finditer(r'<div className="stickycta">', PICKS):
        before = PICKS[: m.start()]
        assert before.rfind("<Portal>") > before.rfind("</Portal>")
    assert PICKS.count('className="stickycta-space"') == PICKS.count('<div className="stickycta">')


def test_day_headings_are_not_spread_out():
    body = re.search(r"\n\.games__dayname \{(.*?)\}", CSS, re.S).group(1)
    assert float(re.search(r"letter-spacing: ([\d.]+)em", body).group(1)) <= 0.06


def test_missed_bowls_sit_under_your_picks():
    wall = PICKS[PICKS.index('<div className="jb-wall rank__wall">'):]
    assert wall.index("rank__list--locked") > wall.index("</ul>")


def test_playoff_pick_fills_the_circle_not_a_pill():
    """Grant, 2026-12-14: the yellow PICK pill on a playoff team "sucks". The empty circle
    fills gold with a check instead; green check or red X once the game is played."""
    src = (ROOT / "src/screens/Playoff.jsx").read_text(encoding="utf-8")
    button = src[src.index("function TeamButton"):]
    button = button[: button.index("\n}\n")]
    assert "tpick__lamp" not in button
    assert "'Pick'" not in button and ">Pick<" not in button
    assert 'className="br-dot"' in button
    css = (ROOT / "src/app.css").read_text(encoding="utf-8")
    dot = css[css.index(".br-dot {"):]
    dot = dot[: dot.index("}")]
    assert "width: 26px" in dot and "height: 26px" in dot and "border-radius: 50%" in dot
    assert ".tpick.is-right .br-dot" in css and ".tpick.is-wrong .br-dot" in css
