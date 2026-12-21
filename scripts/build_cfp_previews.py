"""Build static/data/cfp_previews.json, the Preview section of every Playoff matchup sheet.

Grant, 2026-12-19: write the Playoff matchups, set and possible, and keep them current:
"include info from their last playoff game versus like the whole season ... do it every
day." So the file has two halves, the same split as build_previews.py:

* ESPN's own numbers, fetched here every run: each team's LAST GAME (the round or title
  game, the result and score, and that game's passing, rushing and receiving leaders) and
  its regular-season points per game. Re-running after a Playoff game moves every team's
  last game forward on its own.
* The researched words, keyed by the PAIR of teams, not by an ESPN event: a possible
  semifinal has no event yet, and the write-up has to be ready the moment it is set.
  inputs/previews/cfp_*.json, two sources a fact, per inputs/previews/CFP_BRIEF.md.

    python scripts/build_cfp_previews.py            # fetch from ESPN and write
    python scripts/build_cfp_previews.py --check    # offline: research sourced and clean,
                                                    #   and the built file matches it
"""

from __future__ import annotations

import argparse
import datetime as dt
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_previews as bp  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESEARCH = os.path.join(ROOT, 'inputs', 'previews')
OUT = os.path.join(ROOT, 'static', 'data', 'cfp_previews.json')
SITE = bp.SITE
SEASON = bp.SEASON

# The twelve, as ESPN seeded them (src/lib/bracket.js TEAMS).
TEAMS = {
    'UGA': (61, 'Georgia'), 'UTAH': (254, 'Utah'), 'ND': (87, 'Notre Dame'),
    'WAKE': (154, 'Wake Forest'), 'TEX': (251, 'Texas'), 'TENN': (2633, 'Tennessee'),
    'MIA': (2390, 'Miami'), 'BYU': (252, 'BYU'), 'IU': (84, 'Indiana'),
    'TTU': (2641, 'Texas Tech'), 'IOWA': (2294, 'Iowa'), 'BOIS': (68, 'Boise State'),
}


def pair_key(x, y) -> str:
    """The two ESPN ids, low first, so either order finds the same write-up."""
    a, b = sorted((int(x), int(y)))
    return f'{a}-{b}'


def load_research() -> list[dict]:
    out = []
    for path in sorted(glob.glob(os.path.join(RESEARCH, 'cfp_*.json'))):
        out += json.load(open(path, encoding='utf-8'))
    return out


def problems(r: dict) -> list[str]:
    """Everything wrong with one researched pair. Empty means it may ship."""
    a, b = r.get('teams') or [None, None]
    gid = f'{a}-{b}'
    bad = []
    if a not in TEAMS or b not in TEAMS or a == b:
        return [f'{gid}: teams must be two of {sorted(TEAMS)}']
    blurb = r.get('blurb') or ''
    for pat in bp.BANNED:
        if re.search(pat, blurb, re.I):
            bad.append(f'{gid}: blurb uses banned wording {pat!r}')
    if len(blurb.split()) > 60:
        bad.append(f'{gid}: blurb is {len(blurb.split())} words')
    if blurb and not r.get('blurb_claims'):
        bad.append(f'{gid}: blurb has no sourced claims')
    for c in r.get('blurb_claims') or []:
        if len(set(c.get('sources') or [])) < 2:
            bad.append(f'{gid}: claim needs two sources: {c.get("claim")}')
    s = r.get('series')
    if s:
        if s['meetings'] != s['a_wins'] + s['b_wins'] + s['ties']:
            bad.append(f'{gid}: series does not add up')
        if s['meetings'] and not s.get('last'):
            bad.append(f'{gid}: series has meetings but no last meeting')
        if not s['meetings'] and s.get('last'):
            bad.append(f'{gid}: never met, but a last meeting is given')
        if len(set(s.get('sources') or [])) < 2:
            bad.append(f'{gid}: series needs two sources')
        last = s.get('last')
        if last and last.get('winner') not in (TEAMS[a][1], TEAMS[b][1]):
            bad.append(f'{gid}: last meeting winner {last.get("winner")!r} is neither school')
    for f in r.get('facts') or []:
        if len(set(f.get('sources') or [])) < 2:
            bad.append(f'{gid}: fact needs two sources: {f.get("text")}')
        for pat in bp.BANNED:
            if re.search(pat, f.get('text') or '', re.I):
                bad.append(f'{gid}: fact uses banned wording {pat!r}')
    for text in [blurb] + [f.get('text', '') for f in r.get('facts') or []]:
        if any(ord(ch) > 127 and ch not in 'éáíóúñü' for ch in text):
            bad.append(f'{gid}: non-plain character in {text[:40]!r}')
    return bad


def shipped(r: dict) -> dict:
    """What the app needs from a researched pair, with the series keyed by ESPN team id."""
    a, b = r['teams']
    ia, ib = str(TEAMS[a][0]), str(TEAMS[b][0])
    s = r.get('series')
    return {
        'blurb': r.get('blurb') or None,
        'series': s and {
            'meetings': s['meetings'],
            'wins': {ia: s['a_wins'], ib: s['b_wins']},
            'ties': s['ties'],
            'last': s.get('last') and {k: s['last'].get(k) for k in ('season', 'winner', 'score', 'bowl')},
        },
        'facts': [f['text'] for f in r.get('facts') or []],
    }


