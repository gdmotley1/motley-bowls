"""Never blank, never white (Grant, 2026-12-14: "anything else we can do to make this app
quicker or never show white or blank before a logo or something loads?").

Four fixes, one test each, so none of them can quietly come undone:
1. Logos are 256px WebP built from the PNG masters, not the 500px PNGs.
2. Each tab opens on what it last showed and refreshes underneath, not on a spinner.
3. The fonts ship with the app; nothing is fetched from Google.
4. Logos load at once, with a faint disc in their spot until they arrive.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def read(*parts):
    return (ROOT.joinpath(*parts)).read_text(encoding="utf-8")


def test_logos_are_small_webp_built_from_the_masters():
    out = ROOT / "static" / "logos"
    files = os.listdir(out)
    assert files and all(f.endswith(".webp") for f in files), "a PNG is back in static/logos"
    for f in files:
        p = out / f
        assert p.stat().st_size <= 40 * 1024, f
    for f in files[:40]:
        assert max(Image.open(out / f).size) <= 256, f
    r = subprocess.run([sys.executable, str(ROOT / "scripts" / "build_logos.py"), "--check"],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stdout
    # Every logo URL is spelled in one place, and it is the WebP.
    assert "logos/${file}.webp" in read("src", "lib", "logoSrc.js")
    for path in ROOT.joinpath("src").rglob("*.js*"):
        if path.name != "logoSrc.js":
            assert not re.search(r"logos/[^'\"`]*\.png", path.read_text(encoding="utf-8")), path.name
    # Phones drop the old PNG cache: the worker's logo cache has a new name.
    assert "const LOGOS = 'bowl-logos'" not in read("static", "sw.js")


def test_tabs_open_on_what_they_last_showed():
    api = read("src", "lib", "api.js")
    for name, fn in [("slate", "bowl_get_slate"), ("board", "bowl_get_board"),
                     ("entries", "bowl_list_entries"), ("bracket", "bowl_get_bracket")]:
        assert re.search(rf"kept\('{name}', rpc\('{fn}'", api), name
    # Keyed to the signed-in token and wiped whenever it changes, so nobody sees another's card.
    set_token = api[api.index("const setToken"):api.index("/* ----", api.index("const setToken"))]
    assert "forget()" in set_token
    assert "s.owner === getToken()" in api
    # The demo keeps nothing between loads.
    assert "if (MOCK) return lastSeen" in api and "if (!MOCK)" in api
    # A save updates what the next visit opens on.
    assert "remember(\n      'slate'" in api and "remember('bracket'" in api

    for screen, name in [("Board", "slate"), ("Board", "board"), ("Standings", "board"),
                         ("Playoff", "bracket"), ("Picks", "slate")]:
        assert f"api.peek('{name}')" in read("src", "screens", f"{screen}.jsx"), (screen, name)


def test_a_refresh_never_undoes_a_tap():
    picks = read("src", "screens", "Picks.jsx")
    assert "if (touched.current) setGames(rows)\n        else adopt(rows)" in picks
    choose = picks[picks.index("const choose = useCallback"):]
    assert "touched.current = true" in choose[: choose.index("}, [])")]
    playoff = read("src", "screens", "Playoff.jsx")
    assert "...pending.current, ...tapped.current" in playoff
    assert "tapped.current = { ...tapped.current, [slot.slot]: abbr }" in playoff


def test_fonts_ship_with_the_app():
    html = read("index.html")
    assert "fonts.googleapis" not in html and "fonts.gstatic" not in html
    css = read("src", "fonts.css")
    for family in ("Archivo", "Inter", "Big Shoulders Display", "Anton"):
        assert f"font-family: '{family}';" in css, family
    assert css.count("font-style: italic") == 1  # Archivo's italic, which the recap uses
    assert "import './fonts.css'" in read("src", "main.jsx")
    assert "preloadFonts()" in read("vite.config.js")


def test_logos_load_at_once_with_a_disc_until_they_do():
    for f in ("Mark.jsx", "TeamLogo.jsx", "ui.jsx", "WeekScore.jsx"):
        assert 'loading="lazy"' not in read("src", "components", f), f
    mark = read("src", "components", "Mark.jsx")
    assert "is-loading" in mark and "onLoad=" in mark
    css = read("src", "app.css")
    rule = css[css.index(".wf-mark.is-loading {"):]
    rule = rule[: rule.index("}")]
    assert "radial-gradient" in rule and "opacity" not in rule
    assert "warmLogos(rows)" in read("src", "lib", "api.js")


def test_the_slash_in_motley_posada_has_room():
    """Grant, 2026-12-14: "the / in between the last names is squished". It touched the Y."""
    assert 'Motley<span class="wm-slash">/</span>' in read("index.html")
    assert 'Motley<span className="wm-slash">/</span>' in read("src", "screens", "SignIn.jsx")
    css = read("src", "app.css")
    rule = css[css.index(".wm-slash {"):]
    assert "margin-left: 0.14em" in rule[: rule.index("}")]
    splash = css[css.index(".splash__wm .wm-slash {"):]
    splash = splash[: splash.index("}")]
    assert "margin-right: 0.14em" in splash  # air on both sides, on one line


def test_the_splash_reads_on_one_line():
    """Grant, 2026-12-19: MOTLEY/ over POSADA on the loading screen "looks kind of weird"."""
    assert '<div class="splash__wm">Motley<span class="wm-slash">/</span>Posada</div>' in read("index.html")
    css = read("src", "app.css")
    rule = css[css.index(".splash__wm {"):]
    assert "white-space: nowrap" in rule[: rule.index("}")]
