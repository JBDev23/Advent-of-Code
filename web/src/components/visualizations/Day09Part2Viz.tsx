"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day09Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "mini6" | "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type TraceTile = "|" | "-" | "F" | "7" | "L" | "J";
type NodeOutcome =
  | "RAMIFICAR"
  | "COMPLETO"
  | "ERROR_ZERO"
  | "ERROR_SUBLOOP"
  | "ERROR_ODD_DOORS"
  | "ERROR_DISCONN"
  | "ERROR_NOT_SINGLE";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface DfsNodeRecord {
  stepIndex: number; // 1-based
  depth: number;
  stackSizeAfter: number;
  decision: { i: number; j: number; tile: TraceTile } | null;
  propagatedCount: number;
  remainingDots: number;
  outcome: NodeOutcome;
  mrvCell: {
    i: number;
    j: number;
    options: TraceTile[];
    requiredCount: number;
  } | null;
  highlightCells: number[]; // flat indices for error / subloop / dot-region
  gridAfter: Uint8Array;
  cumulativePrunes: {
    zero: number;
    subloop: number;
    oddDoors: number;
    disconn: number;
    notSingle: number;
  };
}

interface SimulationData {
  rows: number;
  cols: number;
  isDetailed: boolean;
  totalValid: number;
  obstructionsCount: number;
  initialGrid: Uint8Array;
  nodes: DfsNodeRecord[];
  solutionGrid: Uint8Array | null;
  loopOrder: Int32Array; // cell indices in Hamiltonian cycle order
  cellLoopPos: Int32Array; // 0..totalValid-1 for each cell, -1 for '#'
  maxDepth: number;
  branchCount: number;
  totalPrunes: number;
  pruneSteps: number[]; // 1-based DFS step indices where an ERROR_* occurred
  finalPrintTime: number;
  maxTileCost: number;
  finalTileCounts: Record<TraceTile, number>;
  phase1Steps: number; // nodes.length
  phase2Steps: number; // loop trace steps
  loopChunkSize: number;
  totalSteps: number;
}

// Tile encoding for fast TypedArray solver:
// 0 = '.', 1 = '#', 2 = '|', 3 = '-', 4 = 'F', 5 = '7', 6 = 'L', 7 = 'J'
const CODE_DOT = 0;
const CODE_OBS = 1;
const CODE_TO_CHAR = [".", "#", "|", "-", "F", "7", "L", "J"] as const;

const CHAR_TO_CODE: Record<string, number> = {
  ".": 0,
  "#": 1,
  "|": 2,
  "-": 3,
  F: 4,
  "7": 5,
  L: 6,
  J: 7,
};

// Direction bitmasks: U=1, D=2, L=4, R=8
const DIR_U = 1;
const DIR_D = 2;
const DIR_L = 4;
const DIR_R = 8;

const TILE_MASK = new Uint8Array([
  0, // '.'
  0, // '#'
  DIR_U | DIR_D, // '|' = 3
  DIR_L | DIR_R, // '-' = 12
  DIR_D | DIR_R, // 'F' = 10
  DIR_D | DIR_L, // '7' = 6
  DIR_U | DIR_R, // 'L' = 9
  DIR_U | DIR_L, // 'J' = 5
]);

const TILE_TIMES_BY_CODE = new Int32Array([0, 0, 2, 3, 5, 7, 11, 13]);

const TRACE_TILES: readonly TraceTile[] = ["|", "-", "F", "7", "L", "J"];
const TILE_TIMES: Record<TraceTile, number> = {
  "|": 2,
  "-": 3,
  F: 5,
  "7": 7,
  L: 11,
  J: 13,
};

// Precomputed compatibility lookup: index = reqMask * 16 + forbMask
// Value: bitmask of valid tile codes (bit c set if tile code c in 2..7 is valid)
const COMPAT_MASK = new Uint8Array(256);
const COMPAT_COUNT = new Uint8Array(256);
const COMPAT_SINGLE = new Uint8Array(256);

for (let req = 0; req < 16; req++) {
  for (let forb = 0; forb < 16; forb++) {
    let mask = 0;
    let count = 0;
    let lastCode = 0;
    for (let code = 2; code <= 7; code++) {
      const m = TILE_MASK[code];
      if ((m & req) === req && (m & forb) === 0) {
        mask |= 1 << code;
        count++;
        lastCode = code;
      }
    }
    const idx = req * 16 + forb;
    COMPAT_MASK[idx] = mask;
    COMPAT_COUNT[idx] = count;
    COMPAT_SINGLE[idx] = count === 1 ? lastCode : 0;
  }
}

const POPCOUNT4 = new Uint8Array([
  0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4,
]);

const MINI6_RAW = [
  "...#..",
  "......",
  "F...F.",
  "L..7..",
  "......",
  "...#..",
].join("\n");

