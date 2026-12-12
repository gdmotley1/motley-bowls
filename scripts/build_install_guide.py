"""
Build the "add it to your Home Screen" guide: five phone-shaped images, one per step.

Each step is an HTML page with an iPhone frame drawn in CSS. Its screen holds the live
app (in an iframe) under Safari's iOS 26 chrome, which is recreated from the real
screens (MacRumors' iOS 26 how-to, 2025): the floating bottom bar with the back button,
the address pill and the "..." page menu; the page menu with Share at the top; the share
sheet with Add to Home Screen; and the Add to Home Screen screen with Open as Web App.
Headless Edge renders each page to a PNG in outputs/install-guide/.

    python scripts/build_install_guide.py
"""
import base64
import pathlib
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs" / "install-guide"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
URL = "https://gdmotley1.github.io/motley-bowls/"
HOST = "gdmotley1.github.io"
NAME = "Motley/Posada"

ICON = "data:image/png;base64," + base64.b64encode(
    (ROOT / "static" / "icons" / "icon-180.png").read_bytes()
).decode()

# ------------------------------------------------------------------ SF-style icons
def svg(body, w=22, vb="0 0 24 24", stroke="currentColor", sw=1.8, fill="none"):
    return (f'<svg width="{w}" height="{w}" viewBox="{vb}" fill="{fill}" stroke="{stroke}" '
            f'stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{body}</svg>')

I = {
    "back": svg('<path d="M15 5l-7 7 7 7"/>', 22, sw=2.4),
    "dots": svg('<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/>'
                '<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>'
                '<circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>', 24),
    "reload": svg('<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4v4h-4"/>', 18, sw=2),
    "page": svg('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 10h8M8 14h5"/>', 18),
    "share": svg('<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>'),
    "bookmark": svg('<path d="M7 3h10v18l-5-4-5 4z"/>'),
    "book": svg('<path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>'),
    "plus": svg('<path d="M12 5v14M5 12h14"/>'),
    "hand": svg('<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10V5.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 8-6.5 8S5 18 4 15l-1-3a1.5 1.5 0 0 1 2.7-1.2L8 14"/>'),
    "tabs": svg('<rect x="7" y="7" width="13" height="13" rx="2.5"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>'),
    "star": svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.9z"/>'),
    "glasses": svg('<circle cx="7" cy="14" r="3.5"/><circle cx="17" cy="14" r="3.5"/><path d="M10.5 14h3M3.5 14L5 7M20.5 14L19 7"/>'),
    "note": svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 15l3-3 2 2 3-4"/>'),
    "find": svg('<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="11.5" cy="11" r="3"/><path d="M13.7 13.2L16 15.5"/>'),
    "addhome": svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'),
    "copy": svg('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    "markup": svg('<circle cx="12" cy="12" r="8.5"/><path d="M9 16l1-4 5-5 2 2-5 5z"/>'),
    "print": svg('<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>'),
    "down": svg('<path d="M6 9l6 6 6-6"/>', 26, sw=2.2),
    "up": svg('<path d="M6 15l6-6 6 6"/>', 26, sw=2.2),
    "x": svg('<path d="M7 7l10 10M17 7L7 17"/>', 20, sw=2.4),
    "chev": svg('<path d="M9 6l6 6-6 6"/>', 12, sw=2.6),
    "check": svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 22, sw=2.6),
    "clear": svg('<circle cx="12" cy="12" r="9" fill="#5a5a5f" stroke="none"/><path d="M9 9l6 6M15 9l-6 6" stroke="#1c1c1e" stroke-width="2.2"/>', 18, sw=0),
}

# ------------------------------------------------------------------------ the parts
STATUS = """
<div class="status">
  <span class="time">9:41</span>
  <span class="island"></span>
  <span class="right">
    <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#fff"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#fff"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#fff"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#fff"/></svg>
    <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 11.5l2.2-2.6a3.4 3.4 0 0 0-4.4 0z M3.6 6.8a6.6 6.6 0 0 1 8.8 0l1.4-1.6a8.7 8.7 0 0 0-11.6 0z M.6 3.4a11 11 0 0 1 14.8 0L16.8 1.8a13 13 0 0 0-17.6 0z" fill="#fff"/></svg>
    <span class="batt"><i></i></span>
  </span>
</div>"""

