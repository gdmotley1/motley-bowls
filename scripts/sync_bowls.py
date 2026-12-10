"""Pull every postseason game from ESPN into bowl_games.

The bowls go on the confidence card; the Playoff games (playoff = true) are for the
bracket tab and never appear on the card.

Two ways out:

  --sql PATH   write an idempotent upsert of every game as SQL, for Grant to paste. This is
               how the card first gets into the database, alongside 001_bowl_init.sql.
  --push       upsert straight into bowl_games over PostgREST with the service key (read
               from .env, else ../cfb-pickem/.env, since both apps share one database).
               Refreshes kickoff times, lines, live scores and finals. Safe to re-run.

  --json PATH  the parsed games, for tests and the offline demo.

Never touches bowl_entries or bowl_picks.

Usage:
    python scripts/sync_bowls.py --sql migrations/002_bowl_games.sql
    python scripts/sync_bowls.py --push
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_slate import _get, parse_event  # noqa: E402

SCOREBOARD = ("https://site.api.espn.com/apis/site/v2/sports/football/college-football"
              "/scoreboard?seasontype=3&groups=80&limit=200&dates={d}")

# The 2026-27 bowl season: first bowl Dec 15, title game Jan 25 (ET).
SEASON = 2026
START = dt.date(2026, 12, 12)
END = dt.date(2027, 1, 27)

ROUNDS = (
    ("National Championship", "F"),
    ("Semifinal", "SF"),
    ("Quarterfinal", "QF"),
    ("First Round", "R1"),
)


def bowl_name(headline: str) -> str:
    """ESPN's note is the sponsored title. Keep it; it is what the bowl is called on TV."""
    return re.sub(r"\s+", " ", (headline or "").strip()) or "Bowl"


def playoff_round(headline: str):
    if "College Football Playoff" not in (headline or ""):
        return None
    for key, code in ROUNDS:
        if key in headline:
            return code
    return "R1"


def fetch_all() -> list[dict]:
    seen: dict[str, dict] = {}
    d = START
    while d <= END:
        data = _get(SCOREBOARD.format(d=d.strftime("%Y%m%d")))
        for e in data.get("events") or []:
            seen[e["id"]] = e
        d += dt.timedelta(days=1)

    games = []
    for e in sorted(seen.values(), key=lambda e: (e["date"], e["id"])):
        comp = (e.get("competitions") or [{}])[0]
        notes = comp.get("notes") or []
        headline = notes[0].get("headline", "") if notes else ""
        p = parse_event(e)
        if not p:
            continue
        rnd = playoff_round(headline)
        venue = (comp.get("venue") or {}).get("fullName")
        odds = p["odds"]
        games.append({
            "id": int(p["espn_id"]),
            "season": SEASON,
            "bowl": bowl_name(headline),
            "playoff": rnd is not None,
            "round": rnd,
            "home_id": str((_side_team(comp, "home") or {}).get("id") or ""),
            "away_id": str((_side_team(comp, "away") or {}).get("id") or ""),
            "home_abbr": p["home"]["abbr"],
            "away_abbr": p["away"]["abbr"],
            "home_school": p["home"]["school"],
            "away_school": p["away"]["school"],
            "kickoff": p["kickoff_utc"],
            "neutral_site": p["neutral_site"],
            "tv": p["tv"],
            "venue": venue,
            "spread_line": odds["line"],
            "over_under": odds["over_under"],
            "favorite_abbr": odds["favorite"],
            "underdog_abbr": odds["underdog"],
            "state": p["state"] or "pre",
            "home_score": p["home"]["score"] if p["state"] != "pre" else None,
            "away_score": p["away"]["score"] if p["state"] != "pre" else None,
            "winner_abbr": p["winner"],
            "status_detail": p["status_detail"],
        })
    return games


def _side_team(comp: dict, which: str):
    for c in comp.get("competitors") or []:
        if c.get("homeAway") == which:
            return c.get("team")
    return None


def is_placeholder(g: dict) -> bool:
    """A Playoff slot ESPN has not filled yet: 'TBD', no team id."""
    return g["home_abbr"] == "TBD" or g["away_abbr"] == "TBD" or not g["home_id"] or not g["away_id"]


# ------------------------------------------------------------------ SQL out

COLS = ["id", "season", "bowl", "playoff", "round", "home_id", "away_id", "home_abbr",
        "away_abbr", "home_school", "away_school", "kickoff", "neutral_site", "tv", "venue",
        "spread_line", "over_under", "favorite_abbr", "underdog_abbr", "state", "home_score",
        "away_score", "winner_abbr", "status_detail"]

# The ids and the kickoff are what the lock and the picks key on; everything else is
# refreshed freely.
UPDATABLE = [c for c in COLS if c != "id"]


def lit(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def to_sql(games: list[dict]) -> str:
    rows = ",\n".join("  (" + ", ".join(lit(g[c]) for c in COLS) + ")" for g in games)
    sets = ",\n  ".join(f"{c} = excluded.{c}" for c in UPDATABLE)
    n_bowls = sum(not g["playoff"] for g in games)
    n_cfp = len(games) - n_bowls
    return (
        "-- Generated by scripts/sync_bowls.py. Do not edit by hand.\n"
        f"-- {n_bowls} bowls for the confidence card, {n_cfp} Playoff games for the bracket.\n"
        "-- Safe to re-run: it upserts on the ESPN event id and never touches entries or picks.\n\n"
        f"insert into bowl_games ({', '.join(COLS)}) values\n{rows}\n"
        f"on conflict (id) do update set\n  {sets},\n  updated_at = now();\n"
    )


# ------------------------------------------------------------------ push


def load_env() -> None:
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for path in (os.path.join(here, ".env"), os.path.join(here, "..", "cfb-pickem", ".env")):
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip())


def push(games: list[dict]) -> int:
    load_env()
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_KEY", "")
    if not url or not key:
        print("Missing SUPABASE_URL / SUPABASE_SERVICE_KEY", file=sys.stderr)
        return 2
    body = json.dumps([{c: g[c] for c in COLS} for g in games]).encode()
    req = urllib.request.Request(
        f"{url}/rest/v1/bowl_games?on_conflict=id", data=body, method="POST",
        headers={"apikey": key, "Authorization": f"Bearer {key}",
                 "Content-Type": "application/json",
                 "Prefer": "resolution=merge-duplicates,return=minimal"})
    with urllib.request.urlopen(req, timeout=60) as r:
        print(f"upserted {len(games)} games, HTTP {r.status}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sql")
    ap.add_argument("--json")
    ap.add_argument("--push", action="store_true")
    a = ap.parse_args()

    games = [g for g in fetch_all() if not is_placeholder(g)]
    bowls = [g for g in games if not g["playoff"]]
    print(f"{len(bowls)} bowls, {len(games) - len(bowls)} Playoff games with both teams set")

    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(games, f, indent=1)
    if a.sql:
        with open(a.sql, "w", encoding="utf-8", newline="\n") as f:
            f.write(to_sql(games))
        print("wrote", a.sql)
    if a.push:
        return push(games)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
