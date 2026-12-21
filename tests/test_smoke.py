"""The gate for Motley Bowl Pick'em. Run: python -m pytest tests/ -q

Covers the three things that would hurt most:
  * the SQL Grant pastes parses, stays out of the family pool's tables, and keeps the
    kickoff lock and the pick-visibility rule in Postgres
  * the bowl card really is the bowls (no Playoff game on it, every logo present)
  * the app cannot step on Motley Pick'em, which shares its origin and its database
"""
from __future__ import annotations

import glob
import json
import os
import re
import shutil
import subprocess

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pglast = pytest.importorskip("pglast", reason="pip install pglast")


def read(*parts: str) -> str:
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


MIGRATIONS = sorted(glob.glob(os.path.join(ROOT, "migrations", "*.sql")))
INIT = read("migrations", "001_bowl_init.sql")
FUNC_RE = re.compile(r"create or replace function (\w+)\s*\((.*?)\)\s*returns.*?\$\$;", re.S | re.I)


def functions() -> dict[str, str]:
    return {m.group(1): m.group(0) for m in FUNC_RE.finditer(INIT)}


# ------------------------------------------------------------------ SQL


@pytest.mark.parametrize("path", MIGRATIONS, ids=os.path.basename)
def test_migration_parses(path):
    sql = open(path, encoding="utf-8").read()
    assert pglast.parse_sql(sql)
    for body in FUNC_RE.finditer(sql):
        if "language plpgsql" in body.group(0):
            pglast.parse_plpgsql(body.group(0))


def test_every_object_is_prefixed_so_the_family_pool_is_untouched():
    for path in MIGRATIONS:
        sql = open(path, encoding="utf-8").read().lower()
        for kind, name in re.findall(r"create (table|unique index|index|function|or replace function)"
                                     r"(?: if not exists)? (\w+)", sql):
            assert name.startswith(("bowl_", "_bowl_")), f"{os.path.basename(path)}: {kind} {name}"
        # Never write to, alter or drop the family app's tables.
        for t in ("players", "sessions", "weeks", "games", "picks"):
            assert not re.search(rf"(insert into|update|delete from|alter table|drop table|truncate)\s+{t}\b", sql), t


def test_tables_are_locked_to_the_anon_key():
    tables = re.findall(r"create table if not exists (\w+)", INIT)
    assert set(tables) == {"bowl_entries", "bowl_sessions", "bowl_games", "bowl_picks"}
    for t in tables:
        assert f"alter table {t}" in INIT and "enable row level security" in INIT
        assert re.search(rf"revoke all on [^;]*\b{t}\b[^;]*from anon, authenticated", INIT), t
    assert "create policy" not in INIT.lower()


def test_others_picks_are_revealed_only_after_kickoff():
    body = functions()["bowl_get_board"]
    assert "g.kickoff <= now()" in body


def test_open_bowls_only_and_locked_picks_cannot_change():
    body = functions()["bowl_save_picks"]
    assert "A game that kicked off cannot be changed" in body
    assert "That game already kicked off" in body  # no new pick on a locked bowl
    # the completeness check, the delete and the insert all touch only open bowls
    assert body.count("g.kickoff > now()") >= 3
    assert "Pick every game that has not kicked off" in body


def test_the_playoff_is_never_on_the_card():
    f = functions()
    assert "not g.playoff" in f["bowl_get_slate"]
    assert "not g.playoff" in f["bowl_get_board"]
    assert "where not playoff" in f["_bowl_card_size"]


def test_missed_bowls_get_the_favorite_at_the_lowest_value_left():
    # Grant, 2026-12-14, reversing 2026-12-10: "if someone joined and hasnt made picks
    # they get the favorite w least amount of points they have available each time".
    assert "apply_auto_picks" not in INIT  # 001 stays as it was; 006 adds the rule
    sql = read("migrations", "006_bowl_autopick.sql")
    body = re.search(r"create or replace function bowl_apply_auto_picks\(\).*?\$\$;", sql, re.S).group(0)
    assert "coalesce(g.favorite_abbr, g.home_abbr)" in body
    assert "select min(c) into v_conf" in body          # the LOWEST value not used
    assert "continue when v_conf is null" in body       # never EXIT: one entry cannot stop all
    assert "not g.playoff" in body and "g.kickoff <= now()" in body
    assert "revoke all on function bowl_apply_auto_picks() from public, anon, authenticated" in sql
    assert "cron.schedule('bowl-autopick-at-kickoff'" in sql
    assert "cron.schedule('autopick-at-kickoff'" not in sql  # never replace the family pool's job
    assert "cron.unschedule" not in sql
    # Both readers report the flag, and the board keeps its visibility rule.
    assert "coalesce(pk.auto, false)" in sql
    assert "pk.pick_abbr, pk.confidence, pk.auto," in sql
    assert sql.count("g.kickoff <= now()") >= 3