def round_label(headline: str) -> str:
    """ESPN's game note as the few words a phone has room for."""
    h = headline or ''
    if 'National Championship' in h:
        return 'National Championship'
    if 'Semifinal' in h:
        return 'Playoff semifinal'
    if 'Quarterfinal' in h:
        return 'Playoff quarterfinal'
    if 'First Round' in h:
        return 'Playoff first round'
    if 'Championship' in h:
        # "Edward Jones Big 12 Championship" -> "Big 12 Championship": no sponsors.
        for conf in ('Big Ten', 'Big 12', 'SEC', 'ACC', 'Mountain West', 'American',
                     'Sun Belt', 'MAC', 'Conference USA', 'Pac-12'):
            if conf in h:
                return f'{conf} Championship'
        return 'Conference Championship'
    return 'Regular season finale'


def last_game(team_id: int) -> dict | None:
    """The team's most recent finished game this season, Playoff first, from ESPN."""
    done = []
    for kind in (2, 3):
        url = f'{SITE}/teams/{team_id}/schedule?season={SEASON}&seasontype={kind}'
        for e in bp._get(url).get('events', []):
            f = bp._final(e, team_id)
            if f:
                done.append((e['date'], e['id'], f))
    if not done:
        return None
    date, eid, (us, them, opp, head) = max(done)
    summary = bp._get(f'{SITE}/summary?event={eid}')
    return {
        'event': str(eid),
        'date': date,
        'label': round_label(head),
        'result': 'W' if us > them else 'L',
        'opponent': opp.get('location') or opp.get('displayName'),
        'score': f'{max(us, them)}-{min(us, them)}',
        'leaders': bp.leaders(summary, team_id),
    }


def tape(team_id: int) -> dict:
    """Points scored and allowed per game this season, Playoff games included, checked
    against ESPN's own season stat, which counts them too once they are played."""
    scored = allowed = n = 0
    for kind in (2, 3):
        for e in bp._get(f'{SITE}/teams/{team_id}/schedule?season={SEASON}&seasontype={kind}').get('events', []):
            f = bp._final(e, team_id)
            if f:
                scored, allowed, n = scored + f[0], allowed + f[1], n + 1
    stats = bp._get(f'{SITE}/teams/{team_id}/statistics?season={SEASON}&seasontype=2')
    espn = next((float(x['value']) for c in stats['results']['stats']['categories']
                 for x in c['stats'] if x['name'] == 'totalPointsPerGame'), None)
    if espn is None or abs(scored / n - espn) > 0.01:
        raise SystemExit(f'team {team_id}: schedule says {scored / n:.2f} ppg, ESPN stat says {espn}')
    return {'games': n, 'ppg': round(scored / n, 1), 'papg': round(allowed / n, 1)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()

    research = load_research()
    bad = [p for r in research for p in problems(r)]
    keys = [pair_key(TEAMS[r['teams'][0]][0], TEAMS[r['teams'][1]][0]) for r in research
            if not problems(r)]
    dupes = {k for k in keys if keys.count(k) > 1}
    bad += [f'pair {k} is researched twice' for k in sorted(dupes)]

    if args.check:
        if not os.path.exists(OUT):
            print('no cfp_previews.json yet')
            return 1
        built = json.load(open(OUT, encoding='utf-8'))
        for r in research:
            if problems(r):
                continue
            a, b = r['teams']
            k = pair_key(TEAMS[a][0], TEAMS[b][0])
            if built['pairs'].get(k) != shipped(r):
                bad.append(f'{a}-{b}: cfp_previews.json is stale; re-run build_cfp_previews.py')
            for t in (a, b):
                if str(TEAMS[t][0]) not in built['teams']:
                    bad.append(f'{a}-{b}: no ESPN half for {t}; re-run build_cfp_previews.py')
        for p in bad:
            print('FAIL', p)
        print(f'{len(built["pairs"])} Playoff previews, {len(research)} researched, {len(bad)} problems')
        return 1 if bad else 0

    if bad:
        for p in bad:
            print('FAIL', p)
        return 1

    teams = {}
    for abbr, (tid, _) in TEAMS.items():
        teams[str(tid)] = {'last': last_game(tid), 'tape': tape(tid)}
        lg = teams[str(tid)]['last']
        print(abbr, lg and f"{lg['label']}: {lg['result']} {lg['score']} vs {lg['opponent']}")
    pairs = {}
    for r in research:
        a, b = r['teams']
        pairs[pair_key(TEAMS[a][0], TEAMS[b][0])] = shipped(r)
    out = {'built': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'pairs': pairs, 'teams': teams}
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'wrote {len(pairs)} Playoff previews')
    return 0


if __name__ == '__main__':
    sys.exit(main())
