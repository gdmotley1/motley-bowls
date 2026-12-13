"""Build static/data/previews.json, the Preview section of every matchup sheet.

Two halves, kept apart on purpose:

* ESPN's own numbers, fetched here: each team's season leaders (passing, rushing,
  receiving) and points scored and allowed per game. Points are worked out from the
  team's schedule, game by game, and then checked against ESPN's separate season stat for
  points per game. If the two disagree by more than 0.01, the build stops.
* The researched history, written by hand with sources: inputs/previews/batch_*.json
  (blurb, all-time series, each school's bowl record, fun facts). See BRIEF.md there.
  This script copies those through after checking their shape; it never writes them.

    python scripts/build_previews.py            # fetch from ESPN and write
    python scripts/build_previews.py --check    # offline: the research files and the
                                                #   built file agree, every fact sourced

Bowl season starts after the regular season ends, so the ESPN half is fixed once built.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAMES = os.path.join(ROOT, 'static', 'data', 'bowls.json')
RESEARCH = os.path.join(ROOT, 'inputs', 'previews')
OUT = os.path.join(ROOT, 'static', 'data', 'previews.json')
SITE = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football'
SEASON = 2026

# Words the blurb may never use: the sheet already shows the date, time, TV and line, and
# the rest goes stale inside a week (Grant, 2026-12-12).
BANNED = [
    r'\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b', r'\b[ap]\.m\.', r'\bET\b',
    r'\bspread\b', r'\bfavou?red\b', r'\bunderdog\b', r'\bbetting\b', r'\bopt(s|ed)? out\b',
    r'\binjur', r'\btransfer', r'\bcoach', r'\bpredict', '—', '–',
]


_cache: dict = {}


def get(url: str):
    if url not in _cache:
        _cache[url] = _get(url)
    return _cache[url]


def _get(url: str):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=20) as r:
                return json.load(r)
        except Exception:
            if attempt == 4:
                raise
            time.sleep(3 * (attempt + 1))


def leaders(summary: dict, team_id: str) -> list[dict]:
    """Season leaders as ESPN lists them on the game's own page, trimmed to name and line."""
    keep = {'passingYards': 'Passing', 'rushingYards': 'Rushing', 'receivingYards': 'Receiving'}
    out = []
    for block in summary.get('leaders', []):
        if str(block.get('team', {}).get('id')) != str(team_id):
            continue
        for cat in block.get('leaders', []):
            label = keep.get(cat.get('name'))
            top = (cat.get('leaders') or [None])[0]
            if not label or not top:
                continue
            line = top.get('displayValue', '')
            # "199/321, 2,312 YDS, 18 TD, 8 INT" -> "2,312 yds, 18 TD, 8 INT"
            # Attempts, carries and catches go: the yards and touchdowns are the story.
            parts = [p.strip() for p in line.split(',')
                     if '/' not in p and not re.search(r'\b(CAR|REC)\b', p)]
            line = re.sub(r'\bYDS\b', 'yds', ', '.join(_rejoin(parts)))
            out.append({'kind': label, 'name': top['athlete']['displayName'], 'line': line})
    return out


def _rejoin(parts):
    """Thousands separators split "2,312" into "2" and "312"; stitch them back."""
    out = []
    for p in parts:
        if out and re.fullmatch(r'\d{3}( \w+)?', p) and re.fullmatch(r'\d{1,3}', out[-1]):
            out[-1] = out[-1] + ',' + p
        else:
            out.append(p)
    return out


def tape(team_id: str) -> dict:
    """Points scored and allowed per game, from the schedule, checked against ESPN's stat."""
    sched = get(f'{SITE}/teams/{team_id}/schedule?season={SEASON}&seasontype=2')
    scored = allowed = n = 0
    for e in sched.get('events', []):
        c = e['competitions'][0]
        if not c.get('status', {}).get('type', {}).get('completed'):
            continue
        us = next(x for x in c['competitors'] if str(x['team']['id']) == str(team_id))
        them = next(x for x in c['competitors'] if str(x['team']['id']) != str(team_id))
        scored += int(float(us['score']['value']))
        allowed += int(float(them['score']['value']))
        n += 1
    stats = get(f'{SITE}/teams/{team_id}/statistics?season={SEASON}&seasontype=2')
    espn_ppg = None
    for cat in stats['results']['stats']['categories']:
        for s in cat['stats']:
            if s['name'] == 'totalPointsPerGame':
                espn_ppg = float(s['value'])
    if espn_ppg is None or abs(scored / n - espn_ppg) > 0.01:
        raise SystemExit(f'team {team_id}: schedule says {scored / n:.2f} ppg, ESPN stat says {espn_ppg}')
    ppg = round(scored / n, 1)
    return {'games': n, 'ppg': ppg, 'papg': round(allowed / n, 1)}