const FALLBACK_EXAMPLE = [
  "..........",
  ".|.F..|...",
  "..|....-..",
  "...L.F-..J",
  "L...#...-.",
  ".....-...|",
  "..7#L..|..",
  "|.........",
  "..||..-.-.",
  "..........",
].join("\n");

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 650, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 160, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 36, batchSize: 4 },
  turbo: { label: "Turbo", intervalMs: 18, batchSize: 16 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function isTraceCode(code: number): boolean {
  return code >= 2 && code <= 7;
}

function evalCellMasks(
  grid: Uint8Array,
  rows: number,
  cols: number,
  i: number,
  j: number,
): { req: number; forb: number; lookupIdx: number } {
  let req = 0;
  let forb = 0;

  // U: (i - 1, j), opposite is D
  if (i > 0) {
    const v = grid[(i - 1) * cols + j];
    if (v >= 2) {
      if (TILE_MASK[v] & DIR_D) req |= DIR_U;
      else forb |= DIR_U;
    } else if (v === CODE_OBS) {
      forb |= DIR_U;
    }
  } else {
    forb |= DIR_U;
  }

  // D: (i + 1, j), opposite is U
  if (i + 1 < rows) {
    const v = grid[(i + 1) * cols + j];
    if (v >= 2) {
      if (TILE_MASK[v] & DIR_U) req |= DIR_D;
      else forb |= DIR_D;
    } else if (v === CODE_OBS) {
      forb |= DIR_D;
    }
  } else {
    forb |= DIR_D;
  }

  // L: (i, j - 1), opposite is R
  if (j > 0) {
    const v = grid[i * cols + (j - 1)];
    if (v >= 2) {
      if (TILE_MASK[v] & DIR_R) req |= DIR_L;
      else forb |= DIR_L;
    } else if (v === CODE_OBS) {
      forb |= DIR_L;
    }
  } else {
    forb |= DIR_L;
  }

  // R: (i, j + 1), opposite is L
  if (j + 1 < cols) {
    const v = grid[i * cols + (j + 1)];
    if (v >= 2) {
      if (TILE_MASK[v] & DIR_L) req |= DIR_R;
      else forb |= DIR_R;
    } else if (v === CODE_OBS) {
      forb |= DIR_R;
    }
  } else {
    forb |= DIR_R;
  }

  return { req, forb, lookupIdx: req * 16 + forb };
}

function decodeOptionsSorted(mask: number): TraceTile[] {
  const opts: TraceTile[] = [];
  for (let code = 2; code <= 7; code++) {
    if (mask & (1 << code)) {
      opts.push(CODE_TO_CHAR[code] as TraceTile);
    }
  }
  // Exact match for Python's sorted(opciones): '-' < '7' < 'F' < 'J' < 'L' < '|'
  opts.sort();
  return opts;
}

function traceSingleLoop(
  grid: Uint8Array,
  rows: number,
  cols: number,
  totalValid: number,
): { isSingle: boolean; loopOrder: Int32Array; cellLoopPos: Int32Array } {
  const totalCells = rows * cols;
  const cellLoopPos = new Int32Array(totalCells).fill(-1);

  let startIdx = -1;
  for (let idx = 0; idx < totalCells; idx++) {
    if (grid[idx] !== CODE_OBS) {
      startIdx = idx;
      break;
    }
  }
  if (startIdx < 0 || !isTraceCode(grid[startIdx])) {
    return { isSingle: false, loopOrder: new Int32Array(0), cellLoopPos };
  }

  const loopOrder = new Int32Array(totalValid);
  const startCode = grid[startIdx];
  const startMask = TILE_MASK[startCode];

  // Pick first exit direction in U, D, L, R order
  let exitDir =
    startMask & DIR_U
      ? DIR_U
      : startMask & DIR_D
        ? DIR_D
        : startMask & DIR_L
          ? DIR_L
          : DIR_R;

  let curIdx = startIdx;
  let count = 0;

  while (count < totalValid + 2) {
    if (count < totalValid) {
      loopOrder[count] = curIdx;
      cellLoopPos[curIdx] = count;
    }
    count++;

    const ci = Math.floor(curIdx / cols);
    const cj = curIdx - ci * cols;
    let ni = ci;
    let nj = cj;
    let entryDir = 0;

    if (exitDir === DIR_U) {
      ni--;
      entryDir = DIR_D;
    } else if (exitDir === DIR_D) {
      ni++;
      entryDir = DIR_U;
    } else if (exitDir === DIR_L) {
      nj--;
      entryDir = DIR_R;
    } else {
      nj++;
      entryDir = DIR_L;
    }

    if (ni < 0 || ni >= rows || nj < 0 || nj >= cols) {
      return { isSingle: false, loopOrder: new Int32Array(0), cellLoopPos };
    }

    curIdx = ni * cols + nj;
    if (curIdx === startIdx && count > 1) {
      return {
        isSingle: count === totalValid,
        loopOrder: count === totalValid ? loopOrder : new Int32Array(0),
        cellLoopPos,
      };
    }

    const nextCode = grid[curIdx];
    if (!isTraceCode(nextCode)) {
      return { isSingle: false, loopOrder: new Int32Array(0), cellLoopPos };
    }
    const nextMask = TILE_MASK[nextCode];
    if ((nextMask & entryDir) === 0) {
      return { isSingle: false, loopOrder: new Int32Array(0), cellLoopPos };
    }
    exitDir = nextMask ^ entryDir;
  }

  return { isSingle: false, loopOrder: new Int32Array(0), cellLoopPos };
}

function solveAndRecordPart2(raw: string | null): SimulationData | null {
  if (!raw) return null;
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;
  const rows = lines.length;
  const cols = lines[0].length;
  const totalCells = rows * cols;
  const isDetailed = totalCells <= 200;

  const initialGrid = new Uint8Array(totalCells);
  let obstructionsCount = 0;

  for (let i = 0; i < rows; i++) {
    const line = lines[i];
    for (let j = 0; j < cols; j++) {
      const code = CHAR_TO_CODE[line[j] ?? "."] ?? CODE_DOT;
      initialGrid[i * cols + j] = code;
      if (code === CODE_OBS) obstructionsCount++;
    }
  }

  const totalValid = totalCells - obstructionsCount;

  // Reusable scratch buffers for zero-GC propagation and graph checks
  const queueBuf = new Int32Array(totalCells * 4);
  const visitedBuf = new Uint8Array(totalCells);
  const compBuf = new Int32Array(totalCells);

  interface StackItem {
    grid: Uint8Array;
    depth: number;
    decision: { i: number; j: number; tile: TraceTile } | null;
  }

  const stack: StackItem[] = [
    { grid: initialGrid.slice(), depth: 0, decision: null },
  ];

  const nodes: DfsNodeRecord[] = [];
  const pruneSteps: number[] = [];
  let maxDepth = 0;
  let branchCount = 0;
  const prunes = {
    zero: 0,
    subloop: 0,
    oddDoors: 0,
    disconn: 0,
    notSingle: 0,
  };

  let solutionGrid: Uint8Array | null = null;
  let loopOrder: Int32Array = new Int32Array(0);
  let cellLoopPos: Int32Array = new Int32Array(totalCells).fill(-1);

  const MAX_NODES = 2500;

  while (stack.length > 0 && nodes.length < MAX_NODES) {
    const item = stack.pop()!;
    const grid = item.grid;
    const depth = item.depth;
    if (depth > maxDepth) maxDepth = depth;

    // 1. Constraint propagation (exact mirror of `cola` in propagar_y_buscar_mrv)
    let qTop = 0;
    for (let idx = 0; idx < totalCells; idx++) {
      if (grid[idx] === CODE_DOT) {
        queueBuf[qTop++] = idx;
      }
    }

    let propagatedCount = 0;
    let zeroErrCell = -1;

    while (qTop > 0) {
      const idx = queueBuf[--qTop];
      if (grid[idx] !== CODE_DOT) continue;
      const i = Math.floor(idx / cols);
      const j = idx - i * cols;
      const { lookupIdx } = evalCellMasks(grid, rows, cols, i, j);
      const cnt = COMPAT_COUNT[lookupIdx];
      if (cnt === 0) {
        zeroErrCell = idx;
        break;
      }
      if (cnt === 1) {
        grid[idx] = COMPAT_SINGLE[lookupIdx];
        propagatedCount++;
        // Push '.' neighbors in U, D, L, R order
        if (i > 0 && grid[idx - cols] === CODE_DOT) {
          queueBuf[qTop++] = idx - cols;
        }
        if (i + 1 < rows && grid[idx + cols] === CODE_DOT) {
          queueBuf[qTop++] = idx + cols;
        }
        if (j > 0 && grid[idx - 1] === CODE_DOT) {
          queueBuf[qTop++] = idx - 1;
        }
        if (j + 1 < cols && grid[idx + 1] === CODE_DOT) {
          queueBuf[qTop++] = idx + 1;
        }
      }
    }

    let remainingDots = 0;
    for (let idx = 0; idx < totalCells; idx++) {
      if (grid[idx] === CODE_DOT) remainingDots++;
    }

    if (zeroErrCell >= 0) {
      prunes.zero++;
      const stepIndex = nodes.length + 1;
      pruneSteps.push(stepIndex);
      nodes.push({
        stepIndex,
        depth,
        stackSizeAfter: stack.length,
        decision: item.decision,
        propagatedCount,
        remainingDots,
        outcome: "ERROR_ZERO",
        mrvCell: null,
        highlightCells: [zeroErrCell],
        gridAfter: grid,
        cumulativePrunes: { ...prunes },
      });
      continue;
    }

    // 2. MRV selection
    let bestIdx = -1;
    let bestMask = 0;
    let bestLen = 99;
    let bestReq = -1;

    for (let idx = 0; idx < totalCells; idx++) {
      if (grid[idx] === CODE_DOT) {
        const i = Math.floor(idx / cols);
        const j = idx - i * cols;
        const { req, lookupIdx } = evalCellMasks(grid, rows, cols, i, j);
        const cnt = COMPAT_COUNT[lookupIdx];
        if (cnt === 0) {
          zeroErrCell = idx;
          break;
        }
        const reqCnt = POPCOUNT4[req];
        if (cnt < bestLen || (cnt === bestLen && reqCnt > bestReq)) {
          bestIdx = idx;
          bestMask = COMPAT_MASK[lookupIdx];
          bestLen = cnt;
          bestReq = reqCnt;
        }
      }
    }

    if (zeroErrCell >= 0) {
      prunes.zero++;
      const stepIndex = nodes.length + 1;
      pruneSteps.push(stepIndex);
      nodes.push({
        stepIndex,
        depth,
        stackSizeAfter: stack.length,
        decision: item.decision,
        propagatedCount,
        remainingDots,
        outcome: "ERROR_ZERO",
        mrvCell: null,
        highlightCells: [zeroErrCell],
        gridAfter: grid,
        cumulativePrunes: { ...prunes },
      });
      continue;
    }

    // Complete board check -> es_unico_circuito
    if (bestIdx < 0) {
      const loopCheck = traceSingleLoop(grid, rows, cols, totalValid);
      const stepIndex = nodes.length + 1;
      if (loopCheck.isSingle) {
        solutionGrid = grid;
        loopOrder = loopCheck.loopOrder;
        cellLoopPos = loopCheck.cellLoopPos;
        nodes.push({
          stepIndex,
          depth,
          stackSizeAfter: stack.length,
          decision: item.decision,
          propagatedCount,
          remainingDots: 0,
          outcome: "COMPLETO",
          mrvCell: null,
          highlightCells: [],
          gridAfter: grid,
          cumulativePrunes: { ...prunes },
        });
        break;
      } else {
        prunes.notSingle++;
        pruneSteps.push(stepIndex);
        nodes.push({
          stepIndex,
          depth,
          stackSizeAfter: stack.length,
          decision: item.decision,
          propagatedCount,
          remainingDots: 0,
          outcome: "ERROR_NOT_SINGLE",
          mrvCell: null,
          highlightCells: [],
          gridAfter: grid,
          cumulativePrunes: { ...prunes },
        });
        continue;
      }
    }

    // 3. Closed subloop check
    visitedBuf.fill(0);
    let subloopCells: number[] | null = null;

    for (let idx = 0; idx < totalCells; idx++) {
      if (grid[idx] >= 2 && visitedBuf[idx] === 0) {
        let pTop = 0;
        let cLen = 0;
        queueBuf[pTop++] = idx;
        visitedBuf[idx] = 1;
        let isOpen = false;

        while (pTop > 0) {
          const cur = queueBuf[--pTop];
          compBuf[cLen++] = cur;
          const m = TILE_MASK[grid[cur]];

          if (m & DIR_U) {
            const nb = cur - cols;
            const v = grid[nb];
            if (v === CODE_DOT) isOpen = true;
            else if (v >= 2 && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            }
          }
          if (m & DIR_D) {
            const nb = cur + cols;
            const v = grid[nb];
            if (v === CODE_DOT) isOpen = true;
            else if (v >= 2 && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            }
          }
          if (m & DIR_L) {
            const nb = cur - 1;
            const v = grid[nb];
            if (v === CODE_DOT) isOpen = true;
            else if (v >= 2 && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            }
          }
          if (m & DIR_R) {
            const nb = cur + 1;
            const v = grid[nb];
            if (v === CODE_DOT) isOpen = true;
            else if (v >= 2 && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            }
          }
        }

        if (!isOpen) {
          subloopCells = Array.from(compBuf.subarray(0, cLen));
          break;
        }
      }
    }

    if (subloopCells) {
      prunes.subloop++;
      const stepIndex = nodes.length + 1;
      pruneSteps.push(stepIndex);
      nodes.push({
        stepIndex,
        depth,
        stackSizeAfter: stack.length,
        decision: item.decision,
        propagatedCount,
        remainingDots,
        outcome: "ERROR_SUBLOOP",
        mrvCell: null,
        highlightCells: subloopCells,
        gridAfter: grid,
        cumulativePrunes: { ...prunes },
      });
      continue;
    }

    // 4. Parity doors check on '.' components
    visitedBuf.fill(0);
    let oddDoorCells: number[] | null = null;

    for (let idx = 0; idx < totalCells; idx++) {
      if (grid[idx] === CODE_DOT && visitedBuf[idx] === 0) {
        let pTop = 0;
        let cLen = 0;
        queueBuf[pTop++] = idx;
        visitedBuf[idx] = 1;
        let doors = 0;

        while (pTop > 0) {
          const cur = queueBuf[--pTop];
          compBuf[cLen++] = cur;
          const ci = Math.floor(cur / cols);
          const cj = cur - ci * cols;

          if (ci > 0) {
            const nb = cur - cols;
            const v = grid[nb];
            if (v === CODE_DOT && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            } else if (v >= 2 && (TILE_MASK[v] & DIR_D)) {
              doors++;
            }
          }
          if (ci + 1 < rows) {
            const nb = cur + cols;
            const v = grid[nb];
            if (v === CODE_DOT && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            } else if (v >= 2 && (TILE_MASK[v] & DIR_U)) {
              doors++;
            }
          }
          if (cj > 0) {
            const nb = cur - 1;
            const v = grid[nb];
            if (v === CODE_DOT && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            } else if (v >= 2 && (TILE_MASK[v] & DIR_R)) {
              doors++;
            }
          }
          if (cj + 1 < cols) {
            const nb = cur + 1;
            const v = grid[nb];
            if (v === CODE_DOT && visitedBuf[nb] === 0) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
            } else if (v >= 2 && (TILE_MASK[v] & DIR_L)) {
              doors++;
            }
          }
        }

        if (doors === 0 || doors % 2 !== 0) {
          oddDoorCells = Array.from(compBuf.subarray(0, cLen));
          break;
        }
      }
    }

    if (oddDoorCells) {
      prunes.oddDoors++;
      const stepIndex = nodes.length + 1;
      pruneSteps.push(stepIndex);
      nodes.push({
        stepIndex,
        depth,
        stackSizeAfter: stack.length,
        decision: item.decision,
        propagatedCount,
        remainingDots,
        outcome: "ERROR_ODD_DOORS",
        mrvCell: null,
        highlightCells: oddDoorCells,
        gridAfter: grid,
        cumulativePrunes: { ...prunes },
      });
      continue;
    }

    // 5. Global connectivity check
    visitedBuf.fill(0);
    let startValid = -1;
    for (let idx = 0; idx < totalCells; idx++) {
      if (grid[idx] !== CODE_OBS) {
        startValid = idx;
        break;
      }
    }

    let reached = 0;
    if (startValid >= 0) {
      let pTop = 0;
      queueBuf[pTop++] = startValid;
      visitedBuf[startValid] = 1;
      reached = 1;

      while (pTop > 0) {
        const cur = queueBuf[--pTop];
        const ci = Math.floor(cur / cols);
        const cj = cur - ci * cols;
        const curCode = grid[cur];
        const m = curCode >= 2 ? TILE_MASK[curCode] : 15;

        if ((m & DIR_U) && ci > 0) {
          const nb = cur - cols;
          if (visitedBuf[nb] === 0) {
            const v = grid[nb];
            if (v === CODE_DOT || (v >= 2 && (TILE_MASK[v] & DIR_D))) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
              reached++;
            }
          }
        }
        if ((m & DIR_D) && ci + 1 < rows) {
          const nb = cur + cols;
          if (visitedBuf[nb] === 0) {
            const v = grid[nb];
            if (v === CODE_DOT || (v >= 2 && (TILE_MASK[v] & DIR_U))) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
              reached++;
            }
          }
        }
        if ((m & DIR_L) && cj > 0) {
          const nb = cur - 1;
          if (visitedBuf[nb] === 0) {
            const v = grid[nb];
            if (v === CODE_DOT || (v >= 2 && (TILE_MASK[v] & DIR_R))) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
              reached++;
            }
          }
        }
        if ((m & DIR_R) && cj + 1 < cols) {
          const nb = cur + 1;
          if (visitedBuf[nb] === 0) {
            const v = grid[nb];
            if (v === CODE_DOT || (v >= 2 && (TILE_MASK[v] & DIR_L))) {
              visitedBuf[nb] = 1;
              queueBuf[pTop++] = nb;
              reached++;
            }
          }
        }
      }
    }

    if (reached < totalValid) {
      prunes.disconn++;
      const unreached: number[] = [];
      for (let idx = 0; idx < totalCells; idx++) {
        if (grid[idx] !== CODE_OBS && visitedBuf[idx] === 0) {
          unreached.push(idx);
        }
      }
      const stepIndex = nodes.length + 1;
      pruneSteps.push(stepIndex);
      nodes.push({
        stepIndex,
        depth,
        stackSizeAfter: stack.length,
        decision: item.decision,
        propagatedCount,
        remainingDots,
        outcome: "ERROR_DISCONN",
        mrvCell: null,
        highlightCells: unreached,
        gridAfter: grid,
        cumulativePrunes: { ...prunes },
      });
      continue;
    }

    // 6. RAMIFICAR: push sorted(opciones) onto stack
    const bestI = Math.floor(bestIdx / cols);
    const bestJ = bestIdx - bestI * cols;
    const options = decodeOptionsSorted(bestMask);
    branchCount++;

    for (const op of options) {
      const nextGrid = grid.slice();
      nextGrid[bestIdx] = CHAR_TO_CODE[op];
      stack.push({
        grid: nextGrid,
        depth: depth + 1,
        decision: { i: bestI, j: bestJ, tile: op },
      });
    }

    nodes.push({
      stepIndex: nodes.length + 1,
      depth,
      stackSizeAfter: stack.length,
      decision: item.decision,
      propagatedCount,
      remainingDots,
      outcome: "RAMIFICAR",
      mrvCell: {
        i: bestI,
        j: bestJ,
        options,
        requiredCount: bestReq,
      },
      highlightCells: [bestIdx],
      gridAfter: grid,
      cumulativePrunes: { ...prunes },
    });
  }

  // Final print time and tile counts
  const finalTileCounts: Record<TraceTile, number> = {
    "|": 0,
    "-": 0,
    F: 0,
    "7": 0,
    L: 0,
    J: 0,
  };
  let finalPrintTime = 0;
  let maxTileCost = 0;

  if (solutionGrid) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const code = solutionGrid[i * cols + j];
        if (isTraceCode(code)) {
          const factor = 1 + i + j * 1000;
          const cost = factor * TILE_TIMES_BY_CODE[code];
          finalPrintTime += cost;
          if (cost > maxTileCost) maxTileCost = cost;
          finalTileCounts[CODE_TO_CHAR[code] as TraceTile]++;
        }
      }
    }
  }

  const phase1Steps = nodes.length;
  const loopChunkSize = isDetailed ? 1 : Math.max(1, Math.ceil(loopOrder.length / 60));
  const phase2Steps =
    loopOrder.length > 0 ? Math.ceil(loopOrder.length / loopChunkSize) : 0;

  return {
    rows,
    cols,
    isDetailed,
    totalValid,
    obstructionsCount,
    initialGrid,
    nodes,
    solutionGrid,
    loopOrder,
    cellLoopPos,
    maxDepth,
    branchCount,
    totalPrunes:
      prunes.zero +
      prunes.subloop +
      prunes.oddDoors +
      prunes.disconn +
      prunes.notSingle,
    pruneSteps,
    finalPrintTime,
    maxTileCost,
    finalTileCounts,
    phase1Steps,
    phase2Steps,
    loopChunkSize,
    totalSteps: phase1Steps + phase2Steps,
  };
}

