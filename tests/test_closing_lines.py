"""A finished bowl keeps its spread and over/under.

ESPN's scoreboard drops the odds at kickoff. sync_bowls.py --push used to write that blank
over the saved line, so the first finals on the Board had none (Grant, 2026-12-23).
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import sync_bowls  # noqa: E402

LINE = {"spread_line", "over_under", "favorite_abbr", "underdog_abbr"}


def game(state, **over):
    g = dict.fromkeys(sync_bowls.COLS)
    g.update(id=1, home_abbr="FAU", away_abbr="CONN", state=state, **over)
    return g


SUMMARY = {"pickcenter": [{"details": "CONN -1.5", "spread": 1.5, "overUnder": 69.5,
                           "homeTeamOdds": {"favorite": False},
                           "awayTeamOdds": {"favorite": True}}]}


def test_a_started_game_never_sends_its_line():
    for state in ("in", "post"):
        [[row]] = sync_bowls.rows_for_push([game(state)])
        assert not LINE & set(row)
        assert "home_score" in row


def test_an_upcoming_game_still_refreshes_its_line():
    [[row]] = sync_bowls.rows_for_push([game("pre", spread_line=3.0)])
    assert row["spread_line"] == 3.0 and LINE <= set(row)


def test_closing_line_reads_an_away_favorite():
    assert sync_bowls.closing_line(game("post"), SUMMARY) == {
        "spread_line": 1.5, "over_under": 69.5,
        "favorite_abbr": "CONN", "underdog_abbr": "FAU"}
    assert sync_bowls.closing_line(game("post"), {}) is None


def test_fill_only_touches_started_games_with_a_blank_line(monkeypatch):
    calls = []
    monkeypatch.setattr(sync_bowls, "_get", lambda url: SUMMARY)
    monkeypatch.setattr(sync_bowls, "_write",
                        lambda *a: calls.append(a) or json.dumps([{"id": 1}]).encode())
    sync_bowls.fill_lines([game("pre"), game("post")])
    [(path, method, body, _)] = calls
    assert method == "PATCH" and "id=eq.1" in path and "spread_line=is.null" in path
    assert set(body) == LINE