def load_research() -> dict:
    out = {}
    for path in sorted(glob.glob(os.path.join(RESEARCH, 'batch_*.json'))):
        for g in json.load(open(path, encoding='utf-8')):
            out[str(g['id'])] = g
    return out


def problems(r: dict) -> list[str]:
    """Everything wrong with one researched game. Empty means it may ship."""
    bad = []
    gid = r.get('id')
    for pat in BANNED:
        if re.search(pat, r.get('blurb') or '', re.I):
            bad.append(f'{gid}: blurb uses banned wording {pat!r}')
    words = len((r.get('blurb') or '').split())
    if words > 60:
        bad.append(f'{gid}: blurb is {words} words')
    if r.get('blurb') and not r.get('blurb_claims'):
        bad.append(f'{gid}: blurb has no sourced claims')
    for c in r.get('blurb_claims') or []:
        if len(set(c.get('sources') or [])) < 2:
            bad.append(f'{gid}: claim needs two sources: {c.get("claim")}')
    s = r.get('series')
    if s:
        if s['meetings'] != s['away_wins'] + s['home_wins'] + s['ties']:
            bad.append(f'{gid}: series does not add up')
        if s['meetings'] and not s.get('last'):
            bad.append(f'{gid}: series has meetings but no last meeting')
        if len(set(s.get('sources') or [])) < 2:
            bad.append(f'{gid}: series needs two sources')
    for side in ('away', 'home'):
        b = (r.get('bowls') or {}).get(side)
        if b and len(set(b.get('sources') or [])) < 2:
            bad.append(f'{gid}: {side} bowl record needs two sources')
    for f in r.get('facts') or []:
        if len(set(f.get('sources') or [])) < 2:
            bad.append(f'{gid}: fact needs two sources: {f.get("text")}')
        for pat in BANNED:
            if re.search(pat, f.get('text') or '', re.I):
                bad.append(f'{gid}: fact uses banned wording {pat!r}')
    for text in [r.get('blurb') or ''] + [f.get('text', '') for f in r.get('facts') or []]:
        if any(ord(ch) > 127 and ch not in 'éáíóúñü' for ch in text):
            bad.append(f'{gid}: non-plain character in {text[:40]!r}')
    return bad


# Fun facts ship only when they are genuinely interesting (Grant, 2026-12-13: "you don't
# have to have fun facts unless they're genuinely interesting"). A fact is kept by the start
# of its text; everything else researched stays in inputs/previews/ but never ships. Cut:
# plain bowl-record lines ("is 1-1 in the X Bowl") and anything the series line already says.
FACTS_KEPT = (
    "Texas State's three bowl wins all came in Texas",
    'Jacksonville State joins Marshall as the only programs',
    'North Carolina won the 2015 and 2016 meetings by the same 48 points',
    'Marshall won this game twice as the GMAC Bowl',
    'Northwestern has won six straight bowl games',
    'Stanford made a school-record 10 consecutive bowl appearances',
    'Oklahoma State beat Virginia Tech 30-21 in the 2017 Camping World Bowl',
    'LSU lost its two earlier Liberty Bowls',
)


def kept_facts(r: dict) -> list[str]:
    return [f['text'] for f in r.get('facts') or [] if f['text'].startswith(FACTS_KEPT)]


def shipped(r: dict) -> dict:
    """What the app needs from a researched game: no sources, no notes."""
    def last(x):
        return x and {k: x.get(k) for k in ('season', 'winner', 'score', 'bowl')}

    def bowl(b):
        # The last bowl game only. All-time bowl records were researched and then cut
        # (2026-12-12): schools, the NCAA and Wikipedia count vacated wins, title games and
        # campus Playoff games differently, so most schools have no single true number.
        lb = (b or {}).get('last')
        if not lb:
            # A school with no bowl to show says why, in words two sources back.
            return {'label': b['label']} if b and b.get('label') else None
        return {k: lb.get(k) for k in ('season', 'bowl', 'opponent', 'result', 'score')}

    s = r.get('series')
    return {
        'blurb': r.get('blurb') or None,
        'series': s and {
            'meetings': s['meetings'], 'away_wins': s['away_wins'],
            'home_wins': s['home_wins'], 'ties': s['ties'], 'last': last(s.get('last')),
        },
        'bowls': {side: bowl((r.get('bowls') or {}).get(side)) for side in ('away', 'home')},
        'facts': kept_facts(r),
    }


def _events(team_id, season, kind):
    return get(f'{SITE}/teams/{team_id}/schedule?season={season}&seasontype={kind}').get('events', [])


