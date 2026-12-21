# Playoff matchup research brief

Research for a family pick'em app. Each College Football Playoff matchup, set or only
possible, gets a short preview on the game's info sheet. The owner's bar is "100 percent
accurate": a wrong fact is far worse than a missing one. When in doubt, leave it out.

The 2026 season's Playoff (played Dec 2026 to Jan 2027). Seeds: 1 Georgia, 2 Utah,
3 Notre Dame, 4 Wake Forest, 5 Texas, 6 Tennessee, 7 Miami, 8 BYU, 9 Indiana,
10 Texas Tech, 11 Iowa, 12 Boise State.

First round, all played (check each score against ESPN before using it):
- BYU 31, Indiana 21 (at BYU)
- Iowa 25, Tennessee 24 (at Tennessee)
- Texas 44, Boise State 18 (at Texas)
- Miami 35, Texas Tech 33 (at Miami)

Quarterfinals (set, not played yet): Utah vs Miami (Fiesta), Notre Dame vs Iowa (Cotton),
Georgia vs BYU (Peach), Wake Forest vs Texas (Rose).

ESPN team ids: Georgia 61, Utah 254, Notre Dame 87, Wake Forest 154, Texas 251,
Miami 2390, BYU 252, Iowa 2294, Indiana 84, Tennessee 2633, Texas Tech 2641, Boise State 68.

## What to research for each pair

1. **All-time series** between the two schools: wins for each, ties, and the last meeting
   (season year, winner, score, and the bowl name if it was a bowl, else null). If they
   have never met, say so (`meetings: 0`) and confirm it with two sources.
2. **The blurb**: 2 or 3 sentences, at most 55 words, ESPN tone, plain and confident.
   Make it CURRENT: lead with how this Playoff has gone for them. For a team that played
   in the first round, its first-round result (opponent and score) is the freshest thing
   to say. For a bye team (Georgia, Utah, Notre Dame, Wake Forest), say it had a
   first-round bye as a top-four seed, and you may use its most recent game (for example
   a conference championship game result, score included). Then one line on why the pair
   is interesting (first meeting, an old bowl rematch, Playoff history). For a possible
   semifinal, do NOT assume who wins a quarterfinal: write it as true whenever the game is
   played, using only results already final today.
3. **One or two fun facts** (optional, and only if genuinely interesting): specific and
   checkable. Playoff history works well (a school's first Playoff win, a past CFP
   meeting, a long drought ended). No trivia that is "reportedly" true. Skip plain
   bowl-record lines and anything the series line already says.

## Hard rules for the blurb and facts

- Do NOT mention either team's season record, the date, kickoff time, TV network, the
  point spread or betting, predictions, injuries, opt-outs, transfers, or coaches.
- Do NOT name current players.
- Do NOT use the words "favored", "underdog", "spread", "predict", "coach", "transfer",
  "injury", or any day of the week, "a.m."/"p.m."/"ET".
- No em dashes or en dashes anywhere. Use periods and commas. Plain ASCII hyphen only in
  scores ("20-17"). Plain ASCII apart from accented letters.
- No superlatives you cannot source.
- Every factual claim in the blurb must appear in `blurb_claims` with two sources.

## Sourcing rules

- Every fact needs **two independent sources** (two different sites). Good: schools'
  official athletics sites, Wikipedia, sports-reference.com/cfb, ESPN, NCAA.com, AP,
  major papers. A search engine's AI summary is NOT a source.
- For any game since 2001, ESPN's free API confirms the score (default user agent, do
  NOT set a browser User-Agent):
  `curl -s "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/<id>/schedule?season=<YEAR>&seasontype=<2 regular|3 postseason>"`
  and cite that URL as one source.
- This season's first-round scores: confirm with that API for season 2026, seasontype 3.
- If sources disagree and you cannot settle it, set that field to null and explain in
  `notes`. Never guess.

## Output

Write a single JSON file at the path given in your task (UTF-8, valid JSON, an array, one
object per pair, in the order given). `a` and `b` are the abbreviations given in the task,
in that order, and `a_wins` / `b_wins` follow them.

```json
{
  "teams": ["UGA", "BYU"],
  "blurb": "Two to three sentences.",
  "blurb_claims": [{"claim": "...", "sources": ["url1", "url2"]}],
  "series": {
    "meetings": 3, "a_wins": 2, "b_wins": 1, "ties": 0,
    "last": {"season": 2009, "winner": "BYU", "score": "20-17", "bowl": null},
    "sources": ["url1", "url2"]
  },
  "facts": [{"text": "One checkable sentence.", "sources": ["url1", "url2"]}],
  "notes": "Anything dropped or disputed, and why."
}
```

- `score` is always winner's points first. `winner` is the school name as written in the
  task (Georgia, BYU, Notre Dame, ...).
- `series` is null if you cannot get two agreeing sources; zeros and `last: null` if they
  truly never met. The example numbers are illustrative only.

When done, reply with a short list of anything you set to null or found disputed.
