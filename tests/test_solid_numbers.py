"""Solid numbers and a dark kicked-off notice (Grant, 2026-12-14, "Both").

The big numbers were cut into LED dots by a mask; they are the same type, solid, with a
glow. The "N bowls have kicked off" notice on Bowls is a dark bar like the Board's pick
bar, not a pale gold box.
"""
import re
from pathlib import Path

CSS = (Path(__file__).resolve().parent.parent / "src/app.css").read_text(encoding="utf-8")


def rule(sel):
    m = re.search(r"\n" + re.escape(sel) + r" \{(.*?)\}", CSS, re.S)
    assert m, sel
    return m.group(1)


def test_no_led_dot_mask_anywhere():
    assert not re.search(r"mask-size:\s*[\d.]+px\s+[\d.]+px", CSS)
    assert "mask" not in rule(".jb-led > span")


def test_kicked_off_notice_is_a_dark_bar():
    body = rule(".notice")
    assert "jb-black" in body
    assert "#251a04" not in body and "255, 176, 32" not in body
    assert float(re.search(r"font-size: ([\d.]+)px", body).group(1)) >= 13
