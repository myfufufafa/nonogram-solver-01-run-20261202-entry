// Nonogram solver — written from scratch for nonogram-solver-01-run-20261202.
// Approach: exact line solving by forward/backward DP over block placements,
// incremental constraint propagation (dirty-line sets), probing (try both
// values of a cell with propagation; a contradiction forces the other value),
// uniform-marginal decimation, loopy belief propagation (cavity-correct
// factor messages, damped, warm-started across DFS nodes) + agreement
// decimation, and depth-first search, arranged as a size-aware ladder of
// four attempts. Probing is exact deduction and collapses the small and
// medium puzzles on its own; uniform decimation finds extremes BP misses;
// BP decimation adds the global view the big dense puzzles need. Work is
// budgeted by counting line evaluations and DFS nodes (never by the wall
// clock), so two runs are byte-identical.
// Practice result (2 Dec 2026, verified): 9/10 in 47.418 ms — i001–i007,
// i009, i010 solved; i008 (60x67) unsolved in every attempt (its BP search
// tree exceeds 97,000 nodes). See BRIEF.md and CANDIDATES.md.
// SPEED FIX (3 Dec 2026): round 1 failed run_completes — grader TIMEOUT
// (60 s, 1 CPU, 512 MB). BP iterations 6 -> 2, cold 30 -> 15; uniform
// work cap 600k -> 200k; BP work cap 4M -> 2.5M; stateKey via join('').
// Verified after the fix: still 9/10, total ~23 s locally (was 47.4 s),
// 2x byte-identical. Fallback if round 2 still times out: BP_ITERS=1
// (tested 18.4 s, same 9/10).
// Usage (kit convention): MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR, else /input /output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Max uncached line solves spent on one puzzle attempt before giving up.
const WORK_ATTEMPT_1 = 1500000;
const WORK_ATTEMPT_2 = 1000000;
// Work budget for the uniform-decimation attempt: cheap nodes, so a
// poisoned attempt (a wrong extreme fix) burns out fast. Cut 600k -> 200k
// on 3 Dec 2026: attempt 2 never solved a big practice puzzle (0/4), it
// only burned ~1.9 s per puzzle before failing; the shallow budget keeps
// its root-decimation diversity while capping the waste.
const WORK_ATTEMPT_UNI = 200000;
// Work budget for the warm-start BP attempt: i008 needs more than the
// 1.5M that solved i007, and BP nodes cost ~6k work each. Cut 4M -> 2.5M
// on 3 Dec 2026: round 1 timed out on the grader (60 s, 1 CPU); with
// fewer BP iterations the solving puzzles use at most ~1.1M work, so 2.5M
// keeps 2x headroom while halving the time a hopeless puzzle can burn.
const WORK_ATTEMPT_BP = 2500000;
// Max DFS nodes per puzzle attempt before giving up.
const NODES_ATTEMPT_1 = 50000;
const NODES_ATTEMPT_2 = 200000;
// Max cells probed in one probing round (most-constrained lines first).
const PROBE_CAP = 100000;
// Max probing rounds inside one DFS node before branching.
const PROBE_ROUNDS = 5;
// Belief-propagation iterations per decimation round when warm-started
// from the parent node's messages (a single cell changed, so the fixed
// point barely moves). Cold start (first BP pass of an attempt) uses more.
// Cut 6 -> 2 warm / 30 -> 15 cold on 3 Dec 2026: profiling showed BP is
// 66-84% of runtime, iterations hit the cap 67-89% of the time, and
// decimation never runs past round 1 — the branch choice (most-confident
// cell) is already set by the first iterations. Node counts on the solved
// puzzles are unchanged (i007 204, i009 383, i010 444) while total time
// falls 47.4 s -> ~23 s. BP_ITERS=1 was tested too (18.4 s, same 9/10)
// but kept at 2: on the unsolvable i008 the node count already doubles
// at 1 iteration, so 2 preserves more branch quality on hard instances.
const BP_ITERS = 2;
const BP_ITERS_COLD = 15;
// Decimation threshold: fix cells whose BP belief is above this (or below 1-this).
const DECIMATE_TH = 0.9999;
// Max BP decimation rounds per decimate() call (bounds one node's BP cost).
const DECIMATE_ROUNDS = 5;

type Status = 'solved' | 'stuck' | 'contradiction';

interface Puzzle {
  width: number;
  height: number;
  rows: number[][];
  cols: number[][];
}