def _final(e, team_id):
    """(our points, their points, their name, bowl headline) for a completed game."""
    c = e['competitions'][0]
    if not c.get('status', {}).get('type', {}).get('completed'):
        return None
    us = next(x for x in c['competitors'] if str(x['team']['id']) == str(team_id))
    them = next(x for x in c['competitors'] if str(x['team']['id']) != str(team_id))
    head = ' '.join(n.get('headline', '') for n in c.get('notes', []))
    return (int(float(us['score']['value'])), int(float(them['score']['value'])),
            them['team'], head)


def verify_online(r: dict, g: dict) -> list[str]:
    """Check the researched games since 2001 against ESPN's own results."""
    bad = []
    gid = r['id']
    for side in ('away', 'home'):
        tid = g[f'{side}_id']
        lb = ((r.get('bowls') or {}).get(side) or {}).get('last')
        if not lb or lb['season'] < 2001:
            continue
        hi, lo = sorted(map(int, lb['score'].split('-')), reverse=True)
        want = (hi, lo) if lb['result'] == 'W' else (lo, hi)
        found = [f for e in _events(tid, lb['season'], 3) if (f := _final(e, tid))
                 and 'bowl' in f[3].lower() and (f[0], f[1]) == want]
        if not found:
            bad.append(f'{gid}: {side} last bowl {lb} not in ESPN')
        for yr in range(lb['season'] + 1, SEASON):
            later = [f for e in _events(tid, yr, 3) if (f := _final(e, tid)) and 'bowl' in f[3].lower()]
            if later:
                bad.append(f'{gid}: {side} played a later bowl in {yr}: {later[0][3]}')
    s = r.get('series')
    last = s and s.get('last')
    if last and last['season'] >= 2001:
        hi, lo = sorted(map(int, last['score'].split('-')), reverse=True)
        other = g['home_id']
        hits = []
        for kind in (2, 3):
            for e in _events(g['away_id'], last['season'], kind):
                f = _final(e, g['away_id'])
                if f and str(f[2]['id']) == str(other):
                    hits.append(f)
        if not any(sorted((f[0], f[1]), reverse=True) == [hi, lo] for f in hits):
            bad.append(f'{gid}: last meeting {last} not in ESPN ({hits})')
        for yr in range(last['season'] + 1, SEASON + 1):
            for kind in (2, 3):
                for e in _events(g['away_id'], yr, kind):
                    f = _final(e, g['away_id'])
                    if f and str(f[2]['id']) == str(other):
                        bad.append(f'{gid}: they met again in {yr}')
    if s and s['meetings'] == 0:
        for yr in range(2001, SEASON + 1):
            for kind in (2, 3):
                for e in _events(g['away_id'], yr, kind):
                    f = _final(e, g['away_id'])
                    if f and str(f[2]['id']) == str(g['home_id']):
                        bad.append(f'{gid}: "never met" but ESPN has a {yr} game')
    return bad


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--verify', action='store_true',
                    help='check every researched game since 2001 against ESPN, then stop')
    args = ap.parse_args()

    games = json.load(open(GAMES, encoding='utf-8'))
    research = load_research()
    bad = [p for r in research.values() for p in problems(r)]

    if args.verify:
        by_id = {str(g['id']): g for g in games}
        for gid, r in research.items():
            found = verify_online(r, by_id[gid])
            bad += found
            print(gid, 'ok' if not found else 'FAIL', flush=True)
        for p in bad:
            print('FAIL', p)
        return 1 if bad else 0

    if args.check:
        if not os.path.exists(OUT):
            print('no previews.json yet')
            return 1
        built = json.load(open(OUT, encoding='utf-8'))
        for gid, r in research.items():
            if built.get(gid, {}).get('story') != shipped(r):
                bad.append(f'{gid}: previews.json is stale; re-run build_previews.py')
        for p in bad:
            print('FAIL', p)
        print(f'{len(built)} previews, {len(research)} researched, {len(bad)} problems')
        return 1 if bad else 0

    if bad:
        for p in bad:
            print('FAIL', p)
        return 1

    out = {}
    tapes = {}
    for g in games:
        if not (g.get('home_id') and g.get('away_id')):
            continue
        gid = str(g['id'])
        summary = get(f'{SITE}/summary?event={gid}')
        entry = {'leaders': {}, 'tape': {}}
        for side in ('away', 'home'):
            tid = g[f'{side}_id']
            entry['leaders'][side] = leaders(summary, tid)
            if tid not in tapes:
                tapes[tid] = tape(tid)
            entry['tape'][side] = tapes[tid]
        if gid in research:
            entry['story'] = shipped(research[gid])
        out[gid] = entry
        print(gid, g['away_abbr'], 'at', g['home_abbr'], 'story' if gid in research else '-')
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'wrote {len(out)} previews, {sum("story" in v for v in out.values())} with a story')
    return 0


if __name__ == '__main__':
    sys.exit(main())
