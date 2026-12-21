"""Playoff matchup previews: set and possible, keyed by the pair, rebuilt every day.

Grant, 2026-12-19: "build the matchups, as well as build out every possible matchup ...
make it more current, like include info from their last playoff game versus like the
whole season ... do it every day."
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))


def read(*p):
    return ROOT.joinpath(*p).read_text(encoding="utf-8")


def test_every_researched_pair_is_sourced_clean_and_built():
    r = subprocess.run([sys.executable, str(ROOT / "scripts" / "build_cfp_previews.py"), "--check"],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_every_set_quarterfinal_and_possible_semifinal_has_a_write_up():
    """The bracket as it stands: every slot with both teams known, and every pairing the
    next round could still produce, has a researched preview."""
    import build_cfp_previews as b
    built = json.loads(read("static", "data", "cfp_previews.json"))
    id_of = {k: v[0] for k, v in b.TEAMS.items()}
    qfs = [("UTAH", "MIA"), ("ND", "IOWA"), ("UGA", "BYU"), ("WAKE", "TEX")]
    semis = [(x, y) for x in qfs[2] for y in qfs[3]] + [(x, y) for x in qfs[0] for y in qfs[1]]
    for x, y in qfs + semis:
        p = built["pairs"].get(b.pair_key(id_of[x], id_of[y]))
        assert p and p["blurb"] and p["series"] is not None, (x, y)
    for x in {t for pair in qfs for t in pair}:
        last = built["teams"][str(id_of[x])]["last"]
        assert last and last["label"] and last["score"], x


def test_a_write_up_can_never_carry_banned_or_unsourced_words():
    import build_cfp_previews as b
    good = {"teams": ["UGA", "BYU"], "blurb": "Georgia and BYU meet.",
            "blurb_claims": [{"claim": "x", "sources": ["a", "b"]}],
            "series": {"meetings": 0, "a_wins": 0, "b_wins": 0, "ties": 0, "last": None,
                       "sources": ["a", "b"]}, "facts": []}
    assert b.problems(good) == []
    for bad in (
        {**good, "blurb": "Georgia is favored on Saturday."},
        {**good, "blurb": "Georgia \u2014 BYU."},
        {**good, "blurb_claims": [{"claim": "x", "sources": ["a"]}]},
        {**good, "series": {**good["series"], "meetings": 2}},
        {**good, "facts": [{"text": "One source.", "sources": ["a", "a"]}]},
        {**good, "teams": ["UGA", "UGA"]},
    ):
        assert b.problems(bad), bad


def test_the_sheet_finds_a_playoff_preview_by_its_two_teams_in_either_order():
    js = (
        "import {cfpPreview as f, lastGameLine as g} from './src/lib/previews.js';"
        "const all={pairs:{'61-252':{blurb:'B',series:{meetings:3,wins:{'61':2,'252':1},ties:0,last:null},facts:[]}},"
        "teams:{'61':{last:{result:'W',opponent:'Alabama',score:'28-7'}},'252':{last:{result:'L',opponent:'Utah',score:'30-20'}}}};"
        "const a=f(all,{away_id:252,home_id:61}), b=f(all,{away_id:'61',home_id:'252'}), c=f(all,{away_id:1,home_id:2});"
        "console.log(JSON.stringify([a.story.series.away_wins,a.story.series.home_wins,b.story.series.away_wins,"
        "c,g(a.lastGame.home),g(a.lastGame.away)]))"
    )
    out = subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True,
                         encoding="utf-8", cwd=ROOT)
    assert json.loads(out.stdout) == [1, 2, 2, None, "Beat Alabama 28-7", "Lost to Utah 30-20"], out.stderr


def test_the_sheet_shows_last_time_out_and_reads_the_daily_file_fresh():
    mu = read("src", "components", "Matchup.jsx")
    assert "cfpPreview(all.cfp, game)" in mu and "Last time out" in mu
    lib = read("src", "lib", "previews.js")
    assert "data/cfp_previews.json`, { cache: 'no-store' }" in lib