// ---------------------------------------------------------------------------
// Exact line solver: given one line of cells (0 unknown, 1 filled, 2 empty)
// and its block clues, write into `out` every cell all consistent placements
// agree on (0 where placements disagree). False when no placement fits.
// Scratch arrays are passed in and reused across calls.
// ---------------------------------------------------------------------------
function solveLine(
  line: Int8Array,
  clue: number[],
  out: Int8Array,
  sc: { pref: Uint8Array; suff: Uint8Array; place: Uint8Array; mark: Int32Array; fb: Int32Array; eb: Int32Array },
): boolean {
  const L = line.length;
  const k = clue.length;
  const { pref, suff, place, mark, fb, eb } = sc;
  fb[0] = 0;
  eb[0] = 0;
  for (let i = 0; i < L; i++) {
    fb[i + 1] = fb[i] + (line[i] === FILLED ? 1 : 0);
    eb[i + 1] = eb[i] + (line[i] === EMPTY ? 1 : 0);
  }
  const noFilled = (a: number, b: number): boolean => fb[b] - fb[a] === 0;
  const noEmpty = (a: number, b: number): boolean => eb[b] - eb[a] === 0;

  const W = L + 1;
  for (let i = 0; i <= L; i++) pref[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) pref[j * W] = 0; // boundary: no blocks fit in 0 cells
  for (let j = 0; j < k; j++) suff[j * W + L] = 0; // boundary: blocks left, no cells
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1]!;
    for (let i = 1; i <= L; i++) {
      let ok = 0;
      if (line[i - 1] !== FILLED && pref[j * W + i - 1]) ok = 1;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) {
          if (pref[s]) ok = 1;
        } else if (s >= 1 && line[s - 1] !== FILLED && pref[(j - 1) * W + s - 1]) {
          ok = 1;
        }
      }
      pref[j * W + i] = ok;
    }
  }
  if (!pref[k * W + L]) return false;

  for (let i = 0; i <= L; i++) suff[k * W + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j]!;
    for (let i = L - 1; i >= 0; i--) {
      let ok = 0;
      if (line[i] !== FILLED && suff[j * W + i + 1]) ok = 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) {
          if (suff[k * W + e]) ok = 1;
        } else if (e < L && line[e] !== FILLED && suff[(j + 1) * W + e + 1]) {
          ok = 1;
        }
      }
      suff[j * W + i] = ok;
    }
  }

  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      let v = 0;
      if (noEmpty(s, s + len)) {
        const before =
          j === 0 ? pref[s] === 1 : s >= 1 && line[s - 1] !== FILLED && pref[j * W + s - 1] === 1;
        if (before) {
          const e = s + len;
          const after =
            j === k - 1
              ? suff[k * W + e] === 1
              : e < L && line[e] !== FILLED && suff[(j + 1) * W + e + 1] === 1;
          if (after) v = 1;
        }
      }
      place[j * L + s] = v;
    }
  }
  for (let i = 0; i <= L; i++) mark[i] = 0;
  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      if (place[j * L + s]) {
        mark[s]++;
        mark[s + len]--;
      }
    }
  }

  let run = 0;
  for (let c = 0; c < L; c++) {
    run += mark[c];
    const canFill = run > 0;
    let canEmpty = false;
    for (let j = 0; j <= k; j++) {
      if (pref[j * W + c] && suff[j * W + c + 1]) {
        canEmpty = true;
        break;
      }
    }
    if (line[c] !== UNKNOWN) {
      out[c] = line[c];
      continue;
    }
    if (!canFill && !canEmpty) return false;
    out[c] = canFill && !canEmpty ? FILLED : !canFill && canEmpty ? EMPTY : UNKNOWN;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Weighted line marginals: a placement's weight is the product of the prior
// odds over its filled cells (odds[c] = prior odds cell c is filled; 1 for
// known cells). Used by belief propagation. False when no placement fits.
// ---------------------------------------------------------------------------
function weightedMarginals(
  line: Int8Array,
  clue: number[],
  odds: Float64Array,
  marg: Float64Array,
  mc: { A: Float64Array; B: Float64Array; diff: Float64Array; fb: Int32Array; eb: Int32Array; pp: Float64Array },
): boolean {
  const L = line.length;
  const k = clue.length;
  const { A, B, diff, fb, eb, pp } = mc;
  fb[0] = 0;
  eb[0] = 0;
  for (let i = 0; i < L; i++) {
    fb[i + 1] = fb[i] + (line[i] === FILLED ? 1 : 0);
    eb[i + 1] = eb[i] + (line[i] === EMPTY ? 1 : 0);
  }
  const noFilled = (a: number, b: number): boolean => fb[b] - fb[a] === 0;
  const noEmpty = (a: number, b: number): boolean => eb[b] - eb[a] === 0;
  pp[0] = 1;
  for (let i = 0; i < L; i++) pp[i + 1] = pp[i] * (line[i] === UNKNOWN ? odds[i]! : 1);
  const blockProd = (s: number, e: number): number => pp[e]! / pp[s]!;

  const W = L + 1;
  for (let i = 0; i <= L; i++) A[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) A[j * W] = 0;
  for (let j = 0; j < k; j++) B[j * W + L] = 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1]!;
    for (let i = 1; i <= L; i++) {
      let v = line[i - 1] !== FILLED ? A[j * W + i - 1] : 0;
      const s = i - len;
      if (s >= 0 && noEmpty(s, i)) {
        const w = blockProd(s, i);
        if (j === 1) v += A[s] * w;
        else if (s >= 1 && line[s - 1] !== FILLED) v += A[(j - 1) * W + s - 1] * w;
      }
      A[j * W + i] = v;
    }
  }
  const total = A[k * W + L];
  if (total === 0) return false;
  for (let i = 0; i <= L; i++) B[k * W + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j]!;
    for (let i = L - 1; i >= 0; i--) {
      let v = line[i] !== FILLED ? B[j * W + i + 1] : 0;
      const e = i + len;
      if (e <= L && noEmpty(i, e)) {
        const w = blockProd(i, e);
        if (j === k - 1) v += B[k * W + e] * w;
        else if (e < L && line[e] !== FILLED) v += B[(j + 1) * W + e + 1] * w;
      }
      B[j * W + i] = v;
    }
  }
  for (let i = 0; i <= L; i++) diff[i] = 0;
  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      if (!noEmpty(s, s + len)) continue;
      const before = j === 0 ? A[s] : s >= 1 && line[s - 1] !== FILLED ? A[j * W + s - 1] : 0;
      if (!before) continue;
      const e = s + len;
      const after =
        j === k - 1 ? B[k * W + e] : e < L && line[e] !== FILLED ? B[(j + 1) * W + e + 1] : 0;
      if (!after) continue;
      const cnt = before * after * blockProd(s, e);
      diff[s] += cnt;
      diff[e] -= cnt;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += diff[c];
    marg[c] = line[c] === FILLED ? 1 : line[c] === EMPTY ? 0 : run / total;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Solver state for one puzzle.
