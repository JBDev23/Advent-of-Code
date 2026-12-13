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

interface Day09VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "mini3" | "mini6" | "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type DirKey = "U" | "D" | "L" | "R";
type TraceTile = "|" | "-" | "F" | "7" | "L" | "J";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface PresetSpec {
  key: Exclude<DatasetKey, "example" | "input">;
  shortLabel: string;
  raw: string;
}

interface NeighborDetail {
  dir: DirKey;
  ni: number;
  nj: number;
  inBounds: boolean;
  neighborChar: string | null;
  status: "required" | "forbidden" | "free";
  reason: string;
}

interface CellEvaluation {
  obligatorias: DirKey[];
  prohibidas: DirKey[];
  libres: DirKey[];
  posibles: TraceTile[];
  neighbors: Record<DirKey, NeighborDetail>;
}

interface DeductionStep {
  stepIndex: number; // 1-based
  passNumber: number; // 1-based
  i: number;
  j: number;
  tile: TraceTile;
  obligatorias: DirKey[];
  prohibidas: DirKey[];
}

interface PassRecord {
  passNumber: number; // 1-based
  deducedCount: number;
  cumulativeDeduced: number;
  endStep: number; // Phase 1 cursor at the end of this pass
  sampleCell: { i: number; j: number; tile: TraceTile };
}

interface Phase1Frame {
  passNumber: number; // 1-based
  fromOrder: number; // inclusive 1-based cellOrder start of this frame
  upToOrder: number; // inclusive 1-based cellOrder end of this frame
  sampleCell: { i: number; j: number; tile: TraceTile };
}

interface TimeTileStep {
  stepIndex: number; // 1-based within Phase 2
  i: number;
  j: number;
  tile: TraceTile;
  factor: number;
  tileTime: number;
  cumulativeTime: number;
}

interface TimeRowStep {
  row: number; // 0-based
  tilesInRow: number;
  dotsInRow: number;
  obsInRow: number;
  rowTime: number;
  cumulativeTiles: number;
  cumulativeTime: number;
  rowTileCounts: Record<TraceTile, number>;
  rowTileTimes: Record<TraceTile, number>;
  maxTileInRow: { j: number; tile: TraceTile; time: number } | null;
}

interface SimulationData {
  rows: number;
  cols: number;
  isDetailed: boolean;
  initialGrid: string[]; // flat length = rows * cols
  finalGrid: string[]; // flat length = rows * cols
  cellPass: Int16Array; // 0 = initial trace, >0 = pass deduced, -1 = obstruction or remaining '.'
  cellOrder: Int32Array; // 1..deducedTotal in exact scan order, 0 otherwise
  cellTimeOrder: Int32Array; // 1..knownFinal in exact Phase 2 order (small maps)
  initialTracesCount: number;
  obstructionsCount: number;
  initialDotsCount: number;
  deducedTotal: number;
  remainingDotsCount: number;
  knownFinalCount: number;
  passes: PassRecord[];
  phase1Frames: Phase1Frame[] | null; // populated for medium canvas maps so Phase 1 animates smoothly
  deductionSteps: DeductionStep[]; // populated for small maps (isDetailed === true)
  timeTileSteps: TimeTileStep[]; // populated for small maps
  timeRowSteps: TimeRowStep[]; // populated for all maps
  maxTileCost: number;
  finalPrintTime: number;
  phase1Steps: number;
  phase2Steps: number;
  totalSteps: number;
  finalTileCounts: Record<TraceTile, number>;
}

const PRESETS: readonly PresetSpec[] = [
  {
    key: "mini3",
    shortLabel: "3×3 (50k)",
    raw: ["F-7", "|#|", "L-J"].join("\n"),
  },
  {
    key: "mini6",
    shortLabel: "6×6 (290k)",
    raw: ["...#..", "......", "F...F.", "L..7..", "......", "...#.."].join("\n"),
  },
];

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

const DIR_LIST: readonly DirKey[] = ["U", "D", "L", "R"];

const DIRECTIONS: Record<DirKey, [number, number]> = {
  U: [-1, 0],
  D: [1, 0],
  L: [0, -1],
  R: [0, 1],
};

const OPPOSITE: Record<DirKey, DirKey> = {
  U: "D",
  D: "U",
  L: "R",
  R: "L",
};

const DIR_LABELS: Record<DirKey, string> = {
  U: "Arriba (U)",
  D: "Abajo (D)",
  L: "Izquierda (L)",
  R: "Derecha (R)",
};

const TRACE_TILES: readonly TraceTile[] = ["|", "-", "F", "7", "L", "J"];

const TILE_DIRS: Record<TraceTile, readonly [DirKey, DirKey]> = {
  "|": ["U", "D"],
  "-": ["L", "R"],
  F: ["D", "R"],
  "7": ["D", "L"],
  L: ["U", "R"],
  J: ["U", "L"],
};

