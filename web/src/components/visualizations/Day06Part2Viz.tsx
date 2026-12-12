"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day06Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "statement" | "mini5" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type CoordSpace = "local" | "world";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface AnchorSpec {
  id: number;
  x: number;
  y: number;
  color: string;
  badgeClass: string;
}

interface DatasetConfig {
  key: DatasetKey;
  label: string;
  raw: string;
  anchors: [AnchorSpec, AnchorSpec, AnchorSpec];
  targetId: number;
}

interface NodeCoordInfo {
  id: number;
  row: number;
  col: number;
  worldX: number;
  worldY: number;
  /** Parent node above in Phase 2 (null for row 0) */
  parentAbove: number | null;
}

interface Row0Batch {
  stepIndex: number;
  colsPlacedEnd: number; // inclusive col index placed so far in row 0
  lastNodeId: number;
  startCornerId: number;
}

interface TransformMath {
  f1: number;
  c1: number;
  f2: number;
  c2: number;
  f3: number;
  c3: number;
  X1: number;
  Y1: number;
  X2: number;
  Y2: number;
  X3: number;
  Y3: number;
  df2: number;
  dc2: number;
  df3: number;
  dc3: number;
  dX2: number;
  dY2: number;
  dX3: number;
  dY3: number;
  det: number;
  ux: number;
  vx: number;
  uy: number;
  vy: number;
  targetId: number;
  fObj: number;
  cObj: number;
  dfObj: number;
  dcObj: number;
  xFinal: number;
  yFinal: number;
  isReflection: boolean;
}

interface Part2Simulation {
  ancho: number;
  filas: number;
  totalNodes: number;
  nodes: Map<number, NodeCoordInfo>;
  nodeIds: number[];
  grid: Map<string, number>; // "row,col" -> nodeId
  allEdges: [number, number][];
  row0Order: number[];
  row0Batches: Row0Batch[];
  phase1Steps: number; // building row 0
  phase2Steps: number; // building rows 1..filas-1 (1 step per row)
  phase3Steps: number; // 3 steps: locate anchors, solve u/v/det, orient grid
  phase4Steps: number; // 2 steps: vector path df*u + dc*v, final answer
  totalSteps: number;
  anchors: [AnchorSpec, AnchorSpec, AnchorSpec];
  math: TransformMath;
  worldBounds: { minX: number; maxX: number; minY: number; maxY: number };
}

const STATEMENT_EXAMPLE_RAW =
  "7-8 6-9,8 1-4,6 5-7,6,2 9-2,4 3-1 8-3";

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 680, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 220, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 65, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 24, batchSize: 5 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMini5Dataset(): DatasetConfig {
  const size = 5;
  const rand = mulberry32(20260652);
  const ids = Array.from({ length: size * size }, (_, i) => i + 1);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const grid: number[][] = [];
  const posOf = new Map<number, { r: number; c: number }>();
  for (let r = 0; r < size; r++) {
    const row = ids.slice(r * size, (r + 1) * size);
    grid.push(row);
    row.forEach((id, c) => posOf.set(id, { r, c }));
  }

  // Ensure anchors 1, 2, 3 are non-collinear
  const p1 = posOf.get(1)!;
  const p2 = posOf.get(2)!;
  const p3 = posOf.get(3)!;
  const detCheck =
    (p2.r - p1.r) * (p3.c - p1.c) - (p3.r - p1.r) * (p2.c - p1.c);
  if (detCheck === 0) {
    // Swap id 3 with a guaranteed non-collinear cell
    const altR = (p1.r + 1) % size;
    const altC = (p1.c + 2) % size;
    const otherId = grid[altR][altC];
    grid[p3.r][p3.c] = otherId;
    grid[altR][altC] = 3;
    posOf.set(otherId, { r: p3.r, c: p3.c });
    posOf.set(3, { r: altR, c: altC });
  }

  const outgoing = new Map<number, number[]>();
  const addEdge = (a: number, b: number) => {
    const [src, dst] = rand() < 0.5 ? [a, b] : [b, a];
    const list = outgoing.get(src) ?? [];
    list.push(dst);
    outgoing.set(src, list);
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (c + 1 < size) addEdge(grid[r][c], grid[r][c + 1]);
      if (r + 1 < size) addEdge(grid[r][c], grid[r + 1][c]);
    }
  }
  const raw = Array.from(outgoing.entries())
    .map(([src, dsts]) => `${src}-${dsts.join(",")}`)
    .join("\n");

  // Ground truth rigid transform: 90° rotation + translation (X = 10 + c, Y = 20 - r) -> wait use (X = 20 - r, Y = 10 + c)
  const toWorld = (id: number) => {
    const p = posOf.get(id)!;
    return { x: 20 - p.r, y: 10 + p.c };
  };
  const w1 = toWorld(1);
  const w2 = toWorld(2);
  const w3 = toWorld(3);

  return {
    key: "mini5",
    label: "5×5 (obj. 25)",
    raw,
    anchors: [
      {
        id: 1,
        x: w1.x,
        y: w1.y,
        color: "#34d399",
        badgeClass: "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
      },
      {
        id: 2,
        x: w2.x,
        y: w2.y,
        color: "#38bdf8",
        badgeClass: "border-sky-400/45 bg-sky-500/15 text-sky-300",
      },
      {
        id: 3,
        x: w3.x,
        y: w3.y,
        color: "#c084fc",
        badgeClass: "border-purple-400/45 bg-purple-500/15 text-purple-300",
      },
    ],
    targetId: 25,
  };
}

const MINI5_CONFIG = buildMini5Dataset();

const STATEMENT_CONFIG: DatasetConfig = {
  key: "statement",
  label: "Enunciado 3×3 (7 → 12,22)",
  raw: STATEMENT_EXAMPLE_RAW,
  anchors: [
    {
      id: 1,
      x: 11,
      y: 20,
      color: "#34d399",
      badgeClass: "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
    },
    {
      id: 2,
      x: 10,
      y: 22,
      color: "#38bdf8",
      badgeClass: "border-sky-400/45 bg-sky-500/15 text-sky-300",
    },
    {
      id: 3,
      x: 12,
      y: 20,
      color: "#c084fc",
      badgeClass: "border-purple-400/45 bg-purple-500/15 text-purple-300",
    },
  ],
  targetId: 7,
};