# The live sign-in screen, captured at the phone's exact size by main() before the steps.
APP = '<img class="app" src="app.png" alt="">'

TOOLBAR = f"""
<div class="bar">
  <span class="glass circ">{I['back']}</span>
  <span class="glass pill"><span class="pg">{I['page']}</span><span class="url">{HOST}</span><span class="rl">{I['reload']}</span></span>
  <span class="glass circ dots" id="t-dots">{I['dots']}</span>
</div>"""

MENU = f"""
<div class="menu glass-dark">
  <div class="mi" id="t-share">{I['share']}<span>Share</span></div>
  <div class="mi">{I['bookmark']}<span>Add to Favorites</span></div>
  <div class="mi">{I['book']}<span>Add Bookmark to\u2026</span></div>
  <div class="sep"></div>
  <div class="mi">{I['plus']}<span>New Tab</span></div>
  <div class="mi">{I['hand']}<span>New Private Tab</span></div>
  <div class="mfoot"><span>{I['book']}<b>Bookmarks</b></span><span>{I['tabs']}<b>All Tabs</b></span></div>
</div>"""

def row(icon, label, id_=""):
    return f'<div class="row"{f" id={chr(34)}{id_}{chr(34)}" if id_ else ""}>{I[icon]}<span>{label}</span></div>'

# The share sheet as Grant's iPhone draws it (his screenshots, 2026-12-12). It opens as a
# card with the apps and a row of four round actions, and the long list, Add to Home
# Screen included, appears only after View More. His contacts row is left out on purpose.
SHEET_HEAD = f"""
  <div class="sh-head">
    <span class="sh-plate"><img src="{ICON}" alt=""></span>
    <div class="sh-t"><b>{NAME}</b><span>{HOST}</span><em>Options {I['chev']}</em></div>
    {{x}}
  </div>"""

APPS = f"""
  <div class="sh-apps">
    <span><i class="ap ap-air"><svg width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="24" r="17" fill="none" stroke="#2f7fe0" stroke-width="5"/><circle cx="22" cy="24" r="9" fill="none" stroke="#2f7fe0" stroke-width="5"/><circle cx="22" cy="24" r="3.5" fill="#2f9bff"/></svg></i><b>AirDrop</b></span>
    <span><i class="ap ap-msg"><svg width="44" height="44" viewBox="0 0 44 44"><path d="M22 8c10 0 17 6 17 13.5S32 35 22 35c-2 0-4-.3-5.8-.8L9 37l2.2-5.5C7.5 29 5 25.5 5 21.5 5 14 12 8 22 8z" fill="#34c759"/></svg></i><b>Messages</b></span>
    <span><i class="ap ap-mail"><svg width="44" height="44" viewBox="0 0 44 44"><rect x="5" y="10" width="34" height="24" rx="4" fill="#2f7fe0"/><path d="M6 12l16 12 16-12" fill="none" stroke="#bfe0ff" stroke-width="2.5"/></svg></i><b>Mail</b></span>
    <span><i class="ap ap-notes"><svg width="44" height="44" viewBox="0 0 44 44"><rect x="4" y="4" width="36" height="36" rx="8" fill="#2a2a2c"/><path d="M4 12a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v2H4z" fill="#ffd60a"/><path d="M9 23h26M9 30h26" stroke="#5a5a5e" stroke-width="1.6"/></svg></i><b>Notes</b></span>
  </div>"""

def circles(last, label, id_=""):
    idattr = f' id="{id_}"' if id_ else ""
    return f"""
  <div class="sh-acts">
    <span><i>{I['copy']}</i><b>Copy</b></span>
    <span><i>{I['bookmark']}</i><b>Add to Bookmarks</b></span>
    <span><i>{I['glasses']}</i><b>Add to Reading List</b></span>
    <span><i{idattr}>{I[last]}</i><b>{label}</b></span>
  </div>"""