def test_late_joiners_get_the_auto_pick_too():
    # Grant, 2026-12-16: Nicole joined after the first bowl kicked off, got no pick on it,
    # and the standings had her 1-0. 007 fills every entry, whenever it joined.
    sql = read("migrations", "007_autopick_late_joiners.sql")
    body = re.search(r"create or replace function bowl_apply_auto_picks\(\).*?\$\$;", sql, re.S).group(0)
    assert "created_at" not in body
    assert "coalesce(g.favorite_abbr, g.home_abbr)" in body
    assert "select min(c) into v_conf" in body
    assert "continue when v_conf is null" in body
    assert "not g.playoff" in body and "g.kickoff <= now()" in body
    assert "revoke all on function bowl_apply_auto_picks() from public, anon, authenticated" in sql
    assert "cron." not in sql  # 006's job calls the function by name; nothing to reschedule


def test_missed_playoff_games_get_the_favorite_at_kickoff_only():
    # Grant, 2026-12-18: "everyone else gets the favorite ... same as the bowl picks", while
    # every game that has not kicked off stays open to pick.
    sql = read("migrations", "009_bracket_autopick.sql")
    body = re.search(r"create or replace function bowl_apply_bracket_auto_picks\(\).*?\$\$;", sql, re.S).group(0)
    assert "coalesce(g.favorite_abbr, g.home_abbr)" in body
    assert "st.o_locks_at <= now()" in body                       # kicked off, nothing earlier
    assert "st.o_a is not null and st.o_b is not null" in body   # both teams known
    assert "d.pick in (d.o_a, d.o_b)" in body                    # never a team not in the game
    assert "on conflict (entry_id, slot) do nothing" in body     # never overwrites a real pick
    assert "revoke all on function bowl_apply_bracket_auto_picks() from public, anon, authenticated" in sql
    assert "cron.schedule('bowl-bracket-autopick-at-kickoff'" in sql
    assert "cron.schedule('bowl-autopick-at-kickoff'" not in sql and "cron.unschedule" not in sql


def test_admin_rpcs_check_is_admin():
    f = functions()
    for name in ("bowl_delete_entry", "bowl_reset_pin"):
        assert "not me.is_admin" in f[name], name


def test_pin_hashes_never_leave_the_database():
    for name, body in functions().items():
        if name.startswith("_"):
            continue
        signature = body.split("$$")[0]
        assert "pin_hash" not in signature, name
    assert "pin_hash" not in functions()["bowl_list_entries"]


def test_grants_cover_every_public_rpc_and_hide_helpers():
    for name in functions():
        if name.startswith("_"):
            assert re.search(rf"revoke all on function {name}\(", INIT), name
            assert not re.search(rf"grant execute on function {name}\(", INIT), name
        else:
            assert re.search(rf"grant execute on function {name}\(", INIT), name


# ------------------------------------------------------------------ the card

GAMES = json.loads(read("tests", "fixtures", "bowls_2026.json"))
BOWLS = [g for g in GAMES if not g["playoff"]]


def test_thirty_six_bowls_and_the_playoff_kept_apart():
    assert len(BOWLS) == 36
    assert all("Playoff" not in g["bowl"] for g in BOWLS)
    assert all(g["round"] for g in GAMES if g["playoff"])
    assert len({g["id"] for g in GAMES}) == len(GAMES)


def test_every_bowl_has_a_logo_and_a_favourite():
    for g in GAMES:
        for side in ("home", "away"):
            assert os.path.exists(os.path.join(ROOT, "static", "logos", f"{g[side + '_id']}.webp")), g[side + "_abbr"]
    assert all(g["favorite_abbr"] in (g["home_abbr"], g["away_abbr"]) for g in BOWLS)


def test_seed_sql_matches_the_fixture():
    sql = read("migrations", "002_bowl_games.sql")
    for g in GAMES:
        assert f"({g['id']}," in sql
    assert "on conflict (id) do update" in sql
    assert "bowl_picks" not in sql and "bowl_entries" not in sql


def test_demo_data_is_the_fixture():
    assert json.loads(read("static", "data", "bowls.json")) == GAMES


# ------------------------------------------------------------------ living next door


def test_service_worker_only_deletes_its_own_caches():
    sw = read("static", "sw.js")
    assert "n.startsWith('bowl-')" in sw
    for name in re.findall(r"const (?:SHELL|ASSETS|LOGOS) = [`'](\w+-)", sw):
        assert name.startswith("bowl-"), name


def test_served_from_its_own_path():
    assert "'/motley-bowls/'" in read("vite.config.js")
    assert "motley-bowls.git" in read("deploy.sh")


def test_own_session_key_so_family_sign_in_survives():
    api = read("src", "lib", "api.js")
    assert "'bowl.token'" in api and "'pickem.token'" not in api


