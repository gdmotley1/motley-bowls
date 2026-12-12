"""Build the home-screen icons from the master art.

The icon is "Bracket climb", round 3 option 4 (Grant, 2026-12-11): the bracket narrowing
round by round up to one gold football, black and chrome. The vector is
inputs/icon/bracket-climb.svg; inputs/icon/bracket-climb-1024.png is that SVG rendered by
headless Edge, since Pillow cannot read SVG. This script only resizes the PNG.

    python scripts/build_icons.py           # write static/icons/*
    python scripts/build_icons.py --check   # exit 1 if any icon is out of date

The maskable icon keeps the art inside Android's safe circle (the middle 80%) on the
icon's own background, so a round mask never clips the ball.
"""
from __future__ import annotations

import argparse
import io
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTER = os.path.join(ROOT, "inputs", "icon", "bracket-climb-1024.png")
OUT = os.path.join(ROOT, "static", "icons")


def build() -> dict[str, bytes]:
    art = Image.open(MASTER).convert("RGB")
    out = {}
    for size in (180, 192, 512):
        out[f"icon-{size}.png"] = art.resize((size, size), Image.LANCZOS)
    # The background is the art's own left edge stretched across, so its glow carries
    # past the shrunk art with no visible box.
    edge = art.crop((0, 0, 1, art.height)).resize((512, 512), Image.BILINEAR)
    mask = edge
    inner = art.resize((410, 410), Image.LANCZOS)
    # Feather the pasted art's edges so no square shows where it meets the background.
    fade = Image.new("L", (410, 410), 0)
    ImageDraw.Draw(fade).rectangle((36, 36, 374, 374), fill=255)
    mask.paste(inner, (51, 51), fade.filter(ImageFilter.GaussianBlur(18)))
    out["icon-512-maskable.png"] = mask
    files = {}
    for name, img in out.items():
        buf = io.BytesIO()
        img.save(buf, "PNG", optimize=True)
        files[name] = buf.getvalue()
    return files


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    files = build()
    stale = []
    for name, data in files.items():
        path = os.path.join(OUT, name)
        if args.check:
            have = open(path, "rb").read() if os.path.exists(path) else b""
            if have != data:
                stale.append(name)
        else:
            with open(path, "wb") as f:
                f.write(data)
            print(f"wrote static/icons/{name} ({len(data) // 1024} KB)")
    if stale:
        print("out of date, run scripts/build_icons.py:", ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
