"""The top of the Board (Grant, 2026-12-14).

No leaderboard and no "in the pool" section on the Board, before or after kickoff: both
repeat the Standings tab ("there is literally a standings tab for that", then "we dont
need that section there at all"). The date strip leads straight into the games.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BOARD = (ROOT / "src/screens/Board.jsx").read_text(encoding="utf-8")


def test_board_has_no_leaderboard():
    assert "Leaderboard" not in BOARD
    assert "jb-panel--crowd" not in BOARD


def test_board_has_no_pool_section():
    assert not re.search(r"in the pool", BOARD, re.I)
    assert "jb-chip" not in BOARD
    assert "jb-names" not in BOARD


def test_strip_leads_into_the_games():
    games = BOARD.index('<section className="jb-games"')
    strip = BOARD.rindex('className="jb-switch"', 0, games)
    assert "<section" not in BOARD[strip:games]


# The pick bar, option 1 (Grant, 2026-12-14): black, inside the wall, no icon, no X,
# nothing under 13px.
NUDGE = (ROOT / "src/components/PickNudge.jsx").read_text(encoding="utf-8")
CSS = (ROOT / "src/app.css").read_text(encoding="utf-8")


def test_pick_bar_sits_inside_the_wall():
    games = BOARD.index('<section className="jb-games"')
    wall = BOARD.rindex('<div className="jb-wall">', 0, games)
    strip = BOARD.rindex('className="jb-switch"', 0, games)
    assert BOARD.count("<PickNudge") == 1
    assert wall < BOARD.index("<PickNudge") < strip


def test_pick_bar_is_dark_with_one_control():
    assert "IconClock" not in NUDGE
    assert "nudge__x" not in NUDGE
    assert NUDGE.count("<button") == 1
    rule = re.search(r"\n\.nudge \{(.*?)\}", CSS, re.S).group(1)
    assert "jb-black" in rule
    assert "gradient" not in rule


def test_pick_bar_type_is_not_tiny():
    for sel in (".nudge__head", ".nudge__sub", ".nudge__go"):
        body = re.search(re.escape(sel) + r" \{(.*?)\}", CSS, re.S).group(1)
        size = float(re.search(r"font-size: ([\d.]+)px", body).group(1))
        assert size >= 13, sel


def test_pick_names_ellipsize_instead_of_clipping():
    # "Cousin Jake" showed as "COUSIN JAK" with no dots: a flex box cannot ellipsize.
    body = re.search(r"\n\.jb-pick__who \{(.*?)\}", CSS, re.S).group(1)
    assert "display: block" in body
    assert "text-overflow: ellipsis" in body
    size = float(re.search(r"\.jb-picks--all \.jb-pick__who \{[^}]*font-size: ([\d.]+)px", CSS).group(1))
    assert 13 <= size < 19


def test_picked_counts_are_one_font_one_line():
    # Grant, 2026-12-14: "10 picked x and 2 picked y ... uniform and on one line".
    css = (ROOT / "src/app.css").read_text(encoding="utf-8")
    lbl = re.search(r"\.jb-split__lbl \{[^}]*\}", css).group(0)
    assert "white-space: nowrap" in lbl
    b = re.search(r"\.jb-split__lbl b \{[^}]*\}", css).group(0)
    assert "font: inherit" in b and "font-size" not in b and "Big Shoulders" not in b


def test_team_bars_keep_their_color_until_a_score_shows():
    # Grant, 2026-12-14: the right side "is very dark" before kickoff; he chose option 1.
    # The row is ScoreRow since 2026-12-19, shared with the Playoff tab's finals.
    assert "showScore={scored && started}" in BOARD and "showScore ? '' : ' is-pre'" in BOARD
    css = (ROOT / "src/app.css").read_text(encoding="utf-8")
    pre = re.search(r"\.jb-team\.is-pre \{[^}]*\}", css).group(0)
    assert "#07080b" not in pre and "70%, #000)" in pre


# Option 2 of 3 (Grant, 2026-12-23): Games and Results, a switch where Next game was. Live
# first, then upcoming; finals only under Results, newest first.
def test_board_lists_put_live_first_and_newest_result_first():
    import shutil, subprocess
    node = shutil.which("node")
    assert node, "node is needed for this check"
    r = subprocess.run([node, str(ROOT / "tests/board_order_check.mjs")], capture_output=True, text=True, cwd=ROOT)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "boardLists(games)" in BOARD and "lists[view].map" in BOARD


def test_results_are_always_one_tap_away():
    # Finals that left the list were once taken for gone (2026-12-16), so the Results
    # button and its count show whatever is selected.
    games = BOARD.index('<section className="jb-games"')
    switch = BOARD[BOARD.rindex('className="jb-switch"', 0, games):games]
    assert switch.count("aria-pressed=") == 2 and "{lists.results.length}" in switch
    assert "Next game" not in BOARD and "jb-next" not in CSS
    assert "lists.games.length ? 'games' : 'results'" in BOARD


# 2026-12-16: ESPN 400s a date range and the Board and Standings froze silently.
def test_live_scores_ask_espn_one_day_at_a_time():
    import shutil, subprocess
    node = shutil.which("node")
    assert node, "node is needed for this check"
    r = subprocess.run([node, str(ROOT / "tests/live_fetch_check.mjs")], capture_output=True, text=True, cwd=ROOT)
    assert r.returncode == 0, r.stdout + r.stderr


# Grant, 2026-12-17: "you cant see record for the top 3".
def test_podium_shows_each_record():
    st = (ROOT / "src/screens/Standings.jsx").read_text(encoding="utf-8")
    pod = st[st.index('className="st-podium"'):st.index('className="jb-panel jb-panel--crowd st-list"')]
    assert '<span className="st-pod__rec num">' in pod and "{record(p)}" in pod
    rule = CSS[CSS.index(".st-pod__rec {"):]
    assert "font-size: 15px" in rule[: rule.index("}")]
