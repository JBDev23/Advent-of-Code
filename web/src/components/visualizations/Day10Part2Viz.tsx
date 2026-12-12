"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day10Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "mini" | "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface Coord {
  r: number;
  c: number;
}

interface RegionPlan {
  index: number;
  rows: number;
  cols: number;
  grid: string[];
  initialRobots: Coord[];
  shelters: Coord[];
  distToShelter: Int32Array; // -1 if unreachable/wall
  maxDistToShelter: number;
  regionDist: number; // optimal g
  astarPops: number;
  broadcastSeq: string; // e.g. "RRRRDLLLL..."
  startStep: number;
  astarStartStep: number;
  broadcastStartStep: number;
  endStep: number;
  productAfterRegion: number;
}

type StepKind =
  | {
      type: "bfs_dist";
      regionIndex: number;
      waveDist: number;
      revealedCount: number;
      maxWaveDist: number;
    }
  | {
      type: "astar";
      regionIndex: number;
      popNumber: number;
      f: number;
      h: number;
      g: number;
      heapSize: number;
      visitedSize: number;
      robots: Coord[];
      foundGoal: boolean;
    }
  | {
      type: "broadcast";
      regionIndex: number;
      instIndex: number; // 1..g
      dirChar: string;
      robots: Coord[];
      movedFlags: boolean[];
      arrivedAll: boolean;
    };

interface SimulationData {
  regions: RegionPlan[];
  steps: StepKind[];
  finalProduct: number;
}

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

const SPEED_CONFIG: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1x", intervalMs: 180, batchSize: 1 },
  "4x": { label: "4x", intervalMs: 75, batchSize: 2 },
  "25x": { label: "25x", intervalMs: 32, batchSize: 6 },
  turbo: { label: "Turbo", intervalMs: 16, batchSize: 20 },
};

const MINI_PRESET = [
  "###########",
  "#@..#..@..#",
  "#.#.#.###.#",
  "#...#.....#",
  "###.#.###.#",
  "#..S#...S.#",
  "###########",
].join("\n");

const FALLBACK_EXAMPLE = [
  "###################",
  "#@#...#@....#@....#",
  "#.#.#.#.###.#.#####",
  "#...#.#.#.#.#.#...#",
  "#.#####.#.#.#.#.#.#",
  "#....S#...#S#...#S#",
  "###################",
  "",
  "#########################",
  "#@..#.#@....#@..#.#@....#",
  "#.###.#.#####.#.#.#####.#",
  "#.....#.#...#.#.#.#.#...#",
  "#####.#.#.###.###.#.#.###",
  "#....S#....S#....S#....S#",
  "#########################",
  "",
  "#########################",
  "#@..#...#@....#.#@......#",
  "#.#.#.#.#.#####.#.#.#####",
  "#.#...#.#.#.....#.#.....#",
  "#.#######.#.###.#.#####.#",
  "#...#...#.#...#.#.#...#.#",
  "#.#.#.###.###.#.#.###.#.#",
  "#.#....S#.....#S#...#..S#",
  "#########################",
].join("\n");

const DIRS: readonly { dr: number; dc: number; char: string }[] = [
  { dr: -1, dc: 0, char: "U" },
  { dr: 1, dc: 0, char: "D" },
  { dr: 0, dc: -1, char: "L" },
  { dr: 0, dc: 1, char: "R" },
];

interface HeapNode {
  f: number;
  h: number;
  g: number;
  stateIdx: number;
}

class MinHeap {
  private data: HeapNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(node: HeapNode): void {
    this.data.push(node);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): HeapNode | undefined {
    const n = this.data.length;
    if (n === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (n > 1) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private less(a: HeapNode, b: HeapNode): boolean {
    if (a.f !== b.f) return a.f < b.f;
    if (a.h !== b.h) return a.h < b.h;
    return a.g < b.g;
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.less(this.data[idx], this.data[parent])) {
        const tmp = this.data[idx];
        this.data[idx] = this.data[parent];
        this.data[parent] = tmp;
        idx = parent;
      } else {
        break;
      }
    }
  }

  private sinkDown(idx: number): void {
    const n = this.data.length;
    while (true) {
      let best = idx;
      const left = idx * 2 + 1;
      const right = idx * 2 + 2;
      if (left < n && this.less(this.data[left], this.data[best])) {
        best = left;
      }
      if (right < n && this.less(this.data[right], this.data[best])) {
        best = right;
      }
      if (best === idx) break;
      const tmp = this.data[idx];
      this.data[idx] = this.data[best];
      this.data[best] = tmp;
      idx = best;
    }
  }
}

