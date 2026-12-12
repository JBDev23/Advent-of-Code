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

export type Day03VizMode = "aligned" | "rotated";

interface Day03VizProps {
  datasets: ChallengeDatasets;
  mode: Day03VizMode;
}

type AlignedDatasetKey = "mini5" | "mini7" | "full5" | "input";
type RotatedDatasetKey = "rot1" | "rot6" | "rot5" | "full7" | "input";
type DatasetKey = AlignedDatasetKey | RotatedDatasetKey;
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type FilterKey =
  | "all"
  | "small"
  | "medium"
  | "large"
  | "aligned"
  | "rotated";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface TreePoint {
  index: number;
  x: number;
  y: number;
}

interface Point2D {
  x: number;
  y: number;
}

interface FoundSquare {
  id: number; // 1-based
  x: number; // x1
  y: number; // y1
  dx: number; // > 0
  dy: number; // >= 0 (0 for grid-aligned)
  corners: [Point2D, Point2D, Point2D, Point2D]; // P1, P2, P3, P4 in polygon order
  anchorIndex: number; // 0-based index into trees[] (i)
  pairStepIndex: number; // 0-based index into pairTests[] (Part 2 detailed mode) or anchorIndex
}

interface PairTest {
  stepIndex: number;
  i: number;
  j: number;
  maxD: number; // Part 1: max_d - 1 for this anchor (0 in Part 2)
  p1: Point2D;
  p2: Point2D;
  dx: number;
  dy: number;
  p3: Point2D; // Part 1: (x+d, y+d), Part 2: (x2 - dy, y2 + dx)
  p4: Point2D; // Part 1: (x, y+d),   Part 2: (x1 - dy, y1 + dx)
  p2HasTree: boolean;
  p3InBounds: boolean;
  p4InBounds: boolean;
  p3HasTree: boolean;
  p4HasTree: boolean;
  isSquare: boolean;
  squareId: number | null;
}

interface ParsedForest {
  rows: number;
  cols: number;
  grid: boolean[][];
  trees: TreePoint[];
  squares: FoundSquare[];
  squaresByAnchor: FoundSquare[][];
  maxSide: number;
  // Part 2 two-phase playback metadata
  isDetailedPairs: boolean; // true for small maps where we step every (i, j) pair
  pairTests: PairTest[]; // populated when isDetailedPairs === true
  samplePairByAnchor: (PairTest | null)[]; // representative pair for each anchor on large maps
  phase1Steps: number; // steps to extract lista_puntos
  phase2Steps: number; // steps to test combinations
}

interface PresetMap {
  key: Exclude<DatasetKey, "input">;
  shortLabel: string;
  raw: string;
}

const ALIGNED_PRESETS: readonly PresetMap[] = [
  {
    key: "mini5",
    shortLabel: "5×5 (5)",
    raw: ["#.#.#", ".....", "#.#.#", ".....", "#.#.#"].join("\n"),
  },
  {
    key: "mini7",
    shortLabel: "7×7 (2)",
    raw: [
      "#...#..",
      ".......",
      "..#...#",
      ".......",
      "#...#..",
      ".......",
      "..#...#",
    ].join("\n"),
  },
  {
    key: "full5",
    shortLabel: "5×5 (30)",
    raw: ["#####", "#####", "#####", "#####", "#####"].join("\n"),
  },
];

const ROTATED_PRESETS: readonly PresetMap[] = [
  {
    key: "rot1",
    shortLabel: "5×5 rot. (1)",
    raw: [".#...", "....#", ".....", "#....", "...#."].join("\n"),
  },
  {
    key: "rot6",
    shortLabel: "7×7 rot. (6)",
    raw: [
      "..#....",
      "....#..",
      ".#....#",
      "...#...",
      "#....#.",
      "..#....",
      "....#..",
    ].join("\n"),
  },
  {
    key: "rot5",
    shortLabel: "5×5 mix (5)",
    raw: ["#.###", ".##.#", "##.##", ".#.#.", ".##.#"].join("\n"),
  },
  {
    key: "full7",
    shortLabel: "7×7 (196)",
    raw: [
      "#######",
      "#######",
      "#######",
      "#######",
      "#######",
      "#######",
      "#######",
    ].join("\n"),
  },
];

const ALL_PRESET_RAW: Record<Exclude<DatasetKey, "input">, string> = {
  mini5: ALIGNED_PRESETS[0].raw,
  mini7: ALIGNED_PRESETS[1].raw,
  full5: ALIGNED_PRESETS[2].raw,
  rot1: ROTATED_PRESETS[0].raw,
  rot6: ROTATED_PRESETS[1].raw,
  rot5: ROTATED_PRESETS[2].raw,
  full7: ROTATED_PRESETS[3].raw,
};

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 460, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 120, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 32, batchSize: 5 },
  turbo: { label: "Turbo", intervalMs: 22, batchSize: 28 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function parseForest(raw: string | null, mode: Day03VizMode): ParsedForest {
  if (!raw) {
    return {
      rows: 0,
      cols: 0,
      grid: [],
      trees: [],
      squares: [],
      squaresByAnchor: [],
      maxSide: 1,
      isDetailedPairs: false,
      pairTests: [],
      samplePairByAnchor: [],
      phase1Steps: 0,
      phase2Steps: 0,
    };
  }

  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const rows = lines.length;
  const cols = rows > 0 ? lines[0].length : 0;

  const grid: boolean[][] = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => lines[y]?.[x] === "#"),
  );

  const trees: TreePoint[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x]) {
        trees.push({ index: trees.length, x, y });
      }
    }
  }

  const squares: FoundSquare[] = [];
  const squaresByAnchor: FoundSquare[][] = Array.from(
    { length: trees.length },
    () => [],
  );
  let maxSide = 1;

  if (mode === "aligned") {
    const isDetailedDistances = trees.length <= 60;
    const distanceTests: PairTest[] = [];
    const sampleByAnchor: (PairTest | null)[] = Array.from(
      { length: trees.length },
      () => null,
    );

    for (let i = 0; i < trees.length; i++) {
      const { x, y } = trees[i];
      const maxD = Math.min(cols - x, rows - y);
      for (let d = 1; d < maxD; d++) {
        const p2HasTree = grid[y][x + d];
        const p4HasTree = grid[y + d][x];
        const p3HasTree = grid[y + d][x + d];
        const isSquare = p2HasTree && p4HasTree && p3HasTree;

        let squareId: number | null = null;
        if (isSquare) {
          squareId = squares.length + 1;
          const sq: FoundSquare = {
            id: squareId,
            x,
            y,
            dx: d,
            dy: 0,
            corners: [
              { x, y },
              { x: x + d, y },
              { x: x + d, y: y + d },
              { x, y: y + d },
            ],
            anchorIndex: i,
            pairStepIndex: isDetailedDistances ? distanceTests.length : i,
          };
          squares.push(sq);
          squaresByAnchor[i].push(sq);
          if (d > maxSide) maxSide = d;
        }

        if (isDetailedDistances) {
          distanceTests.push({
            stepIndex: distanceTests.length,
            i,
            j: i,
            maxD: maxD - 1,
            p1: { x, y },
            p2: { x: x + d, y },
            dx: d,
            dy: 0,
            p3: { x: x + d, y: y + d },
            p4: { x, y: y + d },
            p2HasTree,
            p3InBounds: true,
            p4InBounds: true,
            p3HasTree,
            p4HasTree,
            isSquare,
            squareId,
          });
        } else if (isSquare || sampleByAnchor[i] === null) {
          sampleByAnchor[i] = {
            stepIndex: i,
            i,
            j: i,
            maxD: maxD - 1,
            p1: { x, y },
            p2: { x: x + d, y },
            dx: d,
            dy: 0,
            p3: { x: x + d, y: y + d },
            p4: { x, y: y + d },
            p2HasTree,
            p3InBounds: true,
            p4InBounds: true,
            p3HasTree,
            p4HasTree,
            isSquare,
            squareId,
          };
        }
      }
    }

    return {
      rows,
      cols,
      grid,
      trees,
      squares,
      squaresByAnchor,
      maxSide,
      isDetailedPairs: isDetailedDistances,
      pairTests: distanceTests,
      samplePairByAnchor: sampleByAnchor,
      phase1Steps: 0,
      phase2Steps: isDetailedDistances ? distanceTests.length : trees.length,
    };
  }

  // Part 2:
  // Fase 1: extraer lista_puntos y puntos del mapa
  // Fase 2: probar combinaciones (i, j) con dx > 0 y dy >= 0
  const isDetailedPairs = trees.length <= 60;
  const pairTests: PairTest[] = [];
  const samplePairByAnchor: (PairTest | null)[] = Array.from(
    { length: trees.length },
    () => null,
  );

  for (let i = 0; i < trees.length; i++) {
    const a = trees[i];
    for (let j = i + 1; j < trees.length; j++) {
      const b = trees[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;

      if (dx > 0 && dy >= 0) {
        const cx = b.x - dy;
        const cy = b.y + dx;
        const dxx = a.x - dy;
        const dyy = a.y + dx;

        const p3InBounds = cx >= 0 && cx < cols && cy >= 0 && cy < rows;
        const p4InBounds = dxx >= 0 && dxx < cols && dyy >= 0 && dyy < rows;
        const p3HasTree = p3InBounds && grid[cy][cx];
        const p4HasTree = p4InBounds && grid[dyy][dxx];
        const isSquare = p3HasTree && p4HasTree;

        let squareId: number | null = null;
        if (isSquare) {
          squareId = squares.length + 1;
          const sq: FoundSquare = {
            id: squareId,
            x: a.x,
            y: a.y,
            dx,
            dy,
            corners: [
              { x: a.x, y: a.y },
              { x: b.x, y: b.y },
              { x: cx, y: cy },
              { x: dxx, y: dyy },
            ],
            anchorIndex: i,
            pairStepIndex: isDetailedPairs ? pairTests.length : i,
          };
          squares.push(sq);
          squaresByAnchor[i].push(sq);
          const span = Math.max(dx, dy);
          if (span > maxSide) maxSide = span;
        }

        if (isDetailedPairs) {
          pairTests.push({
            stepIndex: pairTests.length,
            i,
            j,
            maxD: 0,
            p1: { x: a.x, y: a.y },
            p2: { x: b.x, y: b.y },
            dx,
            dy,
            p3: { x: cx, y: cy },
            p4: { x: dxx, y: dyy },
            p2HasTree: true,
            p3InBounds,
            p4InBounds,
            p3HasTree,
            p4HasTree,
            isSquare,
            squareId,
          });
        } else if (isSquare || samplePairByAnchor[i] === null) {
          samplePairByAnchor[i] = {
            stepIndex: i,
            i,
            j,
            maxD: 0,
            p1: { x: a.x, y: a.y },
            p2: { x: b.x, y: b.y },
            dx,
            dy,
            p3: { x: cx, y: cy },
            p4: { x: dxx, y: dyy },
            p2HasTree: true,
            p3InBounds,
            p4InBounds,
            p3HasTree,
            p4HasTree,
            isSquare,
            squareId,
          };
        }
      }
    }
  }

  // Phase 1 steps: 1 step per tree on small maps, or 1 step per row on 141x141
  const phase1Steps = isDetailedPairs ? trees.length : rows;
  const phase2Steps = isDetailedPairs ? pairTests.length : trees.length;

  return {
    rows,
    cols,
    grid,
    trees,
    squares,
    squaresByAnchor,
    maxSide,
    isDetailedPairs,
    pairTests,
    samplePairByAnchor,
    phase1Steps,
    phase2Steps,
  };
}