function getTraceSvgPath(tile: TraceTile): string {
  switch (tile) {
    case "|":
      return "M 50 0 L 50 100";
    case "-":
      return "M 0 50 L 100 50";
    case "F":
      return "M 50 100 Q 50 50 100 50";
    case "7":
      return "M 50 100 Q 50 50 0 50";
    case "L":
      return "M 50 0 Q 50 50 100 50";
    case "J":
      return "M 50 0 Q 50 50 0 50";
  }
}

function drawCanvasTrace(
  ctx: CanvasRenderingContext2D,
  code: number,
  x: number,
  y: number,
  size: number,
) {
  const half = size * 0.5;
  const cx = x + half;
  const cy = y + half;

  ctx.beginPath();
  switch (code) {
    case 2: // |
      ctx.moveTo(cx, y);
      ctx.lineTo(cx, y + size);
      break;
    case 3: // -
      ctx.moveTo(x, cy);
      ctx.lineTo(x + size, cy);
      break;
    case 4: // F
      ctx.moveTo(cx, y + size);
      ctx.quadraticCurveTo(cx, cy, x + size, cy);
      break;
    case 5: // 7
      ctx.moveTo(cx, y + size);
      ctx.quadraticCurveTo(cx, cy, x, cy);
      break;
    case 6: // L
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(cx, cy, x + size, cy);
      break;
    case 7: // J
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(cx, cy, x, cy);
      break;
  }
  ctx.stroke();
}

