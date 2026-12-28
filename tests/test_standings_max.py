"""Max points on the Standings: Grant's option 1 of four, 2026-12-28."""
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_max_is_points_plus_everything_still_to_win():
    node = shutil.which("node")
    assert node, "node is needed to check the scoring"
    r = subprocess.run([node, str(ROOT / "tests/standings_max_check.mjs")], capture_output=True, text=True, cwd=ROOT)
    assert r.returncode == 0, r.stderr


def test_podium_and_list_both_show_it():
    st = (ROOT / "src/screens/Standings.jsx").read_text(encoding="utf-8")
    split = st.index('className="jb-panel jb-panel--crowd st-list"')
    assert '{showMax && <span className="st-pod__max num">{p.max} max</span>}' in st[st.index('className="st-podium"'):split]
    assert "{showMax && ` · ${p.max} max`}" in st[split:]
    assert "bracketLeft(bracket.slots, playoff)" in st