function encodeCoords(flatCoords: Uint16Array, offset: number, count: number): string {
  // Fast compact string key for robot tuple
  let s = "";
  for (let i = 0; i < count; i++) {
    s += String.fromCharCode(flatCoords[offset + i]);
  }
  return s;
}

function buildSimulation(raw: string): SimulationData {
  const regionBlocks = raw
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((block) =>
      block
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter((line) => line.length > 0),
    )
    .filter((lines) => lines.length > 0);

  const regions: RegionPlan[] = [];
  const steps: StepKind[] = [];
  let runningProduct = 1;

  for (let regIdx = 0; regIdx < regionBlocks.length; regIdx++) {
    const grid = regionBlocks[regIdx];
    const rows = grid.length;
    const cols = grid[0]?.length ?? 0;

    const initialRobots: Coord[] = [];
    const shelters: Coord[] = [];
    const distToShelter = new Int32Array(rows * cols).fill(-1);
    const bfsQueue: number[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = grid[r][c];
        if (ch === "@") {
          initialRobots.push({ r, c });
        } else if (ch === "S") {
          shelters.push({ r, c });
          const key = r * cols + c;
          distToShelter[key] = 0;
          bfsQueue.push(key);
        }
      }
    }

    // Phase 1: Multi-source BFS from shelters -> dist_a_S
    let head = 0;
    let maxWaveDist = 0;
    const waveCounts = new Map<number, number>();
    waveCounts.set(0, bfsQueue.length);

    while (head < bfsQueue.length) {
      const key = bfsQueue[head++];
      const r = Math.floor(key / cols);
      const c = key % cols;
      const d = distToShelter[key];

      for (const { dr, dc } of DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc] !== "#") {
          const nKey = nr * cols + nc;
          if (distToShelter[nKey] === -1) {
            const nd = d + 1;
            distToShelter[nKey] = nd;
            if (nd > maxWaveDist) maxWaveDist = nd;
            waveCounts.set(nd, (waveCounts.get(nd) ?? 0) + 1);
            bfsQueue.push(nKey);
          }
        }
      }
    }

    const startStep = steps.length;
    // Emit BFS wave keyframes (sampled if maxWaveDist is large)
    const bfsStride = Math.max(1, Math.ceil(maxWaveDist / 24));
    let cumulativeRevealed = 0;
    for (let w = 0; w <= maxWaveDist; w++) {
      cumulativeRevealed += waveCounts.get(w) ?? 0;
      if (w % bfsStride === 0 || w === maxWaveDist) {
        steps.push({
          type: "bfs_dist",
          regionIndex: regIdx,
          waveDist: w,
          revealedCount: cumulativeRevealed,
          maxWaveDist,
        });
      }
    }

    // Phase 2: A* on joint robot states
    const astarStartStep = steps.length;
    const numRobots = initialRobots.length;
    const statesFlat: number[] = [];
    const parentStateIdx: number[] = [];
    const parentDirChar: string[] = [];

    for (let i = 0; i < numRobots; i++) {
      statesFlat.push(initialRobots[i].r * cols + initialRobots[i].c);
    }
    parentStateIdx.push(-1);
    parentDirChar.push("");

    let hInitial = 0;
    for (let i = 0; i < numRobots; i++) {
      const d = distToShelter[statesFlat[i]];
      if (d > hInitial) hInitial = d;
    }

    const heap = new MinHeap();
    heap.push({ f: hInitial, h: hInitial, g: 0, stateIdx: 0 });
    const visited = new Set<string>();

    let pops = 0;
    let goalStateIdx = 0;
    let optimalG = 0;
    const tempNext = new Uint16Array(numRobots);

    // Collect A* keyframes (we cap at ~120 snapshots per region using stride)
    const astarSnapshots: Omit<Extract<StepKind, { type: "astar" }>, "type">[] = [];

    // Helper to extract Coord[] from stateIdx
    const extractCoords = (stateIdx: number): Coord[] => {
      const base = stateIdx * numRobots;
      const out: Coord[] = new Array(numRobots);
      for (let i = 0; i < numRobots; i++) {
        const k = statesFlat[base + i];
        out[i] = { r: Math.floor(k / cols), c: k % cols };
      }
      return out;
    };

    while (heap.size > 0) {
      const node = heap.pop()!;
      const base = node.stateIdx * numRobots;
      let key = "";
      for (let i = 0; i < numRobots; i++) {
        key += String.fromCharCode(statesFlat[base + i]);
      }
      if (visited.has(key)) continue;
      visited.add(key);
      pops++;

      const isGoal = node.h === 0;

      // Record first 8 pops, then sample geometrically/sparsely, always keeping goal
      if (pops <= 8 || pops % 250 === 0 || isGoal) {
        astarSnapshots.push({
          regionIndex: regIdx,
          popNumber: pops,
          f: node.f,
          h: node.h,
          g: node.g,
          heapSize: heap.size,
          visitedSize: visited.size,
          robots: extractCoords(node.stateIdx),
          foundGoal: isGoal,
        });
      }

      if (isGoal) {
        goalStateIdx = node.stateIdx;
        optimalG = node.g;
        break;
      }

      for (const { dr, dc, char } of DIRS) {
        let newH = 0;
        for (let i = 0; i < numRobots; i++) {
          const k = statesFlat[base + i];
          const r = Math.floor(k / cols);
          const c = k % cols;
          const nr = r + dr;
          const nc = c + dc;
          let nk = k;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc] !== "#") {
            nk = nr * cols + nc;
          }
          tempNext[i] = nk;
          const d = distToShelter[nk];
          if (d > newH) newH = d;
        }

        const nextKey = encodeCoords(tempNext, 0, numRobots);
        if (!visited.has(nextKey)) {
          const nextIdx = parentStateIdx.length;
          for (let i = 0; i < numRobots; i++) {
            statesFlat.push(tempNext[i]);
          }
          parentStateIdx.push(node.stateIdx);
          parentDirChar.push(char);
          const newG = node.g + 1;
          heap.push({ f: newG + newH, h: newH, g: newG, stateIdx: nextIdx });
        }
      }
    }

    // Thin astarSnapshots to at most 80 frames if huge, preserving first & last
    const maxAstarFrames = 80;
    if (astarSnapshots.length > maxAstarFrames) {
      const stride = Math.ceil(astarSnapshots.length / maxAstarFrames);
      for (let i = 0; i < astarSnapshots.length; i++) {
        if (i === 0 || i === astarSnapshots.length - 1 || i % stride === 0) {
          steps.push({ type: "astar", ...astarSnapshots[i] });
        }
      }
    } else {
      for (const snap of astarSnapshots) {
        steps.push({ type: "astar", ...snap });
      }
    }

    // Reconstruct optimal broadcast sequence
    const seqReversed: string[] = [];
    const stateChainReversed: number[] = [];
    let cur = goalStateIdx;
    while (cur > 0) {
      stateChainReversed.push(cur);
      seqReversed.push(parentDirChar[cur]);
      cur = parentStateIdx[cur];
    }
    const broadcastSeq = seqReversed.reverse().join("");
    const stateChain = stateChainReversed.reverse();

    // Phase 3: Broadcast playback step-by-step (start with instIndex 0 at initialRobots)
    const broadcastStartStep = steps.length;
    steps.push({
      type: "broadcast",
      regionIndex: regIdx,
      instIndex: 0,
      dirChar: "",
      robots: initialRobots,
      movedFlags: initialRobots.map(() => false),
      arrivedAll: false,
    });
    let prevCoords = initialRobots;
    for (let idx = 0; idx < stateChain.length; idx++) {
      const nextCoords = extractCoords(stateChain[idx]);
      const movedFlags = nextCoords.map(
        (p, rIdx) => p.r !== prevCoords[rIdx].r || p.c !== prevCoords[rIdx].c,
      );
      steps.push({
        type: "broadcast",
        regionIndex: regIdx,
        instIndex: idx + 1,
        dirChar: broadcastSeq[idx] ?? "",
        robots: nextCoords,
        movedFlags,
        arrivedAll: idx === stateChain.length - 1,
      });
      prevCoords = nextCoords;
    }

    runningProduct *= optimalG;
    const endStep = Math.max(startStep, steps.length - 1);

    regions.push({
      index: regIdx,
      rows,
      cols,
      grid,
      initialRobots,
      shelters,
      distToShelter,
      maxDistToShelter: maxWaveDist,
      regionDist: optimalG,
      astarPops: pops,
      broadcastSeq,
      startStep,
      astarStartStep,
      broadcastStartStep,
      endStep,
      productAfterRegion: runningProduct,
    });
  }

  return {
    regions,
    steps,
    finalProduct: regions.length > 0 ? runningProduct : 0,
  };
}