SHEET_SMALL = ('<div class="dim soft"></div><div class="sheet card-sheet">'
               + SHEET_HEAD.replace("{x}", "") + '<div class="sh-rule"></div>' + APPS
               + '<div class="sh-rule"></div>' + circles("down", "View More", "t-more") + "</div>")

SHEET = ('<div class="dim"></div><div class="sheet full-sheet">'
         + SHEET_HEAD.replace("{x}", f'<span class="xbtn glassx">{I["x"]}</span>')
         + '<div class="sh-rule"></div>' + circles("up", "View Less") + f"""
  <div class="group">
    {row('book', 'Add Bookmark to\u2026')}
    {row('star', 'Add to Favorites')}
    {row('note', 'Add to Quick Note')}
    {row('find', 'Find on Page')}
    {row('addhome', 'Add to Home Screen', 't-add')}
  </div>
  <div class="group">
    {row('markup', 'Markup')}
    {row('print', 'Print')}
  </div>
</div>""")

KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"]
KEYBOARD = (
    '<div class="kb"><div class="kb-sug"><span>\u201cPosada\u201d</span><span></span><span></span></div>'
    + "".join(
        f'<div class="kr r{i}">'
        + ("<span class='k sp'>\u21e7</span>" if i == 2 else "")
        + "".join(f"<span class='k'>{c}</span>" for c in r)
        + ("<span class='k sp'>\u232b</span>" if i == 2 else "")
        + "</div>"
        for i, r in enumerate(KEYS)
    )
    + f'<div class="kr"><span class="k sp n">123</span><span class="k space"></span><span class="k ok">{I["check"]}</span></div>'
    + "</div>"
)

ADD = f"""
<div class="dim"></div>
<div class="sheet add">
  <div class="add-top">
    <span class="xbtn">{I['x']}</span>
    <b>Add to Home Screen</b>
    <span class="addbtn" id="t-addbtn">Add</span>
  </div>
  <div class="card">
    <img src="{ICON}" class="add-ic" alt="">
    <div class="add-f">
      <div class="nm"><span>{NAME}<i class="caret"></i></span>{I['clear']}</div>
      <div class="u">{URL}</div>
    </div>
  </div>
  <div class="card tog">
    <span>Open as Web App</span><span class="sw" id="t-sw"><i></i></span>
  </div>
  <p class="cap">An icon will be added to your Home Screen so you can quickly access this website.</p>
  {KEYBOARD}
</div>"""

def tiles(n):
    return "".join('<span class="tile"><i></i><b></b></span>' for _ in range(n))

HOME = f"""
<div class="wall"></div>
<div class="grid">
  <span class="tile ours" id="t-icon"><img src="{ICON}" alt=""><b>{NAME}</b></span>
  {tiles(15)}
</div>
<div class="search glass">Search</div>
<div class="dock glass">{''.join('<span class="dk"></span>' for _ in range(4))}</div>
"""

STEPS = [
    dict(n=1, head="Open the link in Safari", sub="Then tap the \u2022\u2022\u2022 button at the bottom right.",
         screen=APP + TOOLBAR, target="t-dots"),
    dict(n=2, head="Tap Share", sub="It is the first thing in the menu.",
         screen=APP + TOOLBAR + MENU, target="t-share"),
    dict(n=3, head="Tap View More", sub="The round button with the arrow, next to Copy.",
         screen=APP + SHEET_SMALL, target="t-more"),
    dict(n=4, head="Tap Add to Home Screen", sub="It is at the bottom of the first list.",
         screen=APP + SHEET, target="t-add"),
    dict(n=5, head="Leave Open as Web App on", sub="It should be green. Then tap Add.",
         screen=APP + ADD, target="t-addbtn", also="t-sw"),
    dict(n=6, head="That\u2019s it", sub="Open Motley/Posada from your Home Screen from now on, like any app.",
         screen=HOME, target="t-icon", home=True),
]

CSS = (ROOT / "scripts" / "install_guide.css").read_text(encoding="utf-8")