def test_no_animate_presence():
    for path in glob.glob(os.path.join(ROOT, "src", "**", "*.jsx"), recursive=True):
        text = open(path, encoding="utf-8").read()
        assert "<AnimatePresence" not in text and "import { AnimatePresence" not in text, path


def test_playoff_link_sits_at_the_bottom_of_the_bowl_card():
    picks = read("src", "screens", "Picks.jsx")
    # Once, on the Picks are in screen, never while picking (Grant, 2026-12-12: "Don't
    # add it before you've ranked your picks"), and there it is the one call to action:
    # "Don't add the see the big board and change something. Just make it fill out your
    # bracket and make that the feature."
    assert picks.count("<PlayoffLink") == 1
    done = picks[picks.index('className="done__cta done__cta--solo"'):]
    assert done.index("<PlayoffLink") < done.index("</section>")
    marquee = done[: done.index("</section>")]
    assert "See the big board" not in marquee and "Change something" not in marquee
    assert "btn--led" not in marquee  # no rival big button beside it
    # every screen change in the flow starts at the top and slides in
    assert "window.scrollTo({ top: 0, left: 0, behavior: 'instant' })" in picks
    assert picks.count("phase-in") == 2
    # the page behind the app is the stadium's black, so a screen swap never flashes white
    assert "background: #07080b;" in read("src", "theme.css")
    coach = read("src", "components", "Coach.jsx")
    assert "rank: [" in coach and '<Coach tab="rank" me={me} />' in picks
    assert "'playoff'" in read("src", "App.jsx")


def test_no_family_pool_copy_left():
    for path in glob.glob(os.path.join(ROOT, "src", "**", "*.jsx"), recursive=True):
        text = open(path, encoding="utf-8").read()
        # what a player can read, not the comments that explain the family app's history
        text = re.sub(r"/\*.*?\*/|^\s*//.*$", "", text, flags=re.S | re.M)
        for bad in ("twenty games", "Twenty games", "has not published this week"):
            assert bad not in text, (path, bad)


# ------------------------------------------------------------------ scoring


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_max_points_for_a_late_joiner():
    """Someone who missed bowls must not be credited with values they never spent."""
    script = """
import { weekScore } from './src/lib/weekScore.js'
const games = [1,2,3,4].map(i => ({ game_id: i, locked: i <= 3, winner_abbr: i <= 2 ? 'A' : null }))
// entry 1: full card. entry 2: missed bowls 1 and 2, picked 3 with 4 points.
const rows = [
  { player_id: 1, game_id: 1, pick_abbr: 'A', confidence: 4 },
  { player_id: 1, game_id: 2, pick_abbr: 'B', confidence: 3 },
  { player_id: 1, game_id: 3, pick_abbr: 'A', confidence: 2 },
  { player_id: 2, game_id: 3, pick_abbr: 'A', confidence: 4 },
]
const s = weekScore(games, rows, [{ id: 1, name: 'a' }, { id: 2, name: 'b' }])
const by = Object.fromEntries(s.players.map(p => [p.id, p]))
console.log(JSON.stringify({ a: by[1].max, b: by[2].max }))
"""
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT,
                         capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    # a: 4 banked + 2 in play + 1 left for bowl 4 = 7. b: 0 + 4 in play + 3 (best unspent) = 7.
    assert json.loads(out.stdout) == {"a": 7, "b": 7}


def test_standings_are_a_list_scored_like_the_board():
    st = read("src", "screens", "Standings.jsx")
    board = read("src", "screens", "Board.jsx")
    # a list so it holds however many join (Grant, 2026-12-11), not two-across cards
    assert "jb-row st-row" in st and "scard" not in st
    # one scorer for both tabs, so a rank can never differ between them
    assert "weekScore(games, rows, roster)" in st and "weekScore(games, rows, roster)" in board
    assert "withLive" in st
    assert "'standings'" in read("src", "App.jsx")


# ------------------------------------------------------------------ the Playoff bracket

BRACKET = read("migrations", "003_bowl_bracket.sql")


def _node(script: str):
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT,
                         capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


ROUNDS_SQL = read("migrations", "005_bracket_round_by_round.sql")


def test_bracket_is_locked_and_hidden_per_game_in_postgres():
    # One round at a time (James, through Grant, 2026-12-11): each pick locks at its own
    # game's kickoff and stays hidden from everyone else until then.
    get = re.search(r"function bowl_get_bracket.*?end \$\$;", ROUNDS_SQL, re.S).group(0)
    save = re.search(r"function bowl_save_bracket.*?end \$\$;", ROUNDS_SQL, re.S).group(0)
    assert "now() >= o_locks_at" in get and "p.slot = any(shut)" in get
    assert get.count("p.slot = any(shut)") == 2  # the picks, and who shows up at all
    assert "now() >= st.o_locks_at" in save and "That game has already kicked off" in save
    assert "v = any(st.o_possible)" in save
    assert "on conflict (entry_id, slot) do update" in save and "delete from" not in save
    assert "revoke all on function _bowl_bracket_state()" in ROUNDS_SQL
    assert "create policy" not in ROUNDS_SQL.lower()
    # guesses at later rounds made under the old rules go; first-round picks stand
    assert "delete from bowl_bracket_picks where slot in (select slot from bowl_bracket_slots where round <> 'R1')" in ROUNDS_SQL
    assert "revoke all on bowl_bracket_slots, bowl_bracket_picks from anon, authenticated" in BRACKET


