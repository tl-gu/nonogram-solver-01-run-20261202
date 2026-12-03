[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/tl-gu/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/tl-gu/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# Nonogram solver

A deterministic nonogram (paint-by-numbers) solver in a single `main.ts`,
Node 22 standard library only, for the make.fun bounty
[nonogram-solver-01-run-20261202](https://make.fun/bounty/nonogram-solver-01-run-20261202).

- Exact DP line solving (forward/backward feasibility tables, per-cell
  can-fill / can-empty) with constraint propagation over dirty lines only
- Full single-cell probing: a value that contradicts is ruled out, a trial
  that solves the puzzle finishes it
- Deterministic DFS branching on the line with fewest consistent placements
  (placements enumerated leftmost-first), with trail-based undo
- All budgets counted in line solves (work), never by the clock, so two runs
  write byte-identical output; a puzzle that runs out of work still gets a
  correctly formatted partial answer

Practice set (kit): **600,000 / 1,000,000** — solves i001–i006 (6/10) in
~11s of the 60s wall budget; the four 60–70-a-side puzzles resist
propagation + probing + search (the kit's own reference search also fails
them at a 10M-work budget). Same 600,000 on two freshly drawn sets.
House baseline line-guess 1.0.0 scores 200,000 on practice.