/** Continuous HSL color along the single closed Hamiltonian loop */
function getLoopGradientColor(pos: number, total: number): string {
  if (total <= 1) return "#34d399";
  const hue = (155 + (pos / total) * 260) % 360;
  return `hsl(${hue.toFixed(0)} 85% 62%)`;
}

function outcomeMeta(outcome: NodeOutcome): {
  label: string;
  badgeClass: string;
  short: string;
} {
  switch (outcome) {
    case "RAMIFICAR":
      return {
        label: "RAMIFICAR (MRV)",
        badgeClass: "border-sky-400/40 bg-sky-500/15 text-sky-200",
        short: "Ramificar",
      };
    case "COMPLETO":
      return {
        label: "COMPLETO · Circuito único ✓",
        badgeClass: "border-code/50 bg-code/20 text-code",
        short: "Solución ✓",
      };
    case "ERROR_ZERO":
      return {
        label: "PODA · Contradicción (0 opciones)",
        badgeClass: "border-rose-400/50 bg-rose-500/15 text-rose-300",
        short: "Contradicción",
      };
    case "ERROR_SUBLOOP":
      return {
        label: "PODA · Subbucle cerrado prematuro",
        badgeClass: "border-rose-400/50 bg-rose-500/15 text-rose-300",
        short: "Subbucle",
      };
    case "ERROR_ODD_DOORS":
      return {
        label: "PODA · Puertas impares en región '.'",
        badgeClass: "border-rose-400/50 bg-rose-500/15 text-rose-300",
        short: "Puertas impares",
      };
    case "ERROR_DISCONN":
      return {
        label: "PODA · Tablero desconectado",
        badgeClass: "border-rose-400/50 bg-rose-500/15 text-rose-300",
        short: "Desconectado",
      };
    case "ERROR_NOT_SINGLE":
      return {
        label: "PODA · Múltiples ciclos cerrados",
        badgeClass: "border-rose-400/50 bg-rose-500/15 text-rose-300",
        short: "Multi-ciclo",
      };
  }
}

