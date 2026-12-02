# nonogram-solver-01-run-20261202-entry

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/myfufufafa/nonogram-solver-01-run-20261202-entry/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/myfufufafa/nonogram-solver-01-run-20261202-entry/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A TypeScript nonogram solver for Node 22. It combines exact line-DP propagation with a probing ladder and belief-propagation decimation, so hard puzzles get solved by narrowing choices step by step instead of brute force. On the practice set it solved 9 of 10 puzzles for 900,000 points in 47.4 seconds; the one miss is puzzle i008, a 60x67 grid that remains unsolved. Runs are deterministic — two runs produce byte-identical output.

## Run it

The grader runs `main.ts` with Node 22. The program reads `/input/<id>/puzzle.txt` and writes `/output/<id>/solution.txt`. No dependencies are required — it runs on the Node 22 standard library alone.

Built for the [nonogram solver bounty on make.fun](https://make.fun/bounty/nonogram-solver-01-run-20261202).