const TILE_TIMES: Record<TraceTile, number> = {
  "|": 2,
  "-": 3,
  F: 5,
  "7": 7,
  L: 11,
  J: 13,
};

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 520, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 140, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 36, batchSize: 3 },
  turbo: { label: "Turbo", intervalMs: 18, batchSize: 10 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function isTraceTile(ch: string): ch is TraceTile {
  return (
    ch === "|" ||
    ch === "-" ||
    ch === "F" ||
    ch === "7" ||
    ch === "L" ||
    ch === "J"
  );
}

function tileHasDir(tile: TraceTile, dir: DirKey): boolean {
  const pair = TILE_DIRS[tile];
  return pair[0] === dir || pair[1] === dir;
}

/**
 * Palette for wave heatmap (pass 1 -> pass N).
 * Pass 1 = bright cyan, mid passes = amber/orange, late passes = violet/rose.
 */
function getWaveColor(passNumber: number, totalPasses: number): string {
  if (passNumber <= 0) return "#34d399"; // initial known trace
  if (totalPasses <= 1) return "#22d3ee";
  const t = Math.min(1, Math.max(0, (passNumber - 1) / (totalPasses - 1)));
  // Interpolate through cyan -> sky -> amber -> orange -> rose
  if (t < 0.25) return "#22d3ee";
  if (t < 0.5) return "#38bdf8";
  if (t < 0.72) return "#fbbf24";
  if (t < 0.88) return "#fb923c";
  return "#f472b6";
}

function evaluateGridCell(
  getChar: (r: number, c: number) => string,
  rows: number,
  cols: number,
  i: number,
  j: number,
): CellEvaluation {
  const obligatorias: DirKey[] = [];
  const prohibidas: DirKey[] = [];
  const libres: DirKey[] = [];
  const neighbors = {} as Record<DirKey, NeighborDetail>;

  for (const d of DIR_LIST) {
    const [df, dc] = DIRECTIONS[d];
    const ni = i + df;
    const nj = j + dc;

    if (ni < 0 || ni >= rows || nj < 0 || nj >= cols) {
      prohibidas.push(d);
      neighbors[d] = {
        dir: d,
        ni,
        nj,
        inBounds: false,
        neighborChar: null,
        status: "forbidden",
        reason: "Borde de la placa",
      };
      continue;
    }

    const vecino = getChar(ni, nj);
    if (isTraceTile(vecino)) {
      if (tileHasDir(vecino, OPPOSITE[d])) {
        obligatorias.push(d);
        neighbors[d] = {
          dir: d,
          ni,
          nj,
          inBounds: true,
          neighborChar: vecino,
          status: "required",
          reason: `Pista ${vecino} conecta por ${OPPOSITE[d]}`,
        };
      } else {
        prohibidas.push(d);
        neighbors[d] = {
          dir: d,
          ni,
          nj,
          inBounds: true,
          neighborChar: vecino,
          status: "forbidden",
          reason: `Pista ${vecino} no conecta hacia aquí`,
        };
      }
    } else if (vecino === "#") {
      prohibidas.push(d);
      neighbors[d] = {
        dir: d,
        ni,
        nj,
        inBounds: true,
        neighborChar: "#",
        status: "forbidden",
        reason: "Obstáculo (#)",
      };
    } else {
      libres.push(d);
      neighbors[d] = {
        dir: d,
        ni,
        nj,
        inBounds: true,
        neighborChar: ".",
        status: "free",
        reason: "Pista dañada (.)",
      };
    }
  }

  const posibles = TRACE_TILES.filter((tile) => {
    const dirs = TILE_DIRS[tile];
    const hasAllRequired = obligatorias.every(
      (req) => dirs[0] === req || dirs[1] === req,
    );
    if (!hasAllRequired) return false;
    const avoidsForbidden = prohibidas.every(
      (forb) => dirs[0] !== forb && dirs[1] !== forb,
    );
    return avoidsForbidden;
  });

  return {
    obligatorias,
    prohibidas,
    libres,
    posibles,
    neighbors,
  };
}

function parseAndSimulate(raw: string | null): SimulationData | null {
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

  const initialGrid = new Array<string>(totalCells);
  const workGrid = new Array<string>(totalCells);
  const cellPass = new Int16Array(totalCells).fill(-1);
  const cellOrder = new Int32Array(totalCells);
  const cellTimeOrder = new Int32Array(totalCells);

  let initialTracesCount = 0;
  let obstructionsCount = 0;
  let initialDotsCount = 0;

  for (let i = 0; i < rows; i++) {
    const line = lines[i];
    for (let j = 0; j < cols; j++) {
      const ch = line[j] ?? ".";
      const idx = i * cols + j;
      initialGrid[idx] = ch;
      workGrid[idx] = ch;
      if (isTraceTile(ch)) {
        initialTracesCount++;
        cellPass[idx] = 0;
      } else if (ch === "#") {
        obstructionsCount++;
      } else {
        initialDotsCount++;
      }
    }
  }

  const getWork = (r: number, c: number) => workGrid[r * cols + c];

  // Phase 1: Exact mirror of simplify_circuit(grid) in 2026/day09/solution.py
  const passes: PassRecord[] = [];
  const deductionSteps: DeductionStep[] = [];
  const useChunkedPhase1 = !isDetailed && totalCells <= 2500;
  const phase1ChunkSize = 14;
  const phase1Frames: Phase1Frame[] | null = useChunkedPhase1 ? [] : null;
  let deducedTotal = 0;
  let passNumber = 0;

  while (true) {
    let changedInPass = 0;
    let sampleCell: { i: number; j: number; tile: TraceTile } | null = null;
    const nextPass = passNumber + 1;
    const passDeductions: { order: number; i: number; j: number; tile: TraceTile }[] = [];

    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const idx = i * cols + j;
        if (workGrid[idx] === ".") {
          const ev = evaluateGridCell(getWork, rows, cols, i, j);
          if (ev.posibles.length === 1) {
            const tile = ev.posibles[0];
            workGrid[idx] = tile;
            deducedTotal++;
            changedInPass++;
            cellPass[idx] = nextPass;
            cellOrder[idx] = deducedTotal;
            if (!sampleCell) {
              sampleCell = { i, j, tile };
            }
            if (useChunkedPhase1) {
              passDeductions.push({ order: deducedTotal, i, j, tile });
            }
            if (isDetailed) {
              deductionSteps.push({
                stepIndex: deducedTotal,
                passNumber: nextPass,
                i,
                j,
                tile,
                obligatorias: ev.obligatorias,
                prohibidas: ev.prohibidas,
              });
            }
          }
        }
      }
    }

    if (changedInPass === 0) {
      break;
    }

    passNumber = nextPass;
    if (phase1Frames) {
      for (let k = 0; k < passDeductions.length; k += phase1ChunkSize) {
        const sliceEnd = Math.min(passDeductions.length, k + phase1ChunkSize);
        const firstItem = passDeductions[k];
        const lastItem = passDeductions[sliceEnd - 1];
        phase1Frames.push({
          passNumber,
          fromOrder: firstItem.order,
          upToOrder: lastItem.order,
          sampleCell: { i: lastItem.i, j: lastItem.j, tile: lastItem.tile },
        });
      }
    }

    passes.push({
      passNumber,
      deducedCount: changedInPass,
      cumulativeDeduced: deducedTotal,
      endStep: isDetailed
        ? deducedTotal
        : phase1Frames
          ? phase1Frames.length
          : passNumber,
      sampleCell: sampleCell!,
    });
  }

  const remainingDotsCount = initialDotsCount - deducedTotal;

  // Phase 2: Exact mirror of calcular_tiempo(grid) in 2026/day09/solution.py
  const timeTileSteps: TimeTileStep[] = [];
  const timeRowSteps: TimeRowStep[] = [];
  const finalTileCounts: Record<TraceTile, number> = {
    "|": 0,
    "-": 0,
    F: 0,
    "7": 0,
    L: 0,
    J: 0,
  };

  let cumulativeTime = 0;
  let cumulativeTiles = 0;
  let maxTileCost = 0;

  for (let i = 0; i < rows; i++) {
    let tilesInRow = 0;
    let dotsInRow = 0;
    let obsInRow = 0;
    let rowTime = 0;
    const rowTileCounts: Record<TraceTile, number> = {
      "|": 0,
      "-": 0,
      F: 0,
      "7": 0,
      L: 0,
      J: 0,
    };
    const rowTileTimes: Record<TraceTile, number> = {
      "|": 0,
      "-": 0,
      F: 0,
      "7": 0,
      L: 0,
      J: 0,
    };
    let maxTileInRow: { j: number; tile: TraceTile; time: number } | null =
      null;

    for (let j = 0; j < cols; j++) {
      const idx = i * cols + j;
      const ch = workGrid[idx];
      if (isTraceTile(ch)) {
        const factor = 1 + i + j * 1000;
        const tileTime = factor * TILE_TIMES[ch];
        cumulativeTime += tileTime;
        cumulativeTiles++;
        tilesInRow++;
        rowTime += tileTime;
        rowTileCounts[ch]++;
        rowTileTimes[ch] += tileTime;
        finalTileCounts[ch]++;
        if (tileTime > maxTileCost) maxTileCost = tileTime;
        if (!maxTileInRow || tileTime > maxTileInRow.time) {
          maxTileInRow = { j, tile: ch, time: tileTime };
        }
        if (isDetailed) {
          cellTimeOrder[idx] = cumulativeTiles;
          timeTileSteps.push({
            stepIndex: cumulativeTiles,
            i,
            j,
            tile: ch,
            factor,
            tileTime,
            cumulativeTime,
          });
        }
      } else if (ch === "#") {
        obsInRow++;
      } else {
        dotsInRow++;
      }
    }

    timeRowSteps.push({
      row: i,
      tilesInRow,
      dotsInRow,
      obsInRow,
      rowTime,
      cumulativeTiles,
      cumulativeTime,
      rowTileCounts,
      rowTileTimes,
      maxTileInRow,
    });
  }

  const phase1Steps = isDetailed
    ? deducedTotal
    : phase1Frames
      ? phase1Frames.length
      : passes.length;
  const phase2Steps = isDetailed ? timeTileSteps.length : rows;

  return {
    rows,
    cols,
    isDetailed,
    initialGrid,
    finalGrid: workGrid,
    cellPass,
    cellOrder,
    cellTimeOrder,
    initialTracesCount,
    obstructionsCount,
    initialDotsCount,
    deducedTotal,
    remainingDotsCount,
    knownFinalCount: cumulativeTiles,
    passes,
    phase1Frames,
    deductionSteps,
    timeTileSteps,
    timeRowSteps,
    maxTileCost,
    finalPrintTime: cumulativeTime,
    phase1Steps,
    phase2Steps,
    totalSteps: phase1Steps + phase2Steps,
    finalTileCounts,
  };
}