function getAlignedTier(
  d: number,
  gridSpan: number,
): "small" | "medium" | "large" {
  const ratio = d / Math.max(1, gridSpan - 1);
  if (ratio <= 0.25) return "small";
  if (ratio <= 0.55) return "medium";
  return "large";
}

function getRotatedCategory(sq: FoundSquare): "aligned" | "rotated" {
  return sq.dy === 0 ? "aligned" : "rotated";
}

function getSquarePalette(
  sq: FoundSquare,
  mode: Day03VizMode,
  gridSpan: number,
): {
  stroke: string;
  fill: string;
  badgeClass: string;
  categoryKey: FilterKey;
} {
  if (mode === "aligned") {
    const tier = getAlignedTier(sq.dx, gridSpan);
    if (tier === "small") {
      return {
        stroke: "#34d399",
        fill: "rgba(52, 211, 153, 0.12)",
        badgeClass: "border-emerald-400/35 bg-emerald-400/10 text-emerald-300",
        categoryKey: "small",
      };
    }
    if (tier === "medium") {
      return {
        stroke: "#38bdf8",
        fill: "rgba(56, 189, 248, 0.11)",
        badgeClass: "border-sky-400/35 bg-sky-400/10 text-sky-300",
        categoryKey: "medium",
      };
    }
    return {
      stroke: "#fbbf24",
      fill: "rgba(251, 191, 36, 0.11)",
      badgeClass: "border-amber-400/35 bg-amber-400/10 text-amber-300",
      categoryKey: "large",
    };
  }

  const cat = getRotatedCategory(sq);
  if (cat === "aligned") {
    return {
      stroke: "#34d399",
      fill: "rgba(52, 211, 153, 0.12)",
      badgeClass: "border-emerald-400/35 bg-emerald-400/10 text-emerald-300",
      categoryKey: "aligned",
    };
  }
  return {
    stroke: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.12)",
    badgeClass: "border-sky-400/35 bg-sky-400/10 text-sky-300",
    categoryKey: "rotated",
  };
}