function buildPart2Simulation(config: DatasetConfig | null): Part2Simulation | null {
  if (!config || !config.raw.trim()) return null;

  // Step 0: Parse undirected graph connections
  const connections = new Map<number, Set<number>>();
  const edgeKeys = new Set<string>();
  const allEdges: [number, number][] = [];

  for (const token of config.raw.trim().split(/\s+/)) {
    const dash = token.indexOf("-");
    if (dash === -1) continue;
    const origen = Number.parseInt(token.slice(0, dash), 10);
    const destinos = token
      .slice(dash + 1)
      .split(",")
      .map((s) => Number.parseInt(s, 10))
      .filter((n) => !Number.isNaN(n));
    if (Number.isNaN(origen)) continue;

    if (!connections.has(origen)) connections.set(origen, new Set());
    for (const num of destinos) {
      if (!connections.has(num)) connections.set(num, new Set());
      connections.get(origen)!.add(num);
      connections.get(num)!.add(origen);
      const lo = Math.min(origen, num);
      const hi = Math.max(origen, num);
      const key = `${lo}-${hi}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        allEdges.push([lo, hi]);
      }
    }
  }

  if (connections.size === 0) return null;

  // Phase 1: Reconstruct row 0 (exact mirror of solution.py part2)
  const localCoords = new Map<number, { row: number; col: number }>();
  const parentAboveMap = new Map<number, number | null>();
  const visitados = new Set<number>();
  const row0Order: number[] = [];

  let startCorner = -1;
  let col = 1;
  for (const [nodo, vecinos] of connections.entries()) {
    if (vecinos.size === 2) {
      startCorner = nodo;
      const [v1] = Array.from(vecinos);
      localCoords.set(nodo, { row: 0, col: 0 });
      localCoords.set(v1, { row: 0, col: 1 });
      parentAboveMap.set(nodo, null);
      parentAboveMap.set(v1, null);
      visitados.add(nodo);
      visitados.add(v1);
      row0Order.push(nodo, v1);

      let actual = v1;
      col = 1;
      while ((connections.get(actual)?.size ?? 0) > 2) {
        const nbs = connections.get(actual)!;
        let moved = false;
        for (const vecino of nbs) {
          if (
            (connections.get(vecino)?.size ?? 0) <= 3 &&
            !visitados.has(vecino)
          ) {
            col += 1;
            localCoords.set(vecino, { row: 0, col });
            parentAboveMap.set(vecino, null);
            visitados.add(vecino);
            row0Order.push(vecino);
            actual = vecino;
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
      break;
    }
  }

  if (startCorner === -1) return null;

  const ancho = col + 1;
  const filas = Math.round(connections.size / ancho);
  const grid = new Map<string, number>();
  for (const [id, pos] of localCoords.entries()) {
    grid.set(`${pos.row},${pos.col}`, id);
  }

  // Phase 2: Fill rows 1..filas-1 using nodo_arriba
  for (let fila = 1; fila < filas; fila++) {
    for (let c = 0; c < ancho; c++) {
      const nodoArriba = grid.get(`${fila - 1},${c}`);
      if (nodoArriba === undefined) continue;
      for (const vecino of connections.get(nodoArriba) ?? []) {
        if (!visitados.has(vecino)) {
          localCoords.set(vecino, { row: fila, col: c });
          grid.set(`${fila},${c}`, vecino);
          parentAboveMap.set(vecino, nodoArriba);
          visitados.add(vecino);
          break;
        }
      }
    }
  }

  // Phase 3 & 4: Solve affine/rigid transform from anchors 1, 2, 3
  const [a1, a2, a3] = config.anchors;
  const p1 = localCoords.get(a1.id);
  const p2 = localCoords.get(a2.id);
  const p3 = localCoords.get(a3.id);
  const pObj = localCoords.get(config.targetId);
  if (!p1 || !p2 || !p3 || !pObj) return null;

  const df2 = p2.row - p1.row;
  const dc2 = p2.col - p1.col;
  const df3 = p3.row - p1.row;
  const dc3 = p3.col - p1.col;

  const dX2 = a2.x - a1.x;
  const dY2 = a2.y - a1.y;
  const dX3 = a3.x - a1.x;
  const dY3 = a3.y - a1.y;

  const det = df2 * dc3 - df3 * dc2;
  if (det === 0) return null;

  const ux = (dX2 * dc3 - dX3 * dc2) / det;
  const vx = (df2 * dX3 - df3 * dX2) / det;
  const uy = (dY2 * dc3 - dY3 * dc2) / det;
  const vy = (df2 * dY3 - df3 * dY2) / det;

  const cleanZero = (n: number) => (Object.is(n, -0) || Math.abs(n) < 1e-9 ? 0 : n);
  const uxClean = cleanZero(ux);
  const vxClean = cleanZero(vx);
  const uyClean = cleanZero(uy);
  const vyClean = cleanZero(vy);

  const dfObj = pObj.row - p1.row;
  const dcObj = pObj.col - p1.col;
  const xFinal = Math.round(a1.x + dfObj * uxClean + dcObj * vxClean);
  const yFinal = Math.round(a1.y + dfObj * uyClean + dcObj * vyClean);

  // Build world coordinates for every node
  const nodes = new Map<number, NodeCoordInfo>();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [id, pos] of localCoords.entries()) {
    const df = pos.row - p1.row;
    const dc = pos.col - p1.col;
    const worldX = Math.round(a1.x + df * uxClean + dc * vxClean);
    const worldY = Math.round(a1.y + df * uyClean + dc * vyClean);
    if (worldX < minX) minX = worldX;
    if (worldX > maxX) maxX = worldX;
    if (worldY < minY) minY = worldY;
    if (worldY > maxY) maxY = worldY;
    nodes.set(id, {
      id,
      row: pos.row,
      col: pos.col,
      worldX,
      worldY,
      parentAbove: parentAboveMap.get(id) ?? null,
    });
  }

  // Row 0 batches: every node for small grids, ~10 crisp steps for 41×41
  const row0Batches: Row0Batch[] = [];
  if (ancho <= 10) {
    // Step 1 places (0,0) and (0,1); subsequent steps place col 2..ancho-1
    for (let c = 1; c < ancho; c++) {
      row0Batches.push({
        stepIndex: row0Batches.length,
        colsPlacedEnd: c,
        lastNodeId: row0Order[c],
        startCornerId: startCorner,
      });
    }
  } else {
    const numBatches = 10;
    for (let b = 0; b < numBatches; b++) {
      const endCol = Math.min(
        ancho - 1,
        Math.max(1, Math.round(((b + 1) * (ancho - 1)) / numBatches)),
      );
      if (
        row0Batches.length > 0 &&
        row0Batches[row0Batches.length - 1].colsPlacedEnd === endCol
      ) {
        continue;
      }
      row0Batches.push({
        stepIndex: row0Batches.length,
        colsPlacedEnd: endCol,
        lastNodeId: row0Order[endCol],
        startCornerId: startCorner,
      });
    }
  }

  const phase1Steps = row0Batches.length;
  const phase2Steps = Math.max(0, filas - 1);
  const phase3Steps = 3; // locate_anchors, solve_basis, orient_grid
  const phase4Steps = 2; // target_delta, done

  return {
    ancho,
    filas,
    totalNodes: nodes.size,
    nodes,
    nodeIds: Array.from(nodes.keys()).sort((a, b) => a - b),
    grid,
    allEdges,
    row0Order,
    row0Batches,
    phase1Steps,
    phase2Steps,
    phase3Steps,
    phase4Steps,
    totalSteps: phase1Steps + phase2Steps + phase3Steps + phase4Steps,
    anchors: config.anchors,
    math: {
      f1: p1.row,
      c1: p1.col,
      f2: p2.row,
      c2: p2.col,
      f3: p3.row,
      c3: p3.col,
      X1: a1.x,
      Y1: a1.y,
      X2: a2.x,
      Y2: a2.y,
      X3: a3.x,
      Y3: a3.y,
      df2,
      dc2,
      df3,
      dc3,
      dX2,
      dY2,
      dX3,
      dY3,
      det,
      ux: uxClean,
      vx: vxClean,
      uy: uyClean,
      vy: vyClean,
      targetId: config.targetId,
      fObj: pObj.row,
      cObj: pObj.col,
      dfObj,
      dcObj,
      xFinal,
      yFinal,
      isReflection: uxClean * vyClean - uyClean * vxClean < 0,
    },
    worldBounds: { minX, maxX, minY, maxY },
  };
}

type StageTag =
  | "idle"
  | "row0"
  | "rows"
  | "locate_anchors"
  | "solve_basis"
  | "orient_grid"
  | "target_delta"
  | "done";

interface Part2Snapshot {
  stage: StageTag;
  placedCount: number;
  placedNodes: Set<number>;
  activeRow: number | null; // row being placed right now
  row0ColEnd: number;
  showAnchors: boolean;
  showBasisVectors: boolean;
  isOrientedDefault: boolean;
  showTargetVector: boolean;
  isDone: boolean;
  rowsCompleted: number;
}

function computePart2Snapshot(
  sim: Part2Simulation,
  cursor: number,
): Part2Snapshot {
  if (cursor <= 0) {
    return {
      stage: "idle",
      placedCount: 0,
      placedNodes: new Set(),
      activeRow: null,
      row0ColEnd: -1,
      showAnchors: false,
      showBasisVectors: false,
      isOrientedDefault: false,
      showTargetVector: false,
      isDone: false,
      rowsCompleted: 0,
    };
  }

  // Phase 1: row 0
  if (cursor <= sim.phase1Steps) {
    const batch = sim.row0Batches[cursor - 1];
    const placedNodes = new Set<number>();
    for (let c = 0; c <= batch.colsPlacedEnd; c++) {
      placedNodes.add(sim.row0Order[c]);
    }
    return {
      stage: "row0",
      placedCount: placedNodes.size,
      placedNodes,
      activeRow: 0,
      row0ColEnd: batch.colsPlacedEnd,
      showAnchors: false,
      showBasisVectors: false,
      isOrientedDefault: false,
      showTargetVector: false,
      isDone: false,
      rowsCompleted: batch.colsPlacedEnd === sim.ancho - 1 ? 1 : 0,
    };
  }

  // Phase 2: rows 1..filas-1
  const p2End = sim.phase1Steps + sim.phase2Steps;
  if (cursor <= p2End) {
    const currentRow = cursor - sim.phase1Steps; // 1..filas-1
    const placedNodes = new Set<number>();
    for (let r = 0; r <= currentRow; r++) {
      for (let c = 0; c < sim.ancho; c++) {
        const id = sim.grid.get(`${r},${c}`);
        if (id !== undefined) placedNodes.add(id);
      }
    }
    return {
      stage: "rows",
      placedCount: placedNodes.size,
      placedNodes,
      activeRow: currentRow,
      row0ColEnd: sim.ancho - 1,
      showAnchors: false,
      showBasisVectors: false,
      isOrientedDefault: false,
      showTargetVector: false,
      isDone: false,
      rowsCompleted: currentRow + 1,
    };
  }

  // Phases 3 & 4: all nodes placed
  const placedNodes = new Set<number>(sim.nodeIds);
  const p3Offset = cursor - p2End; // 1..5

  let stage: StageTag = "locate_anchors";
  if (p3Offset === 1) stage = "locate_anchors";
  else if (p3Offset === 2) stage = "solve_basis";
  else if (p3Offset === 3) stage = "orient_grid";
  else if (p3Offset === 4) stage = "target_delta";
  else stage = "done";

  return {
    stage,
    placedCount: sim.totalNodes,
    placedNodes,
    activeRow: null,
    row0ColEnd: sim.ancho - 1,
    showAnchors: p3Offset >= 1,
    showBasisVectors: p3Offset >= 2,
    isOrientedDefault: p3Offset >= 3,
    showTargetVector: p3Offset >= 4,
    isDone: p3Offset >= 5,
    rowsCompleted: sim.filas,
  };
}

export function Day06Part2Viz({ datasets }: Day06Part2VizProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const realInputRaw = useMemo(() => {
    const fromInput = datasets.input?.trim();
    if (fromInput) return fromInput;
    const fromExample = datasets.example?.trim();
    if (fromExample) return fromExample;
    return null;
  }, [datasets.example, datasets.input]);

  const realConfig = useMemo<DatasetConfig | null>(() => {
    if (!realInputRaw) return null;
    return {
      key: "input",
      label: "Sintético 41×41 (2026)",
      raw: realInputRaw,
      anchors: [
        {
          id: 1,
          x: 47,
          y: 30,
          color: "#34d399",
          badgeClass: "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
        },
        {
          id: 2,
          x: 29,
          y: 59,
          color: "#38bdf8",
          badgeClass: "border-sky-400/45 bg-sky-500/15 text-sky-300",
        },
        {
          id: 3,
          x: 56,
          y: 35,
          color: "#c084fc",
          badgeClass: "border-purple-400/45 bg-purple-500/15 text-purple-300",
        },
      ],
      targetId: 2026,
    };
  }, [realInputRaw]);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("statement");
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [manualSpace, setManualSpace] = useState<CoordSpace | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);

  const activeConfig = useMemo(() => {
    if (datasetKey === "statement") return STATEMENT_CONFIG;
    if (datasetKey === "mini5") return MINI5_CONFIG;
    return realConfig;
  }, [datasetKey, realConfig]);

  const sim = useMemo(() => buildPart2Simulation(activeConfig), [activeConfig]);
  const totalSteps = sim?.totalSteps ?? 0;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;
  const isSmallGrid = (sim?.ancho ?? 0) <= 10;

  useEffect(() => {
    if (!isActivePlaying || totalSteps === 0) return;
    const { intervalMs, batchSize } = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        const next = Math.min(prev + batchSize, totalSteps);
        if (next >= totalSteps) setIsPlaying(false);
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, totalSteps]);

  const snap = useMemo(
    () => (sim ? computePart2Snapshot(sim, cursor) : null),
    [sim, cursor],
  );

  const effectiveSpace: CoordSpace =
    manualSpace ?? (snap?.isOrientedDefault ? "world" : "local");

  const inspectedNodeId = useMemo(() => {
    if (!sim) return null;
    if (selectedNodeId !== null && sim.nodes.has(selectedNodeId)) {
      return selectedNodeId;
    }
    return sim.math.targetId;
  }, [sim, selectedNodeId]);

  // Helper to map a node to [0..1]×[0..1] in either local or world space
  function getNormalizedPoint(
    s: Part2Simulation,
    info: NodeCoordInfo,
    space: CoordSpace,
  ): { nx: number; ny: number } {
    if (space === "local") {
      return {
        nx: s.ancho > 1 ? info.col / (s.ancho - 1) : 0.5,
        ny: s.filas > 1 ? info.row / (s.filas - 1) : 0.5,
      };
    }
    const spanX = Math.max(1, s.worldBounds.maxX - s.worldBounds.minX);
    const spanY = Math.max(1, s.worldBounds.maxY - s.worldBounds.minY);
    return {
      nx: (info.worldX - s.worldBounds.minX) / spanX,
      // Standard Cartesian: larger Y goes UP
      ny: 1 - (info.worldY - s.worldBounds.minY) / spanY,
    };
  }

  // Draw HiDPI Canvas for 41×41
  useEffect(() => {
    if (!sim || !snap || isSmallGrid) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const displaySize = 520;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      canvas.width !== displaySize * dpr ||
      canvas.height !== displaySize * dpr
    ) {
      canvas.width = displaySize * dpr;
      canvas.height = displaySize * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#0c120e";
    ctx.fillRect(0, 0, displaySize, displaySize);

    const pad = 34;
    const usable = displaySize - pad * 2;
    const toPx = (info: NodeCoordInfo) => {
      const { nx, ny } = getNormalizedPoint(sim, info, effectiveSpace);
      return { x: pad + nx * usable, y: pad + ny * usable };
    };

    // Subtle axes labels
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    ctx.font = "10px ui-monospace, SFMono-Regular, monospace";
    if (effectiveSpace === "local") {
      ctx.fillText("col → (0 .. 40)", pad, 18);
      ctx.fillText("fila ↓", 6, pad + 10);
    } else {
      ctx.fillText(
        `X: ${sim.worldBounds.minX} → ${sim.worldBounds.maxX}`,
        pad,
        displaySize - 10,
      );
      ctx.fillText(`Y ↑ (${sim.worldBounds.maxY})`, 6, 18);
      ctx.fillText(`Y (${sim.worldBounds.minY})`, 6, displaySize - 24);
    }

    const anchorMap = new Map<number, AnchorSpec>(
      sim.anchors.map((a) => [a.id, a]),
    );
    const dotRadius = Math.max(2.3, (usable / sim.ancho) * 0.34);

    // Draw nodes
    for (const id of sim.nodeIds) {
      const info = sim.nodes.get(id)!;
      const { x, y } = toPx(info);
      const isPlaced = snap.placedNodes.has(id);
      const isActiveRow =
        snap.activeRow !== null && info.row === snap.activeRow && isPlaced;
      const anchor = snap.showAnchors ? anchorMap.get(id) : undefined;
      const isTarget =
        (snap.showTargetVector || snap.isDone) && id === sim.math.targetId;

      let fill = "rgba(30, 41, 59, 0.25)";
      let r = dotRadius * 0.7;

      if (isTarget) {
        fill = "#facc15";
        r = dotRadius * 2.1;
      } else if (anchor) {
        fill = anchor.color;
        r = dotRadius * 1.9;
      } else if (isActiveRow) {
        fill = info.row === 0 ? "#34d399" : "#38bdf8";
        r = dotRadius * 1.15;
      } else if (isPlaced) {
        fill =
          effectiveSpace === "world"
            ? "rgba(56, 189, 248, 0.5)"
            : "rgba(100, 116, 139, 0.55)";
        r = dotRadius * 0.85;
      }

      if (isTarget || anchor) {
        ctx.save();
        ctx.shadowColor = fill;
        ctx.shadowBlur = 12;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (inspectedNodeId === id) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Draw anchor vectors (1 -> 2, 1 -> 3) in Phase 3+
    if (snap.showAnchors) {
      const n1 = sim.nodes.get(sim.anchors[0].id)!;
      const n2 = sim.nodes.get(sim.anchors[1].id)!;
      const n3 = sim.nodes.get(sim.anchors[2].id)!;
      const p1 = toPx(n1);
      const p2 = toPx(n2);
      const p3 = toPx(n3);

      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;

      ctx.strokeStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.strokeStyle = "#c084fc";
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.stroke();
      ctx.restore();

      // Anchor labels
      const labels = [
        { p: p1, text: "1", color: "#34d399" },
        { p: p2, text: "2", color: "#38bdf8" },
        { p: p3, text: "3", color: "#c084fc" },
      ];
      ctx.font = "bold 11px ui-monospace, SFMono-Regular, monospace";
      for (const lbl of labels) {
        ctx.fillStyle = "#0c120e";
        ctx.fillRect(lbl.p.x + 8, lbl.p.y - 14, 18, 15);
        ctx.fillStyle = lbl.color;
        ctx.fillText(lbl.text, lbl.p.x + 12, lbl.p.y - 3);
      }
    }

    // Draw target vector path: Anchor 1 -> +df*u -> +dc*v -> Target (2026)
    if (snap.showTargetVector) {
      const n1 = sim.nodes.get(sim.anchors[0].id)!;
      const nObj = sim.nodes.get(sim.math.targetId)!;
      const p1 = toPx(n1);
      const pObj = toPx(nObj);

      // Intermediate elbow point: (fObj, c1)
      const elbowId = sim.grid.get(`${nObj.row},${n1.col}`);
      const elbowInfo = elbowId !== undefined ? sim.nodes.get(elbowId) : null;
      const pElbow = elbowInfo ? toPx(elbowInfo) : null;

      ctx.save();
      ctx.lineWidth = 2.4;
      if (pElbow) {
        ctx.strokeStyle = "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(pElbow.x, pElbow.y);
        ctx.lineTo(pObj.x, pObj.y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(pObj.x, pObj.y);
        ctx.stroke();
      }
      ctx.restore();

      ctx.font = "bold 11px ui-monospace, SFMono-Regular, monospace";
      ctx.fillStyle = "#0c120e";
      ctx.fillRect(pObj.x + 8, pObj.y - 16, 86, 17);
      ctx.fillStyle = "#facc15";
      ctx.fillText(
        `${sim.math.targetId} (${sim.math.xFinal},${sim.math.yFinal})`,
        pObj.x + 11,
        pObj.y - 4,
      );
    }

    ctx.restore();
  }, [sim, snap, isSmallGrid, effectiveSpace, inspectedNodeId]);

  function handleSelectDataset(next: DatasetKey) {
    setIsPlaying(false);
    setDatasetKey(next);
    setCursor(0);
    setManualSpace(null);
    setSelectedNodeId(null);
  }

  function handlePlayPause() {
    if (!sim) return;
    if (isFinished) {
      setCursor(0);
      setManualSpace(null);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(prev + 1, totalSteps));
  }

  function handleJumpPhase(phase: 1 | 2 | 3 | 4) {
    if (!sim) return;
    setIsPlaying(false);
    setManualSpace(null);
    if (phase === 1) setCursor(0);
    else if (phase === 2) setCursor(sim.phase1Steps);
    else if (phase === 3) setCursor(sim.phase1Steps + sim.phase2Steps + 1);
    else setCursor(sim.phase1Steps + sim.phase2Steps + sim.phase3Steps + 1);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setManualSpace(null);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setManualSpace(null);
    setCursor(0);
  }

  function handleCanvasClick(event: MouseEvent<HTMLCanvasElement>) {
    if (!sim) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const displaySize = 520;
    const clickX = ((event.clientX - rect.left) / rect.width) * displaySize;
    const clickY = ((event.clientY - rect.top) / rect.height) * displaySize;
    const pad = 34;
    const usable = displaySize - pad * 2;

    let bestId: number | null = null;
    let bestDist = Infinity;

    for (const id of sim.nodeIds) {
      const info = sim.nodes.get(id)!;
      const { nx, ny } = getNormalizedPoint(sim, info, effectiveSpace);
      const x = pad + nx * usable;
      const y = pad + ny * usable;
      const d = Math.hypot(clickX - x, clickY - y);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }

    if (bestId !== null && bestDist < 22) {
      setSelectedNodeId(bestId);
    }
  }

  if (!sim || !snap) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-slate-400">
        No se encontraron datos de entrada para el Día 06 (Parte 2).
      </div>
    );
  }

  const phaseNum =
    snap.stage === "idle" || snap.stage === "row0"
      ? 1
      : snap.stage === "rows"
        ? 2
        : snap.stage === "locate_anchors" ||
            snap.stage === "solve_basis" ||
            snap.stage === "orient_grid"
          ? 3
          : 4;

  const anchorById = new Map<number, AnchorSpec>(
    sim.anchors.map((a) => [a.id, a]),
  );
  const inspectedInfo =
    inspectedNodeId !== null ? (sim.nodes.get(inspectedNodeId) ?? null) : null;

  const stepLabel =
    snap.stage === "idle"
      ? "Iniciar fila 0"
      : snap.stage === "row0"
        ? "Sig. borde"
        : snap.stage === "rows"
          ? "Sig. fila"
          : snap.stage === "locate_anchors"
            ? "Resolver u, v"
            : snap.stage === "solve_basis"
              ? "Orientar malla"
              : snap.stage === "orient_grid"
                ? `Buscar #${sim.math.targetId}`
                : "Confirmar (X,Y)";

  // SVG constants for small grids (3×3, 5×5)
  const svgSize = 460;
  const svgPad = 62;
  const svgUsable = svgSize - svgPad * 2;
  const smallR = sim.ancho <= 3 ? 25 : 18;

  const svgPoint = (info: NodeCoordInfo) => {
    const { nx, ny } = getNormalizedPoint(sim, info, effectiveSpace);
    return { x: svgPad + nx * svgUsable, y: svgPad + ny * svgUsable };
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Barra de controles */}
      <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar red de luces"
            className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
          >
            {(
              [
                { key: "statement", label: STATEMENT_CONFIG.label },
                { key: "mini5", label: MINI5_CONFIG.label },
              ] as const
            ).map((preset) => (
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
                {preset.label}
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
              disabled={!realConfig}
              className={`min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40 ${
                datasetKey === "input"
                  ? "bg-surface-elevated font-semibold text-foreground shadow-sm ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              {realConfig?.label ?? "Sintético"}
            </button>
          </div>

          <div
            role="group"
            aria-label="Velocidad de simulación"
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

        {/* Reproducción + Stepper de 4 fases */}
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
                className="inline-flex min-h-8 min-w-32 items-center justify-center rounded-lg px-3 py-1 font-mono text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                {stepLabel}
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
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleReset}
                disabled={cursor === 0}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-surface-elevated hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Reiniciar
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Fases de reconstrucción y orientación"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-[11px]"
          >
            {(
              [
                { n: 1 as const, label: "1. fila 0" },
                { n: 2 as const, label: "2. malla" },
                { n: 3 as const, label: "3. anclas u,v" },
                { n: 4 as const, label: `4. #${sim.math.targetId}` },
              ] as const
            ).map((step, i) => (
              <div key={step.n} className="inline-flex items-center gap-1">
                {i > 0 ? (
                  <span aria-hidden="true" className="text-slate-600">
                    →
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleJumpPhase(step.n)}
                  className={`min-h-7 rounded-lg px-2 py-1 transition-colors ${
                    phaseNum === step.n
                      ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                      : phaseNum > step.n
                        ? "text-code/80 hover:bg-surface/60"
                        : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                  }`}
                >
                  {step.label}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="font-mono text-[11px] text-slate-400">
            len(visitados)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-foreground">
            {NUMBER_FORMATTER.format(snap.placedCount)}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {NUMBER_FORMATTER.format(sim.totalNodes)}
            </span>
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {snap.rowsCompleted}/{sim.filas} filas · ancho={sim.ancho}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="font-mono text-[11px] text-slate-400">
            Determinante (det)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-sky-300">
            {snap.showBasisVectors ? sim.math.det : "—"}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {snap.showBasisVectors
              ? sim.math.isReflection
                ? "Rotación + reflexión"
                : "Rotación pura"
              : "df2·dc3 - df3·dc2"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="font-mono text-[11px] text-slate-400">
            Vectores base (u, v)
          </p>
          <p className="mt-1 font-mono text-base font-bold text-purple-300">
            {snap.showBasisVectors
              ? `u=(${sim.math.ux},${sim.math.uy}) v=(${sim.math.vx},${sim.math.vy})`
              : "—"}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            +1 fila → u · +1 col → v
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 transition-colors ${
            snap.isDone
              ? "border-star/50 bg-star/10"
              : "border-border bg-surface"
          }`}
        >
          <p className="font-mono text-[11px] text-slate-400">
            Luz #{sim.math.targetId} (X, Y)
          </p>
          <p
            className={`mt-1 font-mono text-xl font-bold ${
              snap.isDone ? "text-star" : "text-slate-500"
            }`}
          >
            {snap.isDone ? `${sim.math.xFinal}, ${sim.math.yFinal}` : "…"}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {snap.showTargetVector
              ? `df=${sim.math.dfObj}, dc=${sim.math.dcObj}`
              : "X_final, Y_final"}
          </p>
        </div>
      </div>

      {/* Cuerpo principal */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Izquierda: Malla local ↔ cartesiana real */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {effectiveSpace === "local"
                  ? `Cuadrícula local (fila, col) · ${sim.filas}×${sim.ancho}`
                  : `Sistema orientado real (X, Y) · ${sim.filas}×${sim.ancho}`}
              </h3>
              <p className="text-xs text-slate-400">
                Haz clic en cualquier luz para comparar{" "}
                <code className="font-mono text-slate-300">(fila, col)</code> ↔{" "}
                <code className="font-mono text-slate-300">(X, Y)</code>
              </p>
            </div>

            <div
              role="group"
              aria-label="Espacio de coordenadas"
              className="inline-flex items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
            >
              <button
                type="button"
                aria-pressed={effectiveSpace === "local"}
                onClick={() => setManualSpace("local")}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveSpace === "local"
                    ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Local (f, c)
              </button>
              <button
                type="button"
                aria-pressed={effectiveSpace === "world"}
                onClick={() => setManualSpace("world")}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveSpace === "world"
                    ? "bg-sky-400/15 font-semibold text-sky-300 ring-1 ring-sky-400/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Real (X, Y)
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
            {isSmallGrid ? (
              <svg
                viewBox={`0 0 ${svgSize} ${svgSize}`}
                className="mx-auto block aspect-square w-full max-w-[520px]"
                role="img"
                aria-label={`Cuadrícula de ${sim.filas} por ${sim.ancho} luces`}
              >
                {/* Axis captions */}
                <text
                  x={svgPad}
                  y={22}
                  className="fill-slate-500 font-mono text-[10px]"
                >
                  {effectiveSpace === "local"
                    ? `col → (0..${sim.ancho - 1})`
                    : `Y ↑ (${sim.worldBounds.maxY})`}
                </text>
                <text
                  x={svgSize - svgPad}
                  y={svgSize - 14}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[10px]"
                >
                  {effectiveSpace === "local"
                    ? `fila ↓ (0..${sim.filas - 1})`
                    : `X → (${sim.worldBounds.minX}..${sim.worldBounds.maxX})`}
                </text>

                {/* Grid wires */}
                {sim.allEdges.map(([a, b]) => {
                  const na = sim.nodes.get(a);
                  const nb = sim.nodes.get(b);
                  if (!na || !nb) return null;
                  const pa = svgPoint(na);
                  const pb = svgPoint(nb);
                  const bothPlaced =
                    snap.placedNodes.has(a) && snap.placedNodes.has(b);
                  const isDownwardStep =
                    snap.stage === "rows" &&
                    snap.activeRow !== null &&
                    ((na.row === snap.activeRow && na.parentAbove === b) ||
                      (nb.row === snap.activeRow && nb.parentAbove === a));

                  return (
                    <line
                      key={`${a}-${b}`}
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke={
                        isDownwardStep
                          ? "#38bdf8"
                          : bothPlaced
                            ? "rgba(148,163,184,0.35)"
                            : "rgba(148,163,184,0.08)"
                      }
                      strokeWidth={isDownwardStep ? 2.6 : bothPlaced ? 1.8 : 1}
                      strokeDasharray={bothPlaced ? undefined : "3 4"}
                      className="transition-all duration-500"
                    />
                  );
                })}

                {/* Anchor vectors 1->2 and 1->3 */}
                {snap.showAnchors
                  ? (() => {
                      const p1 = svgPoint(sim.nodes.get(sim.anchors[0].id)!);
                      const p2 = svgPoint(sim.nodes.get(sim.anchors[1].id)!);
                      const p3 = svgPoint(sim.nodes.get(sim.anchors[2].id)!);
                      return (
                        <g>
                          <line
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke="#38bdf8"
                            strokeWidth={2.2}
                            strokeDasharray="6 4"
                            className="transition-all duration-500"
                          />
                          <line
                            x1={p1.x}
                            y1={p1.y}
                            x2={p3.x}
                            y2={p3.y}
                            stroke="#c084fc"
                            strokeWidth={2.2}
                            strokeDasharray="6 4"
                            className="transition-all duration-500"
                          />
                        </g>
                      );
                    })()
                  : null}

                {/* Target vector path: 1 -> elbow -> target */}
                {snap.showTargetVector
                  ? (() => {
                      const n1 = sim.nodes.get(sim.anchors[0].id)!;
                      const nObj = sim.nodes.get(sim.math.targetId)!;
                      const p1 = svgPoint(n1);
                      const pObj = svgPoint(nObj);
                      const elbowId = sim.grid.get(`${nObj.row},${n1.col}`);
                      const pElbow =
                        elbowId !== undefined
                          ? svgPoint(sim.nodes.get(elbowId)!)
                          : null;
                      return pElbow ? (
                        <polyline
                          points={`${p1.x},${p1.y} ${pElbow.x},${pElbow.y} ${pObj.x},${pObj.y}`}
                          fill="none"
                          stroke="#facc15"
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="transition-all duration-500"
                        />
                      ) : (
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={pObj.x}
                          y2={pObj.y}
                          stroke="#facc15"
                          strokeWidth={3}
                        />
                      );
                    })()
                  : null}

                {/* Nodes */}
                {sim.nodeIds.map((id) => {
                  const info = sim.nodes.get(id)!;
                  const pt = svgPoint(info);
                  const isPlaced = snap.placedNodes.has(id);
                  const isActiveRow =
                    snap.activeRow !== null &&
                    info.row === snap.activeRow &&
                    isPlaced;
                  const anchor = snap.showAnchors
                    ? anchorById.get(id)
                    : undefined;
                  const isTarget =
                    (snap.showTargetVector || snap.isDone) &&
                    id === sim.math.targetId;
                  const isSelected = inspectedNodeId === id;

                  const strokeColor = isTarget
                    ? "#facc15"
                    : anchor
                      ? anchor.color
                      : isActiveRow
                        ? info.row === 0
                          ? "#34d399"
                          : "#38bdf8"
                        : isPlaced
                          ? "#64748b"
                          : "#1e293b";

                  return (
                    <g
                      key={id}
                      style={{
                        transform: `translate(${pt.x}px, ${pt.y}px)`,
                        transition:
                          "transform 580ms cubic-bezier(0.22, 1, 0.36, 1)",
                      }}
                      className="cursor-pointer"
                      onClick={() => setSelectedNodeId(id)}
                    >
                      {isTarget ? (
                        <circle
                          r={smallR + 7}
                          fill="rgba(250,204,21,0.16)"
                          stroke="rgba(250,204,21,0.65)"
                          strokeWidth={1.6}
                        />
                      ) : null}
                      {isSelected ? (
                        <circle
                          r={smallR + 4}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={1.8}
                        />
                      ) : null}
                      <circle
                        r={smallR}
                        fill={isPlaced ? "#0b1324" : "rgba(15,23,42,0.45)"}
                        stroke={strokeColor}
                        strokeWidth={isTarget || anchor ? 2.8 : isPlaced ? 2 : 1.1}
                        opacity={isPlaced ? 1 : 0.3}
                      />
                      <text
                        y={-1}
                        textAnchor="middle"
                        className={`select-none font-mono font-bold ${
                          sim.ancho <= 3 ? "text-xs" : "text-[10px]"
                        } ${
                          isTarget
                            ? "fill-star"
                            : anchor
                              ? "fill-white"
                              : isPlaced
                                ? "fill-slate-100"
                                : "fill-slate-600"
                        }`}
                      >
                        {id}
                      </text>
                      {isPlaced ? (
                        <text
                          y={smallR <= 18 ? 10 : 12}
                          textAnchor="middle"
                          className="select-none fill-slate-400 font-mono text-[8px]"
                        >
                          {effectiveSpace === "local"
                            ? `${info.row},${info.col}`
                            : `${info.worldX},${info.worldY}`}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            ) : (
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                className="mx-auto block aspect-square w-full max-w-[520px] cursor-crosshair"
                aria-label={`Cuadrícula de ${sim.filas} por ${sim.ancho} luces`}
              />
            )}
          </div>

          {/* Leyenda */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              <span className="font-mono text-slate-300">Ancla 1 / fila 0</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              <span className="font-mono text-slate-300">Ancla 2 / fila activa</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-purple-400" />
              <span className="font-mono text-slate-300">Ancla 3</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-star" />
              <span className="font-mono text-star">
                Objetivo #{sim.math.targetId}
              </span>
            </span>
          </div>
        </div>

        {/* Derecha: Trazador en vivo + Anclas/Transformación + Inspector */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Bloque 1: Traza del código real */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold text-foreground">
              Ejecución en vivo ·{" "}
              <code className="font-mono text-xs text-code">part2()</code>
            </h3>
            <div className="rounded-xl border border-border/70 bg-[#0c120e] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
              {snap.stage === "idle" ? (
                <p className="text-slate-500">
                  # Pulsa Iniciar para reconstruir la cuadrícula y orientarla
                </p>
              ) : snap.stage === "row0" ? (
                <>
                  <p className="text-emerald-300">
                    # Fase 1 · Borde superior (fila 0)
                  </p>
                  <p>
                    esquina = {sim.row0Order[0]} → (0, 0), v1 ={" "}
                    {sim.row0Order[1]} → (0, 1)
                  </p>
                  <p className="text-slate-400">
                    col = {snap.row0ColEnd} / {sim.ancho - 1} · último ={" "}
                    {sim.row0Order[snap.row0ColEnd]}
                  </p>
                </>
              ) : snap.stage === "rows" ? (
                <>
                  <p className="text-sky-300">
                    # Fase 2 · Rellenando fila {snap.activeRow} de{" "}
                    {sim.filas - 1}
                  </p>
                  <p>
                    nodo_arriba = grid[({(snap.activeRow ?? 1) - 1}, c)]
                  </p>
                  <p className="text-slate-400">
                    vecino no visitado → grid[({snap.activeRow}, c)] · total{" "}
                    {NUMBER_FORMATTER.format(snap.placedCount)} luces
                  </p>
                </>
              ) : snap.stage === "locate_anchors" ? (
                <>
                  <p className="text-emerald-300">
                    # Fase 3.1 · Localizar anclas 1, 2, 3
                  </p>
                  <p>
                    df2, dc2 = ({sim.math.df2}, {sim.math.dc2})
                  </p>
                  <p>
                    df3, dc3 = ({sim.math.df3}, {sim.math.dc3})
                  </p>
                </>
              ) : snap.stage === "solve_basis" ? (
                <>
                  <p className="text-purple-300">
                    # Fase 3.2 · Resolver sistema 2×2 (Cramer)
                  </p>
                  <p>det = df2*dc3 - df3*dc2 = {sim.math.det}</p>
                  <p>
                    u = ({sim.math.ux}, {sim.math.uy}) · v = ({sim.math.vx},{" "}
                    {sim.math.vy})
                  </p>
                </>
              ) : snap.stage === "orient_grid" ? (
                <>
                  <p className="text-sky-300">
                    # Fase 3.3 · Malla orientada al espacio real (X, Y)
                  </p>
                  <p className="text-slate-400">
                    X = X1 + df·ux + dc·vx · Y = Y1 + df·uy + dc·vy
                  </p>
                </>
              ) : (
                <>
                  <p className="text-star">
                    # Fase 4 · Proyectar objetivo = {sim.math.targetId}
                  </p>
                  <p>
                    df = {sim.math.fObj} - {sim.math.f1} = {sim.math.dfObj}, dc
                    = {sim.math.cObj} - {sim.math.c1} = {sim.math.dcObj}
                  </p>
                  <p className="font-bold text-star">
                    return ({sim.math.xFinal}, {sim.math.yFinal})
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Bloque 2: Tabla de anclas 1, 2, 3 */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Luces de referencia (1, 2, 3)
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                local → real
              </span>
            </div>
            <div className="flex flex-col gap-1.5 font-mono text-xs">
              {sim.anchors.map((a) => {
                const info = sim.nodes.get(a.id)!;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedNodeId(a.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                      inspectedNodeId === a.id
                        ? "border-foreground/50 bg-surface-elevated"
                        : "border-border/70 bg-background/50 hover:border-border"
                    }`}
                  >
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${a.badgeClass}`}
                    >
                      Luz #{a.id}
                    </span>
                    <span className="text-slate-300">
                      ({info.row}, {info.col})
                    </span>
                    <span className="text-slate-600">→</span>
                    <span className="font-semibold text-foreground">
                      ({a.x}, {a.y})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bloque 3: Inspector de cualquier luz */}
          {inspectedInfo ? (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Inspector · Luz{" "}
                  <span className="font-mono text-star">
                    #{inspectedInfo.id}
                  </span>
                </h3>
                {inspectedInfo.id === sim.math.targetId ? (
                  <span className="rounded-full border border-star/45 bg-star/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-star">
                    ★ Objetivo
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                <div className="rounded-xl border border-border/70 bg-background/60 p-2.5">
                  <p className="text-[10px] text-slate-500">Local (fila, col)</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-200">
                    ({inspectedInfo.row}, {inspectedInfo.col})
                  </p>
                </div>
                <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-2.5">
                  <p className="text-[10px] text-sky-300/80">Real (X, Y)</p>
                  <p className="mt-0.5 text-sm font-bold text-sky-200">
                    ({inspectedInfo.worldX}, {inspectedInfo.worldY})
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-[#0c120e] px-3 py-2 font-mono text-[11px] text-slate-400">
                <p>
                  df = {inspectedInfo.row - sim.math.f1}, dc ={" "}
                  {inspectedInfo.col - sim.math.c1}
                </p>
                <p className="text-slate-300">
                  X = {sim.math.X1} + ({inspectedInfo.row - sim.math.f1})·(
                  {sim.math.ux}) + ({inspectedInfo.col - sim.math.c1})·(
                  {sim.math.vx}) ={" "}
                  <span className="font-bold text-star">
                    {inspectedInfo.worldX}
                  </span>
                </p>
                <p className="text-slate-300">
                  Y = {sim.math.Y1} + ({inspectedInfo.row - sim.math.f1})·(
                  {sim.math.uy}) + ({inspectedInfo.col - sim.math.c1})·(
                  {sim.math.vy}) ={" "}
                  <span className="font-bold text-star">
                    {inspectedInfo.worldY}
                  </span>
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