export function Day10Part2Viz({ datasets }: Day10Part2VizProps) {
  const baseId = useId();
  const hasInput = Boolean(datasets.input && datasets.input.trim().length > 0);
  const inputRegionCount = useMemo(() => {
    if (!datasets.input || !datasets.input.trim()) return 0;
    return datasets.input
      .trim()
      .split(/\r?\n\s*\r?\n/)
      .filter((r) => r.trim().length > 0).length;
  }, [datasets.input]);
  const exampleRaw =
    datasets.example && datasets.example.trim().length > 0
      ? datasets.example
      : FALLBACK_EXAMPLE;

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("example");
  const [speedKey, setSpeedKey] = useState<SpeedKey>("4x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [hoveredCell, setHoveredCell] = useState<Coord | null>(null);
  const timerRef = useRef<number | null>(null);

  const rawData = useMemo(() => {
    if (datasetKey === "mini") return MINI_PRESET;
    if (datasetKey === "input" && hasInput && datasets.input) {
      return datasets.input;
    }
    return exampleRaw;
  }, [datasetKey, hasInput, datasets.input, exampleRaw]);

  const sim = useMemo(() => buildSimulation(rawData), [rawData]);
  const totalSteps = sim.steps.length;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;

  function handleSelectDataset(nextKey: DatasetKey) {
    setIsPlaying(false);
    setCursor(0);
    setHoveredCell(null);
    setDatasetKey(nextKey);
  }

  useEffect(() => {
    if (!isPlaying) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const cfg = SPEED_CONFIG[speedKey];
    timerRef.current = window.setInterval(() => {
      setCursor((prev) => {
        const curStep = prev > 0 ? sim.steps[prev - 1] : null;
        const nextStep = sim.steps[prev] ?? null;
        const inBroadcast =
          curStep?.type === "broadcast" || nextStep?.type === "broadcast";
        const stepDelta =
          inBroadcast && speedKey !== "turbo" ? 1 : cfg.batchSize;
        const next = prev + stepDelta;
        if (next >= totalSteps) {
          setIsPlaying(false);
          return totalSteps;
        }
        return next;
      });
    }, cfg.intervalMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, speedKey, totalSteps, sim.steps]);

  const activeStepIndex = cursor > 0 ? Math.min(cursor - 1, totalSteps - 1) : -1;
  const activeStep = activeStepIndex >= 0 ? sim.steps[activeStepIndex] : null;
  const activeRegionIndex = activeStep ? activeStep.regionIndex : 0;
  const activeRegion = sim.regions[activeRegionIndex] ?? sim.regions[0];

  // Running product across completed regions
  let completedProduct = 1;
  let hasCompletedAnyRegion = false;
  for (const reg of sim.regions) {
    if (cursor > reg.endStep) {
      completedProduct *= reg.regionDist;
      hasCompletedAnyRegion = true;
    }
  }

  // Current robot positions & sheltered count
  const currentRobots: Coord[] = useMemo(() => {
    if (!activeRegion) return [];
    if (!activeStep) return activeRegion.initialRobots;
    if (activeStep.type === "astar" || activeStep.type === "broadcast") {
      return activeStep.robots;
    }
    return activeRegion.initialRobots;
  }, [activeRegion, activeStep]);

  const shelteredCount = useMemo(() => {
    if (!activeRegion) return 0;
    let count = 0;
    for (const rob of currentRobots) {
      if (activeRegion.grid[rob.r]?.[rob.c] === "S") count++;
    }
    return count;
  }, [activeRegion, currentRobots]);

  // Transport handlers
  function handleTogglePlay() {
    if (totalSteps === 0) return;
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStepForward() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(totalSteps, prev + 1));
  }

  function handleJumpToPhase(target: "astar" | "broadcast") {
    if (!activeRegion) return;
    setIsPlaying(false);
    if (target === "astar") {
      setCursor(activeRegion.astarStartStep + 1);
    } else {
      setCursor(activeRegion.broadcastStartStep + 1);
    }
  }

  function handleJumpNextRegion() {
    setIsPlaying(false);
    const nextReg = sim.regions[activeRegionIndex + 1];
    if (nextReg) {
      setCursor(nextReg.startStep + 1);
    } else {
      setCursor(totalSteps);
    }
  }

  function handleJumpToRegion(regionIdx: number) {
    setIsPlaying(false);
    const target = sim.regions[regionIdx];
    if (!target) return;
    setCursor(target.startStep + 1);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
  }

  const rows = activeRegion?.rows ?? 0;
  const cols = activeRegion?.cols ?? 0;
  const cellSize = cols > 60 ? 12 : cols > 30 ? 18 : 26;
  const svgWidth = Math.max(1, cols * cellSize);
  const svgHeight = Math.max(1, rows * cellSize);

  const revealedWaveLimit =
    activeStep?.type === "bfs_dist"
      ? activeStep.waveDist
      : activeRegion
        ? activeRegion.maxDistToShelter
        : 0;

  const occupiedByRobotSet = useMemo(() => {
    const s = new Set<number>();
    for (const rob of currentRobots) {
      s.add(rob.r * cols + rob.c);
    }
    return s;
  }, [currentRobots, cols]);

  const hoveredInfo = useMemo(() => {
    if (!hoveredCell || !activeRegion) return null;
    const ch = activeRegion.grid[hoveredCell.r]?.[hoveredCell.c] ?? ".";
    const d = activeRegion.distToShelter[hoveredCell.r * cols + hoveredCell.c];
    return {
      ...hoveredCell,
      ch,
      distToS: d >= 0 && d <= revealedWaveLimit ? d : null,
    };
  }, [hoveredCell, activeRegion, cols, revealedWaveLimit]);

  const isPhase1 = !activeStep || activeStep.type === "bfs_dist";
  const isPhase2 = activeStep?.type === "astar";
  const isPhase3 = activeStep?.type === "broadcast";

  return (
    <div className="flex flex-col gap-5">
      {/* Barra superior: Selector de dataset + Controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar conjunto de datos"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <button
              type="button"
              onClick={() => handleSelectDataset("mini")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                datasetKey === "mini"
                  ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
              }`}
            >
              Mini (1 reg.)
            </button>
            <button
              type="button"
              onClick={() => handleSelectDataset("example")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                datasetKey === "example"
                  ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
              }`}
            >
              Ejemplo (3 reg.)
            </button>
            {hasInput ? (
              <button
                type="button"
                onClick={() => handleSelectDataset("input")}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  datasetKey === "input"
                    ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
                }`}
              >
                Sintético ({inputRegionCount} reg.)
              </button>
            ) : null}
          </div>

          {/* Velocidad */}
          <div
            role="group"
            aria-label="Velocidad de simulación"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <span className="px-2 text-[11px] text-slate-400">Vel:</span>
            {(Object.keys(SPEED_CONFIG) as SpeedKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSpeedKey(k)}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  speedKey === k
                    ? "bg-star/15 font-semibold text-star ring-1 ring-star/40"
                    : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIG[k].label}
              </button>
            ))}
          </div>
        </div>

        {/* Fila 2: Transporte y salto por fases */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={totalSteps === 0}
              className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-code px-3.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-code/90 disabled:opacity-40"
            >
              <span>{isPlaying ? "Pausar" : isFinished ? "Repetir" : "Iniciar"}</span>
            </button>
            <button
              type="button"
              onClick={handleStepForward}
              disabled={isFinished}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code disabled:cursor-not-allowed disabled:opacity-40"
            >
              +1 paso
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/70" />
            <button
              type="button"
              onClick={() => handleJumpToPhase("astar")}
              disabled={!activeRegion}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-sky-300 disabled:opacity-40"
            >
              Ir a A*
            </button>
            <button
              type="button"
              onClick={() => handleJumpToPhase("broadcast")}
              disabled={!activeRegion}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-amber-300 disabled:opacity-40"
            >
              Ir a Broadcast
            </button>
            <button
              type="button"
              onClick={handleJumpNextRegion}
              disabled={isFinished}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-star disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sig. región
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/70" />
            <button
              type="button"
              onClick={handleJumpEnd}
              disabled={isFinished}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-surface-elevated hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              Final
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-surface-elevated hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reiniciar
            </button>
          </div>

          {/* Pills de regiones */}
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            {sim.regions.map((reg) => {
              const isCurrent = reg.index === activeRegionIndex && !isFinished;
              const isDone = cursor > reg.endStep;
              return (
                <button
                  key={reg.index}
                  type="button"
                  onClick={() => handleJumpToRegion(reg.index)}
                  className={`rounded-lg border px-2.5 py-1 transition-colors ${
                    isCurrent
                      ? "border-sky-400/60 bg-sky-400/15 font-semibold text-sky-200"
                      : isDone
                        ? "border-code/40 bg-code/10 text-code"
                        : "border-border bg-background/60 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                  }`}
                >
                  R{reg.index + 1}
                  {isDone ? ` · ${reg.regionDist}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              Paso global:{" "}
              <span className="font-semibold text-foreground">
                {NUMBER_FORMATTER.format(cursor)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(totalSteps)}
            </label>
            <span className="text-slate-400">
              Región {activeRegion ? activeRegion.index + 1 : 0}/{sim.regions.length} ·{" "}
              {rows}×{cols}
            </span>
          </div>
          <input
            id={`${baseId}-progress`}
            type="range"
            min={0}
            max={Math.max(1, totalSteps)}
            value={cursor}
            onChange={(e) => {
              setIsPlaying(false);
              setCursor(Number(e.target.value));
            }}
            className="h-1.5 w-full cursor-pointer accent-code"
          />
        </div>
      </div>

      {/* Tarjetas KPI (alturas fijas) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            total_dist (Producto)
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                isFinished ? "text-star" : "text-foreground"
              }`}
            >
              {isFinished
                ? NUMBER_FORMATTER.format(sim.finalProduct)
                : hasCompletedAnyRegion
                  ? NUMBER_FORMATTER.format(completedProduct)
                  : "1"}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {isFinished
              ? "Producto final en modo broadcast."
              : "Inicializado en 1; se multiplica al completar cada región."}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Región {activeRegion ? activeRegion.index + 1 : "—"} · A* &amp; Broadcast
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-code">
              {activeRegion && cursor > activeRegion.endStep
                ? NUMBER_FORMATTER.format(activeRegion.regionDist)
                : isPhase3 && activeStep?.type === "broadcast"
                  ? `${activeStep.instIndex}/${activeRegion?.regionDist ?? 0}`
                  : isPhase2 && activeStep?.type === "astar"
                    ? `f=${activeStep.f}`
                    : "—"}
            </span>
            {activeRegion ? (
              <span className="font-mono text-xs tabular-nums text-slate-400">
                ({shelteredCount}/{activeRegion.initialRobots.length} en S)
              </span>
            ) : null}
          </div>
          <p className="mt-1 min-h-8 truncate text-xs text-slate-400">
            {isPhase1
              ? "Calculando campo heurístico dist_a_S desde los refugios."
              : isPhase2 && activeStep?.type === "astar"
                ? `g=${activeStep.g} · h=${activeStep.h} · pops=${NUMBER_FORMATTER.format(activeStep.popNumber)}`
                : isPhase3 && activeStep?.type === "broadcast"
                  ? activeStep.arrivedAll
                    ? `¡Todos los robots en S tras ${activeRegion?.regionDist ?? 0} instrucciones!`
                    : `Broadcast '${activeStep.dirChar}' a los ${activeRegion?.initialRobots.length ?? 0} robots.`
                  : "Listo."}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Estado del algoritmo
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            {!activeStep ? (
              <span className="font-mono text-lg font-semibold text-slate-400">
                Listo para iniciar
              </span>
            ) : activeStep.type === "bfs_dist" ? (
              <span className="font-mono text-lg font-bold tabular-nums text-cyan-300">
                1. dist_a_S · d={activeStep.waveDist}
              </span>
            ) : activeStep.type === "astar" ? (
              <span className="font-mono text-lg font-bold tabular-nums text-sky-300">
                2. A* · heap={NUMBER_FORMATTER.format(activeStep.heapSize)}
              </span>
            ) : (
              <span className="font-mono text-lg font-bold tabular-nums text-star">
                3. Broadcast ({activeStep.dirChar})
              </span>
            )}
          </div>
          <p className="mt-1 min-h-8 truncate text-xs text-slate-400">
            {!activeStep
              ? "Pulsa Iniciar para calcular dist_a_S y lanzar A*."
              : activeStep.type === "bfs_dist"
                ? `Celdas medidas: ${NUMBER_FORMATTER.format(activeStep.revealedCount)}`
                : activeStep.type === "astar"
                  ? activeStep.foundGoal
                    ? `¡Meta h=0 encontrada en g=${activeStep.g}!`
                    : `visitados: ${NUMBER_FORMATTER.format(activeStep.visitedSize)}`
                  : `${activeStep.movedFlags.filter(Boolean).length} robots avanzaron · ${activeStep.movedFlags.filter((m) => !m).length} bloqueados`}
          </p>
        </div>
      </div>

      {/* Mapa a ancho completo */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-foreground">
              Lago helado · Región {activeRegion ? activeRegion.index + 1 : 1}{" "}
              <span className="font-mono text-xs font-normal text-slate-400">
                ({rows}×{cols})
              </span>
            </h3>
            <p className="truncate text-xs text-slate-400">
              {isPhase1
                ? "Fase 1: BFS multi-origen desde S para construir la heurística dist_a_S."
                : isPhase2
                  ? "Fase 2: Búsqueda A* sobre estados conjuntos minimizando f = g + max(dist_a_S)."
                  : "Fase 3: Reproducción en modo broadcast (todos los robots obedecen la misma orden)."}
            </p>
          </div>
          <span className="inline-flex h-7 shrink-0 items-center rounded-lg border border-border bg-background/80 px-2.5 font-mono text-[11px] tabular-nums text-slate-300">
            {hoveredInfo ? (
              <>
                ({hoveredInfo.r}, {hoveredInfo.c}) · {hoveredInfo.ch}
                {hoveredInfo.distToS !== null ? ` · dist_a_S=${hoveredInfo.distToS}` : ""}
              </>
            ) : (
              <span className="text-slate-500">Inspecciona una celda</span>
            )}
          </span>
        </div>

        {/* Leyenda */}
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-slate-700 ring-1 ring-slate-500/40" />
            # Cristal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-sky-500/35 ring-1 ring-sky-400/50" />
            dist_a_S (heurística)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full bg-amber-400" />
            @ Robot fuera
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full bg-emerald-400" />
            @ Robot en S
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-emerald-500/40 ring-1 ring-emerald-400/60" />
            S Refugio
          </span>
        </div>

        {/* Contenedor fijo sin scrollbars */}
        <div className="flex h-[320px] items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-3 sm:h-[400px]">
          {activeRegion ? (
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              preserveAspectRatio="xMidYMid meet"
              className="block max-h-full w-full"
              role="img"
              aria-label={`Mapa de la región ${activeRegion.index + 1}`}
              onMouseLeave={() => setHoveredCell(null)}
            >
              {activeRegion.grid.map((rowStr, r) =>
                rowStr.split("").map((ch, c) => {
                  const key = r * cols + c;
                  const x = c * cellSize;
                  const y = r * cellSize;

                  const isWall = ch === "#";
                  const isShelter = ch === "S";
                  const dToS = activeRegion.distToShelter[key];
                  const isRevealed = dToS >= 0 && dToS <= revealedWaveLimit;
                  const hasRobot = occupiedByRobotSet.has(key);

                  let fill = "#0f172a";
                  if (isWall) {
                    fill = "#1e293b";
                  } else if (isShelter) {
                    fill = hasRobot
                      ? "rgba(16, 185, 129, 0.45)"
                      : "rgba(16, 185, 129, 0.2)";
                  } else if (isRevealed) {
                    const ratio =
                      dToS / Math.max(1, activeRegion.maxDistToShelter);
                    const alpha = 0.34 - ratio * 0.24;
                    fill = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
                  }

                  return (
                    <g key={key} onMouseEnter={() => setHoveredCell({ r, c })}>
                      <rect
                        x={x + 0.5}
                        y={y + 0.5}
                        width={Math.max(1, cellSize - 1)}
                        height={Math.max(1, cellSize - 1)}
                        rx={cellSize >= 18 ? 3 : 1.5}
                        fill={fill}
                        stroke={
                          isWall ? "#334155" : "rgba(51, 65, 85, 0.3)"
                        }
                        strokeWidth={0.6}
                      />
                      {isShelter && cellSize >= 12 ? (
                        <text
                          x={x + cellSize / 2}
                          y={y + cellSize / 2 + cellSize * 0.14}
                          textAnchor="middle"
                          fontSize={cellSize * 0.52}
                          fontFamily="monospace"
                          fontWeight="bold"
                          fill="#34d399"
                          pointerEvents="none"
                        >
                          S
                        </text>
                      ) : null}
                    </g>
                  );
                }),
              )}

              {/* Robots */}
              {currentRobots.map((pos, idx) => {
                const inShelter = activeRegion.grid[pos.r]?.[pos.c] === "S";
                const cx = pos.c * cellSize + cellSize / 2;
                const cy = pos.r * cellSize + cellSize / 2;
                const radius = Math.max(3, cellSize * 0.34);

                const glideMs =
                  speedKey === "1x"
                    ? 160
                    : speedKey === "4x"
                      ? 65
                      : speedKey === "25x"
                        ? 28
                        : 0;
                const canGlide =
                  glideMs > 0 &&
                  activeStep?.type === "broadcast" &&
                  activeStep.instIndex > 0;

                return (
                  <g
                    key={`${activeRegion.index}-${idx}`}
                    pointerEvents="none"
                    style={{
                      transform: `translate(${cx}px, ${cy}px)`,
                      transition: canGlide
                        ? `transform ${glideMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
                        : "none",
                    }}
                  >
                    <circle
                      cx={0}
                      cy={0}
                      r={radius}
                      fill={inShelter ? "#34d399" : "#fbbf24"}
                      stroke="#0f172a"
                      strokeWidth={1.2}
                    />
                    {cellSize >= 16 ? (
                      <text
                        x={0}
                        y={cellSize * 0.12}
                        textAnchor="middle"
                        fontSize={cellSize * 0.38}
                        fontFamily="monospace"
                        fontWeight="bold"
                        fill="#0f172a"
                      >
                        {idx + 1}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          ) : null}
        </div>
      </div>

      {/* Paneles inferiores: Secuencia Broadcast / Robots + Producto entre regiones */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Panel izquierdo: Secuencia broadcast + Robots */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              Secuencia broadcast y robots
            </h3>
            <span className="font-mono text-xs text-slate-400">
              {activeRegion ? `${activeRegion.initialRobots.length} robots` : ""}
            </span>
          </div>

          {/* Cinta de instrucciones broadcast */}
          <div className="rounded-xl border border-border/70 bg-background/50 p-2.5 font-mono text-xs">
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>Programa global ({activeRegion?.regionDist ?? 0} inst.)</span>
              <span>
                {isPhase3 && activeStep?.type === "broadcast"
                  ? `Paso ${activeStep.instIndex}/${activeRegion?.regionDist ?? 0}`
                  : isPhase2
                    ? "Buscando con A*..."
                    : "Pendiente"}
              </span>
            </div>
            <div className="max-h-14 overflow-y-auto break-all leading-relaxed tracking-wider">
              {activeRegion && (isPhase3 || cursor > activeRegion.endStep) ? (
                activeRegion.broadcastSeq.split("").map((ch, idx) => {
                  const currentIdx =
                    activeStep?.type === "broadcast"
                      ? activeStep.instIndex - 1
                      : activeRegion.regionDist;
                  const isCurrent =
                    activeStep?.type === "broadcast" && idx === currentIdx;
                  const isPast = idx < currentIdx;
                  return (
                    <span
                      key={idx}
                      className={
                        isCurrent
                          ? "rounded bg-star px-1 font-bold text-slate-950"
                          : isPast
                            ? "text-code"
                            : "text-slate-500"
                      }
                    >
                      {ch}
                    </span>
                  );
                })
              ) : (
                <span className="text-slate-600">
                  La secuencia óptima aparecerá al finalizar A*.
                </span>
              )}
            </div>
          </div>

          {/* Lista de robots con estado */}
          <div className="flex h-48 flex-col gap-1.5 overflow-y-auto pr-1">
            {currentRobots.map((pos, idx) => {
              const inShelter = activeRegion?.grid[pos.r]?.[pos.c] === "S";
              const dToS = activeRegion
                ? activeRegion.distToShelter[pos.r * cols + pos.c]
                : 0;
              return (
                <div
                  key={idx}
                  className={`flex min-h-10 shrink-0 items-center justify-between rounded-lg border px-3 py-1.5 font-mono text-xs ${
                    inShelter
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : "border-border/70 bg-background/40 text-slate-300"
                  }`}
                >
                  <span>
                    Robot #{idx + 1}{" "}
                    <span className="text-slate-400">
                      ({pos.r}, {pos.c})
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {inShelter ? "En S (dist=0)" : `dist_a_S = ${dToS}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Panel derecho: Producto entre regiones */}
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">
              Producto entre regiones (A*)
            </h3>
            <div className="flex flex-col gap-2 font-mono text-xs">
              {sim.regions.map((reg) => {
                const isDone = cursor > reg.endStep;
                const isCurrent = !isFinished && reg.index === activeRegionIndex;
                return (
                  <div
                    key={reg.index}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                      isCurrent
                        ? "border-sky-400/40 bg-sky-400/10 text-foreground"
                        : isDone
                          ? "border-border/70 bg-background/50 text-slate-200"
                          : "border-border/40 bg-background/20 text-slate-500"
                    }`}
                  >
                    <span>
                      R{reg.index + 1} ({reg.rows}×{reg.cols}, {reg.initialRobots.length} rob.)
                    </span>
                    <span className={isDone ? "font-semibold text-code" : ""}>
                      {isDone
                        ? `g = ${reg.regionDist} (${NUMBER_FORMATTER.format(reg.astarPops)} pops)`
                        : "pendiente"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl border border-star/30 bg-star/10 px-3 py-2.5 font-mono text-sm">
            <span className="text-slate-300">total_dist</span>
            <span className="font-bold tabular-nums text-star">
              {isFinished
                ? NUMBER_FORMATTER.format(sim.finalProduct)
                : NUMBER_FORMATTER.format(completedProduct)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