function getCellCharAtPhase1(
  sim: SimulationData,
  idx: number,
  phase1Cursor: number,
): string {
  const init = sim.initialGrid[idx];
  if (init !== ".") return init;
  if (phase1Cursor <= 0) return ".";
  if (sim.isDetailed) {
    const order = sim.cellOrder[idx];
    return order > 0 && order <= phase1Cursor ? sim.finalGrid[idx] : ".";
  }
  if (sim.phase1Frames) {
    const frame = sim.phase1Frames[phase1Cursor - 1];
    const upTo = frame ? frame.upToOrder : sim.deducedTotal;
    const order = sim.cellOrder[idx];
    return order > 0 && order <= upTo ? sim.finalGrid[idx] : ".";
  }
  const pass = sim.cellPass[idx];
  return pass > 0 && pass <= phase1Cursor ? sim.finalGrid[idx] : ".";
}

/** SVG path for a trace tile inside a [0..100] x [0..100] cell box */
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
  tile: TraceTile,
  x: number,
  y: number,
  size: number,
) {
  const half = size * 0.5;
  const cx = x + half;
  const cy = y + half;

  ctx.beginPath();
  switch (tile) {
    case "|":
      ctx.moveTo(cx, y);
      ctx.lineTo(cx, y + size);
      break;
    case "-":
      ctx.moveTo(x, cy);
      ctx.lineTo(x + size, cy);
      break;
    case "F":
      ctx.moveTo(cx, y + size);
      ctx.quadraticCurveTo(cx, cy, x + size, cy);
      break;
    case "7":
      ctx.moveTo(cx, y + size);
      ctx.quadraticCurveTo(cx, cy, x, cy);
      break;
    case "L":
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(cx, cy, x + size, cy);
      break;
    case "J":
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(cx, cy, x, cy);
      break;
  }
  ctx.stroke();
}

