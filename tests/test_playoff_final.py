"""A finished Playoff game is the Board's final tile on top, who picked whom below.

Grant, 2026-12-19: "I don't like how it says the green little winner tag. Just make it look
just like the other one under the board tab, but keep how you have the who picked what as is."
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAYOFF = (ROOT / "src/screens/Playoff.jsx").read_text(encoding="utf-8")


def final_branch():
    start = PLAYOFF.index("if (final && a && b) {")
    return PLAYOFF[start:PLAYOFF.index("\n  }\n", start)]


def test_a_final_uses_the_boards_tile():
    body = final_branch()
    assert 'className="jb-game is-final' in body
    assert 'className="jb-plate"' in body and 'jb-pill is-final' in body
    assert "<ScoreRow" in body and "import { ScoreRow } from './Board.jsx'" in PLAYOFF


def test_a_final_has_no_winner_tag_and_keeps_who_picked_whom():
    body = final_branch()
    assert "br-mark" not in body and "Winner" not in body.replace('"Winner"', "")
    assert "<Sides " in body
    # Sides comes after the scores, as the crowd does on the Board.
    assert body.index("<ScoreRow") < body.index("<Sides ")


def test_a_round_is_live_first_then_upcoming_then_finals():
    """Grant, 2026-12-19: live on top (earliest kickoff first), then next up, finals last."""
    assert "inPlayOrder(games, espnGames).map((s) => (" in PLAYOFF
    fn = PLAYOFF[PLAYOFF.index("export function inPlayOrder"):]
    fn = fn[:fn.index("\n}\n")]
    assert "=== 'in') return 0" in fn and "=== 'post') return 2" in fn
    assert "stage(a.s) - stage(b.s) || kick(a.s) - kick(b.s)" in fn


def test_a_final_shows_the_seed_not_the_ap_poll():
    """Grant, 2026-12-19: Indiana at BYU read #8 Indiana, #10 BYU (the AP poll) on a card
    where every other game shows the seed. BYU is the 8 seed, Indiana the 9."""
    body = final_branch()
    assert "ranks={SEEDS}" in body and "ranks={ranks}" not in body
    assert "const SEEDS = new Map(Object.values(TEAMS).map((t) => [String(t.id), t.seed]))" in PLAYOFF


def test_standings_rows_carry_no_bracket_note():
    """Grant, 2026-12-19: drop "+20 bracket"; the record and the points already include it."""
    st = (ROOT / "src/screens/Standings.jsx").read_text(encoding="utf-8")
    assert "} bracket`" not in st and "p.bracket" not in st
    assert "overallStandings(score.players, br)" in st  # bracket still in points and record


def test_a_live_game_uses_the_boards_live_tile():
    """Grant, 2026-12-19: the finals' Board look for a game in progress too."""
    start = PLAYOFF.index("if (played && !final && a && b) {")
    body = PLAYOFF[start:PLAYOFF.index("\n  }\n", start)]
    assert 'className="jb-game is-live br-live"' in body and 'className="jb-pill is-live"' in body
    assert "<ScoreRow" in body and "ranks={SEEDS}" in body and "leader={lead}" in body
    assert "<Sides " in body and body.index("<ScoreRow") < body.index("<Sides ")
    css = (ROOT / "src/app.css").read_text(encoding="utf-8")
    rule = css[css.index(".br-live .jb-game__hd {"):]
    assert "flex-direction: row" in rule[: rule.index("}")]  # clock and Matchup on one row


def test_the_matchup_sheet_button_says_preview_everywhere():
    """Grant, 2026-12-19, off four wordings: "Preview". "Matchup" read like a label for the
    game, not a button with something behind it. Every pill that opens the sheet says it."""
    import re

    def read(*p):
        return ROOT.joinpath(*p).read_text(encoding='utf-8')

    for f in (('src', 'screens', 'Picks.jsx'), ('src', 'screens', 'Playoff.jsx')):
        src = read(*f)
        labels = re.findall(r'<span className="grow__shine" aria-hidden="true" />\s*(\w+)', src)
        assert labels and set(labels) == {'Preview'}, (f, labels)
    assert 'Tap Matchup' not in read('src', 'components', 'Coach.jsx')
