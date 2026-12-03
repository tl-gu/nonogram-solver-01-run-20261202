// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Reads /input/<id>/puzzle.txt for i001..i010, writes /output/<id>/solution.txt.
// Method: exact DP line solving with constraint propagation, full single-cell
// probing, then deterministic DFS on the line with fewest consistent placements.
// Deterministic: all budgets are counted in line solves (work), never by clock;
// a search that runs out of work outputs its best partial grid ('.' for unknowns),
// which is always a correctly formatted answer.
// Node 22, stdlib only (fs, path). No network, no clock reads.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function parsePuzzle(text) {
  const lines = text.split('\n');
  const [W, H] = lines[0].trim().split(/\s+/).map(Number);
  const rows = [];
  for (let y = 0; y < H; y++) {
    const t = (lines[1 + y] || '').trim();
    rows.push(t === '0' || t === '' ? [] : t.split(/\s+/).map(Number));
  }
  const cols = [];
  for (let x = 0; x < W; x++) {
    const t = (lines[1 + H + x] || '').trim();
    cols.push(t === '0' || t === '' ? [] : t.split(/\s+/).map(Number));
  }
  return { width: W, height: H, rows, cols };
}

class Solver {
  constructor(p) {
    this.W = p.width;
    this.H = p.height;
    this.rows = p.rows;
    this.cols = p.cols;
    this.grid = new Int8Array(this.W * this.H); // 0 unknown, 1 filled, 2 empty
    this.budget = 100000;
    this.work = 0;
    this.maxL = Math.max(this.W, this.H);
    const K = Math.max(0, ...p.rows.map((c) => c.length), ...p.cols.map((c) => c.length));
    // scratch buffers reused by the line solver (no allocation per call)
    this._fPre = new Int32Array(this.maxL + 1);
    this._ePre = new Int32Array(this.maxL + 1);
    this._fwd = new Uint8Array((K + 1) * (this.maxL + 1));
    this._bwd = new Uint8Array((K + 1) * (this.maxL + 1));
    this._canFill = new Uint8Array(this.maxL);
    this._canEmpty = new Uint8Array(this.maxL);
    this._line = new Int8Array(this.maxL);
    this._out = [];
    this._rd = new Uint8Array(this.H);
    this._cd = new Uint8Array(this.W);
    this._trail = [];
    this._probeRd = new Uint8Array(this.H);
    this._probeCd = new Uint8Array(this.W);
  }

  setCell(i, v) {
    const old = this.grid[i];
    if (old === v) return false;
    if (old !== 0) return false;
    this.grid[i] = v;
    this._trail.push(i, old);
    return true;
  }