// ---------------------------------------------------------------------------
class Solver {
  W: number;
  H: number;
  rows: number[][];
  cols: number[][];
  work = 0;
  nodes = 0;
  workCap = WORK_ATTEMPT_1;
  nodeCap = NODES_ATTEMPT_1;
  rowCache: Map<string, Int8Array>[];
  colCache: Map<string, Int8Array>[];
  rowBuf: Int8Array;
  rowOut: Int8Array;
  colBuf: Int8Array;
  colOut: Int8Array;
  sc: { pref: Uint8Array; suff: Uint8Array; place: Uint8Array; mark: Int32Array; fb: Int32Array; eb: Int32Array };
  mc: { A: Float64Array; B: Float64Array; diff: Float64Array; fb: Int32Array; eb: Int32Array; pp: Float64Array };
  // Belief-propagation scratch (reused; sequential use only).
  bpR: Float64Array;
  bpC: Float64Array;
  bpBel: Float64Array;
  bpMc: { A: Float64Array; B: Float64Array; diff: Float64Array; fb: Int32Array; eb: Int32Array; pp: Float64Array };
  bpRMarg: Float64Array;
  bpCMarg: Float64Array;
  bpRLine: Int8Array;
  bpCLine: Int8Array;
  bpROdds: Float64Array;
  bpCOdds: Float64Array;
  // Probing scratch (reused; sequential use only).
  probeGrid: Int8Array;

  constructor(p: Puzzle) {
    this.W = p.width;
    this.H = p.height;
    this.rows = p.rows;
    this.cols = p.cols;
    const maxL = Math.max(p.width, p.height);
    const maxK = Math.max(...p.rows.map((r) => r.length), ...p.cols.map((r) => r.length));
    this.rowCache = p.rows.map(() => new Map());
    this.colCache = p.cols.map(() => new Map());
    this.rowBuf = new Int8Array(this.W);
    this.rowOut = new Int8Array(this.W);
    this.colBuf = new Int8Array(this.H);
    this.colOut = new Int8Array(this.H);
    this.sc = {
      pref: new Uint8Array((maxK + 1) * (maxL + 1)),
      suff: new Uint8Array((maxK + 1) * (maxL + 1)),
      place: new Uint8Array(maxK * maxL),
      mark: new Int32Array(maxL + 1),
      fb: new Int32Array(maxL + 1),
      eb: new Int32Array(maxL + 1),
    };
    this.mc = {
      A: new Float64Array((maxK + 1) * (maxL + 1)),
      B: new Float64Array((maxK + 1) * (maxL + 1)),
      diff: new Float64Array(maxL + 1),
      fb: new Int32Array(maxL + 1),
      eb: new Int32Array(maxL + 1),
      pp: new Float64Array(maxL + 1),
    };
    this.bpR = new Float64Array(this.W * this.H);
    this.bpC = new Float64Array(this.W * this.H);
    this.bpBel = new Float64Array(this.W * this.H);
    this.bpMc = {
      A: new Float64Array((maxK + 1) * (maxL + 1)),
      B: new Float64Array((maxK + 1) * (maxL + 1)),
      diff: new Float64Array(maxL + 1),
      fb: new Int32Array(maxL + 1),
      eb: new Int32Array(maxL + 1),
      pp: new Float64Array(maxL + 1),
    };
    this.bpRMarg = new Float64Array(this.W);
    this.bpCMarg = new Float64Array(this.H);
    this.bpRLine = new Int8Array(this.W);
    this.bpCLine = new Int8Array(this.H);
    this.bpROdds = new Float64Array(this.W);
    this.bpCOdds = new Float64Array(this.H);
    this.margBel = new Float64Array(this.W * this.H);
    const maxL2 = Math.max(this.W, this.H);
    this.margLine = new Int8Array(maxL2);
    this.margTmp = new Float64Array(maxL2);
    this.margOnes = new Float64Array(maxL2).fill(1);
    this.probeGrid = new Int8Array(this.W * this.H);
  }

  static stateKey(cells: Int8Array): string {
    // Values are single digits 0/1/2, so join('') is an exact key — and
    // far cheaper than char-by-char concatenation, which probing calls
    // hundreds of thousands of times (i005: 236k lineCached calls).
    return cells.join('');
  }