export function Day03Viz({ datasets, mode }: Day03VizProps) {
  const baseId = useId();
  const isRotated = mode === "rotated";
  const presets = isRotated ? ROTATED_PRESETS : ALIGNED_PRESETS;
  const defaultKey: DatasetKey = isRotated ? "rot1" : "mini5";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const realRaw = datasets.input ?? datasets.example;

  const [datasetKey, setDatasetKey] = useState<DatasetKey>(defaultKey);
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedSquareId, setSelectedSquareId] = useState<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");

  const realDims = useMemo(() => {
    if (!realRaw) return { rows: 0, cols: 0 };
    const lines = realRaw
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return { rows: lines.length, cols: lines[0]?.length ?? 0 };
  }, [realRaw]);

  const activeRaw =
    datasetKey === "input" ? realRaw : ALL_PRESET_RAW[datasetKey];

  const forest = useMemo(
    () => parseForest(activeRaw, mode),
    [activeRaw, mode],
  );

  const totalTrees = forest.trees.length;
  const gridSpan = Math.max(forest.rows, forest.cols, 1);

  // Unified step timeline:
  // - Part 1: 0 .. phase2Steps (each (x, y, d) test on small maps, or each tree on 141x141)
  // - Part 2: 0 .. phase1Steps (extract lista_puntos) .. phase1Steps + phase2Steps (test (i, j) pairs)
  const totalSteps = forest.phase1Steps + forest.phase2Steps;

  const isPhase1 = isRotated && cursor <= forest.phase1Steps;
  const phase2Cursor = isRotated ? Math.max(0, cursor - forest.phase1Steps) : cursor;

  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;

  // How many points have been scanned/extracted so far
  const extractedTreeCount = useMemo(() => {
    if (!isRotated) {
      if (isFinished) return totalTrees;
      if (forest.isDetailedPairs) {
        const test = cursor > 0 ? forest.pairTests[cursor - 1] : null;
        return test ? test.i + 1 : 0;
      }
      return Math.min(cursor, totalTrees);
    }
    if (cursor >= forest.phase1Steps) return totalTrees;
    if (forest.isDetailedPairs) return cursor;
    // Large map: cursor corresponds to scanned rows (1..rows)
    let count = 0;
    for (let i = 0; i < forest.trees.length; i++) {
      if (forest.trees[i].y < cursor) count++;
      else break;
    }
    return count;
  }, [
    isRotated,
    isFinished,
    cursor,
    forest.phase1Steps,
    forest.isDetailedPairs,
    forest.pairTests,
    forest.trees,
    totalTrees,
  ]);

  // Advance playback on timer
  useEffect(() => {
    if (!isActivePlaying) return;

    const { intervalMs, batchSize } = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => Math.min(prev + batchSize, totalSteps));
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, totalSteps]);

  // Active candidate test (Part 1 distance d test, or Part 2 Phase 2 pair (i, j) test)
  const activePairTest: PairTest | null = useMemo(() => {
    if (isPhase1 || phase2Cursor <= 0) return null;
    if (forest.isDetailedPairs) {
      return forest.pairTests[phase2Cursor - 1] ?? null;
    }
    return forest.samplePairByAnchor[phase2Cursor - 1] ?? null;
  }, [
    isPhase1,
    phase2Cursor,
    forest.isDetailedPairs,
    forest.pairTests,
    forest.samplePairByAnchor,
  ]);

  // Discovered squares up to current cursor
  const discoveredSquares = useMemo(() => {
    if (isPhase1 || phase2Cursor <= 0) return [] as FoundSquare[];

    const result: FoundSquare[] = [];
    for (let i = 0; i < forest.squares.length; i++) {
      const sq = forest.squares[i];
      const stepPos = forest.isDetailedPairs ? sq.pairStepIndex : sq.anchorIndex;
      if (stepPos < phase2Cursor) {
        result.push(sq);
      } else {
        break;
      }
    }
    return result;
  }, [forest.squares, forest.isDetailedPairs, isPhase1, phase2Cursor]);

  const categoryCounts = useMemo(() => {
    const counts = {
      small: 0,
      medium: 0,
      large: 0,
      aligned: 0,
      rotated: 0,
    };
    for (const sq of discoveredSquares) {
      counts[getAlignedTier(sq.dx, gridSpan)]++;
      counts[getRotatedCategory(sq)]++;
    }
    return counts;
  }, [discoveredSquares, gridSpan]);

  const largestDiscovered = useMemo(() => {
    let best: FoundSquare | null = null;
    for (const sq of discoveredSquares) {
      if (!best || sq.dx + sq.dy > best.dx + best.dy) {
        best = sq;
      }
    }
    return best;
  }, [discoveredSquares]);

  const activeTree: TreePoint | null = useMemo(() => {
    if (isPhase1) {
      return extractedTreeCount > 0
        ? forest.trees[extractedTreeCount - 1]
        : null;
    }
    if (activePairTest) {
      return forest.trees[activePairTest.i] ?? null;
    }
    return phase2Cursor > 0 && phase2Cursor <= totalTrees
      ? forest.trees[phase2Cursor - 1]
      : null;
  }, [
    totalTrees,
    forest.trees,
    isPhase1,
    extractedTreeCount,
    activePairTest,
    phase2Cursor,
  ]);

  // Inspected square: user selection overrides live state; when testing a candidate
  // that is NOT a square we show the live candidate test in the loupe instead!
  const inspectedSquare: FoundSquare | null = useMemo(() => {
    if (selectedSquareId !== null) {
      return (
        discoveredSquares.find((sq) => sq.id === selectedSquareId) ?? null
      );
    }
    if (activePairTest) {
      if (activePairTest.squareId !== null) {
        return (
          discoveredSquares.find((sq) => sq.id === activePairTest.squareId) ??
          null
        );
      }
      return null;
    }
    return null;
  }, [selectedSquareId, discoveredSquares, activePairTest]);

  const nextSquareCursor = useMemo(() => {
    for (let i = 0; i < forest.squares.length; i++) {
      const sq = forest.squares[i];
      const stepInTimeline =
        forest.phase1Steps +
        (forest.isDetailedPairs ? sq.pairStepIndex : sq.anchorIndex) +
        1;
      if (stepInTimeline > cursor) {
        return stepInTimeline;
      }
    }
    return null;
  }, [forest.squares, forest.phase1Steps, forest.isDetailedPairs, cursor]);

  const recentSquares = useMemo(() => {
    const filtered =
      activeFilter === "all"
        ? discoveredSquares
        : discoveredSquares.filter(
            (sq) =>
              getSquarePalette(sq, mode, gridSpan).categoryKey === activeFilter,
          );
    return filtered.slice(-18).reverse();
  }, [discoveredSquares, activeFilter, mode, gridSpan]);

  // Window of lista_puntos for Part 2 panel (centered around i or latest extracted point)
  const visiblePointsWindow = useMemo(() => {
    if (!isRotated || extractedTreeCount === 0) return [];
    const maxVisible = 14;
    if (extractedTreeCount <= maxVisible) {
      return forest.trees.slice(0, extractedTreeCount);
    }
    const focusIdx = isPhase1
      ? extractedTreeCount - 1
      : (activePairTest?.i ?? 0);
    const start = Math.max(
      0,
      Math.min(
        focusIdx - Math.floor(maxVisible / 2),
        extractedTreeCount - maxVisible,
      ),
    );
    return forest.trees.slice(start, start + maxVisible);
  }, [isRotated, extractedTreeCount, forest.trees, isPhase1, activePairTest]);

  // Draw the interactive misty forest radar on <canvas>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displaySize = 520;
    if (
      canvas.width !== displaySize * dpr ||
      canvas.height !== displaySize * dpr
    ) {
      canvas.width = displaySize * dpr;
      canvas.height = displaySize * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background misty forest gradient
    const bgGrad = ctx.createRadialGradient(
      displaySize * 0.5,
      displaySize * 0.45,
      20,
      displaySize * 0.5,
      displaySize * 0.5,
      displaySize * 0.72,
    );
    bgGrad.addColorStop(0, isRotated ? "#10182d" : "#0d1b2a");
    bgGrad.addColorStop(0.65, "#091321");
    bgGrad.addColorStop(1, "#0c120e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, displaySize, displaySize);

    const rows = forest.rows;
    const cols = forest.cols;
    if (rows === 0 || cols === 0) {
      ctx.restore();
      return;
    }

    const pad = rows <= 10 ? 34 : 18;
    const usable = displaySize - pad * 2;
    const cell = usable / Math.max(rows, cols);
    const offsetX = pad + (usable - cols * cell) / 2;
    const offsetY = pad + (usable - rows * cell) / 2;

    const cx = (x: number) => offsetX + (x + 0.5) * cell;
    const cy = (y: number) => offsetY + (y + 0.5) * cell;

    // Subtle coordinate grid
    ctx.strokeStyle =
      rows <= 10 ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.05)";
    ctx.lineWidth = 1;
    const gridStep = rows <= 10 ? 1 : 10;
    for (let x = 0; x <= cols; x += gridStep) {
      const px = offsetX + x * cell;
      ctx.beginPath();
      ctx.moveTo(px, offsetY);
      ctx.lineTo(px, offsetY + rows * cell);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y += gridStep) {
      const py = offsetY + y * cell;
      ctx.beginPath();
      ctx.moveTo(offsetX, py);
      ctx.lineTo(offsetX + cols * cell, py);
      ctx.stroke();
    }

    // Phase 1 scanline (Part 2 extracting lista_puntos) or Part 1 anchor scanline
    if (!isFinished && ((isRotated && isPhase1 && cursor > 0) || (!isRotated && activeTree))) {
      const scanRowY =
        isRotated && !forest.isDetailedPairs
          ? cy(Math.min(cursor - 1, rows - 1))
          : activeTree
            ? cy(activeTree.y)
            : offsetY;

      const scanGrad = ctx.createLinearGradient(0, scanRowY - 14, 0, scanRowY + 14);
      scanGrad.addColorStop(0, "rgba(52, 211, 153, 0)");
      scanGrad.addColorStop(0.5, "rgba(52, 211, 153, 0.16)");
      scanGrad.addColorStop(1, "rgba(52, 211, 153, 0)");
      ctx.fillStyle = scanGrad;
      ctx.fillRect(offsetX, scanRowY - 14, cols * cell, 28);

      ctx.strokeStyle = "rgba(52, 211, 153, 0.5)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(offsetX, scanRowY);
      ctx.lineTo(offsetX + cols * cell, scanRowY);
      ctx.stroke();

      if (!isRotated && activeTree) {
        const scanX = cx(activeTree.x);
        ctx.beginPath();
        ctx.moveTo(scanX, scanRowY);
        ctx.lineTo(scanX, offsetY + rows * cell);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    const traceSquarePath = (sq: FoundSquare) => {
      const [p0, p1, p2, p3] = sq.corners;
      ctx.beginPath();
      ctx.moveTo(cx(p0.x), cy(p0.y));
      ctx.lineTo(cx(p1.x), cy(p1.y));
      ctx.lineTo(cx(p2.x), cy(p2.y));
      ctx.lineTo(cx(p3.x), cy(p3.y));
      ctx.closePath();
    };

    // Draw all discovered squares
    for (let i = 0; i < discoveredSquares.length; i++) {
      const sq = discoveredSquares[i];
      const palette = getSquarePalette(sq, mode, gridSpan);
      const matchesFilter =
        activeFilter === "all" || activeFilter === palette.categoryKey;
      const isInspected = inspectedSquare?.id === sq.id;
      const isFresh =
        !isPhase1 &&
        activeTree !== null &&
        sq.anchorIndex === activeTree.index;

      if (isInspected) continue;

      ctx.save();
      if (!matchesFilter) {
        ctx.globalAlpha = 0.05;
      } else if (isFresh) {
        ctx.globalAlpha = 0.88;
      } else {
        ctx.globalAlpha =
          rows <= 10
            ? 0.45
            : isRotated && discoveredSquares.length > 500
              ? 0.22
              : 0.34;
      }

      ctx.strokeStyle = isFresh ? "#fbbf24" : palette.stroke;
      ctx.lineWidth = rows <= 10 ? 2.2 : isFresh ? 2 : 0.95;
      ctx.fillStyle = palette.fill;

      traceSquarePath(sq);
      if (rows <= 10 || isFresh) {
        ctx.fill();
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw trees
    const treeRadius =
      rows <= 10 ? Math.max(5.5, cell * 0.14) : Math.max(1.4, cell * 0.38);
    for (let i = 0; i < forest.trees.length; i++) {
      const t = forest.trees[i];
      const px = cx(t.x);
      const py = cy(t.y);
      const isExtracted = i < extractedTreeCount;
      const isP1 = isRotated && !isPhase1 && activePairTest?.i === i;
      const isP2 = isRotated && !isPhase1 && activePairTest?.j === i;
      const isCurrent =
        (!isRotated && activeTree?.index === i) ||
        (isRotated && isPhase1 && i === extractedTreeCount - 1) ||
        isP1;

      if (rows <= 10) {
        ctx.save();
        ctx.fillStyle = isP2
          ? "#38bdf8"
          : isCurrent
            ? "#fbbf24"
            : isExtracted
              ? "#34d399"
              : "#334155";
        ctx.beginPath();
        ctx.moveTo(px, py - treeRadius * 1.45);
        ctx.lineTo(px + treeRadius * 1.05, py + treeRadius * 0.95);
        ctx.lineTo(px - treeRadius * 1.05, py + treeRadius * 0.95);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = isExtracted ? "#10b981" : "#1e293b";
        ctx.fillRect(
          px - treeRadius * 0.22,
          py + treeRadius * 0.95,
          treeRadius * 0.44,
          treeRadius * 0.45,
        );

        // Index badge on small maps in Part 2 once extracted into lista_puntos
        if (isRotated && isExtracted && rows <= 7) {
          ctx.fillStyle = isP1 || isP2 ? "#f8fafc" : "#94a3b8";
          ctx.font = "600 10px monospace";
          ctx.textAlign = "left";
          ctx.fillText(String(i), px + treeRadius * 1.15, py - treeRadius * 0.6);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = isP2
          ? "#38bdf8"
          : isCurrent
            ? "#fbbf24"
            : isExtracted
              ? "rgba(52, 211, 153, 0.85)"
              : "rgba(100, 116, 139, 0.42)";
        ctx.beginPath();
        ctx.arc(
          px,
          py,
          isCurrent || isP2 ? treeRadius * 2.1 : treeRadius,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    // Draw live candidate test (Part 1 distance d or Part 2 pair (i, j))
    if (
      !isPhase1 &&
      selectedSquareId === null &&
      activePairTest &&
      !activePairTest.isSquare
    ) {
      const { p1, p2, p3, p4, p2HasTree, p3HasTree, p4HasTree } = activePairTest;
      ctx.save();
      // Candidate polygon (dashed)
      ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
      ctx.lineWidth = rows <= 10 ? 2 : 1.3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(cx(p1.x), cy(p1.y));
      ctx.lineTo(cx(p2.x), cy(p2.y));
      ctx.lineTo(cx(p3.x), cy(p3.y));
      ctx.lineTo(cx(p4.x), cy(p4.y));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      if (isRotated) {
        // Solid cyan vector P1 -> P2 in Part 2
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = rows <= 10 ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(cx(p1.x), cy(p1.y));
        ctx.lineTo(cx(p2.x), cy(p2.y));
        ctx.stroke();
      }

      // Check markers on tested corners (green if #, red if missing)
      const checkPts = isRotated
        ? [
            { pt: p3, ok: p3HasTree },
            { pt: p4, ok: p4HasTree },
          ]
        : [
            { pt: p2, ok: p2HasTree },
            { pt: p3, ok: p3HasTree },
            { pt: p4, ok: p4HasTree },
          ];
      const r = rows <= 10 ? 10 : 4.5;
      for (const { pt, ok } of checkPts) {
        const mx = cx(pt.x);
        const my = cy(pt.y);
        if (mx < 0 || mx > displaySize || my < 0 || my > displaySize) continue;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fillStyle = ok
          ? "rgba(52, 211, 153, 0.25)"
          : "rgba(244, 63, 94, 0.22)";
        ctx.fill();
        ctx.strokeStyle = ok ? "#34d399" : "#f43f5e";
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw inspected / hit square on top with golden glow
    if (inspectedSquare) {
      ctx.save();
      ctx.shadowColor = "rgba(251, 191, 36, 0.65)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(251, 191, 36, 0.16)";
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = rows <= 10 ? 3.2 : 2.2;

      traceSquarePath(inspectedSquare);
      ctx.fill();
      ctx.stroke();

      if (isRotated) {
        const [a, b] = inspectedSquare.corners;
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = rows <= 10 ? 3.4 : 2.2;
        ctx.beginPath();
        ctx.moveTo(cx(a.x), cy(a.y));
        ctx.lineTo(cx(b.x), cy(b.y));
        ctx.stroke();
      }

      const markerR = rows <= 10 ? 11 : 4.5;
      for (const corner of inspectedSquare.corners) {
        const mx = cx(corner.x);
        const my = cy(corner.y);
        ctx.beginPath();
        ctx.arc(mx, my, markerR, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(251, 191, 36, 0.28)";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#fde68a";
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active anchor reticle
    if (activeTree && !isFinished) {
      const ax = cx(activeTree.x);
      const ay = cy(activeTree.y);
      ctx.save();
      ctx.strokeStyle = isRotated && !isPhase1 ? "#fbbf24" : "#34d399";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ax, ay, rows <= 10 ? 15 : 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [
    forest,
    cursor,
    extractedTreeCount,
    activeTree,
    activePairTest,
    discoveredSquares,
    inspectedSquare,
    selectedSquareId,
    isFinished,
    isPhase1,
    activeFilter,
    gridSpan,
    isRotated,
    mode,
  ]);

  function handleSelectDataset(next: DatasetKey) {
    setDatasetKey(next);
    setCursor(0);
    setIsPlaying(false);
    setSelectedSquareId(null);
    setActiveFilter("all");
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setSelectedSquareId(null);
      setIsPlaying(true);
      return;
    }
    setSelectedSquareId(null);
    setIsPlaying((prev) => !prev);
  }

  function handleStep() {
    setIsPlaying(false);
    setSelectedSquareId(null);
    setCursor((prev) => Math.min(prev + 1, totalSteps));
  }

  function handleSkipToPhase2() {
    setIsPlaying(false);
    setSelectedSquareId(null);
    setCursor(forest.phase1Steps);
  }

  function handleJumpNextSquare() {
    setIsPlaying(false);
    setSelectedSquareId(null);
    if (nextSquareCursor !== null) {
      setCursor(nextSquareCursor);
    } else {
      setCursor(totalSteps);
    }
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setSelectedSquareId(null);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setSelectedSquareId(null);
    setCursor(0);
  }

  function handleCanvasClick(event: MouseEvent<HTMLCanvasElement>) {
    if (discoveredSquares.length === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const displaySize = 520;
    const clickX = ((event.clientX - rect.left) / rect.width) * displaySize;
    const clickY = ((event.clientY - rect.top) / rect.height) * displaySize;

    const rows = forest.rows;
    const cols = forest.cols;
    const pad = rows <= 10 ? 34 : 18;
    const usable = displaySize - pad * 2;
    const cell = usable / Math.max(rows, cols);
    const offsetX = pad + (usable - cols * cell) / 2;
    const offsetY = pad + (usable - rows * cell) / 2;

    const gridX = (clickX - offsetX) / cell - 0.5;
    const gridY = (clickY - offsetY) / cell - 0.5;

    let bestSq: FoundSquare | null = null;
    let bestScore = Infinity;

    for (const sq of discoveredSquares) {
      if (
        activeFilter !== "all" &&
        getSquarePalette(sq, mode, gridSpan).categoryKey !== activeFilter
      ) {
        continue;
      }
      let minCornerDist = Infinity;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (const k of sq.corners) {
        const dist = Math.hypot(gridX - k.x, gridY - k.y);
        if (dist < minCornerDist) minCornerDist = dist;
        if (k.x < minX) minX = k.x;
        if (k.x > maxX) maxX = k.x;
        if (k.y < minY) minY = k.y;
        if (k.y > maxY) maxY = k.y;
      }

      const inside =
        gridX >= minX - 1 &&
        gridX <= maxX + 1 &&
        gridY >= minY - 1 &&
        gridY <= maxY + 1;
      const score = inside ? minCornerDist : minCornerDist + 4;
      if (score < bestScore) {
        bestScore = score;
        bestSq = sq;
      }
    }

    if (bestSq && bestScore < Math.max(3, rows * 0.08)) {
      setIsPlaying(false);
      setSelectedSquareId(bestSq.id);
    }
  }

  // Loupe SVG view model:
  // - If inspecting a confirmed square -> show that square
  // - Else if in Part 2 Phase 2 with an activePairTest -> show the candidate pair test!
  // - Else -> show area around activeTree
  const loupeModel = useMemo(() => {
    if (inspectedSquare) {
      const xs = inspectedSquare.corners.map((c) => c.x);
      const ys = inspectedSquare.corners.map((c) => c.y);
      const sqMinX = Math.min(...xs);
      const sqMaxX = Math.max(...xs);
      const sqMinY = Math.min(...ys);
      const sqMaxY = Math.max(...ys);
      const span = Math.max(sqMaxX - sqMinX, sqMaxY - sqMinY);

      if (span <= 13) {
        const padCells = forest.rows <= 10 ? 1 : 2;
        return {
          kind: "grid" as const,
          minX: Math.max(0, sqMinX - padCells),
          minY: Math.max(0, sqMinY - padCells),
          maxX: Math.min(forest.cols - 1, sqMaxX + padCells),
          maxY: Math.min(forest.rows - 1, sqMaxY + padCells),
          square: inspectedSquare,
          pairTest: null,
        };
      }

      return {
        kind: "corners" as const,
        square: inspectedSquare,
      };
    }

    if (activePairTest) {
      const pts = [
        activePairTest.p1,
        activePairTest.p2,
        activePairTest.p3,
        activePairTest.p4,
      ];
      const xs = pts.map((c) => c.x);
      const ys = pts.map((c) => c.y);
      const sqMinX = Math.min(...xs);
      const sqMaxX = Math.max(...xs);
      const sqMinY = Math.min(...ys);
      const sqMaxY = Math.max(...ys);
      const span = Math.max(sqMaxX - sqMinX, sqMaxY - sqMinY);

      if (span <= 13) {
        return {
          kind: "grid" as const,
          minX: Math.min(0, sqMinX) < 0 ? Math.max(-1, sqMinX) : Math.max(0, sqMinX - 1),
          minY: Math.max(0, sqMinY - 1),
          maxX: Math.min(forest.cols - 1, sqMaxX + 1),
          maxY: Math.min(forest.rows - 1, sqMaxY + 1),
          square: null,
          pairTest: activePairTest,
        };
      }
    }

    const centerX = activeTree?.x ?? Math.floor(forest.cols / 2);
    const centerY = activeTree?.y ?? Math.floor(forest.rows / 2);
    const radius = 4;
    return {
      kind: "grid" as const,
      minX: Math.max(0, centerX - radius),
      minY: Math.max(0, centerY - radius),
      maxX: Math.min(forest.cols - 1, centerX + radius),
      maxY: Math.min(forest.rows - 1, centerY + radius),
      square: null,
      pairTest: null,
    };
  }, [inspectedSquare, activePairTest, activeTree, forest.cols, forest.rows]);

  const filterItems = isRotated
    ? ([
        {
          key: "all",
          label: `Todos (${discoveredSquares.length})`,
          dot: "#e5ecf4",
        },
        {
          key: "aligned",
          label: `Alineados · dy=0 (${categoryCounts.aligned})`,
          dot: "#34d399",
        },
        {
          key: "rotated",
          label: `Rotados · dy>0 (${categoryCounts.rotated})`,
          dot: "#38bdf8",
        },
      ] as const)
    : ([
        {
          key: "all",
          label: `Todos (${discoveredSquares.length})`,
          dot: "#e5ecf4",
        },
        {
          key: "small",
          label: `Pequeños (${categoryCounts.small})`,
          dot: "#34d399",
        },
        {
          key: "medium",
          label: `Medianos (${categoryCounts.medium})`,
          dot: "#38bdf8",
        },
        {
          key: "large",
          label: `Grandes (${categoryCounts.large})`,
          dot: "#fbbf24",
        },
      ] as const);

  const stepButtonLabel = !isRotated
    ? forest.isDetailedPairs
      ? "+1 dist. d"
      : "+1 árbol"
    : isPhase1
      ? forest.isDetailedPairs
        ? "+1 punto"
        : "+1 fila"
      : forest.isDetailedPairs
        ? "+1 par (i,j)"
        : "+1 punto i";

  return (
    <div className="flex flex-col gap-5">
      {/* Barra superior de controles */}
      <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        {/* Fila 1: Selector de mapa (izq.) + Velocidad (der.) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar mapa del bosque"
            className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
          >
            {presets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                aria-pressed={datasetKey === preset.key}
                onClick={() => handleSelectDataset(preset.key)}
                className={`min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === preset.key
                    ? "bg-surface-elevated font-semibold text-foreground shadow-sm ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}
            <span
              aria-hidden="true"
              className="mx-1 h-4 w-px bg-border/80"
            />
            <button
              type="button"
              aria-pressed={datasetKey === "input"}
              onClick={() => handleSelectDataset("input")}
              disabled={realDims.rows === 0}
              className={`min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "input"
                  ? "bg-surface-elevated font-semibold text-foreground shadow-sm ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              Sintético ({realDims.rows}×{realDims.cols})
            </button>
          </div>

          <div
            role="group"
            aria-label="Velocidad de escaneo"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
          >
            <span className="px-2 font-mono text-[11px] text-slate-500">
              Vel.
            </span>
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

        {/* Fila 2: Controles de reproducción + Stepper de fases (Parte 2) */}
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

            <div className="inline-flex items-center rounded-xl border border-border/80 bg-background/60 p-0.5">
              <button
                type="button"
                onClick={handleStep}
                disabled={isFinished}
                className="inline-flex min-h-8 min-w-28 items-center justify-center rounded-lg px-3 py-1 font-mono text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                {stepButtonLabel}
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleJumpNextSquare}
                disabled={isFinished || nextSquareCursor === null}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-star focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. cuadrado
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

          {isRotated ? (
            <div
              role="group"
              aria-label="Fases del algoritmo"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
            >
              <button
                type="button"
                onClick={handleReset}
                className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  isPhase1
                    ? "bg-code/15 text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                <span
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                    !isPhase1
                      ? "bg-code/20 text-code"
                      : "bg-code text-slate-950"
                  }`}
                >
                  {!isPhase1 ? "✓" : "1"}
                </span>
                <span>lista_puntos</span>
                <span className="text-[11px] text-slate-400">
                  {NUMBER_FORMATTER.format(extractedTreeCount)}/
                  {NUMBER_FORMATTER.format(totalTrees)}
                </span>
              </button>

              <span aria-hidden="true" className="px-0.5 text-slate-600">
                →
              </span>

              <button
                type="button"
                onClick={handleSkipToPhase2}
                className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  !isPhase1
                    ? "bg-sky-400/15 text-foreground ring-1 ring-sky-400/40"
                    : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                }`}
              >
                <span
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                    isFinished
                      ? "bg-code/20 text-code"
                      : !isPhase1
                        ? "bg-sky-400 text-slate-950"
                        : "bg-surface-elevated text-slate-400"
                  }`}
                >
                  {isFinished ? "✓" : "2"}
                </span>
                <span>Pares (i, j)</span>
                <span className="text-[11px] text-slate-400">
                  {NUMBER_FORMATTER.format(phase2Cursor)}/
                  {NUMBER_FORMATTER.format(forest.phase2Steps)}
                </span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Fila 3: Barra de progreso limpia */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              {!isRotated ? (
                <>
                  {forest.isDetailedPairs
                    ? "Distancias d probadas"
                    : "Árboles analizados"}
                  :{" "}
                  <span className="font-semibold text-foreground">
                    {NUMBER_FORMATTER.format(cursor)}
                  </span>{" "}
                  / {NUMBER_FORMATTER.format(totalSteps)}
                </>
              ) : (
                <>
                  Progreso total:{" "}
                  <span className="font-semibold text-foreground">
                    {NUMBER_FORMATTER.format(cursor)}
                  </span>{" "}
                  / {NUMBER_FORMATTER.format(totalSteps)} pasos
                </>
              )}
            </label>
            <span className="text-slate-400">
              Mapa {forest.rows}×{forest.cols} ·{" "}
              <span className="font-semibold text-star">
                {NUMBER_FORMATTER.format(discoveredSquares.length)} cuadrados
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
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {isRotated ? "Cuadrados (count)" : "Cuadrados alineados"}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-star">
              {NUMBER_FORMATTER.format(discoveredSquares.length)}
            </span>
            {isFinished ? (
              <span className="rounded-full border border-code/40 bg-code/15 px-2 py-0.5 font-mono text-[11px] text-code">
                Completado
              </span>
            ) : (
              <span className="font-mono text-xs text-slate-500">
                {isRotated && isPhase1 ? "Fase 1" : "en curso"}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {isRotated
              ? `${NUMBER_FORMATTER.format(categoryCounts.aligned)} con dy = 0 · ${NUMBER_FORMATTER.format(categoryCounts.rotated)} con dy > 0.`
              : isFinished && discoveredSquares.length > 0
                ? "Patrón regular detectado: bosque artificial."
                : "4 árboles formando las 4 esquinas exactas."}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {isRotated
              ? isPhase1
                ? "lista_puntos extraídos"
                : "Par probado (i, j)"
              : "Árbol ancla (x, y)"}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            {isRotated ? (
              isPhase1 ? (
                <span className="font-mono text-2xl font-bold tabular-nums text-code">
                  {NUMBER_FORMATTER.format(extractedTreeCount)}
                </span>
              ) : activePairTest ? (
                <span className="font-mono text-xl font-bold tabular-nums text-foreground">
                  <span className="text-star">i={activePairTest.i}</span>
                  <span className="text-slate-500"> · </span>
                  <span className="text-sky-300">j={activePairTest.j}</span>
                </span>
              ) : (
                <span className="font-mono text-2xl font-bold text-slate-500">
                  —
                </span>
              )
            ) : (
              <span className="font-mono text-2xl font-bold tabular-nums text-code">
                {activeTree ? `(${activeTree.x}, ${activeTree.y})` : "—"}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {isRotated
              ? isPhase1
                ? activeTree
                  ? `Último añadido: (${activeTree.x}, ${activeTree.y})`
                  : "Pulsa Iniciar o +1 punto para construir lista_puntos."
                : activePairTest
                  ? `(${activePairTest.p1.x},${activePairTest.p1.y}) → (${activePairTest.p2.x},${activePairTest.p2.y})`
                  : "Fase 2 lista para probar pares."
              : activeTree
                ? `Árbol #${NUMBER_FORMATTER.format(activeTree.index + 1)} de ${NUMBER_FORMATTER.format(totalTrees)}`
                : "Pulsa Iniciar o +1 árbol para escanear."}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {isRotated
              ? "Vector (dx, dy)"
              : activePairTest
                ? "Distancia d probada"
                : "Cuadrado más grande"}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            {isRotated ? (
              inspectedSquare ? (
                <span className="font-mono text-2xl font-bold tabular-nums text-star">
                  dx={inspectedSquare.dx}, dy={inspectedSquare.dy}
                </span>
              ) : activePairTest ? (
                <span className="font-mono text-2xl font-bold tabular-nums text-sky-300">
                  dx={activePairTest.dx}, dy={activePairTest.dy}
                </span>
              ) : (
                <span className="font-mono text-2xl font-bold text-slate-500">
                  —
                </span>
              )
            ) : activePairTest ? (
              <>
                <span
                  className={`font-mono text-2xl font-bold tabular-nums ${
                    activePairTest.isSquare ? "text-star" : "text-sky-300"
                  }`}
                >
                  d = {activePairTest.dx}
                </span>
                {activePairTest.maxD > 0 ? (
                  <span className="font-mono text-xs text-slate-400">
                    de 1..{activePairTest.maxD}
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
                  {largestDiscovered ? `d = ${largestDiscovered.dx}` : "—"}
                </span>
                {largestDiscovered ? (
                  <span className="font-mono text-xs text-slate-400">
                    ({largestDiscovered.x}, {largestDiscovered.y})
                  </span>
                ) : null}
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {isRotated
              ? isPhase1
                ? "Se calcula en Fase 2: dx = x2-x1, dy = y2-y1."
                : "Comprueba (x1-dy, y1+dx) y (x2-dy, y2+dx) en puntos."
              : activePairTest
                ? "Comprueba (x+d, y), (x, y+d) y (x+d, y+d) == '#'."
                : largestDiscovered
                  ? `Lado de ${largestDiscovered.dx} pasos entre esquinas.`
                  : "Pulsa Iniciar o +1 dist. d para probar distancias."}
          </p>
        </div>
      </div>

      {/* Escena principal: Radar del bosque + Panel derecho */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* Columna izquierda: Radar */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {isRotated
                  ? isPhase1
                    ? "Fase 1 · Escaneo del mapa → lista_puntos"
                    : "Fase 2 · Prueba de combinaciones (i, j)"
                  : "Radar topográfico del bosque"}
              </h3>
              <p className="text-xs text-slate-400">
                {isRotated && isPhase1
                  ? "Recorriendo la cuadrícula para guardar las coordenadas (x, y) de cada #."
                  : "Haz clic sobre cualquier cuadrado detectado para inspeccionarlo en la lupa."}
              </p>
            </div>
            {selectedSquareId !== null ? (
              <button
                type="button"
                onClick={() => setSelectedSquareId(null)}
                className="rounded-lg border border-star/40 bg-star/10 px-2.5 py-1 font-mono text-[11px] font-medium text-star transition-colors hover:bg-star/20"
              >
                Volver a seguimiento en vivo
              </button>
            ) : null}
          </div>

          <div className="relative overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              role="img"
              aria-label={`Radar del bosque ${forest.rows} por ${forest.cols}. ${discoveredSquares.length} cuadrados encontrados.`}
              className="block aspect-square w-full cursor-crosshair"
            />
          </div>

          {/* Filtros / leyenda */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div
              role="group"
              aria-label="Filtrar cuadrados"
              className="flex flex-wrap items-center gap-1.5"
            >
              {filterItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={activeFilter === item.key}
                  onClick={() => setActiveFilter(item.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    activeFilter === item.key
                      ? "border-code/50 bg-surface-elevated text-foreground"
                      : "border-border/70 bg-background/50 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.dot }}
                  />
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Columna derecha */}
        <div className="flex flex-col gap-4">
          {/* En Parte 2: panel de lista_puntos extraídos */}
          {isRotated ? (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-xs font-semibold text-foreground">
                  lista_puntos ({NUMBER_FORMATTER.format(extractedTreeCount)} /{" "}
                  {NUMBER_FORMATTER.format(totalTrees)})
                </h3>
                <span className="font-mono text-[11px] text-slate-400">
                  {isPhase1 ? "extrayendo #" : "índices i / j"}
                </span>
              </div>

              {visiblePointsWindow.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/70 bg-background/40 px-3 py-3 text-center font-mono text-xs text-slate-500">
                  lista_puntos = []
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {visiblePointsWindow.map((pt) => {
                    const isI = !isPhase1 && activePairTest?.i === pt.index;
                    const isJ = !isPhase1 && activePairTest?.j === pt.index;
                    const isJustAdded =
                      isPhase1 && pt.index === extractedTreeCount - 1;
                    return (
                      <span
                        key={pt.index}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors ${
                          isI
                            ? "border-star/70 bg-star/15 font-semibold text-star"
                            : isJ
                              ? "border-sky-400/70 bg-sky-400/15 font-semibold text-sky-300"
                              : isJustAdded
                                ? "border-code/70 bg-code/15 font-semibold text-code"
                                : "border-border/70 bg-background/60 text-slate-300"
                        }`}
                      >
                        <span className="text-[10px] opacity-65">
                          {isI ? "i:" : isJ ? "j:" : `${pt.index}:`}
                        </span>
                        ({pt.x},{pt.y})
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* Lupa SVG + Comprobación de vértices */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  {activePairTest && !inspectedSquare
                    ? isRotated
                      ? `Probando par (i=${activePairTest.i}, j=${activePairTest.j})`
                      : `Probando (${activePairTest.p1.x}, ${activePairTest.p1.y}) con d = ${activePairTest.dx}`
                    : "Lupa de detalle"}
                </h3>
                <p className="text-xs text-slate-400">
                  {inspectedSquare
                    ? isRotated
                      ? `Cuadrado #${inspectedSquare.id} · (x1,y1)=(${inspectedSquare.x},${inspectedSquare.y}) · dx=${inspectedSquare.dx}, dy=${inspectedSquare.dy}`
                      : `Cuadrado #${inspectedSquare.id} · vértice (${inspectedSquare.x}, ${inspectedSquare.y}) · lado d = ${inspectedSquare.dx}`
                    : activePairTest
                      ? isRotated
                        ? `dx = ${activePairTest.dx}, dy = ${activePairTest.dy} · comprobando puntos`
                        : `Comprobando las 3 esquinas a distancia d = ${activePairTest.dx}`
                      : "Esperando siguiente paso"}
                </p>
              </div>
              {inspectedSquare ? (
                <span className="rounded-full border border-star/45 bg-star/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-star">
                  ✓ Cuadrado
                </span>
              ) : activePairTest ? (
                <span className="rounded-full border border-rose-400/40 bg-rose-400/10 px-2.5 py-0.5 font-mono text-[11px] text-rose-300">
                  ✗ Descartado
                </span>
              ) : null}
            </div>

            <div className="overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-2">
              {loupeModel.kind === "grid" ? (
                <LoupeGridSvg
                  grid={forest.grid}
                  minX={loupeModel.minX}
                  minY={loupeModel.minY}
                  maxX={loupeModel.maxX}
                  maxY={loupeModel.maxY}
                  square={loupeModel.square}
                  pairTest={loupeModel.pairTest}
                  activeTree={activeTree}
                  isRotated={isRotated}
                />
              ) : (
                <LoupeCornersSvg
                  square={loupeModel.square}
                  isRotated={isRotated}
                />
              )}
            </div>

            {/* Inspector de las 4 esquinas / comprobación in puntos */}
            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              {inspectedSquare ? (
                (
                  [
                    { label: "(x1, y1)", pt: inspectedSquare.corners[0] },
                    { label: "(x2, y2)", pt: inspectedSquare.corners[1] },
                    { label: "(x2-dy, y2+dx)", pt: inspectedSquare.corners[2] },
                    { label: "(x1-dy, y1+dx)", pt: inspectedSquare.corners[3] },
                  ] as const
                ).map((corner, idx) => (
                  <div
                    key={corner.label}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                      isRotated && idx === 1
                        ? "border-sky-400/35 bg-sky-400/10"
                        : "border-star/30 bg-star/5"
                    }`}
                  >
                    <span className="text-[11px] text-slate-400">
                      {isRotated
                        ? corner.label
                        : ["Sup. izq.", "Sup. der.", "Inf. der.", "Inf. izq."][
                            idx
                          ]}
                    </span>
                    <span
                      className={`font-semibold ${
                        isRotated && idx === 1 ? "text-sky-300" : "text-star"
                      }`}
                    >
                      ({corner.pt.x},{corner.pt.y}) ✓
                    </span>
                  </div>
                ))
              ) : activePairTest ? (
                <>
                  <div className="flex items-center justify-between rounded-lg border border-star/30 bg-star/5 px-2.5 py-1.5">
                    <span className="text-[11px] text-slate-400">
                      {isRotated ? "(x1, y1)" : "(x, y)"}
                    </span>
                    <span className="font-semibold text-star">
                      ({activePairTest.p1.x},{activePairTest.p1.y}) ✓
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                      isRotated
                        ? "border-sky-400/35 bg-sky-400/10"
                        : activePairTest.p2HasTree
                          ? "border-emerald-400/35 bg-emerald-400/10"
                          : "border-rose-400/35 bg-rose-400/10"
                    }`}
                  >
                    <span className="text-[11px] text-slate-400">
                      {isRotated ? "(x2, y2)" : "(x+d, y)"}
                    </span>
                    <span
                      className={`font-semibold ${
                        isRotated
                          ? "text-sky-300"
                          : activePairTest.p2HasTree
                            ? "text-emerald-300"
                            : "text-rose-300"
                      }`}
                    >
                      ({activePairTest.p2.x},{activePairTest.p2.y}){" "}
                      {activePairTest.p2HasTree ? "✓" : "✗"}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                      activePairTest.p4HasTree
                        ? "border-emerald-400/35 bg-emerald-400/10"
                        : "border-rose-400/35 bg-rose-400/10"
                    }`}
                  >
                    <span className="text-[11px] text-slate-400">
                      {isRotated ? "(x1-dy, y1+dx)" : "(x, y+d)"}
                    </span>
                    <span
                      className={`font-semibold ${
                        activePairTest.p4HasTree
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }`}
                    >
                      ({activePairTest.p4.x},{activePairTest.p4.y}){" "}
                      {activePairTest.p4HasTree ? "✓" : "✗"}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                      activePairTest.p3HasTree
                        ? "border-emerald-400/35 bg-emerald-400/10"
                        : "border-rose-400/35 bg-rose-400/10"
                    }`}
                  >
                    <span className="text-[11px] text-slate-400">
                      {isRotated ? "(x2-dy, y2+dx)" : "(x+d, y+d)"}
                    </span>
                    <span
                      className={`font-semibold ${
                        activePairTest.p3HasTree
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }`}
                    >
                      ({activePairTest.p3.x},{activePairTest.p3.y}){" "}
                      {activePairTest.p3HasTree ? "✓" : "✗"}
                    </span>
                  </div>
                </>
              ) : (
                <div className="col-span-2 rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-center text-xs text-slate-500">
                  {isRotated
                    ? "Primero extrae lista_puntos y luego prueba cada combinación (i, j) comprobando las otras 2 esquinas en puntos."
                    : "Cuando el escáner encuentre 4 árboles formando un cuadrado, aparecerán aquí sus coordenadas exactas."}
                </div>
              )}
            </div>
          </div>

          {/* Lista de cuadrados detectados */}
          <div className="flex flex-1 flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Cuadrados encontrados
              </h3>
              <span className="font-mono text-[11px] text-slate-400">
                clic para enfocar
              </span>
            </div>

            {recentSquares.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 p-5 text-center text-xs text-slate-500">
                {isRotated && isPhase1
                  ? "Se llenarán en la Fase 2 al probar pares (i, j)."
                  : "Todavía no hay cuadrados detectados en este filtro."}
              </div>
            ) : (
              <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-1">
                {recentSquares.map((sq) => {
                  const palette = getSquarePalette(sq, mode, gridSpan);
                  const isSelected = inspectedSquare?.id === sq.id;
                  return (
                    <li key={sq.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setSelectedSquareId(sq.id);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left font-mono text-xs transition-colors ${
                          isSelected
                            ? "border-star/60 bg-star/12 text-foreground"
                            : "border-border/70 bg-background/50 text-slate-300 hover:border-code/50 hover:bg-surface-elevated/60"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-slate-500">#{sq.id}</span>
                          <span className="font-semibold text-foreground">
                            ({sq.x}, {sq.y})
                          </span>
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] ${palette.badgeClass}`}
                        >
                          {isRotated
                            ? `dx=${sq.dx}, dy=${sq.dy}`
                            : `d = ${sq.dx}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface LoupeGridSvgProps {
  grid: boolean[][];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  square: FoundSquare | null;
  pairTest: PairTest | null;
  activeTree: TreePoint | null;
  isRotated: boolean;
}

function LoupeGridSvg({
  grid,
  minX,
  minY,
  maxX,
  maxY,
  square,
  pairTest,
  activeTree,
  isRotated,
}: LoupeGridSvgProps) {
  const cols = Math.max(1, maxX - minX + 1);
  const rows = Math.max(1, maxY - minY + 1);
  const viewW = 320;
  const viewH = 220;
  const padX = 28;
  const padY = 22;
  const cell = Math.min((viewW - padX * 2) / cols, (viewH - padY * 2) / rows);
  const startX = (viewW - cols * cell) / 2;
  const startY = (viewH - rows * cell) / 2;

  const px = (x: number) => startX + (x - minX + 0.5) * cell;
  const py = (y: number) => startY + (y - minY + 0.5) * cell;

  const isCorner = (x: number, y: number) =>
    square !== null && square.corners.some((c) => c.x === x && c.y === y);

  const polygonPoints = square
    ? square.corners.map((c) => `${px(c.x)},${py(c.y)}`).join(" ")
    : "";

  const pairPolyPoints = pairTest
    ? [pairTest.p1, pairTest.p2, pairTest.p3, pairTest.p4]
        .map((c) => `${px(c.x)},${py(c.y)}`)
        .join(" ")
    : "";

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="block h-52 w-full"
      role="img"
      aria-label="Lupa de detalle del bosque"
    >
      {/* Grid cells */}
      {Array.from({ length: rows }, (_, ry) => {
        const gy = minY + ry;
        return Array.from({ length: cols }, (_, rx) => {
          const gx = minX + rx;
          const inGrid =
            gy >= 0 && gy < grid.length && gx >= 0 && gx < (grid[0]?.length ?? 0);
          const hasTree = inGrid ? grid[gy][gx] : false;
          const corner = isCorner(gx, gy);
          const isAnchor = activeTree?.x === gx && activeTree?.y === gy;
          const cx = startX + (rx + 0.5) * cell;
          const cy = startY + (ry + 0.5) * cell;
          const r = Math.min(cell * 0.28, 10);

          return (
            <g key={`${gx}-${gy}`}>
              <rect
                x={startX + rx * cell}
                y={startY + ry * cell}
                width={cell}
                height={cell}
                fill={
                  !inGrid
                    ? "rgba(244, 63, 94, 0.05)"
                    : corner
                      ? "rgba(251, 191, 36, 0.14)"
                      : isAnchor
                        ? "rgba(52, 211, 153, 0.12)"
                        : "transparent"
                }
                stroke={
                  inGrid
                    ? "rgba(148, 163, 184, 0.13)"
                    : "rgba(244, 63, 94, 0.15)"
                }
                strokeWidth="0.75"
              />
              {hasTree ? (
                <polygon
                  points={`${cx},${cy - r * 1.25} ${cx + r},${cy + r * 0.9} ${cx - r},${cy + r * 0.9}`}
                  fill={corner ? "#fbbf24" : isAnchor ? "#34d399" : "#4ade80"}
                  opacity={corner || isAnchor ? 1 : 0.72}
                />
              ) : inGrid ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={Math.min(1.5, cell * 0.08)}
                  fill="rgba(148, 163, 184, 0.22)"
                />
              ) : null}
            </g>
          );
        });
      })}

      {/* Live candidate test (Part 1 distance d or Part 2 pair) */}
      {pairTest && !square ? (
        <>
          <polygon
            points={pairPolyPoints}
            fill="rgba(148, 163, 184, 0.06)"
            stroke="rgba(148, 163, 184, 0.65)"
            strokeWidth="1.8"
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
          {isRotated ? (
            <line
              x1={px(pairTest.p1.x)}
              y1={py(pairTest.p1.y)}
              x2={px(pairTest.p2.x)}
              y2={py(pairTest.p2.y)}
              stroke="#38bdf8"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          ) : null}
          {(isRotated
            ? [
                { pt: pairTest.p3, ok: pairTest.p3HasTree },
                { pt: pairTest.p4, ok: pairTest.p4HasTree },
              ]
            : [
                { pt: pairTest.p2, ok: pairTest.p2HasTree },
                { pt: pairTest.p3, ok: pairTest.p3HasTree },
                { pt: pairTest.p4, ok: pairTest.p4HasTree },
              ]
          ).map(({ pt, ok }, idx) => (
            <g key={idx}>
              <circle
                cx={px(pt.x)}
                cy={py(pt.y)}
                r={Math.min(cell * 0.34, 11)}
                fill={
                  ok ? "rgba(52, 211, 153, 0.2)" : "rgba(244, 63, 94, 0.22)"
                }
                stroke={ok ? "#34d399" : "#f43f5e"}
                strokeWidth="1.8"
              />
              <text
                x={px(pt.x)}
                y={py(pt.y) + 3.5}
                textAnchor="middle"
                fill={ok ? "#6ee7b7" : "#fda4af"}
                fontSize="10"
                fontFamily="monospace"
                fontWeight="700"
              >
                {ok ? "✓" : "✗"}
              </text>
            </g>
          ))}
        </>
      ) : null}

      {/* Confirmed square polygon */}
      {square ? (
        <>
          <polygon
            points={polygonPoints}
            fill="rgba(251, 191, 36, 0.12)"
            stroke="#fbbf24"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {isRotated ? (
            <line
              x1={px(square.corners[0].x)}
              y1={py(square.corners[0].y)}
              x2={px(square.corners[1].x)}
              y2={py(square.corners[1].y)}
              stroke="#38bdf8"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          ) : null}
        </>
      ) : null}

      {/* Axis labels */}
      <text
        x={startX}
        y={startY - 6}
        fill="#64748b"
        fontSize="9"
        fontFamily="monospace"
      >
        x:{minX}..{maxX}
      </text>
      <text
        x={startX + cols * cell}
        y={startY - 6}
        textAnchor="end"
        fill="#64748b"
        fontSize="9"
        fontFamily="monospace"
      >
        y:{minY}..{maxY}
      </text>
    </svg>
  );
}

function LoupeCornersSvg({
  square,
  isRotated,
}: {
  square: FoundSquare;
  isRotated: boolean;
}) {
  const xs = square.corners.map((c) => c.x);
  const ys = square.corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const scale = 118 / span;
  const cxMid = (minX + maxX) / 2;
  const cyMid = (minY + maxY) / 2;

  const projected = square.corners.map((c, idx) => ({
    x: 160 + (c.x - cxMid) * scale,
    y: 110 + (c.y - cyMid) * scale,
    label: `(${c.x}, ${c.y})`,
    tag: ["P1", "P2", "P3", "P4"][idx],
  }));

  const polyPoints = projected.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <svg
      viewBox="0 0 320 220"
      className="block h-52 w-full"
      role="img"
      aria-label={`Esquema del cuadrado con dx=${square.dx} y dy=${square.dy}`}
    >
      <polygon
        points={polyPoints}
        fill="rgba(251, 191, 36, 0.09)"
        stroke="#fbbf24"
        strokeWidth="2"
        strokeDasharray="6 4"
        strokeLinejoin="round"
      />

      {isRotated ? (
        <line
          x1={projected[0].x}
          y1={projected[0].y}
          x2={projected[1].x}
          y2={projected[1].y}
          stroke="#38bdf8"
          strokeWidth="2.6"
        />
      ) : null}

      <text
        x={160}
        y={106}
        textAnchor="middle"
        fill="#fde68a"
        fontSize="11"
        fontFamily="monospace"
        fontWeight="600"
      >
        {isRotated ? `dx = ${square.dx}, dy = ${square.dy}` : `d = ${square.dx}`}
      </text>
      <text
        x={160}
        y={122}
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="10"
        fontFamily="monospace"
      >
        {isRotated ? "(-dy, +dx) en puntos" : `${square.dx}×${square.dx}`}
      </text>

      {projected.map((c, idx) => {
        const labelOffsetY = c.y < 110 ? -19 : 25;
        return (
          <g key={c.tag}>
            <circle
              cx={c.x}
              cy={c.y}
              r={13}
              fill={
                isRotated && idx === 1
                  ? "rgba(56, 189, 248, 0.2)"
                  : "rgba(251, 191, 36, 0.16)"
              }
              stroke={isRotated && idx === 1 ? "#38bdf8" : "#fbbf24"}
              strokeWidth="1.5"
            />
            <polygon
              points={`${c.x},${c.y - 7} ${c.x + 5.5},${c.y + 5} ${c.x - 5.5},${c.y + 5}`}
              fill={isRotated && idx === 1 ? "#38bdf8" : "#fbbf24"}
            />
            <text
              x={c.x}
              y={c.y + labelOffsetY}
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize="9.5"
              fontFamily="monospace"
            >
              {c.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