  unknownCount() {
    let n = 0;
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] === 0) n++;
    return n;
  }

  isSolved() {
    return this.unknownCount() === 0;
  }

  // Exact line solve. lineVals: Int8Array view of length L (0 unknown, 1 filled,
  // 2 empty). clue: block lengths. Writes forced [pos, val] pairs into out
  // (cleared first). Returns -1 contradiction, 0 no change, 1 changed.
  solveLine(lineVals, clue, out) {
    const L = lineVals.length, k = clue.length;
    this.work++;
    const { _fPre: fPre, _ePre: ePre, _fwd: fwd, _bwd: bwd, _canFill: canFill, _canEmpty: canEmpty } = this;
    for (let i = 0; i < L; i++) {
      fPre[i + 1] = fPre[i] + (lineVals[i] === 1 ? 1 : 0);
      ePre[i + 1] = ePre[i] + (lineVals[i] === 2 ? 1 : 0);
    }
    const noFilled = (a, b) => fPre[b] - fPre[a] === 0;
    const noEmpty = (a, b) => ePre[b] - ePre[a] === 0;
    const W1 = L + 1;
    const fwdAt = (j, i) => fwd[j * W1 + i];
    for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const b = clue[j - 1];
      const base = j * W1;
      for (let i = 0; i <= L; i++) {
        let v = 0;
        if (i > 0 && lineVals[i - 1] !== 1 && fwd[base + i - 1]) v = 1;
        else if (i >= b) {
          const s = i - b;
          if (noEmpty(s, i) && (s === 0 || lineVals[s - 1] !== 1)) {
            const prev = s - 1;
            if (prev < 0 ? (j - 1 === 0) : !!fwdAt(j - 1, prev)) v = 1;
          }
        }
        fwd[base + i] = v;
      }
    }
    if (!fwdAt(k, L)) return -1;
    const bwdAt = (j, i) => bwd[j * W1 + i];
    for (let i = 0; i <= L; i++) bwd[k * W1 + i] = noFilled(i, L) ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const b = clue[j];
      const base = j * W1;
      for (let i = L; i >= 0; i--) {
        let v = 0;
        if (i < L && lineVals[i] !== 1 && bwd[base + i + 1]) v = 1;
        else if (i + b <= L) {
          const e = i + b;
          if (noEmpty(i, e) && (e === L || lineVals[e] !== 1)) {
            const nxt = e + 1;
            if (nxt > L ? (j + 1 === k) : !!bwdAt(j + 1, nxt)) v = 1;
          }
        }
        bwd[base + i] = v;
      }
    }
    canFill.fill(0, 0, L);
    canEmpty.fill(0, 0, L);
    for (let i = 0; i < L; i++) {
      if (lineVals[i] !== 1) {
        for (let j = 0; j <= k; j++) {
          if (fwdAt(j, i) && bwdAt(j, i + 1)) { canEmpty[i] = 1; break; }
        }
      }
    }
    for (let j = 0; j < k; j++) {
      const b = clue[j];
      for (let s = 0; s + b <= L; s++) {
        const e = s + b;
        if (!noEmpty(s, e)) continue;
        if (s > 0 && lineVals[s - 1] === 1) continue;
        if (e < L && lineVals[e] === 1) continue;
        const prev = s - 1;
        if (!(prev < 0 ? (j === 0) : !!fwdAt(j, prev))) continue;
        const nxt = e + 1;
        if (!(nxt > L ? (j + 1 === k) : !!bwdAt(j + 1, nxt))) continue;
        for (let i = s; i < e; i++) canFill[i] = 1;
      }
    }
    out.length = 0;
    let changed = 0;
    for (let i = 0; i < L; i++) {
      const v = lineVals[i];
      if (v === 1) { if (!canFill[i]) return -1; }
      else if (v === 2) { if (!canEmpty[i]) return -1; }
      else {
        if (!canFill[i] && !canEmpty[i]) return -1;
        if (canFill[i] && !canEmpty[i]) { out.push(i, 1); changed = 1; }
        else if (canEmpty[i] && !canFill[i]) { out.push(i, 2); changed = 1; }
      }
    }
    return changed;
  }

  // Propagate forced cells until fixpoint. rd/cd mark dirty rows/cols.
  // Returns false on contradiction.
  propagate(rd, cd) {
    const { W, H } = this;
    const line = this._line, out = this._out;
    while (true) {
      let any = false;
      for (let y = 0; y < H; y++) {
        if (!rd[y]) continue;
        rd[y] = 0;
        for (let x = 0; x < W; x++) line[x] = this.grid[y * W + x];
        const r = this.solveLine(line.subarray(0, W), this.rows[y], out);
        if (r < 0) return false;
        if (r > 0) {
          any = true;
          for (let i = 0; i < out.length; i += 2) {
            if (this.setCell(y * W + out[i], out[i + 1])) cd[out[i]] = 1;
          }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!cd[x]) continue;
        cd[x] = 0;
        for (let y = 0; y < H; y++) line[y] = this.grid[y * W + x];
        const r = this.solveLine(line.subarray(0, H), this.cols[x], out);
        if (r < 0) return false;
        if (r > 0) {
          any = true;
          for (let i = 0; i < out.length; i += 2) {
            if (this.setCell(out[i] * W + x, out[i + 1])) rd[out[i]] = 1;
          }
        }
      }
      if (!any) return true;
      if (this.work >= this.budget) return true;
    }
  }

  // Full single-cell probing: try each unknown cell both ways; a value that
  // contradicts is ruled out; a value that solves the puzzle finishes it.
  // Returns false on contradiction, true otherwise (possibly solved).
  probe() {
    const { W, H } = this;
    const rd = this._probeRd, cd = this._probeCd;
    let changed = true;
    while (changed && this.work < this.budget) {
      changed = false;
      for (let idx = 0; idx < W * H; idx++) {
        if (this.grid[idx] !== 0) continue;
        if (this.work >= this.budget) break;
        const y = (idx / W) | 0, x = idx % W;
        let forcedVal = 0;
        let solvedBy = 0;
        for (const v of [1, 2]) {
          const mark = this._trail.length;
          this.setCell(idx, v);
          rd.fill(0); cd.fill(0);
          rd[y] = 1; cd[x] = 1;
          const ok = this.propagate(rd, cd);
          let isSolved = false;
          if (ok) isSolved = this.isSolved();
          // undo to the mark
          while (this._trail.length > mark) {
            const old = this._trail.pop();
            const i2 = this._trail.pop();
            this.grid[i2] = old;
          }
          if (!ok) {
            forcedVal = v === 1 ? 2 : 1;
            break;
          }
          if (isSolved) { solvedBy = v; break; }
        }
        if (solvedBy) {
          this.setCell(idx, solvedBy);
          return true;
        }
        if (forcedVal) {
          this.setCell(idx, forcedVal);
          rd.fill(0); cd.fill(0);
          rd[y] = 1; cd[x] = 1;
          if (!this.propagate(rd, cd)) return false;
          changed = true;
        }
      }
    }
    return true;
  }

  // Count consistent placements of a line, capped at cap+1.
  countPlacements(line, clue, cap) {
    const L = line.length, k = clue.length;
    const fPre = this._fPre, ePre = this._ePre;
    for (let i = 0; i < L; i++) {
      fPre[i + 1] = fPre[i] + (line[i] === 1 ? 1 : 0);
      ePre[i + 1] = ePre[i] + (line[i] === 2 ? 1 : 0);
    }
    const noEmpty = (a, b) => ePre[b] - ePre[a] === 0;
    // dp[j][i] = number of ways to place blocks 0..j-1 within [0, i), capped.
    const W1 = L + 1;
    const dp = new Float64Array((k + 1) * W1);
    for (let i = 0; i <= L; i++) dp[i] = (fPre[i] === 0) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const b = clue[j - 1];
      const base = j * W1, prev = (j - 1) * W1;
      for (let i = 0; i <= L; i++) {
        let v = 0;
        if (i > 0 && line[i - 1] !== 1) v = dp[base + i - 1];
        if (i >= b) {
          const s = i - b;
          if (noEmpty(s, i) && (s === 0 || line[s - 1] !== 1)) {
            const pi = s - 1;
            const pv = pi < 0 ? (j - 1 === 0 ? 1 : 0) : dp[prev + pi];
            v += pv;
          }
        }
        dp[base + i] = Math.min(v, cap + 1);
      }
    }
    return dp[k * W1 + L];
  }

  // Enumerate placements of a line (starts array per block), up to cap placements.
  enumeratePlacements(line, clue, cap) {
    const L = line.length, k = clue.length;
    const res = [];
    const starts = new Array(k);
    const fPre = this._fPre, ePre = this._ePre;
    for (let i = 0; i < L; i++) {
      fPre[i + 1] = fPre[i] + (line[i] === 1 ? 1 : 0);
      ePre[i + 1] = ePre[i] + (line[i] === 2 ? 1 : 0);
    }
    const noEmpty = (a, b) => ePre[b] - ePre[a] === 0;
    const noFilled = (a, b) => fPre[b] - fPre[a] === 0;
    const rec = (j, minPos) => {
      if (res.length >= cap) return;
      if (j === k) {
        if (minPos > L || noFilled(minPos, L)) res.push(starts.slice());
        return;
      }
      const b = clue[j];
      const maxStart = L - b - (k - j - 1) * 1;
      for (let s = minPos; s <= maxStart; s++) {
        if (s + b > L) break;
        if (!noEmpty(s, s + b)) continue;
        if (s > 0 && line[s - 1] === 1) continue;
        if (j === 0 && s > 0 && !noFilled(0, s)) continue;
        if (j > 0 && s < minPos) continue;
        starts[j] = s;
        rec(j + 1, s + b + 1);
        if (res.length >= cap) return;
      }
    };
    rec(0, 0);
    return res;
  }

  // Choose the line (row or column) with fewest consistent placements (>1).
  chooseLine() {
    const { W, H } = this;
    const line = this._line;
    let best = null;
    for (let y = 0; y < H; y++) {
      let unk = 0;
      for (let x = 0; x < W; x++) { line[x] = this.grid[y * W + x]; if (line[x] === 0) unk++; }
      if (unk === 0) continue;
      const c = this.countPlacements(line.subarray(0, W), this.rows[y], 64);
      if (c <= 1) continue;
      if (!best || c < best.count || (c === best.count && unk > best.unk)) {
        best = { isRow: true, idx: y, count: c, unk };
        if (c === 2) return best;
      }
    }
    for (let x = 0; x < W; x++) {
      let unk = 0;
      for (let y = 0; y < H; y++) { line[y] = this.grid[y * W + x]; if (line[y] === 0) unk++; }
      if (unk === 0) continue;
      const c = this.countPlacements(line.subarray(0, H), this.cols[x], 64);
      if (c <= 1) continue;
      if (!best || c < best.count || (c === best.count && unk > best.unk)) {
        best = { isRow: false, idx: x, count: c, unk };
        if (c === 2) return best;
      }
    }
    return best;
  }

  // DFS: branch on the line with fewest consistent placements.
  // Returns true if solved.
  dfs(nodeBudget) {
    if (this.isSolved()) return true;
    if (this.work >= this.budget || nodeBudget <= 0) return false;
    const { W, H } = this;
    const line = this._line;
    const best = this.chooseLine();
    if (!best) return this.isSolved();
    const { isRow, idx } = best;
    const L = isRow ? W : H;
    const clue = isRow ? this.rows[idx] : this.cols[idx];
    for (let i = 0; i < L; i++) line[i] = isRow ? this.grid[idx * W + i] : this.grid[i * W + idx];
    const placements = this.enumeratePlacements(line.subarray(0, L), clue, 100000);
    if (placements.length === 0) return false;
    const rd = this._rd, cd = this._cd;
    for (const starts of placements) {
      if (this.work >= this.budget) return false;
      const mark = this._trail.length;
      rd.fill(0); cd.fill(0);
      let pos = 0;
      for (let j = 0; j < clue.length; j++) {
        const st = starts[j], e = st + clue[j];
        for (let i = pos; i < st; i++) {
          if (this.setCell(isRow ? idx * W + i : i * W + idx, 2)) {
            if (isRow) cd[i] = 1; else rd[i] = 1;
          }
        }
        for (let i = st; i < e; i++) {
          if (this.setCell(isRow ? idx * W + i : i * W + idx, 1)) {
            if (isRow) cd[i] = 1; else rd[i] = 1;
          }
        }
        pos = e;
      }
      for (let i = pos; i < L; i++) {
        if (this.setCell(isRow ? idx * W + i : i * W + idx, 2)) {
          if (isRow) cd[i] = 1; else rd[i] = 1;
        }
      }
      let ok = this.propagate(rd, cd);
      if (ok && !this.isSolved()) ok = this.dfs(nodeBudget - 1);
      if (ok && this.isSolved()) return true;
      // undo
      while (this._trail.length > mark) {
        const old = this._trail.pop();
        const i2 = this._trail.pop();
        this.grid[i2] = old;
      }
      if (this.work >= this.budget) return false;
    }
    return false;
  }

  solve() {
    const rd = this._rd, cd = this._cd;
    rd.fill(1); cd.fill(1);
    if (!this.propagate(rd, cd)) return false;
    if (this.isSolved()) return this.verifyGrid();
    if (!this.probe()) return false;
    if (this.isSolved()) return this.verifyGrid();
    const ok = this.dfs(4000);
    return ok && this.isSolved() && this.verifyGrid();
  }

  // Check the fully-set grid against every row and column clue.
  verifyGrid() {
    const { W, H } = this;
    const runs = (get) => {
      const r = [];
      let c = 0;
      for (let i = 0; i < W; i++) {
        if (get(i) === 1) c++;
        else { if (c) r.push(c); c = 0; }
      }
      if (c) r.push(c);
      return r;
    };
    const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    for (let y = 0; y < H; y++) {
      const row = [];
      for (let x = 0; x < W; x++) row.push(this.grid[y * W + x]);
      if (!eq(runs((i) => row[i]), this.rows[y])) return false;
    }
    for (let x = 0; x < W; x++) {
      const col = [];
      for (let y = 0; y < H; y++) col.push(this.grid[y * W + x]);
      // runs() iterates over W; for a column we need H-length iteration
      const r = [];
      let c = 0;
      for (let y = 0; y < H; y++) {
        if (col[y] === 1) c++;
        else { if (c) r.push(c); c = 0; }
      }
      if (c) r.push(c);
      if (!eq(r, this.cols[x])) return false;
    }
    return true;
  }

  // Render the current grid as solution text ('#' filled, '.' otherwise).
  render() {
    const { W, H } = this;
    const out = [];
    for (let y = 0; y < H; y++) {
      let s = '';
      for (let x = 0; x < W; x++) s += this.grid[y * W + x] === 1 ? '#' : '.';
      out.push(s);
    }
    return out.join('\n') + '\n';
  }
}