def test_demo_bracket_matches_the_sql_seed():
    rows = re.findall(r"\('(\w+)',\s*'(\w+)',\s*(\d+),\s*(null|'\w+'),\s*(null|'\w+'),\s*(null|'\w+'),\s*(null|'\w+'),\s*(\d+),\s*'([^']+)'",
                      BRACKET)
    unq = lambda v: None if v == "null" else v.strip("'")
    sql = [{"slot": r[0], "round": r[1], "ord": int(r[2]), "team_a": unq(r[3]), "team_b": unq(r[4]),
            "feed_a": unq(r[5]), "feed_b": unq(r[6]), "points": int(r[7]), "label": r[8]} for r in rows]
    assert len(sql) == 11
    mock = _node("import { SLOTS } from './src/lib/mock.js'; console.log(JSON.stringify(SLOTS))")
    # 004 rescores March Madness style (Grant, 2026-12-11): 10 / 20 / 40 / 80, 280 in all
    v004 = read("migrations", "004_bracket_points.sql")
    per = dict(re.findall(r"when '(\w+)' then (\d+)", v004))
    for r in sql:
        r["points"] = int(per[r["round"]])
    keep = ("slot", "round", "ord", "team_a", "team_b", "feed_a", "feed_b", "points", "label")
    assert [{k: m[k] for k in keep} for m in mock] == sql
    assert sum(r["points"] for r in sql) == 280


def test_rounds_open_one_at_a_time_on_real_results_and_scoring_counts_rounds():
    got = _node("""
import { SLOTS } from './src/lib/mock.js'
import { bracketWorld, roundOpen, scoreBracket, slotLocked } from './src/lib/bracket.js'
const r1 = [{ round: 'R1', winner: 'IU', loser: 'BYU' }, { round: 'R1', winner: 'BOIS', loser: 'TEX' },
            { round: 'R1', winner: 'MIA', loser: 'TTU' }]
const three = bracketWorld(SLOTS, r1)
const all = [...r1, { round: 'R1', winner: 'TENN', loser: 'IOWA' }]
const four = bracketWorld(SLOTS, all)
const qf = [...all, { round: 'QF', winner: 'IU', loser: 'UGA' }]
const score = scoreBracket(SLOTS, { R1A: 'IU', R1B: 'TEX', QFA: 'IU', QFB: 'WAKE' }, qf)
const s = SLOTS.find((x) => x.slot === 'QFA')
console.log(JSON.stringify({
  qfOpenAfter3: roundOpen(SLOTS, three, 'QF'), qfOpenAfter4: roundOpen(SLOTS, four, 'QF'),
  sfOpen: roundOpen(SLOTS, four, 'SF'), r1Open: roundOpen(SLOTS, bracketWorld(SLOTS, []), 'R1'),
  qfa: four.teams.QFA, sfa: four.teams.SFA,
  before: slotLocked({ ...s, locks_at: s.kickoff }, Date.parse(s.kickoff) - 1),
  at: slotLocked({ ...s, locks_at: s.kickoff }, Date.parse(s.kickoff)),
  points: score.points,
}))
""")
    assert got["r1Open"] and not got["qfOpenAfter3"] and got["qfOpenAfter4"] and not got["sfOpen"]
    assert got["qfa"] == ["UGA", "IU"] and got["sfa"] == [None, None]
    assert (got["before"], got["at"]) == (False, True)
    # R1A IU right (10), QFA IU right (20), R1B TEX wrong, QFB still to play: 30.
    assert got["points"] == 30


def test_the_playoff_screen_shows_one_open_round():
    src = read("src", "screens", "Playoff.jsx")
    assert "roundOpen(slots, world, round)" in src and "slotLocked(slot) || !open" in src
    assert "Opens once every" in src and "save(slot.slot, abbr)" in src
    assert "choose(" not in src


def test_bracket_rounds_step_with_arrows_under_the_bracket():
    # Grant, 2026-12-13, option D: no row of round tabs and no "4/4 picked" strip; arrows
    # under the bracket, and a later round's team says when it starts rather than "Soon".
    src = read("src", "screens", "Playoff.jsx")
    assert "<RoundPager" in src and 'className="br-tabs"' not in src
    assert "/${live.length} picked" not in src and "Starts ${ahead}" in src
    # The pager fits the first screen under the bracket on an iPhone: the points line rides
    # in its sub and the dots sit inside it (Grant, 2026-12-13: "slightly cut off").
    assert "br-hero__pts" not in src and "pts each" in src
    pager = src[src.index("function RoundPager"):]
    assert pager.index("br-pager__dots") < pager.index("</div>\n        <button")
    assert ".br-tabs" not in read("src", "components", "Coach.jsx")