function MiniTileGlyph({
  tile,
  stroke = "#34d399",
  size = 24,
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

export function Day09Viz({ datasets }: Day09VizProps) {
  const baseId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("example");
  const [speed, setSpeed] = useState<SpeedKey>("4x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [pinnedCell, setPinnedCell] = useState<{ i: number; j: number } | null>(
    null,
  );
  const [hoveredCell, setHoveredCell] = useState<{
    i: number;
    j: number;
  } | null>(null);

  const rawText = useMemo(() => {
    if (datasetKey === "mini3") return PRESETS[0].raw;
    if (datasetKey === "mini6") return PRESETS[1].raw;
    if (datasetKey === "example") return datasets.example ?? FALLBACK_EXAMPLE;
    return datasets.input;
  }, [datasetKey, datasets.example, datasets.input]);

  const sim = useMemo(() => parseAndSimulate(rawText), [rawText]);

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
  const inPhase2 = cursor > phase1Steps || (phase1Steps === 0 && cursor > 0);

  // Current pass info and deduced count
  const { currentPassNumber, deducedSoFar, activeDeduction, activePhase1Frame } =
    useMemo(() => {
      if (!sim) {
        return {
          currentPassNumber: 0,
          deducedSoFar: 0,
          activeDeduction: null,
          activePhase1Frame: null as Phase1Frame | null,
        };
      }
      if (phase1Cursor === 0) {
        return {
          currentPassNumber: 0,
          deducedSoFar: 0,
          activeDeduction: null,
          activePhase1Frame: null as Phase1Frame | null,
        };
      }
      if (sim.isDetailed) {
        const step = sim.deductionSteps[phase1Cursor - 1] ?? null;
        return {
          currentPassNumber: step?.passNumber ?? sim.passes.length,
          deducedSoFar: phase1Cursor,
          activeDeduction: step,
          activePhase1Frame: null as Phase1Frame | null,
        };
      }
      if (sim.phase1Frames) {
        const frame = sim.phase1Frames[phase1Cursor - 1] ?? null;
        return {
          currentPassNumber: frame?.passNumber ?? sim.passes.length,
          deducedSoFar: frame?.upToOrder ?? sim.deducedTotal,
          activeDeduction: frame
            ? {
                stepIndex: phase1Cursor,
                passNumber: frame.passNumber,
                i: frame.sampleCell.i,
                j: frame.sampleCell.j,
                tile: frame.sampleCell.tile,
                obligatorias: [],
                prohibidas: [],
              }
            : null,
          activePhase1Frame: frame,
        };
      }
      const pass = sim.passes[phase1Cursor - 1] ?? null;
      return {
        currentPassNumber: pass?.passNumber ?? sim.passes.length,
        deducedSoFar: pass?.cumulativeDeduced ?? sim.deducedTotal,
        activeDeduction: pass
          ? {
              stepIndex: pass.endStep,
              passNumber: pass.passNumber,
              i: pass.sampleCell.i,
              j: pass.sampleCell.j,
              tile: pass.sampleCell.tile,
              obligatorias: [],
              prohibidas: [],
            }
          : null,
        activePhase1Frame: null as Phase1Frame | null,
      };
    }, [sim, phase1Cursor]);

  // Phase 2 current time and counted tiles
  const { currentPrintTime, countedTilesSoFar, activeTimeTile, activeTimeRow } =
    useMemo(() => {
      if (!sim || phase2Cursor === 0) {
        return {
          currentPrintTime: 0,
          countedTilesSoFar: 0,
          activeTimeTile: null as TimeTileStep | null,
          activeTimeRow: null as TimeRowStep | null,
        };
      }
      if (sim.isDetailed) {
        const step = sim.timeTileSteps[phase2Cursor - 1] ?? null;
        return {
          currentPrintTime: step?.cumulativeTime ?? sim.finalPrintTime,
          countedTilesSoFar: phase2Cursor,
          activeTimeTile: step,
          activeTimeRow: null,
        };
      }
      const rowStep = sim.timeRowSteps[phase2Cursor - 1] ?? null;
      return {
        currentPrintTime: rowStep?.cumulativeTime ?? sim.finalPrintTime,
        countedTilesSoFar: rowStep?.cumulativeTiles ?? sim.knownFinalCount,
        activeTimeTile: null,
        activeTimeRow: rowStep,
      };
    }, [sim, phase2Cursor]);

  // Determine which cell to inspect in the right-hand Inspector
  const inspectedCoords = useMemo(() => {
    if (!sim) return null;
    if (pinnedCell) return pinnedCell;
    if (hoveredCell) return hoveredCell;
    if (inPhase2) {
      if (activeTimeTile) return { i: activeTimeTile.i, j: activeTimeTile.j };
      if (activeTimeRow && activeTimeRow.maxTileInRow) {
        return { i: activeTimeRow.row, j: activeTimeRow.maxTileInRow.j };
      }
      return { i: 0, j: 0 };
    }
    if (activeDeduction) {
      return { i: activeDeduction.i, j: activeDeduction.j };
    }
    // Idle: pick the first deducible cell if any, else (0, 0)
    if (sim.passes.length > 0) {
      return { i: sim.passes[0].sampleCell.i, j: sim.passes[0].sampleCell.j };
    }
    return { i: 0, j: 0 };
  }, [
    sim,
    pinnedCell,
    hoveredCell,
    inPhase2,
    activeTimeTile,
    activeTimeRow,
    activeDeduction,
  ]);

  const inspectedInfo = useMemo(() => {
    if (!sim || !inspectedCoords) return null;
    const { i, j } = inspectedCoords;
    const idx = i * sim.cols + j;
    const getAtCursor = (r: number, c: number) =>
      getCellCharAtPhase1(sim, r * sim.cols + c, phase1Cursor);

    const currentChar = getAtCursor(i, j);
    const initialChar = sim.initialGrid[idx];
    const finalChar = sim.finalGrid[idx];
    const passDeduced = sim.cellPass[idx];
    const evaluation = evaluateGridCell(
      getAtCursor,
      sim.rows,
      sim.cols,
      i,
      j,
    );
    const factor = 1 + i + j * 1000;
    const baseTime = isTraceTile(currentChar) ? TILE_TIMES[currentChar] : null;
    const cellCost = baseTime !== null ? factor * baseTime : null;

    // 3x3 mini-grid centered on (i, j)
    const mini3x3: { r: number; c: number; ch: string | null }[] = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = i + dr;
        const cc = j + dc;
        if (rr < 0 || rr >= sim.rows || cc < 0 || cc >= sim.cols) {
          mini3x3.push({ r: rr, c: cc, ch: null });
        } else {
          mini3x3.push({ r: rr, c: cc, ch: getAtCursor(rr, cc) });
        }
      }
    }

    return {
      i,
      j,
      currentChar,
      initialChar,
      finalChar,
      passDeduced,
      evaluation,
      factor,
      baseTime,
      cellCost,
      mini3x3,
    };
  }, [sim, inspectedCoords, phase1Cursor]);

  // Canvas rendering for medium (32x32) and large (140x140) boards
  useEffect(() => {
    if (!sim || sim.isDetailed) return;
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

    // PCB dark substrate background
    ctx.fillStyle = "#0c120e";
    ctx.fillRect(0, 0, logicalW, logicalH);

    // Subtle PCB grid for medium boards (e.g. 32x32)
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

    const baseLineWidth =
      cellSize >= 12 ? Math.max(2.6, cellSize * 0.2) : 1.5;
    const activeLineWidth =
      cellSize >= 12 ? Math.max(3.4, cellSize * 0.26) : 2.1;

    for (let i = 0; i < sim.rows; i++) {
      const y = i * cellSize;
      const isRowCounted = inPhase2 && i < phase2Cursor;
      const isActiveRow = inPhase2 && i === phase2Cursor - 1;

      if (isActiveRow) {
        ctx.fillStyle = "rgba(251, 191, 36, 0.26)";
        ctx.fillRect(0, y, logicalW, cellSize);
      } else if (isRowCounted && cellSize >= 12) {
        ctx.fillStyle = "rgba(52, 211, 153, 0.05)";
        ctx.fillRect(0, y, logicalW, cellSize);
      }

      for (let j = 0; j < sim.cols; j++) {
        const x = j * cellSize;
        const idx = i * sim.cols + j;
        const ch = getCellCharAtPhase1(sim, idx, phase1Cursor);

        if (ch === "#") {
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
            const r = cellSize * 0.26;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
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

        if (ch === ".") {
          if (cellSize >= 12) {
            const cx = x + cellSize * 0.5;
            const cy = y + cellSize * 0.5;
            ctx.beginPath();
            ctx.arc(cx, cy, cellSize * 0.14, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
            ctx.fill();
          } else {
            ctx.fillStyle = "rgba(148, 163, 184, 0.2)";
            ctx.fillRect(x + 2, y + 2, 1.2, 1.2);
          }
          continue;
        }

        if (isTraceTile(ch)) {
          const pass = sim.cellPass[idx];
          const order = sim.cellOrder[idx];
          const isCurrentWave =
            !inPhase2 &&
            pass > 0 &&
            (activePhase1Frame
              ? order >= activePhase1Frame.fromOrder &&
                order <= activePhase1Frame.upToOrder
              : pass === currentPassNumber);

          if (isCurrentWave) {
            ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
            ctx.fillRect(x, y, cellSize, cellSize);
          }

          let color = "#34d399";
          if (pass === 0) {
            color = isRowCounted ? "#6ee7b7" : "#10b981";
          } else if (isCurrentWave) {
            color = "#fbbf24"; // freshly deduced wave!
          } else {
            color = isRowCounted ? "#7dd3fc" : "#38bdf8";
          }

          ctx.strokeStyle = color;
          ctx.lineWidth = isCurrentWave ? activeLineWidth : baseLineWidth;
          ctx.lineCap = "round";
          drawCanvasTrace(ctx, ch, x, y, cellSize);

          if (cellSize >= 14) {
            ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
            ctx.lineWidth = Math.max(1, cellSize * 0.06);
            drawCanvasTrace(ctx, ch, x, y, cellSize);
          }
        }
      }
    }

    // In Phase 2, highlight the full-width horizontal scan beam for the active row
    if (inPhase2 && phase2Cursor > 0 && phase2Cursor <= sim.rows) {
      const scanY = (phase2Cursor - 1) * cellSize;
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = cellSize >= 12 ? 2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(0, scanY);
      ctx.lineTo(logicalW, scanY);
      ctx.moveTo(0, scanY + cellSize);
      ctx.lineTo(logicalW, scanY + cellSize);
      ctx.stroke();
    }

    // Draw point crosshair only when user pins/hovers a cell, or during Phase 1
    const showPointCrosshair =
      inspectedCoords && (Boolean(pinnedCell) || Boolean(hoveredCell) || !inPhase2);
    if (showPointCrosshair) {
      const hx = inspectedCoords.j * cellSize;
      const hy = inspectedCoords.i * cellSize;
      ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx + cellSize / 2, 0);
      ctx.lineTo(hx + cellSize / 2, logicalH);
      ctx.moveTo(0, hy + cellSize / 2);
      ctx.lineTo(logicalW, hy + cellSize / 2);
      ctx.stroke();

      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = cellSize >= 12 ? 2 : 1.5;
      ctx.strokeRect(hx - 1, hy - 1, cellSize + 2, cellSize + 2);
    }
  }, [
    sim,
    phase1Cursor,
    phase2Cursor,
    inPhase2,
    currentPassNumber,
    activePhase1Frame,
    inspectedCoords,
    pinnedCell,
    hoveredCell,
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

  // Handlers
  function handleDatasetChange(next: DatasetKey) {
    setIsPlaying(false);
    setDatasetKey(next);
    setCursor(0);
    setPinnedCell(null);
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

  function handleNextPass() {
    if (!sim) return;
    setIsPlaying(false);
    const nextPass = sim.passes.find((p) => p.endStep > cursor);
    if (nextPass) {
      setCursor(nextPass.endStep);
    } else if (cursor < phase1Steps) {
      setCursor(phase1Steps);
    } else {
      setCursor(totalSteps);
    }
  }

  function handleSkipToPhase2() {
    setIsPlaying(false);
    setCursor(Math.min(totalSteps, phase1Steps + (totalSteps > phase1Steps ? 1 : 0)));
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
    setPinnedCell(null);
  }

  function handleJumpToPass(passEndStep: number) {
    setIsPlaying(false);
    setCursor(passEndStep);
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

  if (!sim) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-slate-400">
        No se han podido cargar los datos del Día 09.
      </div>
    );
  }

  const maxPassCount = Math.max(1, ...sim.passes.map((p) => p.deducedCount));
  const stepButtonLabel = !inPhase2
    ? sim.isDetailed
      ? "+1 deducción"
      : sim.phase1Frames
        ? "+1 bloque"
        : "+1 pasada"
    : sim.isDetailed
      ? "+1 pista"
      : "+1 fila";

  const nextPassAvailable = sim.passes.some((p) => p.endStep > cursor);

  return (
    <div className="flex flex-col gap-5">
      {/* Panel de controles */}
      <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        {/* Fila 1: Dataset + Vista + Velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Presets */}
          <div
            role="group"
            aria-label="Seleccionar tablero de entrada"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1"
          >
            {PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                aria-pressed={datasetKey === preset.key}
                onClick={() => handleDatasetChange(preset.key)}
                className={`min-h-8 rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === preset.key
                    ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={datasetKey === "example"}
              onClick={() => handleDatasetChange("example")}
              className={`min-h-8 rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "example"
                  ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              10×10 (ejemplo)
            </button>
            {datasets.input ? (
              <button
                type="button"
                aria-pressed={datasetKey === "input"}
                onClick={() => handleDatasetChange("input")}
                className={`min-h-8 rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === "input"
                    ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                {inputDims
                  ? `${inputDims.rows}×${inputDims.cols} (sintético)`
                  : "Sintético"}
              </button>
            ) : null}
          </div>

          {/* Velocidad */}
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
                {stepButtonLabel}
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleNextPass}
                disabled={isFinished || !nextPassAvailable}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-star focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. pasada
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
            aria-label="Fases del algoritmo"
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
                  inPhase2 || (phase1Steps === 0 && cursor > 0)
                    ? "bg-code/20 text-code"
                    : "bg-code text-slate-950"
                }`}
              >
                {inPhase2 ? "✓" : "1"}
              </span>
              <span>simplify_circuit</span>
              <span className="text-[11px] text-slate-400">
                {NUMBER_FORMATTER.format(deducedSoFar)}/
                {NUMBER_FORMATTER.format(sim.deducedTotal)}
              </span>
            </button>

            <span aria-hidden="true" className="px-0.5 text-slate-600">
              →
            </span>

            <button
              type="button"
              onClick={handleSkipToPhase2}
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
              <span>calculate_time</span>
              <span className="text-[11px] text-slate-400">
                {NUMBER_FORMATTER.format(countedTilesSoFar)}/
                {NUMBER_FORMATTER.format(sim.knownFinalCount)}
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
              Placa {sim.rows}×{sim.cols} ·{" "}
              <span className="text-code">
                {NUMBER_FORMATTER.format(sim.initialTracesCount + deducedSoFar)}{" "}
                pistas
              </span>{" "}
              ·{" "}
              <span className="text-slate-300">
                {NUMBER_FORMATTER.format(sim.initialDotsCount - deducedSoFar)}{" "}
                dañadas (.)
              </span>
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
        {/* KPI 1: Tiempo de impresión */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Tiempo de impresión (print_time)
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-star">
              {NUMBER_FORMATTER.format(currentPrintTime)}
            </span>
            <span className="font-mono text-xs text-slate-400">µs</span>
            {isFinished ? (
              <span className="rounded-full border border-code/40 bg-code/15 px-2 py-0.5 font-mono text-[11px] text-code">
                Completado
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {inPhase2
              ? activeTimeTile
                ? `Última suma: ${activeTimeTile.tile} (${TILE_TIMES[activeTimeTile.tile]}) × ${NUMBER_FORMATTER.format(activeTimeTile.factor)} = +${NUMBER_FORMATTER.format(activeTimeTile.tileTime)} µs`
                : activeTimeRow
                  ? `Fila i=${activeTimeRow.row}: ${activeTimeRow.tilesInRow} pistas (+${NUMBER_FORMATTER.format(activeTimeRow.rowTime)} µs)`
                  : "Sumando (1 + i + j × 1000) × times[tile]."
              : `Se calcula en Fase 2 sobre ${NUMBER_FORMATTER.format(sim.knownFinalCount)} pistas conocidas.`}
          </p>
        </div>

        {/* KPI 2: Propagación / Pasadas */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Propagación (while True)
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-code">
              {NUMBER_FORMATTER.format(deducedSoFar)}
            </span>
            <span className="font-mono text-xs text-slate-400">
              / {NUMBER_FORMATTER.format(sim.deducedTotal)} deducidas
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {sim.passes.length === 0
              ? "Sin pistas dañadas deducibles (changed = False)."
              : inPhase2
                ? `${sim.passes.length} pasadas completadas · quedan ${NUMBER_FORMATTER.format(sim.remainingDotsCount)} celdas '.'.`
                : currentPassNumber > 0
                  ? `Pasada ${currentPassNumber}/${sim.passes.length} · changed = True`
                  : `${sim.passes.length} pasadas necesarias para converger.`}
          </p>
        </div>

        {/* KPI 3: Celda o fila inspeccionada */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {!sim.isDetailed && inPhase2 && !pinnedCell && !hoveredCell && activeTimeRow
              ? "Fila escaneada (for i)"
              : "Celda inspeccionada (i, j)"}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            {!sim.isDetailed && inPhase2 && !pinnedCell && !hoveredCell && activeTimeRow ? (
              <>
                <span className="font-mono text-2xl font-bold tabular-nums text-sky-300">
                  i = {activeTimeRow.row}
                </span>
                <span className="rounded-md border border-border bg-background/70 px-1.5 py-0.5 font-mono text-xs text-slate-300">
                  j = 0..{sim.cols - 1}
                </span>
              </>
            ) : (
              <>
                <span className="font-mono text-2xl font-bold tabular-nums text-sky-300">
                  {inspectedInfo ? `(${inspectedInfo.i}, ${inspectedInfo.j})` : "—"}
                </span>
                {inspectedInfo ? (
                  <span className="rounded-md border border-border bg-background/70 px-1.5 py-0.5 font-mono text-xs text-foreground">
                    {inspectedInfo.currentChar}
                  </span>
                ) : null}
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {!sim.isDetailed && inPhase2 && !pinnedCell && !hoveredCell && activeTimeRow
              ? `Recorre las ${sim.cols} columnas: ${activeTimeRow.tilesInRow} pistas sumadas en esta fila.`
              : inspectedInfo
                ? `factor = 1 + ${inspectedInfo.i} + ${inspectedInfo.j}×1000 = ${NUMBER_FORMATTER.format(inspectedInfo.factor)}`
                : "Haz clic en cualquier casilla para fijarla."}
          </p>
        </div>
      </div>

      {/* Área principal: Placa PCB (izquierda) + Inspector de evaluar_celda (derecha) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Placa PCB */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Placa PCB · {sim.rows}×{sim.cols}
              </span>
            </div>
            <span className="text-xs text-slate-400">
              {pinnedCell
                ? `Celda (${pinnedCell.i}, ${pinnedCell.j}) fijada`
                : "Pasa o haz clic en una celda para inspeccionarla"}
            </span>
          </div>

          {/* Lienzo SVG (pequeños) o Canvas (140x140) */}
          <div className="relative flex items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-3">
            {sim.isDetailed ? (
              <svg
                viewBox={`0 0 ${sim.cols * 100} ${sim.rows * 100}`}
                className="h-auto max-h-[520px] w-full max-w-[520px] select-none"
                role="img"
                aria-label={`Placa PCB de ${sim.rows} por ${sim.cols} celdas`}
                onMouseLeave={() => setHoveredCell(null)}
              >
                {/* Sustrato PCB con cuadrícula sutil */}
                {Array.from({ length: sim.rows }, (_, i) =>
                  Array.from({ length: sim.cols }, (_, j) => {
                    const idx = i * sim.cols + j;
                    const ch = getCellCharAtPhase1(sim, idx, phase1Cursor);
                    const pass = sim.cellPass[idx];
                    const timeOrder = sim.cellTimeOrder[idx];
                    const isCounted =
                      inPhase2 && timeOrder > 0 && timeOrder <= phase2Cursor;
                    const isActiveStep =
                      (!inPhase2 &&
                        activeDeduction?.i === i &&
                        activeDeduction?.j === j) ||
                      (inPhase2 &&
                        activeTimeTile?.i === i &&
                        activeTimeTile?.j === j);
                    const isInspected =
                      inspectedCoords?.i === i && inspectedCoords?.j === j;
                    const isJustWave =
                      !inPhase2 &&
                      pass > 0 &&
                      pass === currentPassNumber &&
                      ch !== ".";

                    let cellBg = "#0c1829";
                    if (ch === "#") {
                      cellBg = "#1e293b";
                    } else if (isActiveStep) {
                      cellBg = "rgba(251, 191, 36, 0.16)";
                    } else if (isCounted) {
                      cellBg = "rgba(52, 211, 153, 0.10)";
                    }

                    let strokeColor = "#34d399";
                    if (isTraceTile(ch)) {
                      if (pass === 0) strokeColor = "#34d399";
                      else if (isActiveStep) strokeColor = "#fbbf24";
                      else if (isJustWave) strokeColor = "#38bdf8";
                      else strokeColor = "#38bdf8";
                    }

                    const x = j * 100;
                    const y = i * 100;

                    return (
                      <g
                        key={`${i}-${j}`}
                        transform={`translate(${x}, ${y})`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredCell({ i, j })}
                        onClick={() =>
                          setPinnedCell((prev) =>
                            prev && prev.i === i && prev.j === j
                              ? null
                              : { i, j },
                          )
                        }
                      >
                        <rect
                          x={2}
                          y={2}
                          width={96}
                          height={96}
                          rx={10}
                          fill={cellBg}
                          stroke={
                            isInspected
                              ? "#fbbf24"
                              : isActiveStep
                                ? "#38bdf8"
                                : "#1a2a42"
                          }
                          strokeWidth={isInspected ? 5 : isActiveStep ? 4 : 2}
                        />

                        {/* Obstáculo # (tornillo / agujero de montaje PCB) */}
                        {ch === "#" ? (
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
                        ) : ch === "." ? (
                          /* Pad dañado */
                          <g>
                            <circle
                              cx={50}
                              cy={50}
                              r={12}
                              fill="none"
                              stroke="#475569"
                              strokeWidth={3}
                              strokeDasharray="6 6"
                            />
                            <circle cx={50} cy={50} r={4} fill="#64748b" />
                          </g>
                        ) : isTraceTile(ch) ? (
                          /* Pista PCB vectorial */
                          <g>
                            <path
                              d={getTraceSvgPath(ch)}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth={18}
                              strokeLinecap="round"
                            />
                            <path
                              d={getTraceSvgPath(ch)}
                              fill="none"
                              stroke="#ffffff"
                              strokeOpacity={0.18}
                              strokeWidth={5}
                              strokeLinecap="round"
                            />
                          </g>
                        ) : null}
                      </g>
                    );
                  }),
                )}

                {/* Superposición direccional U/D/L/R sobre la celda inspeccionada */}
                {inspectedInfo ? (
                  <g pointerEvents="none">
                    {DIR_LIST.map((d) => {
                      const nb = inspectedInfo.evaluation.neighbors[d];
                      const [df, dc] = DIRECTIONS[d];
                      const cx = inspectedInfo.j * 100 + 50 + dc * 48;
                      const cy = inspectedInfo.i * 100 + 50 + df * 48;
                      const fill =
                        nb.status === "required"
                          ? "#10b981"
                          : nb.status === "forbidden"
                            ? "#f43f5e"
                            : "#f59e0b";
                      const symbol =
                        nb.status === "required"
                          ? "✓"
                          : nb.status === "forbidden"
                            ? "×"
                            : "?";
                      return (
                        <g key={d} transform={`translate(${cx}, ${cy})`}>
                          <circle
                            r={16}
                            fill={fill}
                            stroke="#0c120e"
                            strokeWidth={4}
                          />
                          <text
                            y={6}
                            textAnchor="middle"
                            fontSize={19}
                            fontWeight={800}
                            fill="#0c120e"
                            className="font-mono"
                          >
                            {symbol}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                ) : null}
              </svg>
            ) : (
              <canvas
                ref={canvasRef}
                className="h-auto max-h-[560px] w-full max-w-[560px] cursor-crosshair rounded-lg"
                onMouseMove={(e) => setHoveredCell(resolveCanvasCoords(e))}
                onMouseLeave={() => setHoveredCell(null)}
                onClick={(e) => {
                  const pos = resolveCanvasCoords(e);
                  if (!pos) return;
                  setPinnedCell((prev) =>
                    prev && prev.i === pos.i && prev.j === pos.j ? null : pos,
                  );
                }}
              />
            )}
          </div>

          {/* Leyenda */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              Pista inicial
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              Deducida
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Pasada / paso actual
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-600" />
              Obstáculo (#)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-dashed border-slate-500" />
              Dañada (.)
            </span>
          </div>
        </div>

        {/* Inspector lateral: evaluar_celda(grid, i, j) o resumen de fila en Fase 2 (140x140) */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          {!sim.isDetailed && inPhase2 && !pinnedCell && !hoveredCell && activeTimeRow ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div>
                  <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-star">
                    calculate_time · Fila i = {activeTimeRow.row}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Escaneando columnas j = 0 .. {sim.cols - 1}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                <div className="rounded-xl border border-border/70 bg-background/60 p-2.5">
                  <p className="text-[10px] uppercase text-slate-400">Pistas</p>
                  <p className="mt-0.5 text-base font-bold text-code">
                    {activeTimeRow.tilesInRow}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-background/60 p-2.5">
                  <p className="text-[10px] uppercase text-slate-400">Dañadas</p>
                  <p className="mt-0.5 text-base font-bold text-slate-300">
                    {activeTimeRow.dotsInRow}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-background/60 p-2.5">
                  <p className="text-[10px] uppercase text-slate-400">Obst. #</p>
                  <p className="mt-0.5 text-base font-bold text-slate-400">
                    {activeTimeRow.obsInRow}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Desglose de piezas en fila {activeTimeRow.row}
                </p>
                <div className="flex flex-col gap-1.5">
                  {TRACE_TILES.map((tile) => (
                    <div
                      key={tile}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/50 px-2.5 py-1.5 font-mono text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <MiniTileGlyph tile={tile} size={18} stroke="#34d399" />
                        <span className="font-bold text-foreground">{tile}</span>
                        <span className="text-[11px] text-slate-400">
                          ×{activeTimeRow.rowTileCounts[tile]}
                        </span>
                      </div>
                      <span className="tabular-nums text-star">
                        +{NUMBER_FORMATTER.format(activeTimeRow.rowTileTimes[tile])} µs
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-star/35 bg-star/10 p-3 font-mono text-xs">
                <p className="text-[11px] uppercase tracking-wider text-star">
                  Subtotal fila {activeTimeRow.row}
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                  +{NUMBER_FORMATTER.format(activeTimeRow.rowTime)} µs
                </p>
                <p className="mt-1 font-sans text-[11px] text-slate-300">
                  Pasa el ratón o haz clic sobre cualquier casilla de la placa para abrir{" "}
                  <code className="font-mono text-code">evaluate_cell(i, j)</code>.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div>
                  <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-code">
                    evaluate_cell(grid, i, j)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {inspectedInfo
                      ? `Fila i=${inspectedInfo.i}, Columna j=${inspectedInfo.j}`
                      : "Selecciona una celda"}
                  </p>
                </div>
                {pinnedCell ? (
                  <button
                    type="button"
                    onClick={() => setPinnedCell(null)}
                    className="rounded-lg border border-star/40 bg-star/15 px-2 py-1 font-mono text-[11px] font-medium text-star hover:bg-star/25"
                  >
                    Soltar pin ×
                  </button>
                ) : null}
              </div>

          {inspectedInfo ? (
            <>
              {/* Mini-lupa 3x3 + estado de la celda */}
              <div className="flex items-center gap-3.5 rounded-xl border border-border/70 bg-background/60 p-3">
                <div className="grid grid-cols-3 gap-1">
                  {inspectedInfo.mini3x3.map((cell, idx) => {
                    const isCenter = idx === 4;
                    return (
                      <div
                        key={idx}
                        className={`flex h-9 w-9 items-center justify-center rounded-md border font-mono text-xs ${
                          isCenter
                            ? "border-star bg-star/15 ring-1 ring-star/50"
                            : cell.ch === null
                              ? "border-rose-500/30 bg-rose-950/20 text-rose-400/70"
                              : cell.ch === "#"
                                ? "border-slate-600 bg-slate-800 text-slate-300"
                                : "border-border/70 bg-surface"
                        }`}
                      >
                        {cell.ch === null ? (
                          "✕"
                        ) : isTraceTile(cell.ch) ? (
                          <MiniTileGlyph
                            tile={cell.ch}
                            size={24}
                            stroke={isCenter ? "#fbbf24" : "#34d399"}
                          />
                        ) : (
                          <span className="text-slate-400">{cell.ch}</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="min-w-0 flex-1 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Estado:</span>
                    <span className="font-mono font-semibold text-foreground">
                      {inspectedInfo.currentChar === "#"
                        ? "Obstáculo (#)"
                        : inspectedInfo.currentChar === "."
                          ? "Dañada (.)"
                          : inspectedInfo.passDeduced === 0
                            ? `Inicial (${inspectedInfo.currentChar})`
                            : `Deducida en P${inspectedInfo.passDeduced} (${inspectedInfo.currentChar})`}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    obligatorias:{" "}
                    <span className="text-emerald-300">
                      {"{"}
                      {inspectedInfo.evaluation.obligatorias.join(", ")}
                      {"}"}
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    prohibidas:{" "}
                    <span className="text-rose-300">
                      {"{"}
                      {inspectedInfo.evaluation.prohibidas.join(", ")}
                      {"}"}
                    </span>
                  </p>
                </div>
              </div>

              {/* 4 vecinos U / D / L / R */}
              <div className="flex flex-col gap-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Restricciones de los 4 vecinos
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {DIR_LIST.map((d) => {
                    const nb = inspectedInfo.evaluation.neighbors[d];
                    const badgeClass =
                      nb.status === "required"
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                        : nb.status === "forbidden"
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                          : "border-amber-500/35 bg-amber-500/10 text-amber-300";
                    const tag =
                      nb.status === "required"
                        ? "OBLIG."
                        : nb.status === "forbidden"
                          ? "PROHIB."
                          : "LIBRE";
                    return (
                      <div
                        key={d}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/50 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-200">
                            {DIR_LABELS[d]}
                          </span>
                          <p className="truncate text-[11px] text-slate-400">
                            {nb.reason}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${badgeClass}`}
                        >
                          {tag}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Filtro de las 6 piezas candidatas */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                    posibles ({inspectedInfo.evaluation.posibles.length}/6)
                  </p>
                  {inspectedInfo.currentChar !== "#" ? (
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        inspectedInfo.evaluation.posibles.length === 1
                          ? "text-code"
                          : "text-amber-300"
                      }`}
                    >
                      {inspectedInfo.evaluation.posibles.length === 1
                        ? "len == 1 → ¡Única!"
                        : "Indeterminada"}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TRACE_TILES.map((tile) => {
                    const isPossible =
                      inspectedInfo.currentChar !== "#" &&
                      inspectedInfo.evaluation.posibles.includes(tile);
                    const isWinner =
                      isPossible &&
                      inspectedInfo.evaluation.posibles.length === 1;
                    return (
                      <div
                        key={tile}
                        className={`flex items-center justify-between rounded-lg border px-2 py-1.5 font-mono text-xs transition-opacity ${
                          isWinner
                            ? "border-code/60 bg-code/15 text-code ring-1 ring-code/40"
                            : isPossible
                              ? "border-sky-400/40 bg-sky-400/10 text-sky-200"
                              : "border-border/50 bg-background/30 text-slate-500 opacity-45"
                        }`}
                      >
                        <MiniTileGlyph
                          tile={tile}
                          size={18}
                          stroke={
                            isWinner
                              ? "#34d399"
                              : isPossible
                                ? "#38bdf8"
                                : "#64748b"
                          }
                        />
                        <span className="font-bold">{tile}</span>
                        <span className="text-[10px] opacity-80">
                          {TILE_TIMES[tile]}µs
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Desglose de tiempo de la celda */}
              <div className="rounded-xl border border-border/70 bg-background/60 p-3 font-mono text-xs">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Coste de impresión de ({inspectedInfo.i}, {inspectedInfo.j})
                </p>
                {inspectedInfo.cellCost !== null &&
                inspectedInfo.baseTime !== null ? (
                  <p className="mt-1 text-slate-200">
                    {inspectedInfo.baseTime} ×{" "}
                    {NUMBER_FORMATTER.format(inspectedInfo.factor)} ={" "}
                    <span className="font-bold text-star">
                      {NUMBER_FORMATTER.format(inspectedInfo.cellCost)} µs
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-slate-500">
                    0 µs (no se suma si es &apos;#&apos; o &apos;.&apos;)
                  </p>
                )}
              </div>
            </>
          ) : null}
            </>
          )}
        </aside>
      </div>

      {/* Gráfica de convergencia por pasadas (Opción 2) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
              Convergencia por pasadas del bucle while True
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {sim.passes.length > 0
                ? "Haz clic en cualquier barra para saltar directamente al final de esa pasada."
                : "Este tablero no requiere pasadas de deducción."}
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

        {sim.passes.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-9">
            {sim.passes.map((pass) => {
              const pct = Math.max(
                10,
                Math.round((pass.deducedCount / maxPassCount) * 100),
              );
              const isReached = phase1Cursor >= pass.endStep;
              const isCurrent =
                !inPhase2 && currentPassNumber === pass.passNumber;
              const barColor = getWaveColor(pass.passNumber, sim.passes.length);

              return (
                <button
                  key={pass.passNumber}
                  type="button"
                  onClick={() => handleJumpToPass(pass.endStep)}
                  className={`group flex flex-col justify-between gap-2 rounded-xl border p-2.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                    isCurrent
                      ? "border-star/70 bg-surface-elevated ring-1 ring-star/40"
                      : isReached
                        ? "border-border bg-background/70 hover:border-code/50"
                        : "border-border/50 bg-background/30 opacity-65 hover:opacity-100"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="font-semibold text-slate-300">
                      P{pass.passNumber}
                    </span>
                    <span className="tabular-nums text-foreground">
                      +{NUMBER_FORMATTER.format(pass.deducedCount)}
                    </span>
                  </div>
                  <div className="h-10 w-full overflow-hidden rounded-md bg-slate-900/80 p-0.5 flex items-end">
                    <div
                      className="w-full rounded-sm transition-all"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: barColor,
                        opacity: isReached || isCurrent ? 1 : 0.45,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