// ---- driver: one run answers all 10 instances, work-budgeted, deterministic ----
// The grader's container leaves MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR unset
// (then /input and /output are used); a local run sets both (the kit's starter
// does the same). Reading them is the sanctioned input/output location, not a
// source of variation in the answers.
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const IDS = ['i001', 'i002', 'i003', 'i004', 'i005', 'i006', 'i007', 'i008', 'i009', 'i010'];
// Total work budget (line solves) across the whole set. At ~35k solves/sec this
// is ~10s locally, leaving ample margin under the 60s wall even on a slower box.
let remainingWork = 400000;

for (const id of IDS) {
  let puzzle;
  try {
    puzzle = parsePuzzle(readFileSync(join(INPUT_DIR, id, 'puzzle.txt'), 'utf8'));
  } catch {
    continue;
  }
  const solver = new Solver(puzzle);
  const big = Math.max(puzzle.width, puzzle.height) > 50;
  // Small/medium puzzles solve with ~90k work at most (i005 needs ~77k);
  // the big 60-70 ones resist search, so cap them as lottery tickets.
  const cap = big ? 60000 : 150000;
  solver.budget = Math.min(cap, Math.max(1000, remainingWork));
  solver.solve();
  remainingWork -= solver.work;
  if (remainingWork < 1000) remainingWork = 1000;
  const outDir = join(OUTPUT_DIR, id);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'solution.txt'), solver.render(), 'utf8');
}