def test_no_back_button_on_the_playoff_tab():
    # Grant, 2026-12-11: "theres literally a tab at the bottom for that"
    assert "Back to the bowls" not in read("src", "screens", "Playoff.jsx")


def test_picking_a_school_is_part_of_signing_up():
    # Grant, 2026-12-11: "let everyone choose a college logo like we did. make it a part of sign up"
    app = read("src", "App.jsx")
    picker = read("src", "components", "TeamPicker.jsx")
    assert "if (!me || me.team_id) return" in app and "setWelcome(true)" in app
    assert "welcome={welcome}" in app
    assert "Pick your logo" in picker and "your team" not in picker and "Skip for now" in picker


def test_bracket_points_count_toward_the_standings_at_face_value():
    # Grant, 2026-12-11: "the bracket should count towards the standings, just raw points
    # for each round no confidence"
    got = _node("""
import { overallStandings } from './src/lib/bracket.js'
const p = (id, name, points) => ({ id, name, points, correct: 10, played: 15 })
const players = [p(1, 'a', 100), p(2, 'b', 60), p(3, 'c', 50)]
const rows = overallStandings(players, [{ id: 2, points: 40, correct: 2, decided: 3 },
                                        { id: 3, points: 70, correct: 3, decided: 4 }])
console.log(JSON.stringify(rows.map(r => [r.id, r.rank, r.points, r.bowl, r.bracket, r.correct, r.played])))
""")
    # c jumps to first on 120 (50 + 70); b ties a on 100 (60 + 40). Bracket picks join the
    # record once decided (Grant, 2026-12-11: "count it towards their record too").
    assert got == [[3, 1, 120, 50, 70, 13, 19], [1, 2, 100, 100, 0, 10, 15], [2, 2, 100, 60, 40, 12, 18]]
    st = read("src", "screens", "Standings.jsx")
    assert "overallStandings(score.players, br)" in st and "usePlayoffResults" in st
    assert "usePlayoffResults" in read("src", "screens", "Playoff.jsx")