function MiniTileGlyph({
  tile,
  stroke = "#34d399",
  size = 20,
}: {
  tile: TraceTile;
  stroke?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d={getTraceSvgPath(tile)}
        fill="none"
        stroke={stroke}
        strokeWidth={16}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Day09Part2Viz({ datasets }: Day09Part2VizProps) {
  const baseId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("example");
  const [speed, setSpeed] = useState<SpeedKey>("4x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<{
    i: number;
    j: number;
  } | null>(null);

  const rawText = useMemo(() => {
    if (datasetKey === "mini6") return MINI6_RAW;
    if (datasetKey === "example") return datasets.example ?? FALLBACK_EXAMPLE;
    return datasets.input;
  }, [datasetKey, datasets.example, datasets.input]);

  const sim = useMemo(() => solveAndRecordPart2(rawText), [rawText]);

  const totalSteps = sim?.totalSteps ?? 0;
  const phase1Steps = sim?.phase1Steps ?? 0;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;

  useEffect(() => {
    if (!isActivePlaying || totalSteps === 0) return;
    const cfg = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        const next = Math.min(totalSteps, prev + cfg.batchSize);
        if (next >= totalSteps) {
          setIsPlaying(false);
        }
        return next;
      });
    }, cfg.intervalMs);

    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, totalSteps]);

  const phase1Cursor = Math.min(cursor, phase1Steps);
  const phase2Cursor = Math.max(0, cursor - phase1Steps);
  const inPhase2 = cursor > phase1Steps;

  const currentNode = useMemo(() => {
    if (!sim || phase1Cursor === 0) return null;
    return sim.nodes[phase1Cursor - 1] ?? null;
  }, [sim, phase1Cursor]);

  const activeGrid = useMemo(() => {
    if (!sim) return null;
    if (inPhase2 && sim.solutionGrid) return sim.solutionGrid;
    if (currentNode) return currentNode.gridAfter;
    return sim.initialGrid;
  }, [sim, inPhase2, currentNode]);

  const highlightSet = useMemo(() => {
    if (!currentNode || inPhase2) return new Set<number>();
    return new Set<number>(currentNode.highlightCells);
  }, [currentNode, inPhase2]);

  const tracedLoopCount = useMemo(() => {
    if (!sim || !inPhase2) return 0;
    return Math.min(sim.loopOrder.length, phase2Cursor * sim.loopChunkSize);
  }, [sim, inPhase2, phase2Cursor]);

  const loopHeadIdx = useMemo(() => {
    if (!sim || !inPhase2 || tracedLoopCount <= 0) return -1;
    return sim.loopOrder[tracedLoopCount - 1] ?? -1;
  }, [sim, inPhase2, tracedLoopCount]);

  // Canvas rendering for medium (32x32) and large (140x140) boards
  useEffect(() => {
    if (!sim || sim.isDetailed || !activeGrid) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const maxDim = Math.max(sim.rows, sim.cols);
    const cellSize = Math.max(5, Math.floor(640 / maxDim));
    const logicalW = sim.cols * cellSize;
    const logicalH = sim.rows * cellSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== logicalW * dpr || canvas.height !== logicalH * dpr) {
      canvas.width = logicalW * dpr;
      canvas.height = logicalH * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0c120e";
    ctx.fillRect(0, 0, logicalW, logicalH);

    if (cellSize >= 12) {
      ctx.strokeStyle = "rgba(30, 58, 95, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= sim.rows; i++) {
        const y = i * cellSize + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(logicalW, y);
      }
      for (let j = 0; j <= sim.cols; j++) {
        const x = j * cellSize + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, logicalH);
      }
      ctx.stroke();
    }

    const baseWidth = cellSize >= 12 ? Math.max(2.6, cellSize * 0.2) : 1.5;
    const tracedWidth = cellSize >= 12 ? Math.max(3.2, cellSize * 0.24) : 1.85;
    const dimWidth = cellSize >= 12 ? Math.max(2.0, cellSize * 0.14) : 1.2;
    const emphasisWidth = cellSize >= 12 ? Math.max(3.6, cellSize * 0.27) : 2.2;

    const isErrorNode =
      currentNode !== null &&
      !inPhase2 &&
      currentNode.outcome.startsWith("ERROR_");
    const totalLoop = Math.max(1, sim.loopOrder.length);

    for (let i = 0; i < sim.rows; i++) {
      const y = i * cellSize;
      for (let j = 0; j < sim.cols; j++) {
        const x = j * cellSize;
        const idx = i * sim.cols + j;
        const code = activeGrid[idx];
        const initCode = sim.initialGrid[idx];
        const isHighlighted = highlightSet.has(idx);

        if (isHighlighted) {
          ctx.fillStyle = isErrorNode
            ? "rgba(244, 63, 94, 0.45)"
            : "rgba(251, 191, 36, 0.40)";
          ctx.fillRect(x, y, cellSize, cellSize);
        }

        if (code === CODE_OBS) {
          if (cellSize >= 12) {
            const pad = Math.max(1.5, cellSize * 0.1);
            ctx.fillStyle = "#1e293b";
            ctx.fillRect(
              x + pad,
              y + pad,
              cellSize - pad * 2,
              cellSize - pad * 2,
            );
            const cx = x + cellSize * 0.5;
            const cy = y + cellSize * 0.5;
            ctx.beginPath();
            ctx.arc(cx, cy, cellSize * 0.26, 0, Math.PI * 2);
            ctx.fillStyle = "#0f172a";
            ctx.fill();
            ctx.strokeStyle = "#64748b";
            ctx.lineWidth = Math.max(1.2, cellSize * 0.07);
            ctx.stroke();
          } else {
            ctx.fillStyle = "#334155";
            ctx.fillRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
          }
          continue;
        }

        if (code === CODE_DOT) {
          if (cellSize >= 12) {
            const cx = x + cellSize * 0.5;
            const cy = y + cellSize * 0.5;
            ctx.beginPath();
            ctx.arc(cx, cy, cellSize * 0.14, 0, Math.PI * 2);
            ctx.fillStyle = isHighlighted
              ? "rgba(251, 191, 36, 0.85)"
              : "rgba(148, 163, 184, 0.28)";
            ctx.fill();
          } else {
            ctx.fillStyle = isHighlighted
              ? "rgba(251, 191, 36, 0.75)"
              : "rgba(148, 163, 184, 0.16)";
            ctx.fillRect(x + 1.5, y + 1.5, 2, 2);
          }
          continue;
        }

        if (isTraceCode(code)) {
          let color = "#38bdf8";
          let width = baseWidth;

          if (inPhase2 && sim.solutionGrid) {
            const lp = sim.cellLoopPos[idx];
            if (lp >= 0 && lp < tracedLoopCount) {
              color = getLoopGradientColor(lp, totalLoop);
              width = tracedWidth;
            } else {
              color = "#1e293b";
              width = dimWidth;
            }
          } else {
            // Search mode
            if (isHighlighted && isErrorNode) {
              color = "#fb7185";
              width = emphasisWidth;
            } else if (
              currentNode?.decision &&
              currentNode.decision.i === i &&
              currentNode.decision.j === j
            ) {
              color = "#fbbf24";
              width = emphasisWidth;
            } else if (initCode === code) {
              color = "#10b981";
            } else {
              color = "#38bdf8";
            }
          }

          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = "round";
          drawCanvasTrace(ctx, code, x, y, cellSize);
        }
      }
    }

    // Highlight MRV cell or loop tracer head
    if (!inPhase2 && currentNode?.mrvCell) {
      const mx = currentNode.mrvCell.j * cellSize;
      const my = currentNode.mrvCell.i * cellSize;
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = cellSize >= 12 ? 2.5 : 2;
      ctx.strokeRect(mx - 2, my - 2, cellSize + 4, cellSize + 4);
    }

    if (inPhase2 && loopHeadIdx >= 0) {
      const hi = Math.floor(loopHeadIdx / sim.cols);
      const hj = loopHeadIdx - hi * sim.cols;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(
        hj * cellSize + cellSize / 2,
        hi * cellSize + cellSize / 2,
        cellSize >= 12 ? Math.max(4, cellSize * 0.25) : 3.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }, [
    sim,
    activeGrid,
    currentNode,
    inPhase2,
    highlightSet,
    tracedLoopCount,
    loopHeadIdx,
  ]);

  const inputDims = useMemo(() => {
    if (!datasets.input) return null;
    const lines = datasets.input
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    if (lines.length === 0) return null;
    return { rows: lines.length, cols: lines[0].length };
  }, [datasets.input]);

  function handleDatasetChange(next: DatasetKey) {
    setIsPlaying(false);
    setDatasetKey(next);
    setCursor(0);
    setHoveredCell(null);
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(totalSteps, prev + 1));
  }

  function handleNextPrune() {
    if (!sim) return;
    setIsPlaying(false);
    const nextP = sim.pruneSteps.find((s) => s > cursor);
    if (nextP !== undefined) {
      setCursor(nextP);
    }
  }

  function handleSkipToLoop() {
    setIsPlaying(false);
    setCursor(Math.min(totalSteps, phase1Steps + 1));
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
  }

  function resolveCanvasCoords(e: MouseEvent<HTMLCanvasElement>) {
    if (!sim) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * sim.cols);
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * sim.rows);
    if (row < 0 || row >= sim.rows || col < 0 || col >= sim.cols) return null;
    return { i: row, j: col };
  }

  // Sample timeline bars (up to 70 buckets for 140x140 so it stays crisp and clickable)
  const timelineBuckets = useMemo(() => {
    if (!sim) return [];
    const maxBars = 70;
    const n = sim.nodes.length;
    if (n <= maxBars) {
      return sim.nodes.map((node) => ({
        startStep: node.stepIndex,
        endStep: node.stepIndex,
        maxDepth: node.depth,
        hasPrune: node.outcome.startsWith("ERROR_"),
        isComplete: node.outcome === "COMPLETO",
      }));
    }
    const bucketSize = Math.ceil(n / maxBars);
    const out: {
      startStep: number;
      endStep: number;
      maxDepth: number;
      hasPrune: boolean;
      isComplete: boolean;
    }[] = [];
    for (let s = 0; s < n; s += bucketSize) {
      const slice = sim.nodes.slice(s, Math.min(n, s + bucketSize));
      out.push({
        startStep: slice[0].stepIndex,
        endStep: slice[slice.length - 1].stepIndex,
        maxDepth: Math.max(...slice.map((x) => x.depth)),
        hasPrune: slice.some((x) => x.outcome.startsWith("ERROR_")),
        isComplete: slice.some((x) => x.outcome === "COMPLETO"),
      });
    }
    return out;
  }, [sim]);

  if (!sim || !activeGrid) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-slate-400">
        No se han podido cargar los datos de la Parte 2 del Día 09.
      </div>
    );
  }

  const nextPruneAvailable = sim.pruneSteps.some((s) => s > cursor);
  const currentMeta = currentNode ? outcomeMeta(currentNode.outcome) : null;
  const currentPrunes = currentNode?.cumulativePrunes ?? {
    zero: 0,
    subloop: 0,
    oddDoors: 0,
    disconn: 0,
    notSingle: 0,
  };
  const prunesSoFar =
    currentPrunes.zero +
    currentPrunes.subloop +
    currentPrunes.oddDoors +
    currentPrunes.disconn +
    currentPrunes.notSingle;

  const recentNodes = sim.nodes.slice(
    Math.max(0, phase1Cursor - 6),
    phase1Cursor,
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Panel de controles */}
      <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        {/* Fila 1: Dataset + Vista + Velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar tablero de entrada"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1"
          >
            {(
              [
                { key: "mini6", label: "6×6 (662k)" },
                { key: "example", label: "10×10 (ejemplo)" },
                ...(datasets.input
                  ? [
                      {
                        key: "input" as const,
                        label: inputDims
                          ? `${inputDims.rows}×${inputDims.cols} (sintético)`
                          : "Sintético",
                      },
                    ]
                  : []),
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={datasetKey === opt.key}
                onClick={() => handleDatasetChange(opt.key)}
                className={`min-h-8 rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === opt.key
                    ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Velocidad de reproducción"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1"
          >
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={speed === key}
                onClick={() => setSpeed(key)}
                className={`min-h-8 rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  speed === key
                    ? "bg-code/15 text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIGS[key].label}
              </button>
            ))}
          </div>
        </div>

        {/* Fila 2: Controles de reproducción + Stepper de 2 fases */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex min-h-9 min-w-24 items-center justify-center gap-1.5 rounded-xl bg-code px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true">
                {isActivePlaying ? "⏸" : isFinished ? "↻" : "▶"}
              </span>
              <span>
                {isActivePlaying
                  ? "Pausar"
                  : isFinished
                    ? "Repetir"
                    : "Iniciar"}
              </span>
            </button>

            <div className="inline-flex flex-wrap items-center rounded-xl border border-border/80 bg-background/60 p-0.5">
              <button
                type="button"
                onClick={handleStep}
                disabled={isFinished}
                className="inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg px-3 py-1 font-mono text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                {!inPhase2 ? "+1 nodo DFS" : "+1 tramo"}
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleNextPrune}
                disabled={isFinished || !nextPruneAvailable}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. poda
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleJumpEnd}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-surface-elevated hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Final
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleReset}
                disabled={cursor === 0}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-surface-elevated hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Reiniciar
              </button>
            </div>
          </div>

          {/* Stepper de fases del código Python */}
          <div
            role="group"
            aria-label="Fases de la Parte 2"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <button
              type="button"
              onClick={handleReset}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                !inPhase2
                  ? "bg-code/15 text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                  inPhase2
                    ? "bg-code/20 text-code"
                    : "bg-code text-slate-950"
                }`}
              >
                {inPhase2 ? "✓" : "1"}
              </span>
              <span>DFS + MRV</span>
              <span className="min-w-[4.5rem] text-right text-[11px] tabular-nums text-slate-400">
                {NUMBER_FORMATTER.format(phase1Cursor)}/
                {NUMBER_FORMATTER.format(phase1Steps)}
              </span>
            </button>

            <span aria-hidden="true" className="px-0.5 text-slate-600">
              →
            </span>

            <button
              type="button"
              onClick={handleSkipToLoop}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                inPhase2
                  ? "bg-star/15 text-foreground ring-1 ring-star/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                  isFinished
                    ? "bg-code/20 text-code"
                    : inPhase2
                      ? "bg-star text-slate-950"
                      : "bg-surface-elevated text-slate-400"
                }`}
              >
                {isFinished ? "✓" : "2"}
              </span>
              <span>es_unico_circuito</span>
              <span className="min-w-[6.5rem] text-right text-[11px] tabular-nums text-slate-400">
                {NUMBER_FORMATTER.format(tracedLoopCount)}/
                {NUMBER_FORMATTER.format(sim.totalValid)}
              </span>
            </button>
          </div>
        </div>

        {/* Fila 3: Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              Progreso:{" "}
              <span className="font-semibold text-foreground">
                {NUMBER_FORMATTER.format(cursor)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(totalSteps)} pasos
            </label>
            <span className="text-slate-400">
              {NUMBER_FORMATTER.format(sim.totalValid)} casillas válidas ·{" "}
              <span className="text-rose-300">
                {NUMBER_FORMATTER.format(prunesSoFar)} podas
              </span>{" "}
              · prof. máx. {sim.maxDepth}
            </span>
          </div>
          <progress
            id={`${baseId}-progress`}
            value={cursor}
            max={Math.max(1, totalSteps)}
            className="aoc-progress h-1.5 w-full"
          />
        </div>
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {/* KPI 1: Tiempo total */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex min-h-5 items-center justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Tiempo placa completa
            </p>
            {isFinished ? (
              <span className="shrink-0 rounded-full border border-code/40 bg-code/15 px-2 py-0.5 font-mono text-[10px] text-code">
                Ciclo único ✓
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold tabular-nums text-star">
              {inPhase2 || currentNode?.outcome === "COMPLETO"
                ? NUMBER_FORMATTER.format(sim.finalPrintTime)
                : "—"}
            </span>
            {inPhase2 || currentNode?.outcome === "COMPLETO" ? (
              <span className="font-mono text-xs text-slate-400">µs</span>
            ) : null}
          </div>
          <p className="mt-1 min-h-8 text-xs tabular-nums text-slate-400">
            {inPhase2
              ? `Ciclo cerrado: ${NUMBER_FORMATTER.format(tracedLoopCount)} / ${NUMBER_FORMATTER.format(sim.totalValid)} pistas.`
              : "Buscando asignación sin subbucles que conecte todas las casillas."}
          </p>
        </div>

        {/* KPI 2: Estado de la pila DFS */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="min-h-5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Árbol DFS (pila / profundidad)
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-code">
              prof. {currentNode ? currentNode.depth : 0}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              · pila: {currentNode ? currentNode.stackSizeAfter : 1}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs tabular-nums text-slate-400">
            {currentNode
              ? `Propagadas por cola: +${NUMBER_FORMATTER.format(currentNode.propagatedCount)} · quedan ${NUMBER_FORMATTER.format(currentNode.remainingDots)} '.'`
              : `${sim.nodes.length} nodos totales · ${sim.branchCount} ramificaciones MRV.`}
          </p>
        </div>

        {/* KPI 3: Podas acumuladas */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="min-h-5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Podas / Backtracking
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-rose-300">
              {NUMBER_FORMATTER.format(prunesSoFar)}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              / {NUMBER_FORMATTER.format(sim.totalPrunes)} totales
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs tabular-nums text-slate-400">
            Subbucles: {currentPrunes.subloop} · Descon.: {currentPrunes.disconn}{" "}
            · 0 opc.: {currentPrunes.zero}
          </p>
        </div>
      </div>

      {/* Área principal: Placa PCB + Inspector de DFS/Podas */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
        {/* Placa PCB */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Placa PCB · {sim.rows}×{sim.cols}
              </span>
              {currentMeta && !inPhase2 ? (
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${currentMeta.badgeClass}`}
                >
                  {currentMeta.short}
                </span>
              ) : inPhase2 ? (
                <span className="rounded-full border border-star/40 bg-star/15 px-2 py-0.5 font-mono text-[11px] text-star">
                  Trazando ciclo único
                </span>
              ) : null}
            </div>
            <span className="font-mono text-xs text-slate-400">
              {hoveredCell
                ? `(${hoveredCell.i}, ${hoveredCell.j}) · ${CODE_TO_CHAR[activeGrid[hoveredCell.i * sim.cols + hoveredCell.j]]}`
                : inPhase2
                  ? `${NUMBER_FORMATTER.format(tracedLoopCount)} / ${NUMBER_FORMATTER.format(sim.totalValid)} casillas`
                  : currentNode?.decision
                    ? `Rama: (${currentNode.decision.i}, ${currentNode.decision.j}) = ${currentNode.decision.tile}`
                    : "Estado inicial"}
            </span>
          </div>

          <div className="relative flex items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-3">
            {sim.isDetailed ? (
              <svg
                viewBox={`0 0 ${sim.cols * 100} ${sim.rows * 100}`}
                className="h-auto max-h-[520px] w-full max-w-[520px] select-none"
                role="img"
                aria-label={`Placa PCB Parte 2 de ${sim.rows} por ${sim.cols}`}
                onMouseLeave={() => setHoveredCell(null)}
              >
                {Array.from({ length: sim.rows }, (_, i) =>
                  Array.from({ length: sim.cols }, (_, j) => {
                    const idx = i * sim.cols + j;
                    const code = activeGrid[idx];
                    const initCode = sim.initialGrid[idx];
                    const isHighlighted = highlightSet.has(idx);
                    const isError =
                      currentNode !== null &&
                      !inPhase2 &&
                      currentNode.outcome.startsWith("ERROR_");
                    const isDecision =
                      !inPhase2 &&
                      currentNode?.decision?.i === i &&
                      currentNode?.decision?.j === j;
                    const isMrv =
                      !inPhase2 &&
                      currentNode?.mrvCell?.i === i &&
                      currentNode?.mrvCell?.j === j;
                    const lp = sim.cellLoopPos[idx];
                    const isTraced = inPhase2 && lp >= 0 && lp < tracedLoopCount;
                    const isLoopHead = inPhase2 && idx === loopHeadIdx;

                    let bg = "#0c1829";
                    if (code === CODE_OBS) bg = "#1e293b";
                    else if (isHighlighted && isError)
                      bg = "rgba(244, 63, 94, 0.25)";
                    else if (isMrv) bg = "rgba(251, 191, 36, 0.22)";
                    else if (isDecision) bg = "rgba(56, 189, 248, 0.20)";

                    let strokeColor = "#38bdf8";
                    if (isTraceCode(code)) {
                      if (inPhase2) {
                        strokeColor = isTraced
                          ? getLoopGradientColor(lp, sim.loopOrder.length)
                          : "#1e293b";
                      } else {
                        if (isHighlighted && isError) strokeColor = "#fb7185";
                        else if (isDecision) strokeColor = "#fbbf24";
                        else if (initCode === code) strokeColor = "#34d399";
                        else strokeColor = "#38bdf8";
                      }
                    }

                    return (
                      <g
                        key={`${i}-${j}`}
                        transform={`translate(${j * 100}, ${i * 100})`}
                        onMouseEnter={() => setHoveredCell({ i, j })}
                      >
                        <rect
                          x={2}
                          y={2}
                          width={96}
                          height={96}
                          rx={10}
                          fill={bg}
                          stroke={
                            isLoopHead
                              ? "#ffffff"
                              : isMrv
                                ? "#fbbf24"
                                : isHighlighted && isError
                                  ? "#fb7185"
                                  : "#1a2a42"
                          }
                          strokeWidth={
                            isLoopHead || isMrv || (isHighlighted && isError)
                              ? 5
                              : 2
                          }
                        />

                        {code === CODE_OBS ? (
                          <g>
                            <circle
                              cx={50}
                              cy={50}
                              r={26}
                              fill="#0f172a"
                              stroke="#64748b"
                              strokeWidth={5}
                            />
                            <line
                              x1={37}
                              y1={37}
                              x2={63}
                              y2={63}
                              stroke="#64748b"
                              strokeWidth={5}
                              strokeLinecap="round"
                            />
                            <line
                              x1={63}
                              y1={37}
                              x2={37}
                              y2={63}
                              stroke="#64748b"
                              strokeWidth={5}
                              strokeLinecap="round"
                            />
                          </g>
                        ) : code === CODE_DOT ? (
                          <g>
                            <circle
                              cx={50}
                              cy={50}
                              r={isMrv ? 18 : 12}
                              fill="none"
                              stroke={isMrv ? "#fbbf24" : "#475569"}
                              strokeWidth={isMrv ? 5 : 3}
                              strokeDasharray="6 6"
                            />
                            {isMrv ? (
                              <text
                                x={50}
                                y={58}
                                textAnchor="middle"
                                fontSize={26}
                                fontWeight={800}
                                fill="#fbbf24"
                                className="font-mono"
                              >
                                ?
                              </text>
                            ) : (
                              <circle cx={50} cy={50} r={4} fill="#64748b" />
                            )}
                          </g>
                        ) : isTraceCode(code) ? (
                          <g>
                            <path
                              d={getTraceSvgPath(
                                CODE_TO_CHAR[code] as TraceTile,
                              )}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth={18}
                              strokeLinecap="round"
                            />
                            <path
                              d={getTraceSvgPath(
                                CODE_TO_CHAR[code] as TraceTile,
                              )}
                              fill="none"
                              stroke="#ffffff"
                              strokeOpacity={0.18}
                              strokeWidth={5}
                              strokeLinecap="round"
                            />
                            {isLoopHead ? (
                              <circle
                                cx={50}
                                cy={50}
                                r={14}
                                fill="#ffffff"
                                stroke="#0c120e"
                                strokeWidth={4}
                              />
                            ) : null}
                          </g>
                        ) : null}
                      </g>
                    );
                  }),
                )}
              </svg>
            ) : (
              <canvas
                ref={canvasRef}
                className="h-auto max-h-[560px] w-full max-w-[560px] cursor-crosshair rounded-lg"
                onMouseMove={(e) => setHoveredCell(resolveCanvasCoords(e))}
                onMouseLeave={() => setHoveredCell(null)}
              />
            )}
          </div>

          {/* Leyenda */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            {inPhase2 ? (
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-20 rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-fuchsia-400" />
                Orden continuo a lo largo del único circuito cerrado (1 ciclo de{" "}
                {NUMBER_FORMATTER.format(sim.totalValid)} casillas)
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  Inicial
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                  Propagada / rama
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  Celda MRV / decisión
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                  Poda (subbucle / error)
                </span>
              </>
            )}
          </div>
        </div>

        {/* Panel derecho: Inspector de propagar_y_buscar_mrv + Pila DFS */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="border-b border-border/60 pb-3">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-code">
              propagar_y_buscar_mrv(actual)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {inPhase2
                ? "Fase 2: verificando es_unico_circuito()"
                : currentNode
                  ? `Nodo #${currentNode.stepIndex} · Profundidad ${currentNode.depth}`
                  : "Pulsa Iniciar o +1 nodo DFS para empezar"}
            </p>
          </div>

          {/* Estado actual */}
          {currentNode && currentMeta ? (
            <div
              className={`rounded-xl border px-3 py-2.5 font-mono text-xs font-semibold ${currentMeta.badgeClass}`}
            >
              {currentMeta.label}
            </div>
          ) : null}

          {/* Los 4 filtros de poda reales de solution.py */}
          <div className="flex flex-col gap-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Chequeos de poda en este nodo
            </p>
            {(
              [
                {
                  label: "1. Propagación (cola)",
                  fail: "ERROR_ZERO",
                  order: 1,
                },
                {
                  label: "2. Sin subbucles cerrados",
                  fail: "ERROR_SUBLOOP",
                  order: 2,
                },
                {
                  label: "3. Puertas pares en '.'",
                  fail: "ERROR_ODD_DOORS",
                  order: 3,
                },
                {
                  label: "4. Conectividad global",
                  fail: "ERROR_DISCONN",
                  order: 4,
                },
              ] as const
            ).map((chk) => {
              let status: "idle" | "ok" | "fail" | "skip" = "idle";
              if (currentNode) {
                const failOrder =
                  currentNode.outcome === "ERROR_ZERO"
                    ? 1
                    : currentNode.outcome === "ERROR_SUBLOOP"
                      ? 2
                      : currentNode.outcome === "ERROR_ODD_DOORS"
                        ? 3
                        : currentNode.outcome === "ERROR_DISCONN"
                          ? 4
                          : 99;
                if (currentNode.outcome === chk.fail) status = "fail";
                else if (chk.order < failOrder) status = "ok";
                else status = "skip";
              }
              return (
                <div
                  key={chk.label}
                  className="flex items-center justify-between rounded-lg border border-border/60 bg-background/50 px-2.5 py-1.5 font-mono text-xs"
                >
                  <span className="text-slate-300">{chk.label}</span>
                  <span
                    className={
                      status === "ok"
                        ? "text-emerald-300"
                        : status === "fail"
                          ? "font-bold text-rose-400"
                          : "text-slate-500"
                    }
                  >
                    {status === "ok"
                      ? "✓ OK"
                      : status === "fail"
                        ? "✕ PODA"
                        : "—"}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Celda MRV elegida para ramificar */}
          {currentNode?.mrvCell && !inPhase2 ? (
            <div className="flex flex-col gap-2 rounded-xl border border-star/35 bg-star/10 p-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="font-semibold text-star">
                  MRV: ({currentNode.mrvCell.i}, {currentNode.mrvCell.j})
                </span>
                <span className="text-[11px] text-slate-300">
                  ({currentNode.mrvCell.options.length} opc., -
                  {currentNode.mrvCell.requiredCount} oblig.)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {currentNode.mrvCell.options.map((op, idx) => {
                  const isNextPop =
                    idx === currentNode.mrvCell!.options.length - 1;
                  return (
                    <span
                      key={op}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-xs ${
                        isNextPop
                          ? "border-code/60 bg-code/20 text-code"
                          : "border-border bg-background/70 text-slate-300"
                      }`}
                    >
                      <MiniTileGlyph
                        tile={op}
                        size={16}
                        stroke={isNextPop ? "#34d399" : "#94a3b8"}
                      />
                      <span className="font-bold">{op}</span>
                      {isNextPop ? (
                        <span className="text-[10px]">sig. pop</span>
                      ) : null}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Registro reciente de decisiones / podas */}
          <div className="flex flex-col gap-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Últimos nodos DFS (clic para saltar)
            </p>
            <div className="flex flex-col gap-1">
              {recentNodes.length === 0 ? (
                <p className="rounded-lg border border-border/50 bg-background/40 px-2.5 py-2 text-xs text-slate-500">
                  Aún no se ha desapilado ningún nodo.
                </p>
              ) : (
                recentNodes
                  .slice()
                  .reverse()
                  .map((n) => {
                    const meta = outcomeMeta(n.outcome);
                    const isErr = n.outcome.startsWith("ERROR_");
                    return (
                      <button
                        key={n.stepIndex}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setCursor(n.stepIndex);
                        }}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors ${
                          n.stepIndex === phase1Cursor && !inPhase2
                            ? "border-code/50 bg-surface-elevated text-foreground"
                            : "border-border/50 bg-background/40 text-slate-300 hover:border-border"
                        }`}
                      >
                        <span className="truncate">
                          #{n.stepIndex}{" "}
                          {n.decision
                            ? `(${n.decision.i},${n.decision.j})=${n.decision.tile}`
                            : "raíz"}
                        </span>
                        <span
                          className={
                            isErr
                              ? "shrink-0 text-rose-400"
                              : n.outcome === "COMPLETO"
                                ? "shrink-0 text-code"
                                : "shrink-0 text-sky-300"
                          }
                        >
                          {meta.short}
                        </span>
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Timeline de profundidad DFS y podas */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
              Perfil de búsqueda DFS (profundidad y podas)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Haz clic en cualquier tramo para saltar a ese momento de la
              búsqueda. Las barras rosas contienen retrocesos (backtracking).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
            {TRACE_TILES.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background/60 px-2 py-0.5"
              >
                <span className="font-bold text-code">{t}</span>
                <span>{TILE_TIMES[t]}µs</span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-200">
                  {NUMBER_FORMATTER.format(sim.finalTileCounts[t])}
                </span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex h-20 items-end gap-0.5 rounded-xl border border-border/70 bg-background/60 p-2">
          {timelineBuckets.map((b) => {
            const pct = Math.max(
              10,
              Math.round((b.maxDepth / Math.max(1, sim.maxDepth)) * 100),
            );
            const isReached = phase1Cursor >= b.startStep;
            const isActive =
              !inPhase2 &&
              phase1Cursor >= b.startStep &&
              phase1Cursor <= b.endStep;
            const color = b.isComplete
              ? "#34d399"
              : b.hasPrune
                ? "#fb7185"
                : "#38bdf8";

            return (
              <button
                key={b.startStep}
                type="button"
                title={`Nodos #${b.startStep}–#${b.endStep} · prof. máx. ${b.maxDepth}${b.hasPrune ? " · con podas" : ""}`}
                onClick={() => {
                  setIsPlaying(false);
                  setCursor(b.endStep);
                }}
                className="group flex h-full flex-1 items-end focus-visible:outline-1 focus-visible:outline-code"
              >
                <span
                  className="block w-full rounded-t-sm transition-all"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: isActive ? "#fbbf24" : color,
                    opacity: isActive ? 1 : isReached ? 0.9 : 0.3,
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
