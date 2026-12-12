# Matchup preview research brief

Research for a family bowl pick'em app. Each matchup gets a short preview on the game's
info sheet. The owner's bar is "100 percent accurate": a wrong fact is far worse than a
missing one. When in doubt, leave it out (use null / an empty list).

Today is 2026-12-12. The 2026 regular season is over. No 2026-27 bowl or Playoff game has
been played yet (the first is 2026-12-15). Every record below is as of today, entering
these games.

## What to research for each game

1. **All-time series** between the two schools: wins for each, ties, and the last meeting
   (season year, winner, score, and whether it was a bowl). If they have never met, say so
   (`meetings: 0`) and confirm it with two sources.
2. **Bowl history** for each school: all-time bowl record (W-L-T) entering this bowl
   season, and the most recent bowl game played (season year, bowl name, opponent, result,
   score). Count bowl games only. Do NOT count College Football Playoff first-round or
   quarterfinal games hosted on campus, and do NOT count FCS/I-AA playoff games. CFP games
   played inside a bowl (Rose, Sugar, Orange, Cotton, Fiesta, Peach) DO count as bowls.
   Use the school's official count (its athletics site / media guide) where it is stated;
   note in `notes` if Wikipedia or another source differs (vacated wins are the usual
   reason). Schools new to FBS (Kennesaw State, Delaware, Jacksonville State, North Dakota
   State, etc.) may have very few or zero FBS bowls; state exactly what the school counts.
3. **One or two fun facts** (optional). Must be specific and checkable: a bowl first, a
   streak, a notable past meeting, a venue fact. No trivia that is "reportedly" true.
4. **A blurb**: 2 or 3 sentences, at most 55 words, ESPN tone, plain and confident.
   Say why the game is interesting (first meeting, old rivals, a long bowl streak, a
   conference champion, a return to a bowl after years away).

## Hard rules for the blurb and facts

- Do NOT mention either team's season record, the date, kickoff time, TV network, the
  point spread or betting, predictions, injuries, opt-outs, transfers, or coaches (the
  coaching carousel is active this month and those go stale within days).
- Do NOT name current players.
- No em dashes or en dashes anywhere. Use periods and commas. Plain ASCII hyphen only in
  scores ("20-17").
- No superlatives you cannot source ("best ever", "historic").
- Every factual claim in the blurb must appear in `blurb_claims` with its sources.

## Sourcing rules

- Every fact needs **two independent sources** (two different sites, not two pages of the
  same site, not a site quoting the other). Good: the schools' official athletics sites
  (game notes, media guides, record books), Wikipedia (series/rivalry pages, "List of X
  bowl games"), sports-reference.com/cfb, ESPN, NCAA.com, AP stories, major papers.
- Winsipedia blocks automated fetches; you may cite it only if a search result snippet
  shows the number, and it still needs a second source.
- For any meeting since 2001 you can confirm the score with ESPN's free API using curl
  (default user agent; do NOT set a browser User-Agent):
  `curl -s "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/<ESPN id>/schedule?season=<YEAR>"`
  (YEAR is the season year; bowls are under `&seasontype=3`). Use it to check the last
  meeting and recent bowls; cite the URL.
- If sources disagree and you cannot settle it, set that field to null and explain in
  `notes`. Never average or guess.
- A search engine's AI summary is NOT a source. Open the page or use its own snippet text.

## Output

Write a single JSON file at the path given in your task (UTF-8, valid JSON, an array, one
object per game, in the order given). Schema:

```json
{
  "id": "401874424",
  "away": "East Carolina",
  "home": "South Carolina",
  "blurb": "Two to three sentences.",
  "blurb_claims": [
    {"claim": "South Carolina has won the last five meetings", "sources": ["url1", "url2"]}
  ],
  "series": {
    "meetings": 20,
    "away_wins": 5,
    "home_wins": 15,
    "ties": 0,
    "last": {"season": 2021, "winner": "South Carolina", "score": "20-17", "bowl": null},
    "sources": ["url1", "url2"]
  },
  "bowls": {
    "away": {"w": 5, "l": 9, "t": 0,
             "last": {"season": 2023, "bowl": "Birmingham Bowl", "opponent": "Virginia Tech",
                      "result": "L", "score": "41-24"},
             "sources": ["url1", "url2"]},
    "home": { ... same ... }
  },
  "facts": [
    {"text": "One checkable sentence.", "sources": ["url1", "url2"]}
  ],
  "notes": "Anything dropped or disputed, and why."
}
```

- `score` is always winner's points first ("20-17"), whatever the result.
- `series` is `null` if you cannot get two agreeing sources; `{"meetings": 0, ...}` with
  zeros and `last: null` if they have truly never met.
- A school's bowl entry is `null` if you cannot confirm it with two sources. If a school
  has never played in a bowl, use w/l/t of 0 and `last: null`.
- The example numbers above are illustrative only. Do not copy them.

When done, reply with a short list of anything you set to null or found disputed.