def test_named_motley_posada_with_the_bracket_climb_icon():
    # Grant, 2026-12-11: "change the name to Motley/Posada", icon round 3 option 4
    m = json.loads(read("static", "manifest.webmanifest"))
    assert m["name"] == m["short_name"] == "Motley/Posada"
    html = read("index.html")
    assert "<title>Motley/Posada</title>" in html and 'content="Motley/Posada"' in html
    assert "Motley/Posada" in read("src", "App.jsx")
    # two lines on sign-in, like MOTLEY / PICK'EM: on one line it ran off a 375px iPhone
    assert re.search(r"Motley<span className=\"wm-slash\">/</span>\s*<br />\s*Posada", read("src", "screens", "SignIn.jsx"))
    for src in ("index.html", "src/App.jsx", "src/screens/SignIn.jsx", "static/manifest.webmanifest"):
        assert "Bowl Pick" not in re.sub(r"/\*.*?\*/|<!--.*?-->", "", read(*src.split("/")), flags=re.S), src
    out = subprocess.run(["python", "scripts/build_icons.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert out.returncode == 0, out.stdout


def test_picking_a_champion_pops_national_champions_with_see_standings():
    # Grant, 2026-12-11: "a pop up with gold confetti and something that says national
    # champions ... and then a button ... that automatically takes you to standings"
    src = read("src", "screens", "Playoff.jsx")
    assert "slot.round === 'F'" in src and "setChamp(abbr)" in src
    assert "National champions" in src and "See standings" in src
    assert "onNavigate?.('standings')" in src and "<Portal>" in src
    assert "<Playoff me={me} onNavigate={setTab} />" in read("src", "App.jsx")
    css = read("src", "app.css")
    assert ".champ__confetti i" in css and "@keyframes champ-fall" in css
    assert "AnimatePresence" not in src


def test_nothing_runs_off_a_375px_iphone():
    # Grant, 2026-12-12: "the main screen isn't centered and it looks funny". Each of these
    # pushed text off the right edge or cut it mid-word on a 375px iPhone.
    css = read("src", "app.css")
    games = re.search(r"\.jb-games \{.*?\}", css, re.S).group(0)
    assert "grid-template-columns: minmax(0, 1fr)" in games  # Board tiles stay on screen
    # The status chip and the spread stack, so the line never runs off the edge and sits
    # in the same place on every tile (Grant, 2026-12-13: it hopped beside or under).
    assert "flex-direction: column" in re.search(r"\.jb-game__hd \{.*?\}", css, re.S).group(0)
    assert ".jb-school.is-long" in css and ".jb-school.is-longer" in css  # "North Carolina"
    assert ".done__date" in css  # "over ARMY" was "over ARM"
    assert "grid-template-columns: 26px auto minmax(0, 1fr)" in css  # "38-35" wrapped
    picks = read("src", "screens", "Picks.jsx")
    assert "isLocked ? kickoffLabel(game.kickoff) : timeLabel(game.kickoff)" in picks  # "ESPN" was "E…"
    assert "is-longer" in read("src", "screens", "Board.jsx")


def test_anyone_without_a_school_is_asked_again_each_visit():
    app = read("src", "App.jsx")
    assert "sessionStorage.getItem(key)" in app and "localStorage.getItem(key)" not in app


def test_sign_in_cards_are_centred_with_a_big_logo_and_room_for_long_names():
    # Grant, 2026-12-12: "center name and make logo bigger and centered ... be prepared if
    # someone has a long name". Names run to 24 letters.
    signin = read("src", "screens", "SignIn.jsx")
    assert "teamId={seat.team_id} size={64}" in signin
    assert "' is-longest'" in signin and "' is-longer'" in signin and "' is-long'" in signin
    css = read("src", "app.css")
    seat = re.search(r"\n\.seat \{.*?\}", css, re.S).group(0)
    assert "align-items: center" in seat and "text-align: center" in seat
    name = re.search(r"\n\.seat__name \{.*?\}", css, re.S).group(0)
    assert "overflow-wrap: break-word" in name and "anywhere" not in name and "min-height: 52px" in name
    assert ".seats > .seat:last-child:nth-child(odd)" in css


def test_every_matchup_has_a_preview_and_every_researched_fact_is_sourced():
    # Grant, 2026-12-12: previews "need to be 100000 percent accurate". Every researched
    # fact carries two sources in inputs/previews/; ESPN's points per game are checked
    # against the schedule at build time. --check fails on any unsourced fact, banned
    # wording (date, time, records, spread, injuries, coaches) or a stale build.
    import subprocess
    import sys as _sys

    r = subprocess.run(
        [_sys.executable, os.path.join(ROOT, "scripts", "build_previews.py"), "--check"],
        capture_output=True, text=True,
    )
    assert r.returncode == 0, r.stdout + r.stderr
    built = json.loads(read("static", "data", "previews.json"))
    games = json.loads(read("static", "data", "bowls.json"))
    for g in games:
        if g["home_id"] and g["away_id"]:
            p = built[str(g["id"])]
            assert p["tape"]["away"]["games"] and p["tape"]["home"]["games"], g["id"]
    m = read("src", "components", "Matchup.jsx")
    assert "<Preview game={game} />" in m
    for words in ("Tale of the tape", "All-time series", "Last bowl game", "Fun facts"):
        assert words in m


def test_matchup_sheet_has_no_season_leaders_and_leads_with_win_probability():
    # Grant, 2026-12-12: "cut out the season leaders ... move win probability up above
    # where it says TV and spread".
    m = read("src", "components", "Matchup.jsx")
    assert ">Season leaders<" not in m and "p.leaders" not in m
    assert m.index("ESPN win probability") < m.index('className="mu__stats"')


def test_bowls_says_make_your_picks_and_standings_says_how_points_add_up():
    # Grant, 2026-12-12: no rules tab; "make your picks" and one small line on Bowls, and
    # how the points combine on Standings.
    picks = read("src", "screens", "Picks.jsx")
    assert "Make your picks" in picks and 'className="intro__p"' in picks
    st = read("src", "screens", "Standings.jsx")
    assert "bowl points plus bracket points" in st and "10, 20, 40 or 80" in st
    css = read("src", "app.css")
    block = re.search(r"\n\.intro__p \{.*?\}", css, re.S).group(0)
    assert "font-size: 13px" in block


def test_spotlight_walkthrough_runs_once_per_tab_and_always_has_a_way_out():
    # Grant, 2026-12-12: option 1, Spotlight, after sign-up and the first time each tab
    # opens; "how do you close out of it?" Every step has Skip (Close on the last), steps
    # move on by doing the thing or tapping anywhere, and no fat Next button.
    c = read("src", "components", "Coach.jsx")
    assert ".grow__preview" in c and "Tap Preview" in c  # Grant: show the Preview button too
    for tab in ("picks:", "board:", "standings:", "playoff:"):
        assert tab in c
    assert "coach__skip" in c and "'Close' : 'Skip'" in c
    assert "Tap anywhere to finish" in c and "tap: 'target'" in c
    assert ">Next<" not in c and "'Next'" not in c
    assert "bowl.coach." in c  # remembered per entry, per tab
    assert ".sheet__scrim" in c  # waits for the team prompt to close
    app = read("src", "App.jsx")
    assert "<Coach tab={tab} me={me} />" in app
    css = read("src", "app.css")
    skip = re.search(r"\n\.coach__skip \{.*?\}", css, re.S).group(0)
    assert "min-height: 44px" in skip
    for rule in re.findall(r"@keyframes coach-[a-z]+ \{.*?\n\}", css, re.S):
        assert "opacity" not in rule  # never fade an overlay in from 0


def test_playoff_tab_is_option_b_with_the_cfp_logo_and_matchups():
    # Grant, 2026-12-12: "Definitely B", the CFP logo not a drawn trophy, a matchup on
    # each game, "College Football Playoff" on each, and a pick in its school's color.
    src = read("src", "screens", "Playoff.jsx")
    assert "<BracketTree" in src and "College Football Playoff" in src and "CFP ·" in src
    assert "<Matchup" in src and "usePlayoffGames" in src and "br-yours" not in src and 'className="br-dot"' in src  # the gold circle, not the old Pick pill (2026-12-14)
    assert "String(t.id) === String(id)" in src
    tree = read("src", "components", "BracketTree.jsx")
    # The gold bracket since 2026-12-19: a CHAMPS banner over the champion's box, not the CFP logo.
    assert 'className="bt-champs"' in tree and "cfp-mark.svg" not in tree
    assert os.path.exists(os.path.join(ROOT, "static", "cfp-mark.svg"))


def test_standings_pin_your_spot_on_top_as_a_scorebug_with_the_strip_as_the_break():
    # Grant, 2026-12-13: option B, a TV lower third; a podium of the top three; no yellow notice; thick rows.
    st = read("src", "screens", "Standings.jsx")
    assert "<ScoreBug" in st and "st-bug__slab" in st and "st-bug__stats" in st
    # strip on top, then the scorebug, then the points note as the break (Grant, 2026-12-13)
    assert st.index('className="jb-strip st-strip"') < st.index("<ScoreBug") < st.index("st-how") < st.index("st-podium")
    assert "st-podium" in st and 'className="notice"' not in st
    css = read("src", "app.css")
    assert "0 0 0 2.5px #ffd25e" in re.search(r"\.st-row\.is-me \{(.*?)\}", css, re.S).group(1)
    assert "min-height: 72px" in css
    # never a white logo circle: the shared avatar takes the darkened school color
    assert "schoolPanel(team" in read("src", "components", "ui.jsx")


def test_every_matchup_has_the_all_time_series_and_only_kept_facts():
    # Grant, 2026-12-13: "I'd like to have the all-time record for everybody", and fun facts
    # only when genuinely interesting (the builder's FACTS_KEPT list).
    import json
    import sys
    sys.path.insert(0, os.path.join(ROOT, 'scripts'))
    import build_previews
    previews = json.loads(read('static', 'data', 'previews.json'))
    missing = [gid for gid, p in previews.items() if not (p.get('story') or {}).get('series')]
    assert not missing, missing
    for p in previews.values():
        for fact in p['story'].get('facts') or []:
            assert fact.startswith(build_previews.FACTS_KEPT), fact


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_matchup_top_is_a_bowl_sign_and_a_vs_diamond_never_an_at():
    # Grant, 2026-12-13, option C: the bowl over the cards without its sponsor, a gold VS
    # diamond, and AWAY / HOME on a campus game's cards instead of an "@".
    src = read("src", "components", "Matchup.jsx")
    assert "mu__sign" in src and "mu__vs" in src and "mu__side" in src
    cards = src[src.index("function Cards("):src.index("function Form(")]
    assert "'@'" not in cards and "mu__at" not in src
    script = """
import { bowlName } from './src/lib/format.js'
import fs from 'fs'
const d = JSON.parse(fs.readFileSync('static/data/bowls.json', 'utf8'))
const names = (d.games || d).map((g) => bowlName(g))
names.push(bowlName({ bowl: 'College Football Playoff Quarterfinal at the Rose Bowl Game presented by Prudential' }))
console.log(JSON.stringify(names))
"""
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT,
                         capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert out.returncode == 0, out.stderr
    names = json.loads(out.stdout)
    assert all(n and len(n) <= 28 for n in names), names
    assert "Music City Bowl" in names and "CFP First Round" in names
    assert names[-1] == "Rose Bowl · CFP Quarterfinal"


def test_board_and_playoff_polish_from_the_2026_12_13_sweep():
    # Grant okayed fixes 1-4, 6, 7 and the bowl-name headers off a phone-width sweep.
    css = read("src", "app.css")
    board = read("src", "screens", "Board.jsx")
    picks = read("src", "screens", "Picks.jsx")
    playoff = read("src", "screens", "Playoff.jsx")
    # 1. short bowl names on every tile, never the sponsor's full title
    assert "{bowlName(game)}" in board and "{bowlName(game)}" in picks
    assert "{game.bowl}" not in board and "{game.bowl}" not in picks
    # 3. every leaderboard is the thick Standings row
    crowd = re.search(r"\.jb-panel--crowd \.jb-row \{.*?\}", css, re.S).group(0)
    assert "min-height: 72px" in crowd
    assert "size={30}" not in board and "size={30}" not in playoff
    # 4. podium scores light up
    assert ".st-pod__pts > span { font-size: 36px; }" in css
    # 6 and 7. the split is a bar in two distinct colors; your chip and everyone's on one row
    assert "jb-split__bar" in board and "pairPanels(" in board
    assert "took {game.away_abbr}" not in board and "no pick)" not in board
    assert 'className="jb-mine"' in board
    # the playoff card headline is the bowl, with the time in the Bowls tab's gold box
    assert "slotTitle(slot)" in playoff and "CFP · {ROUNDS" not in playoff
    assert 'className={`grow__when' in playoff  # red while live since 2026-12-19


def test_series_is_a_tug_of_war_and_the_profile_is_a_trading_card():
    # Grant, 2026-12-13: "Liberty leads 2-0" read as a score; he picked the tug of war (2)
    # and the trading-card profile sheet (A) off https://claude.ai/artifact/1rMiPM95K93eCKV1NfhACT
    import subprocess
    mu = read("src", "components", "Matchup.jsx")
    assert "pv-tug__bar" in mu and "pairPanels(" in mu
    js = ("import {seriesLine as f} from './src/lib/previews.js';"
          "const s=(a,h,m,t=0)=>({meetings:m,away_wins:a,home_wins:h,ties:t});"
          "console.log(JSON.stringify([f(s(2,0,2),'Liberty','New Mexico'),f(s(22,17,39),'Arizona St','Washington'),"
          "f(s(0,0,0),'A','B'),f(s(0,1,1),'A','B'),f(s(3,3,6),'A','B'),f(s(5,0,5),'A','B')]))")
    out = subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True,
                         encoding="utf-8", cwd=ROOT).stdout
    import json
    lines = json.loads(out)
    assert lines == ["Liberty has won both meetings", "Arizona St has won 22 of 39", "First ever meeting",
                     "B won the only meeting", "Series tied, 3 wins each", "A has won all 5 meetings"]
    assert not any(re.search(r"\d+-\d+", l) for l in lines)  # nothing that reads as a score
    app = read("src", "App.jsx")
    sheet = app[app.index('label="Account"'):app.index('label="Manage entries"')]
    assert "<ProfileCard" in sheet and "prow" in sheet and "prow-out" in sheet
    assert ">\n          Done" not in sheet and "btn btn--led" not in sheet  # the X closes it
    card = read("src", "components", "ProfileCard.jsx")
    assert all(k in card for k in ("'Place'", "'Points'", "'Record'", "overallStandings"))


def test_board_keeps_finished_bowls_in_kickoff_order():
    # Grant, 2026-12-16: finals sank to the bottom and "most people will assume theyre gone".
    src = read("src", "screens", "Board.jsx")
    assert "new Date(a.kickoff) - new Date(b.kickoff)" in src
    assert ".reverse()" not in src
    assert "!g.winner_abbr), ...games" not in src



def test_bowls_grade_themselves_on_pg_cron():
    # Grant, 2026-12-17: standings sat stale because nothing wrote results on a schedule.
    sql = read("migrations", "008_bowl_scores_on_cron.sql")
    req = re.search(r"create or replace function bowl_request_scores\(\).*?\$\$;", sql, re.S).group(0)
    col = re.search(r"create or replace function bowl_collect_scores\(\).*?\$\$;", sql, re.S).group(0)
    # one request per day, never a range, and only days with an ungraded kicked-off bowl
    assert "&dates=' || d" in req and "-' ||" not in req
    assert "g.kickoff <= now() and g.winner_abbr is null" in req
    assert "at time zone 'America/New_York'" in req
    # never overwrites a graded row; the winner comes from our own abbreviations
    assert "and g.winner_abbr is null" in col
    assert "then g.home_abbr else g.away_abbr" in col
    assert "exception when others" in col                 # bad JSON cannot break the job
    assert "delete from bowl_score_requests" in col
    assert "alter table bowl_score_requests enable row level security" in sql
    assert "revoke all on bowl_score_requests from anon, authenticated" in sql
    for f in ("bowl_request_scores", "bowl_collect_scores", "bowl_apply_auto_picks"):
        assert f"revoke all on function {f}() from public, anon, authenticated" in sql
    assert "cron.schedule('bowl-scores-request', '*/5 * * * *'" in sql
    assert "cron.schedule('bowl-scores-collect', '* * * * *'" in sql
    assert "cron.schedule('autopick-at-kickoff'" not in sql
    assert "cron.unschedule" not in sql
    # 007 rides along, so one paste covers late joiners too
    auto = re.search(r"create or replace function bowl_apply_auto_picks\(\).*?\$\$;", sql, re.S).group(0)
    assert "created_at" not in auto and "continue when v_conf is null" in auto