def page(s):
    total = len(STEPS)
    tag = "Done" if s["n"] == total else f"Step {s['n']} of {total - 1}"
    return f"""<!doctype html>
<html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@800;900&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style></head>
<body class="{'is-home' if s.get('home') else ''}">
<header class="cap-top">
  <div class="brand"><img src="{ICON}" alt=""><span>{NAME}</span><em>Add it to your Home Screen</em></div>
  <div class="tag">{tag}</div>
  <h1>{s['head']}</h1>
  <p>{s['sub']}</p>
</header>
<div class="phone"><div class="btn b1"></div><div class="btn b2"></div><div class="btn b3"></div><div class="btn b4"></div>
  <div class="screen">{s['screen']}{STATUS}<div class="homebar"></div><div class="tap" id="tap"></div><div class="ring" id="ring"></div><div class="ring r2" id="ring2"></div></div>
</div>
<script>
  // Put the gold ring and the tap dot on the thing to press, measured off the real layout.
  function place(id, ringId, dot) {{
    const el = document.getElementById(id); if (!el) return;
    const scr = document.querySelector('.screen'); const sc = scr.getBoundingClientRect();
    const k = sc.width / scr.offsetWidth; const p = 5;  // the phone is drawn scaled down
    const b = el.getBoundingClientRect();
    const r = {{ left: sc.left + (b.left - sc.left) / k, top: sc.top + (b.top - sc.top) / k, width: b.width / k, height: b.height / k }};
    const g = document.getElementById(ringId);
    Object.assign(g.style, {{ display: 'block', left: (r.left - sc.left - p) + 'px', top: (r.top - sc.top - p) + 'px',
      width: (r.width + p * 2) + 'px', height: (r.height + p * 2) + 'px',
      borderRadius: getComputedStyle(el).borderRadius === '0px' ? '14px' : 'calc(' + getComputedStyle(el).borderRadius + ' + 5px)' }});
    if (dot && r.width > 120) {{ const t = document.getElementById('tap');
      Object.assign(t.style, {{ display: 'block', left: (r.left - sc.left + r.width - 34) + 'px', top: (r.top - sc.top + r.height * 0.72) + 'px' }}); }}
  }}
  addEventListener("load", () => {{ place('{s['target']}', 'ring', true); {f"place('{s['also']}', 'ring2', false);" if s.get('also') else ''} }}); setTimeout(() => {{ place('{s['target']}', 'ring', true); {f"place('{s['also']}', 'ring2', false);" if s.get('also') else ''} }}, 1200);
</script>
</body></html>"""

def main():
    # Playwright drives the installed Edge, so nothing is downloaded. Real time, not
    # headless virtual time: the app has to fetch its roster before it shows the name cards.
    from playwright.sync_api import sync_playwright

    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        # Playwright cannot launch Edge on this machine, so Edge is started here and
        # Playwright attaches to it over the debugging port.
        edge = subprocess.Popen([EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                                 f"--user-data-dir={OUT / '.edge'}", "--remote-debugging-port=9333",
                                 "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        browser = None
        for _ in range(40):
            try:
                browser = pw.chromium.connect_over_cdp("http://127.0.0.1:9333")
                break
            except Exception:
                time.sleep(0.5)
        if browser is None:
            sys.exit("Edge did not open its debugging port")
        phone = browser.new_context(viewport={"width": 380, "height": 798}, device_scale_factor=3)
        live = phone.new_page()
        live.goto(URL)
        live.wait_for_selector(".seat", timeout=30000)  # the name cards are in
        live.wait_for_timeout(1500)
        live.screenshot(path=str(OUT / "app.png"))
        phone.close()
        ctx = browser.new_context(viewport={"width": 600, "height": 1000}, device_scale_factor=2)
        page_ = ctx.new_page()
        for s in STEPS:
            html = OUT / f"step{s['n']}.html"
            png = OUT / f"step{s['n']}.png"
            html.write_text(page(s), encoding="utf-8")
            page_.goto(html.as_uri())
            page_.wait_for_timeout(2000)
            page_.screenshot(path=str(png))
            print(png)
        browser.close()
        edge.terminate()


if __name__ == "__main__":
    main()
