# Handoff index

A handoff is the entry point for **one workstream in flight**. Read the one that matches
the task. Durable truth lives in `memory/`; history lives in `docs/project-log.md`.

| Workstream | File | State |
|---|---|---|
| Launch the bowl card, design the Playoff bracket | HANDOFF-launch-and-bracket.md | bowl card built, awaiting SQL paste; bracket not started |

Keep a handoff to what a fresh session needs to resume: the TL;DR, current state, where each
number comes from, the rebuild command, and an explicit "do NOT" list. Promote anything
permanent into `memory/decisions.md` and leave a pointer.
- **Standings max points (parked 2026-12-19).** Built and tested, not shipped: Grant wants
  it "towards the end, but not now". `standings-max-points.patch` adds `max` (bowls still
  reachable plus bracket picks still alive) to `overallStandings`, shows "Max N" under each
  podium record and beside the record on every row. Apply with `git apply`, then add the
  test in `standings-max-points.test.py.txt` to `tests/test_playoff_final.py`.
