"""Shrink the school logos for the app.

The masters are ESPN's 500x500 PNGs in inputs/logos/, about 38 KB each. The app draws
most of them at 36 to 42px and the largest, the matchup cards, at 112px, so it was
shipping ten times the pixels it could show. The Board alone pulled about 2.7 MB of
logos on a first visit, which is the blank bars and the logos popping in one at a time
that Grant asked about on 2026-12-14.

This writes static/logos/<name>.webp at 256px on the long side, about 9 KB each:
sharp on a 2x phone at the largest size and plenty for everything else.

    python scripts/build_logos.py           # write static/logos/*.webp
    python scripts/build_logos.py --check   # exit 1 if a logo is missing, extra or oversize

Not by file date: a fresh clone scrambles those. Re-run after adding or replacing a PNG
in inputs/logos.
"""
from __future__ import annotations

import argparse
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "inputs", "logos")
OUT = os.path.join(ROOT, "static", "logos")
PX = 256
QUALITY = 88


def out_path(png: str) -> str:
    return os.path.join(OUT, os.path.splitext(png)[0] + ".webp")


def build_one(png: str) -> str:
    im = Image.open(os.path.join(SRC, png)).convert("RGBA")
    im.thumbnail((PX, PX), Image.LANCZOS)
    im.save(out_path(png), "WEBP", quality=QUALITY, method=4)
    return png


def problems() -> list[str]:
    masters = sorted(f for f in os.listdir(SRC) if f.endswith(".png"))
    bad = []
    for png in masters:
        o = out_path(png)
        if not os.path.exists(o):
            bad.append(f"missing {os.path.basename(o)}")
        elif max(Image.open(o).size) > PX:
            bad.append(f"oversize {os.path.basename(o)}")
    wanted = {os.path.basename(out_path(p)) for p in masters}
    bad += [f"orphan {f}" for f in sorted(os.listdir(OUT)) if f not in wanted]
    return bad


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    if args.check:
        bad = problems()
        for b in bad[:20]:
            print(b)
        print("logos OK" if not bad else f"{len(bad)} logo problem(s): run python scripts/build_logos.py")
        return 1 if bad else 0
    os.makedirs(OUT, exist_ok=True)
    masters = sorted(f for f in os.listdir(SRC) if f.endswith(".png"))
    with ProcessPoolExecutor() as pool:
        list(pool.map(build_one, masters, chunksize=8))
    before = sum(os.path.getsize(os.path.join(SRC, f)) for f in masters)
    after = sum(os.path.getsize(out_path(f)) for f in masters)
    print(f"{len(masters)} logos: {before // 1024} KB -> {after // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