  lineCached(cells: Int8Array, clue: number[], out: Int8Array, cache: Map<string, Int8Array>): boolean {
    const key = Solver.stateKey(cells);
    const hit = cache.get(key);
    if (hit) {
      // A cached evaluation still costs a key build + lookup, and probing
      // does millions of them — count it, so the work budget tracks wall
      // time instead of only counting fresh solves.
      this.work += 1;
      out.set(hit);
      return true;
    }
    this.work += 10;
    if (!solveLine(cells, clue, out, this.sc)) return false;
    cache.set(key, Int8Array.from(out));
    return true;
  }

  // Propagate to a fixed point on `grid` (changed in place), starting from
  // the given dirty lines. Returns the status after the fixed point.
  propagate(grid: Int8Array, rowDirty: Uint8Array, colDirty: Uint8Array): Status {
    const { W, H } = this;
    for (let more = true; more; ) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rowDirty[y]) continue;
        rowDirty[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) {
          this.rowBuf[x] = grid[y * W + x];
          if (this.rowBuf[x] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (!this.lineCached(this.rowBuf, this.rows[y]!, this.rowOut, this.rowCache[y]!)) {
          return 'contradiction';
        }
        for (let x = 0; x < W; x++) {
          if (this.rowOut[x] !== this.rowBuf[x]) {
            grid[y * W + x] = this.rowOut[x];
            colDirty[x] = 1;
            more = true;
          }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!colDirty[x]) continue;
        colDirty[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) {
          this.colBuf[y] = grid[y * W + x];
          if (this.colBuf[y] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (!this.lineCached(this.colBuf, this.cols[x]!, this.colOut, this.colCache[x]!)) {
          return 'contradiction';
        }
        for (let y = 0; y < H; y++) {
          if (this.colOut[y] !== this.colBuf[y]) {
            grid[y * W + x] = this.colOut[y];
            rowDirty[y] = 1;
            more = true;
          }
        }
      }
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
    return this.verify(grid) ? 'solved' : 'contradiction';
  }

  verify(grid: Int8Array): boolean {
    const { W, H } = this;
    const same = (a: number[], b: number[]): boolean =>
      a.length === b.length && a.every((v, i) => v === b[i]);
    for (let y = 0; y < H; y++) {
      if (!same(lineClue(grid, y * W, W), this.rows[y]!)) return false;
    }
    for (let x = 0; x < W; x++) {
      const col: number[] = [];
      for (let y = 0; y < H; y++) col.push(grid[y * W + x]!);
      if (!same(lineClueArr(col), this.cols[x]!)) return false;
    }
    return true;
  }

  allDirty(): [Uint8Array, Uint8Array] {
    return [new Uint8Array(this.H).fill(1), new Uint8Array(this.W).fill(1)];
  }

  singleDirty(cell: number): [Uint8Array, Uint8Array] {
    const rd = new Uint8Array(this.H);
    const cd = new Uint8Array(this.W);
    rd[(cell / this.W) | 0] = 1;
    cd[cell % this.W] = 1;
    return [rd, cd];
  }

  // Loopy belief propagation (cavity-correct, damped in log-odds) on the
  // current partial grid. Returns per-cell beliefs in this.bpBel (1/0 for
  // known cells). Messages: R = row-factor -> cell odds, C = col-factor ->
  // cell odds. A factor's message is its posterior odds divided by the prior
  // odds it was computed with, so no evidence is counted twice.
  // Warm start: the messages are NOT reset here. The caller resets them
  // once per attempt (resetBP); every DFS node saves them on entry and
  // restores them on exit, so a child node refreshes its parent's messages
  // with a few iterations instead of converging from scratch — the fixed
  // point barely moves across a single cell assignment.
  runBP(grid: Int8Array): void {
    const { W, H } = this;
    const { bpR: R, bpC: C, bpBel: bel } = this;
    const iters = this.bpWarm ? BP_ITERS : BP_ITERS_COLD;
    const clampLo = (lo: number): number => (lo < -9 ? -9 : lo > 9 ? 9 : lo);
    for (let it = 0; it < iters; it++) {
      let maxCh = 0;
      for (let y = 0; y < H; y++) {
        let unk = 0;
        for (let x = 0; x < W; x++) {
          this.bpRLine[x] = grid[y * W + x];
          this.bpROdds[x] = C[y * W + x]!;
          if (this.bpRLine[x] === UNKNOWN) unk++;
        }
        if (unk === 0) continue;
        this.work += 10;
        if (!weightedMarginals(this.bpRLine, this.rows[y]!, this.bpROdds, this.bpRMarg, this.bpMc)) {
          return;
        }
        for (let x = 0; x < W; x++) {
          const cell = y * W + x;
          if (grid[cell] !== UNKNOWN) continue;
          const m = Math.min(0.999999, Math.max(0.000001, this.bpRMarg[x]!));
          const newLo = clampLo(
            0.5 * (Math.log(m / (1 - m)) - Math.log(C[cell]!)) + 0.5 * Math.log(R[cell]!),
          );
          const ch = Math.abs(newLo - Math.log(R[cell]!));
          if (ch > maxCh) maxCh = ch;
          R[cell] = Math.exp(newLo);
        }
      }
      for (let x = 0; x < W; x++) {
        let unk = 0;
        for (let y = 0; y < H; y++) {
          this.bpCLine[y] = grid[y * W + x];
          this.bpCOdds[y] = R[y * W + x]!;
          if (this.bpCLine[y] === UNKNOWN) unk++;
        }
        if (unk === 0) continue;
        this.work += 10;
        if (!weightedMarginals(this.bpCLine, this.cols[x]!, this.bpCOdds, this.bpCMarg, this.bpMc)) {
          return;
        }
        for (let y = 0; y < H; y++) {
          const cell = y * W + x;
          if (grid[cell] !== UNKNOWN) continue;
          const m = Math.min(0.999999, Math.max(0.000001, this.bpCMarg[y]!));
          const newLo = clampLo(
            0.5 * (Math.log(m / (1 - m)) - Math.log(R[cell]!)) + 0.5 * Math.log(C[cell]!),
          );
          const ch = Math.abs(newLo - Math.log(C[cell]!));
          if (ch > maxCh) maxCh = ch;
          C[cell] = Math.exp(newLo);
        }
      }
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] !== UNKNOWN) {
          bel[i] = grid[i] === FILLED ? 1 : 0;
          continue;
        }
        const lo = clampLo(Math.log(R[i]!) + Math.log(C[i]!));
        bel[i] = 1 / (1 + Math.exp(-lo));
      }
      if (maxCh < 1e-3) break;
    }
    this.bpWarm = true;
  }

  // Reset BP messages for a fresh attempt (cold start on the next runBP).
  resetBP(): void {
    const { bpR: R, bpC: C, bpBel: bel } = this;
    for (let i = 0; i < R.length; i++) {
      R[i] = 1;
      C[i] = 1;
      bel[i] = 0.5;
    }
    this.bpWarm = false;
  }

  // Agreement decimation on `grid` (changed in place): repeat BP, fix every
  // cell whose belief is beyond DECIMATE_TH, propagate, until nothing is
  // fixed or the grid is solved/contradictory. Returns the final status and
  // leaves the last beliefs in this.bpBel for branching. Bounded to a few
  // rounds per call so one node cannot burn the whole budget.
  decimate(grid: Int8Array): Status {
    for (let round = 0; round < DECIMATE_ROUNDS; round++) {
      this.runBP(grid);
      let fixed = 0;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] !== UNKNOWN) continue;
        if (this.bpBel[i]! > DECIMATE_TH) {
          grid[i] = FILLED;
          fixed++;
        } else if (this.bpBel[i]! < 1 - DECIMATE_TH) {
          grid[i] = EMPTY;
          fixed++;
        }
      }
      if (fixed === 0) return 'stuck';
      const [rd, cd] = this.allDirty();
      const status = this.propagate(grid, rd, cd);
      if (status !== 'stuck') return status;
      if (this.work > this.workCap) return 'stuck';
    }
    return 'stuck';
  }

  // Branch choice from the last BP beliefs: most confident unknown cell.
  // Used by BP-guided DFS, where bpBel is fresh from decimate().
  bpBranch(grid: Int8Array): { cell: number; first: number } | null {
    let best = -1;
    let bestConf = -1;
    let bestFirst = FILLED;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] !== UNKNOWN) continue;
      const conf = Math.abs(this.bpBel[i]! - 0.5);
      if (conf > bestConf) {
        bestConf = conf;
        best = i;
        bestFirst = this.bpBel[i]! >= 0.5 ? FILLED : EMPTY;
      }
    }
    if (best < 0) return null;
    return { cell: best, first: bestFirst };
  }

  // Probing: try both values of `cell` on copies of `grid`, propagating
  // each. Returns the forced value (FILLED/EMPTY) when one trial
  // contradicts, 0 when both trials stay consistent, and contra=true when
  // both contradict. Also reports how many cells each trial fixed, which
  // the branch choice uses as an information score. Every deduction here
  // is exact, so a forced fix can never poison a subtree.
  probeCell(grid: Int8Array, cell: number): { forced: number; fixF: number; fixE: number; contra: boolean } {
    let fixF = 0;
    let fixE = 0;
    let badF = false;
    let badE = false;
    for (const v of [FILLED, EMPTY] as const) {
      const g = grid.slice();
      g[cell] = v;
      const [rd, cd] = this.singleDirty(cell);
      const st = this.propagate(g, rd, cd);
      if (st === 'contradiction') {
        if (v === FILLED) badF = true;
        else badE = true;
        continue;
      }
      let n = 0;
      for (let i = 0; i < g.length; i++) if (g[i] !== UNKNOWN && grid[i] === UNKNOWN) n++;
      if (v === FILLED) fixF = n;
      else fixE = n;
      if (this.work > this.workCap) break;
    }
    if (badF && badE) return { forced: 0, fixF: 0, fixE: 0, contra: true };
    if (badF) return { forced: EMPTY, fixF: 0, fixE: 0, contra: false };
    if (badE) return { forced: FILLED, fixF: 0, fixE: 0, contra: false };
    return { forced: 0, fixF, fixE, contra: false };
  }

  // Candidate cells for one probing round: unknown cells of the rows with
  // the fewest unknown cells first (deterministic: rows in order, lowest
  // index first), capped at PROBE_CAP.
  probeCandidates(grid: Int8Array): number[] {
    const { W, H } = this;
    const rows: [number, number][] = [];
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) n++;
      if (n > 0) rows.push([n, y]);
    }
    rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out: number[] = [];
    for (const [, y] of rows) {
      for (let x = 0; x < W; x++) {
        if (grid[y * W + x] === UNKNOWN) {
          out.push(y * W + x);
          if (out.length >= PROBE_CAP) return out;
        }
      }
    }
    return out;
  }

  // One probing round on `grid` (unchanged): probe the candidate cells.
  // Returns null on contradiction, otherwise the forced assignments found
  // plus the best branch cell (the one whose two trials differ the most
  // in what they fix — the most informative split).
  probeRound(grid: Int8Array): { forced: [number, number][]; best: { cell: number; first: number } | null } | null {
    const forced: [number, number][] = [];
    let best: { cell: number; first: number } | null = null;
    let bestScore = -1;
    for (const cell of this.probeCandidates(grid)) {
      if (grid[cell] !== UNKNOWN) continue;
      const r = this.probeCell(grid, cell);
      if (r.contra) return null;
      if (r.forced !== 0) {
        forced.push([cell, r.forced]);
        continue;
      }
      const score = Math.min(r.fixF, r.fixE);
      if (score > bestScore) {
        bestScore = score;
        best = { cell, first: r.fixF >= r.fixE ? FILLED : EMPTY };
      }
      if (this.work > this.workCap) break;
    }
    return { forced, best };
  }

  // Branch cell: first unknown cell of the row/column with the fewest
  // unknown cells (deterministic tie-break: rows first, lowest index).
  // Tries FILLED first. Used when probing scored nothing, and by plain
  // DFS (attempt 2).
  branchCell(grid: Int8Array): { cell: number; first: number } | null {
    const { W, H } = this;
    let best = -1;
    let bestCount = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0;
      let first = -1;
      for (let x = 0; x < W; x++) {
        if (grid[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      let first = -1;
      for (let y = 0; y < H; y++) {
        if (grid[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    if (best < 0) return null;
    return { cell: best, first: FILLED };
  }

  // One uniform-marginals pass: for every cell, the fraction of its row's
  // placements that fill it combined with the fraction of its column's
  // placements that fill it (the combination one belief-propagation
  // iteration would use). Fills this.margBel. Returns false if any line
  // has no placement. Costs one weighted-marginals pass over the lines.
  uniformBeliefs(grid: Int8Array): boolean {
    const { W, H } = this;
    const bel = this.margBel;
    for (let i = 0; i < grid.length; i++) bel[i] = 0.5;
    for (let y = 0; y < H; y++) {
      let unk = 0;
      for (let x = 0; x < W; x++) {
        this.margLine[x] = grid[y * W + x];
        if (this.margLine[x] === UNKNOWN) unk++;
      }
      if (unk === 0) continue;
      this.work += 10;
      const rowLine = this.margLine.subarray(0, W);
      const rowTmp = this.margTmp.subarray(0, W);
      const rowOnes = this.margOnes.subarray(0, W);
      if (!weightedMarginals(rowLine, this.rows[y]!, rowOnes, rowTmp, this.mc)) {
        return false;
      }
      for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) bel[y * W + x] = rowTmp[x]!;
    }
    for (let x = 0; x < W; x++) {
      let unk = 0;
      for (let y = 0; y < H; y++) {
        this.margLine[y] = grid[y * W + x];
        if (this.margLine[y] === UNKNOWN) unk++;
      }
      if (unk === 0) continue;
      this.work += 10;
      const colLine = this.margLine.subarray(0, H);
      const colTmp = this.margTmp.subarray(0, H);
      const colOnes = this.margOnes.subarray(0, H);
      if (!weightedMarginals(colLine, this.cols[x]!, colOnes, colTmp, this.mc)) {
        return false;
      }
      for (let y = 0; y < H; y++) {
        const cell = y * W + x;
        if (grid[cell] === UNKNOWN) {
          const r = bel[cell]!;
          const c = colTmp[y]!;
          const rc = r * c;
          bel[cell] = rc / (rc + (1 - r) * (1 - c));
        }
      }
    }
    return true;
  }

  // Uniform-marginal decimation: fix cells whose combined row/column
  // marginal is extreme, propagate, repeat. Cheaper than BP decimation
  // (one marginals pass per round, no iteration) and it finds extremes BP
  // misses at the root (i008: 20 cells at >0.9999 where BP finds 0) — but
  // the row/column combination double-counts evidence, so a fix can be
  // wrong. The search below backtracks over it, and the ladder covers a
  // poisoned attempt with a BP attempt.
  decimateUniform(grid: Int8Array): Status {
    for (let round = 0; round < DECIMATE_ROUNDS; round++) {
      if (!this.uniformBeliefs(grid)) return 'contradiction';
      let fixed = 0;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] !== UNKNOWN) continue;
        const b = this.margBel[i]!;
        if (b > 0.9999) {
          grid[i] = FILLED;
          fixed++;
        } else if (b < 0.0001) {
          grid[i] = EMPTY;
          fixed++;
        }
      }
      if (fixed === 0) return 'stuck';
      const status = this.propagate(grid, ...this.allDirty());
      if (status !== 'stuck') return status;
    }
    return 'stuck';
  }

  // Branch choice from uniform line marginals: one weighted-marginals pass
  // per line with flat odds gives, for every cell, the fraction of its row's
  // placements that fill it and the fraction of its column's placements that
  // fill it; combining the two (as one belief-propagation iteration would)
  // yields a belief proxy. Branch on the unknown cell whose belief is
  // closest to 1/2 — the most informative split — trying its likelier value
  // first. Costs one pass over the lines, versus a full BP sweep per node.
  margBranch(grid: Int8Array): { cell: number; first: number } | null {
    const bel = this.margBel;
    if (!this.uniformBeliefs(grid)) return null;
    let best = -1;
    let bestConf = Infinity;
    let bestFirst = FILLED;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] !== UNKNOWN) continue;
      const conf = Math.abs(bel[i]! - 0.5);
      if (conf < bestConf) {
        bestConf = conf;
        best = i;
        bestFirst = bel[i]! >= 0.5 ? FILLED : EMPTY;
      }
    }
    if (best < 0) return null;
    return { cell: best, first: bestFirst };
  }

  // Probing on/off for this attempt.
  probing = true;
  // BP-decimation DFS on/off for this attempt. A decimation fix is a
  // heuristic (loopy BP is approximate), so a wrong fix at the root can
  // poison an attempt — the ladder below covers it with a BP-free attempt.
  bpMode = false;
  // Uniform-marginal decimation DFS on/off for this attempt (same
  // poisoning caveat as BP decimation, at a lower threshold of trust).
  uniMode = false;
  // True once the BP messages hold a converged pass for this attempt
  // (warm start for later runBP calls).
  bpWarm = false;
  // Uniform-marginals scratch (reused; sequential use only).
  margBel: Float64Array;
  margLine: Int8Array;
  margTmp: Float64Array;
  margOnes: Float64Array;

  // Depth-first search; `grid` holds the solution on success. At each node:
  // propagate to a fixed point, then probe in rounds — every forced cell a
  // probe finds is applied and the node re-propagates — until a round finds
  // nothing forced, then branch on the most informative probed cell, the
  // uniform-marginals cell closest to 1/2, or the most-constrained-line
  // cell. Both branch values are tried, so the search stays exact and
  // complete.
  dfs(grid: Int8Array, rowDirty: Uint8Array, colDirty: Uint8Array, depth: number): boolean {
    if (this.nodes++ > this.nodeCap || this.work > this.workCap) return false;
    let status = this.propagate(grid, rowDirty, colDirty);
    if (status === 'contradiction') return false;
    if (status === 'solved') return true;
    if (this.bpMode) return this.dfsBP(grid, depth);
    if (this.uniMode) return this.dfsUni(grid, depth);
    let best: { cell: number; first: number } | null = null;
    if (this.probing) {
      for (let round = 0; round < PROBE_ROUNDS; round++) {
        const pr = this.probeRound(grid);
        if (pr === null) return false;
        if (pr.forced.length === 0) {
          best = pr.best;
          break;
        }
        for (const [cell, v] of pr.forced) grid[cell] = v;
        const [rd, cd] = this.allDirty();
        status = this.propagate(grid, rd, cd);
        if (status === 'contradiction') return false;
        if (status === 'solved') return true;
        if (this.nodes > this.nodeCap || this.work > this.workCap) return false;
      }
    }
    // The probed branch cell may have been decided by a later probe round.
    if (best !== null && grid[best.cell] !== UNKNOWN) best = null;
    const choice = best ?? this.margBranch(grid) ?? this.branchCell(grid);
    if (!choice) return false;
    const { cell, first } = choice;
    const second = first === FILLED ? EMPTY : FILLED;
    for (const v of [first, second] as const) {
      const g = grid.slice();
      g[cell] = v;
      const [rd, cd] = this.singleDirty(cell);
      if (this.dfs(g, rd, cd, depth + 1)) {
        grid.set(g);
        return true;
      }
      if (this.nodes > this.nodeCap || this.work > this.workCap) return false;
    }
    return false;
  }

  // BP-decimation DFS node. The messages are saved on entry and restored
  // on exit, so a child node's BP refresh starts from its parent's
  // messages (warm start) and a sibling never sees the other's messages.
  // A wrong decimation fix only poisons this node's subtree: the grid
  // itself is the caller's branch copy.
  dfsBP(grid: Int8Array, depth: number): boolean {
    const savedR = this.bpR.slice();
    const savedC = this.bpC.slice();
    try {
      let status = this.decimate(grid);
      if (status === 'contradiction') return false;
      if (status === 'solved') return true;
      if (this.nodes > this.nodeCap || this.work > this.workCap) return false;
      const choice = this.bpBranch(grid) ?? this.branchCell(grid);
      if (!choice) return false;
      const { cell, first } = choice;
      const second = first === FILLED ? EMPTY : FILLED;
      for (const v of [first, second] as const) {
        const g = grid.slice();
        g[cell] = v;
        const [rd, cd] = this.singleDirty(cell);
        if (this.dfs(g, rd, cd, depth + 1)) {
          grid.set(g);
          return true;
        }
        if (this.nodes > this.nodeCap || this.work > this.workCap) return false;
      }
      return false;
    } finally {
      this.bpR.set(savedR);
      this.bpC.set(savedC);
    }
  }

  // Uniform-marginal decimation DFS node: decimate with the cheap uniform
  // marginals, then branch on the uniform-marginals cell closest to 1/2.
  // A wrong decimation fix only poisons this node's subtree: the grid
  // itself is the caller's branch copy.
  dfsUni(grid: Int8Array, depth: number): boolean {
    let status = this.decimateUniform(grid);
    if (status === 'contradiction') return false;
    if (status === 'solved') return true;
    if (this.nodes > this.nodeCap || this.work > this.workCap) return false;
    const choice = this.margBranch(grid) ?? this.branchCell(grid);
    if (!choice) return false;
    const { cell, first } = choice;
    const second = first === FILLED ? EMPTY : FILLED;
    for (const v of [first, second] as const) {
      const g = grid.slice();
      g[cell] = v;
      const [rd, cd] = this.singleDirty(cell);
      if (this.dfs(g, rd, cd, depth + 1)) {
        grid.set(g);
        return true;
      }
      if (this.nodes > this.nodeCap || this.work > this.workCap) return false;
    }
    return false;
  }

  // Four attempts, in order. Attempt 1 (small/medium puzzles only):
  // probing DFS with uniform-marginal branching (exact deductions only,
  // fast on small/medium puzzles; on big dense puzzles a probe round costs
  // hundreds of ms and finds ~nothing, so big puzzles skip it). Attempt 2:
  // uniform-marginal decimation DFS (cheap nodes, finds extremes BP
  // misses). Attempt 3: warm-start BP-decimation DFS (the global view the
  // big dense puzzles need). Attempt 4: plain DFS (most-constrained-line
  // branching, no probing, no decimation) with a larger node budget, as a
  // diversity fallback. All attempts share the line caches.
  solve(): Int8Array | null {
    const big = this.W * this.H > 2500;
    let grid: Int8Array;
    let rd: Uint8Array;
    let cd: Uint8Array;
    // Attempt 1 (small/medium only).
    if (!big) {
      this.workCap = WORK_ATTEMPT_1;
      this.nodeCap = NODES_ATTEMPT_1;
      this.work = 0;
      this.nodes = 0;
      this.probing = true;
      this.bpMode = false;
      this.uniMode = false;
      grid = new Int8Array(this.W * this.H);
      [rd, cd] = this.allDirty();
      if (this.dfs(grid, rd, cd, 0)) return grid;
    }
    // Attempt 2.
    this.workCap = WORK_ATTEMPT_UNI;
    this.nodeCap = NODES_ATTEMPT_1;
    this.work = 0;
    this.nodes = 0;
    this.probing = false;
    this.bpMode = false;
    this.uniMode = true;
    grid = new Int8Array(this.W * this.H);
    [rd, cd] = this.allDirty();
    if (this.dfs(grid, rd, cd, 0)) return grid;
    // Attempt 3.
    this.workCap = WORK_ATTEMPT_BP;
    this.nodeCap = NODES_ATTEMPT_1;
    this.work = 0;
    this.nodes = 0;
    this.probing = false;
    this.bpMode = true;
    this.uniMode = false;
    this.resetBP();
    grid = new Int8Array(this.W * this.H);
    [rd, cd] = this.allDirty();
    if (this.dfs(grid, rd, cd, 0)) return grid;
    // Attempt 4 (small/medium only — on big puzzles plain DFS never
    // gets close, so skip it and protect the 60 s budget).
    if (!big) {
      this.workCap = WORK_ATTEMPT_2;
      this.nodeCap = NODES_ATTEMPT_2;
      this.work = 0;
      this.nodes = 0;
      this.probing = false;
      this.bpMode = false;
      this.uniMode = false;
      grid = new Int8Array(this.W * this.H);
      [rd, cd] = this.allDirty();
      return this.dfs(grid, rd, cd, 0) ? grid : null;
    }
    return null;
  }
}


function lineClue(grid: Int8Array, start: number, len: number): number[] {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < len; i++) {
    if (grid[start + i] === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function lineClueArr(cells: number[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

// ---------------------------------------------------------------------------
// Driver: read every instance under the input dir, solve, write solutions.
// ---------------------------------------------------------------------------
function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(' ').map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    width: width!,
    height: height!,
    rows: lines.slice(1, 1 + height!).map(clue),
    cols: lines.slice(1 + height!, 1 + height! + width!).map(clue),
  };
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const puzzle = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const solver = new Solver(puzzle);
  const solved = solver.solve();
  const grid = solved ?? new Int8Array(puzzle.width * puzzle.height);
  const rows: string[] = [];
  for (let y = 0; y < puzzle.height; y++) {
    let line = '';
    for (let x = 0; x < puzzle.width; x++) {
      line += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    }
    rows.push(line);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), rows.join('\n') + '\n');
}
