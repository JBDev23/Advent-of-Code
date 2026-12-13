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

interface Day06VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "statement" | "mini5" | "mini7" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type SmallViewMode = "tangled" | "grid";
type LargeViewMode = "grid" | "rings";
type PeelSubStep = "inspect" | "mark" | "peel";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface ParsedLine {
  index: number;
  raw: string;
  origen: number;
  destinos: number[];
}

interface NodeLayout {
  id: number;
  row: number;
  col: number;
  /** 0 = outermost layer, increases toward center */
  layer: number;
  /** Normalized [0..1] tangled coordinates for small graphs */
  tangledX: number;
  tangledY: number;
  /** Normalized [0..1] radial ring coordinates for large graphs */
  ringX: number;
  ringY: number;
}

interface PeelRound {
  round: number; // 1-based
  remainingBefore: number;
  remainingAfter: number;
  maxVecinos: number;
  minVecinos: number;
  umbral: number;
  toRemove: number[];
  removedSet: Set<number>;
  /** Degree distribution BEFORE peeling this round: counts[deg] */
  degreeCountsBefore: Record<number, number>;
  /** Degree distribution AFTER peeling this round: counts[deg] */
  degreeCountsAfter: Record<number, number>;
  /** Node degrees BEFORE peeling */
  degreesBefore: Map<number, number>;
  /** Node degrees AFTER peeling */
  degreesAfter: Map<number, number>;
  /** Active edges count after peeling */
  activeEdgesAfter: number;
}

interface Phase1Batch {
  stepIndex: number; // 0-based
  lineStart: number; // inclusive
  lineEnd: number; // exclusive
  lastLine: ParsedLine;
  nodesCount: number;
  edgesCount: number;
}

interface SimulationData {
  size: number; // N for N×N grid
  nodeIds: number[];
  layouts: Map<number, NodeLayout>;
  allEdges: [number, number][];
  fullAdj: Map<number, number[]>;
  parsedLines: ParsedLine[];
  phase1Batches: Phase1Batch[];
  phase1Steps: number;
  rounds: PeelRound[];
  phase2Steps: number; // rounds.length * 3
  totalSteps: number;
  /** 1-based round in which a node is removed, or null if it survives */
  removedAtRound: Map<number, number>;
  finalKeys: number[];
  maxLayer: number;
}

const STATEMENT_EXAMPLE_RAW =
  "7-8 6-9,8 1-4,6 5-7,6,2 9-2,4 3-1 8-3";

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 680, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 220, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 65, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 24, batchSize: 6 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

const DEGREE_META: Record<
  number,
  {
    label: string;
    role: string;
    fill: string;
    stroke: string;
    text: string;
    barBg: string;
  }
> = {
  4: {
    label: "Grado 4",
    role: "Interior",
    fill: "#0ea5e9",
    stroke: "#38bdf8",
    text: "text-sky-300",
    barBg: "bg-sky-400",
  },
  3: {
    label: "Grado 3",
    role: "Borde",
    fill: "#f59e0b",
    stroke: "#fbbf24",
    text: "text-amber-300",
    barBg: "bg-amber-400",
  },
  2: {
    label: "Grado 2",
    role: "Esquina",
    fill: "#f43f5e",
    stroke: "#fb7185",
    text: "text-rose-300",
    barBg: "bg-rose-400",
  },
  1: {
    label: "Grado 1",
    role: "Extremo",
    fill: "#a855f7",
    stroke: "#c084fc",
    text: "text-purple-300",
    barBg: "bg-purple-400",
  },
  0: {
    label: "Grado 0",
    role: "Centro",
    fill: "#facc15",
    stroke: "#fef08a",
    text: "text-star",
    barBg: "bg-star",
  },
};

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

/** Generate a deterministic tangled square grid input matching AoC Day 6 format */
function generateTangledGridInput(size: number, seed: number): string {
  const rand = mulberry32(seed);
  const total = size * size;
  const ids = Array.from({ length: total }, (_, i) => i + 1);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }

  const grid: number[][] = [];
  for (let r = 0; r < size; r++) {
    grid.push(ids.slice(r * size, (r + 1) * size));
  }

  // Emit each undirected edge once in a randomized orientation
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

  const entries = Array.from(outgoing.entries());
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }

  return entries.map(([src, dsts]) => `${src}-${dsts.join(",")}`).join("\n");
}

const MINI5_RAW = generateTangledGridInput(5, 20260605);
const MINI7_RAW = generateTangledGridInput(7, 20260607);

function countDegrees(adj: Map<number, Set<number>>): {
  counts: Record<number, number>;
  degrees: Map<number, number>;
} {
  const counts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  const degrees = new Map<number, number>();
  for (const [node, neighbors] of adj.entries()) {
    const d = neighbors.size;
    degrees.set(node, d);
    counts[d] = (counts[d] ?? 0) + 1;
  }
  return { counts, degrees };
}

/** Unfold square grid coordinates from topology (purely for visual layout) */
function reconstructGridCoords(
  fullAdj: Map<number, Set<number>>,
): Map<number, { row: number; col: number }> {
  const coords = new Map<number, { row: number; col: number }>();
  if (fullAdj.size === 0) return coords;

  if (fullAdj.size === 1) {
    const only = Array.from(fullAdj.keys())[0];
    coords.set(only, { row: 0, col: 0 });
    return coords;
  }

  // Pick deterministic corner (smallest ID with degree 2)
  const corners = Array.from(fullAdj.entries())
    .filter(([, s]) => s.size === 2)
    .map(([id]) => id)
    .sort((a, b) => a - b);

  if (corners.length === 0) return coords;

  const start = corners[0];
  const startNeighbors = Array.from(fullAdj.get(start) ?? []).sort(
    (a, b) => a - b,
  );
  const v1 = startNeighbors[0];

  coords.set(start, { row: 0, col: 0 });
  coords.set(v1, { row: 0, col: 1 });
  const visited = new Set<number>([start, v1]);

  let actual = v1;
  let col = 1;
  while ((fullAdj.get(actual)?.size ?? 0) > 2) {
    const neighbors = Array.from(fullAdj.get(actual) ?? []).sort(
      (a, b) => a - b,
    );
    let moved = false;
    for (const vecino of neighbors) {
      if ((fullAdj.get(vecino)?.size ?? 0) <= 3 && !visited.has(vecino)) {
        col += 1;
        coords.set(vecino, { row: 0, col });
        visited.add(vecino);
        actual = vecino;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }

  const width = col + 1;
  const rows = Math.round(fullAdj.size / width);
  const gridByPos = new Map<string, number>();
  for (const [id, pos] of coords.entries()) {
    gridByPos.set(`${pos.row},${pos.col}`, id);
  }

  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < width; c++) {
      const above = gridByPos.get(`${r - 1},${c}`);
      if (above === undefined) continue;
      const neighbors = Array.from(fullAdj.get(above) ?? []).sort(
        (a, b) => a - b,
      );
      for (const vecino of neighbors) {
        if (!visited.has(vecino)) {
          coords.set(vecino, { row: r, col: c });
          gridByPos.set(`${r},${c}`, vecino);
          visited.add(vecino);
          break;
        }
      }
    }
  }

  return coords;
}

function buildSimulation(raw: string | null): SimulationData | null {
  if (!raw || !raw.trim()) return null;

  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const parsedLines: ParsedLine[] = [];
  const fullAdjSet = new Map<number, Set<number>>();
  const edgeKeys = new Set<string>();
  const allEdges: [number, number][] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const dashIdx = token.indexOf("-");
    if (dashIdx === -1) continue;
    const origen = Number.parseInt(token.slice(0, dashIdx), 10);
    const destinos = token
      .slice(dashIdx + 1)
      .split(",")
      .map((s) => Number.parseInt(s, 10))
      .filter((n) => !Number.isNaN(n));

    if (Number.isNaN(origen) || destinos.length === 0) continue;

    parsedLines.push({ index: parsedLines.length, raw: token, origen, destinos });

    if (!fullAdjSet.has(origen)) fullAdjSet.set(origen, new Set());
    for (const num of destinos) {
      if (!fullAdjSet.has(num)) fullAdjSet.set(num, new Set());
      fullAdjSet.get(origen)!.add(num);
      fullAdjSet.get(num)!.add(origen);

      const lo = Math.min(origen, num);
      const hi = Math.max(origen, num);
      const key = `${lo}-${hi}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        allEdges.push([lo, hi]);
      }
    }
  }

  const nodeIds = Array.from(fullAdjSet.keys()).sort((a, b) => a - b);
  if (nodeIds.length === 0) return null;

  const size = Math.round(Math.sqrt(nodeIds.length));
  const fullAdj = new Map<number, number[]>();
  for (const [id, set] of fullAdjSet.entries()) {
    fullAdj.set(
      id,
      Array.from(set).sort((a, b) => a - b),
    );
  }

  // Phase 1 batches: line-by-line for small inputs, 20 smooth batches for large inputs
  const phase1Batches: Phase1Batch[] = [];
  const batchTarget = parsedLines.length <= 80 ? parsedLines.length : 20;
  const simNodes = new Set<number>();
  const simEdges = new Set<string>();

  for (let b = 0; b < batchTarget; b++) {
    const start = Math.floor((b * parsedLines.length) / batchTarget);
    const end = Math.floor(((b + 1) * parsedLines.length) / batchTarget);
    if (end <= start) continue;
    for (let i = start; i < end; i++) {
      const line = parsedLines[i];
      simNodes.add(line.origen);
      for (const dst of line.destinos) {
        simNodes.add(dst);
        const lo = Math.min(line.origen, dst);
        const hi = Math.max(line.origen, dst);
        simEdges.add(`${lo}-${hi}`);
      }
    }
    phase1Batches.push({
      stepIndex: phase1Batches.length,
      lineStart: start,
      lineEnd: end,
      lastLine: parsedLines[end - 1],
      nodesCount: simNodes.size,
      edgesCount: simEdges.size,
    });
  }

  // Phase 2: Exact mirror of solution.py part1
  const working = new Map<number, Set<number>>();
  for (const [id, neighbors] of fullAdjSet.entries()) {
    working.set(id, new Set(neighbors));
  }

  const rounds: PeelRound[] = [];
  const removedAtRound = new Map<number, number>();
  let roundNum = 0;

  while (working.size > 2) {
    let maxVecinos = 0;
    let minVecinos = Infinity;
    for (const v of working.values()) {
      if (v.size > maxVecinos) maxVecinos = v.size;
      if (v.size < minVecinos) minVecinos = v.size;
    }

    if (working.size === 4 && minVecinos === 2) {
      break;
    }

    const umbral = maxVecinos === 4 ? 3 : 1;
    const toRemove: number[] = [];
    for (const [nodo, vecinos] of working.entries()) {
      if (vecinos.size <= umbral) {
        toRemove.push(nodo);
      }
    }
    toRemove.sort((a, b) => a - b);

    if (toRemove.length === 0) break;

    roundNum += 1;
    const remainingBefore = working.size;
    const { counts: degreeCountsBefore, degrees: degreesBefore } =
      countDegrees(working);

    const removedSet = new Set<number>(toRemove);
    for (const nodo of toRemove) {
      removedAtRound.set(nodo, roundNum);
      const vecinos = working.get(nodo);
      working.delete(nodo);
      if (vecinos) {
        for (const vecino of vecinos) {
          working.get(vecino)?.delete(nodo);
        }
      }
    }

    const { counts: degreeCountsAfter, degrees: degreesAfter } =
      countDegrees(working);

    let sumDeg = 0;
    for (const v of working.values()) sumDeg += v.size;

    rounds.push({
      round: roundNum,
      remainingBefore,
      remainingAfter: working.size,
      maxVecinos,
      minVecinos,
      umbral,
      toRemove,
      removedSet,
      degreeCountsBefore,
      degreeCountsAfter,
      degreesBefore,
      degreesAfter,
      activeEdgesAfter: Math.floor(sumDeg / 2),
    });
  }

  const finalKeys = Array.from(working.keys()).sort((a, b) => a - b);

  // Reconstruct 2D grid coordinates + tangled & radial layouts
  const gridCoords = reconstructGridCoords(fullAdjSet);
  const maxLayer = Math.floor((size - 1) / 2);

  // Build tangled slots (scrambled grid with organic jitter so wires cross cleanly without node overlap)
  const rand = mulberry32(size * 9973 + nodeIds.length * 31);
  const slotIndices = Array.from({ length: nodeIds.length }, (_, i) => i);
  for (let i = slotIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [slotIndices[i], slotIndices[j]] = [slotIndices[j], slotIndices[i]];
  }

  // Group nodes by layer in perimeter order for radial ring layout
  const layerBuckets = new Map<number, { id: number; row: number; col: number }[]>();
  for (const id of nodeIds) {
    const pos = gridCoords.get(id) ?? { row: 0, col: 0 };
    const layer = Math.min(
      pos.row,
      pos.col,
      size - 1 - pos.row,
      size - 1 - pos.col,
    );
    const list = layerBuckets.get(layer) ?? [];
    list.push({ id, row: pos.row, col: pos.col });
    layerBuckets.set(layer, list);
  }

  const radialPos = new Map<number, { x: number; y: number }>();
  const centerCoord = (size - 1) / 2;
  for (const [layer, items] of layerBuckets.entries()) {
    if (items.length === 1) {
      radialPos.set(items[0].id, { x: 0.5, y: 0.5 });
      continue;
    }
    // Sort clockwise around grid center
    items.sort((a, b) => {
      const angA = Math.atan2(a.row - centerCoord, a.col - centerCoord);
      const angB = Math.atan2(b.row - centerCoord, b.col - centerCoord);
      return angA - angB;
    });
    const ringFraction = maxLayer > 0 ? (maxLayer - layer) / maxLayer : 0;
    const radius = 0.055 + ringFraction * 0.425;
    for (let idx = 0; idx < items.length; idx++) {
      const angle = (idx / items.length) * Math.PI * 2 - Math.PI / 2;
      radialPos.set(items[idx].id, {
        x: 0.5 + Math.cos(angle) * radius,
        y: 0.5 + Math.sin(angle) * radius,
      });
    }
  }

  const layouts = new Map<number, NodeLayout>();
  nodeIds.forEach((id, idx) => {
    const pos = gridCoords.get(id) ?? {
      row: Math.floor(idx / size),
      col: idx % size,
    };
    const layer = Math.min(
      pos.row,
      pos.col,
      size - 1 - pos.row,
      size - 1 - pos.col,
    );
    const slot = slotIndices[idx];
    const sr = Math.floor(slot / size);
    const sc = slot % size;
    const jitterX = (rand() - 0.5) * (0.34 / Math.max(size, 1));
    const jitterY = (rand() - 0.5) * (0.34 / Math.max(size, 1));
    const tangledX = Math.min(
      0.93,
      Math.max(0.07, (sc + 0.5) / size + jitterX),
    );
    const tangledY = Math.min(
      0.93,
      Math.max(0.07, (sr + 0.5) / size + jitterY),
    );
    const rPos = radialPos.get(id) ?? { x: 0.5, y: 0.5 };

    layouts.set(id, {
      id,
      row: pos.row,
      col: pos.col,
      layer,
      tangledX,
      tangledY,
      ringX: rPos.x,
      ringY: rPos.y,
    });
  });

  const phase1Steps = phase1Batches.length;
  const phase2Steps = rounds.length * 3;

  return {
    size,
    nodeIds,
    layouts,
    allEdges,
    fullAdj,
    parsedLines,
    phase1Batches,
    phase1Steps,
    rounds,
    phase2Steps,
    totalSteps: phase1Steps + phase2Steps,
    removedAtRound,
    finalKeys,
    maxLayer,
  };
}

interface SnapshotState {
  phase: "idle" | "phase1" | "phase2" | "done";
  activeNodes: Set<number>;
  degrees: Map<number, number>;
  degreeCounts: Record<number, number>;
  activeEdges: [number, number][];
  activeEdgeCount: number;
  markedToRemove: Set<number>;
  justRemoved: Set<number>;
  currentRound: PeelRound | null;
  subStep: PeelSubStep | null;
  completedRounds: number;
  lastParsedLine: ParsedLine | null;
  parsedLinesCount: number;
  recentEdgeKeys: Set<string>;
}

function computeSnapshot(sim: SimulationData, cursor: number): SnapshotState {
  if (cursor <= 0) {
    return {
      phase: "idle",
      activeNodes: new Set(),
      degrees: new Map(),
      degreeCounts: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 },
      activeEdges: [],
      activeEdgeCount: 0,
      markedToRemove: new Set(),
      justRemoved: new Set(),
      currentRound: null,
      subStep: null,
      completedRounds: 0,
      lastParsedLine: null,
      parsedLinesCount: 0,
      recentEdgeKeys: new Set(),
    };
  }

  // Phase 1: Building connections
  if (cursor <= sim.phase1Steps) {
    const batch = sim.phase1Batches[cursor - 1];
    const prevEnd = cursor > 1 ? sim.phase1Batches[cursor - 2].lineEnd : 0;
    const adj = new Map<number, Set<number>>();
    const edgeSet = new Set<string>();
    const activeEdges: [number, number][] = [];
    const recentEdgeKeys = new Set<string>();

    for (let i = 0; i < batch.lineEnd; i++) {
      const line = sim.parsedLines[i];
      if (!adj.has(line.origen)) adj.set(line.origen, new Set());
      for (const dst of line.destinos) {
        if (!adj.has(dst)) adj.set(dst, new Set());
        adj.get(line.origen)!.add(dst);
        adj.get(dst)!.add(line.origen);
        const lo = Math.min(line.origen, dst);
        const hi = Math.max(line.origen, dst);
        const key = `${lo}-${hi}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          activeEdges.push([lo, hi]);
        }
        if (i >= prevEnd) {
          recentEdgeKeys.add(key);
        }
      }
    }

    const { counts, degrees } = countDegrees(adj);
    return {
      phase: "phase1",
      activeNodes: new Set(adj.keys()),
      degrees,
      degreeCounts: counts,
      activeEdges,
      activeEdgeCount: activeEdges.length,
      markedToRemove: new Set(),
      justRemoved: new Set(),
      currentRound: null,
      subStep: null,
      completedRounds: 0,
      lastParsedLine: batch.lastLine,
      parsedLinesCount: batch.lineEnd,
      recentEdgeKeys,
    };
  }

  // Phase 2: Onion peeling
  const p2Index = cursor - sim.phase1Steps - 1;
  const roundIdx = Math.min(Math.floor(p2Index / 3), sim.rounds.length - 1);
  const subIdx = p2Index % 3;
  const subStep: PeelSubStep =
    subIdx === 0 ? "inspect" : subIdx === 1 ? "mark" : "peel";
  const round = sim.rounds[roundIdx];
  const isDone = cursor >= sim.totalSteps;

  const isAfterPeel = subStep === "peel" || isDone;
  const completedRounds = isAfterPeel ? round.round : round.round - 1;

  const degrees = isAfterPeel ? round.degreesAfter : round.degreesBefore;
  const degreeCounts = isAfterPeel
    ? round.degreeCountsAfter
    : round.degreeCountsBefore;
  const activeNodes = new Set<number>(degrees.keys());

  const activeEdges: [number, number][] = [];
  if (sim.size <= 11) {
    for (const [a, b] of sim.allEdges) {
      if (activeNodes.has(a) && activeNodes.has(b)) {
        activeEdges.push([a, b]);
      }
    }
  }

  let activeEdgeCount = 0;
  if (sim.size <= 11) {
    activeEdgeCount = activeEdges.length;
  } else if (isAfterPeel) {
    activeEdgeCount = round.activeEdgesAfter;
  } else if (roundIdx > 0) {
    activeEdgeCount = sim.rounds[roundIdx - 1].activeEdgesAfter;
  } else {
    activeEdgeCount = sim.allEdges.length;
  }

  return {
    phase: isDone ? "done" : "phase2",
    activeNodes,
    degrees,
    degreeCounts,
    activeEdges,
    activeEdgeCount,
    markedToRemove: subStep === "mark" ? round.removedSet : new Set(),
    justRemoved: subStep === "peel" ? round.removedSet : new Set(),
    currentRound: round,
    subStep: isDone ? "peel" : subStep,
    completedRounds,
    lastParsedLine: sim.parsedLines[sim.parsedLines.length - 1] ?? null,
    parsedLinesCount: sim.parsedLines.length,
    recentEdgeKeys: new Set(),
  };
}

/** Mini SVG Loupe showing connections[id] and discarded neighbors */
function NodeLoupeSvg({
  nodeId,
  sim,
  snap,
}: {
  nodeId: number;
  sim: SimulationData;
  snap: SnapshotState;
}) {
  const layout = sim.layouts.get(nodeId);
  const fullNeighbors = sim.fullAdj.get(nodeId) ?? [];
  const isActive = snap.activeNodes.has(nodeId);
  const isMarked = snap.markedToRemove.has(nodeId);
  const isJustRemoved = snap.justRemoved.has(nodeId);
  const isWinner = snap.phase === "done" && sim.finalKeys.includes(nodeId);
  const currentDeg = snap.degrees.get(nodeId) ?? 0;

  const cx = 140;
  const cy = 92;
  const arm = 62;

  const neighborEntries = fullNeighbors.map((nId, idx) => {
    const nLayout = sim.layouts.get(nId);
    let dx = 0;
    let dy = 0;
    if (layout && nLayout) {
      dx = Math.sign(nLayout.col - layout.col);
      dy = Math.sign(nLayout.row - layout.row);
    }
    if (dx === 0 && dy === 0) {
      const ang = (idx / Math.max(fullNeighbors.length, 1)) * Math.PI * 2;
      dx = Math.cos(ang);
      dy = Math.sin(ang);
    }
    const edgeKey = `${Math.min(nodeId, nId)}-${Math.max(nodeId, nId)}`;
    const edgeExistsInPhase1 =
      snap.phase === "phase1"
        ? snap.activeEdges.some(
            ([a, b]) =>
              (a === nodeId && b === nId) || (a === nId && b === nodeId),
          )
        : true;
    const neighborActive = snap.activeNodes.has(nId);
    const connected =
      isActive &&
      neighborActive &&
      (snap.phase !== "phase1" || edgeExistsInPhase1);
    const justCut =
      snap.subStep === "peel" &&
      ((isActive && snap.justRemoved.has(nId)) ||
        (isJustRemoved && (neighborActive || snap.justRemoved.has(nId))));

    return {
      nId,
      x: cx + dx * arm,
      y: cy + dy * arm,
      connected,
      justCut,
      neighborActive,
      neighborMarked: snap.markedToRemove.has(nId),
      isRecent: snap.recentEdgeKeys.has(edgeKey),
    };
  });

  const centerFill = isWinner
    ? "#facc15"
    : isMarked
      ? "#f43f5e"
      : isJustRemoved
        ? "#475569"
        : isActive
          ? (DEGREE_META[currentDeg]?.fill ?? "#38bdf8")
          : "#1e293b";

  return (
    <svg
      viewBox="0 0 280 184"
      className="h-44 w-full"
      role="img"
      aria-label={`Conexiones de la luz ${nodeId}`}
    >
      <defs>
        <pattern
          id="day06-loupe-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 20 0 L 0 0 0 20"
            fill="none"
            stroke="rgba(148,163,184,0.08)"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <rect width="280" height="184" fill="url(#day06-loupe-grid)" rx="8" />

      {/* Wires */}
      {neighborEntries.map((nb) => (
        <g key={nb.nId}>
          <line
            x1={cx}
            y1={cy}
            x2={nb.x}
            y2={nb.y}
            stroke={
              nb.isRecent
                ? "#34d399"
                : nb.justCut
                  ? "#fb7185"
                  : nb.connected
                    ? "#38bdf8"
                    : "rgba(148,163,184,0.22)"
            }
            strokeWidth={nb.connected || nb.isRecent || nb.justCut ? 2.5 : 1.5}
            strokeDasharray={nb.connected ? undefined : "4 4"}
          />
          {nb.justCut ? (
            <text
              x={(cx + nb.x) / 2}
              y={(cy + nb.y) / 2 - 4}
              textAnchor="middle"
              className="fill-rose-400 font-mono text-[9px] font-bold"
            >
              discard
            </text>
          ) : null}
        </g>
      ))}

      {/* Neighbor nodes */}
      {neighborEntries.map((nb) => (
        <g key={`node-${nb.nId}`}>
          <circle
            cx={nb.x}
            cy={nb.y}
            r={16}
            fill={
              nb.neighborMarked
                ? "rgba(244,63,94,0.2)"
                : nb.connected
                  ? "rgba(14,165,233,0.18)"
                  : "rgba(15,23,42,0.85)"
            }
            stroke={
              nb.neighborMarked
                ? "#fb7185"
                : nb.justCut
                  ? "#f43f5e"
                  : nb.connected
                    ? "#38bdf8"
                    : "rgba(148,163,184,0.3)"
            }
            strokeWidth={1.6}
          />
          <text
            x={nb.x}
            y={nb.y + 4}
            textAnchor="middle"
            className={`font-mono text-[10px] font-semibold ${
              nb.connected
                ? "fill-slate-100"
                : nb.justCut
                  ? "fill-rose-300"
                  : "fill-slate-500"
            }`}
          >
            {nb.nId}
          </text>
        </g>
      ))}

      {/* Center inspected node */}
      <circle
        cx={cx}
        cy={cy}
        r={22}
        fill={centerFill}
        fillOpacity={isActive || isWinner ? 0.24 : 0.45}
        stroke={centerFill}
        strokeWidth={2.4}
      />
      <text
        x={cx}
        y={cy + 4}
        textAnchor="middle"
        className={`font-mono text-xs font-bold ${
          isWinner
            ? "fill-star"
            : isActive
              ? "fill-white"
              : "fill-slate-400"
        }`}
      >
        {nodeId}
      </text>
    </svg>
  );
}

export function Day06Viz({ datasets }: Day06VizProps) {
  const baseId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const realInputRaw = useMemo(() => {
    const fromInput = datasets.input?.trim();
    if (fromInput) return fromInput;
    const fromExample = datasets.example?.trim();
    if (fromExample) return fromExample;
    return null;
  }, [datasets.example, datasets.input]);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("statement");
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [smallView, setSmallView] = useState<SmallViewMode>("tangled");
  const [largeView, setLargeView] = useState<LargeViewMode>("grid");
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);

  const activeRaw = useMemo(() => {
    switch (datasetKey) {
      case "statement":
        return STATEMENT_EXAMPLE_RAW;
      case "mini5":
        return MINI5_RAW;
      case "mini7":
        return MINI7_RAW;
      case "input":
        return realInputRaw;
    }
  }, [datasetKey, realInputRaw]);

  const sim = useMemo(() => buildSimulation(activeRaw), [activeRaw]);
  const realDims = useMemo(() => {
    if (!realInputRaw) return { size: 0, nodes: 0 };
    const tokens = realInputRaw.split(/\s+/).filter(Boolean);
    const set = new Set<number>();
    for (const t of tokens) {
      const idx = t.indexOf("-");
      if (idx === -1) continue;
      set.add(Number.parseInt(t.slice(0, idx), 10));
      for (const n of t.slice(idx + 1).split(",")) {
        const parsed = Number.parseInt(n, 10);
        if (!Number.isNaN(parsed)) set.add(parsed);
      }
    }
    return { size: Math.round(Math.sqrt(set.size)), nodes: set.size };
  }, [realInputRaw]);

  const totalSteps = sim?.totalSteps ?? 0;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;
  const isSmallGraph = (sim?.size ?? 0) <= 11;

  // Timer playback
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
    () => (sim ? computeSnapshot(sim, cursor) : null),
    [sim, cursor],
  );

  // Pick a sensible default inspected node if user hasn't clicked one
  const inspectedNodeId = useMemo(() => {
    if (!sim || !snap) return null;
    if (selectedNodeId !== null && sim.layouts.has(selectedNodeId)) {
      return selectedNodeId;
    }
    if (snap.phase === "phase1" && snap.lastParsedLine) {
      return snap.lastParsedLine.origen;
    }
    if (snap.phase === "phase2" && snap.currentRound) {
      if (snap.subStep === "mark" || snap.subStep === "peel") {
        return snap.currentRound.toRemove[0] ?? sim.finalKeys[0] ?? sim.nodeIds[0];
      }
    }
    return sim.finalKeys[0] ?? sim.nodeIds[0] ?? null;
  }, [sim, snap, selectedNodeId]);

  // Draw HiDPI Canvas for large inputs (41×41)
  useEffect(() => {
    if (!sim || !snap || isSmallGraph) return;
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

    // Background
    ctx.fillStyle = "#0c120e";
    ctx.fillRect(0, 0, displaySize, displaySize);

    const pad = 20;
    const usable = displaySize - pad * 2;
    const cell = usable / sim.size;

    // Subtle concentric guide rings in radial mode
    if (largeView === "rings") {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = 1;
      for (let l = 0; l <= sim.maxLayer; l += 4) {
        const ringFraction =
          sim.maxLayer > 0 ? (sim.maxLayer - l) / sim.maxLayer : 0;
        const rPx = (0.055 + ringFraction * 0.425) * usable;
        ctx.beginPath();
        ctx.arc(displaySize / 2, displaySize / 2, rPx, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const dotRadius =
      largeView === "grid"
        ? Math.max(2.6, cell * 0.36)
        : Math.max(2.1, cell * 0.27);

    // Draw nodes
    for (const id of sim.nodeIds) {
      const layout = sim.layouts.get(id);
      if (!layout) continue;

      const x =
        largeView === "grid"
          ? pad + (layout.col + 0.5) * cell
          : pad + layout.ringX * usable;
      const y =
        largeView === "grid"
          ? pad + (layout.row + 0.5) * cell
          : pad + layout.ringY * usable;

      const isActive = snap.activeNodes.has(id);
      const isMarked = snap.markedToRemove.has(id);
      const isJustRemoved = snap.justRemoved.has(id);
      const isWinner = snap.phase === "done" && sim.finalKeys.includes(id);

      let fill = "rgba(30, 41, 59, 0.45)";
      let radius = dotRadius;

      if (isWinner) {
        fill = "#facc15";
        radius = dotRadius * 1.9;
      } else if (isMarked) {
        fill = "#fb7185";
        radius = dotRadius * 1.15;
      } else if (isJustRemoved) {
        fill = "rgba(244, 63, 94, 0.25)";
        radius = dotRadius * 0.85;
      } else if (isActive) {
        const deg = snap.degrees.get(id) ?? 0;
        fill = DEGREE_META[deg]?.fill ?? "#38bdf8";
      } else if (snap.phase !== "idle" && snap.phase !== "phase1") {
        // Already peeled layer ghost
        const removedRound = sim.removedAtRound.get(id) ?? 1;
        const alpha = 0.08 + (removedRound / Math.max(sim.rounds.length, 1)) * 0.1;
        fill = `rgba(100, 116, 139, ${alpha.toFixed(2)})`;
        radius = dotRadius * 0.72;
      }

      if (isWinner) {
        ctx.save();
        ctx.shadowColor = "rgba(250, 204, 21, 0.85)";
        ctx.shadowBlur = 16;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (inspectedNodeId === id) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [sim, snap, isSmallGraph, largeView, inspectedNodeId]);

  function handleSelectDataset(next: DatasetKey) {
    setIsPlaying(false);
    setDatasetKey(next);
    setCursor(0);
    setSelectedNodeId(null);
  }

  function handlePlayPause() {
    if (!sim) return;
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(prev + 1, totalSteps));
  }

  function handleNextRound() {
    if (!sim) return;
    setIsPlaying(false);
    if (cursor < sim.phase1Steps) {
      setCursor(sim.phase1Steps);
      return;
    }
    const p2Offset = cursor - sim.phase1Steps;
    const nextRoundEnd =
      sim.phase1Steps + (Math.floor(p2Offset / 3) + 1) * 3;
    setCursor(Math.min(nextRoundEnd, totalSteps));
  }

  function handleJumpPhase2() {
    if (!sim) return;
    setIsPlaying(false);
    setCursor(sim.phase1Steps);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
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
    const pad = 20;
    const usable = displaySize - pad * 2;
    const cell = usable / sim.size;

    let bestId: number | null = null;
    let bestDist = Infinity;

    for (const id of sim.nodeIds) {
      const layout = sim.layouts.get(id);
      if (!layout) continue;
      const x =
        largeView === "grid"
          ? pad + (layout.col + 0.5) * cell
          : pad + layout.ringX * usable;
      const y =
        largeView === "grid"
          ? pad + (layout.row + 0.5) * cell
          : pad + layout.ringY * usable;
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
        No se encontraron datos de entrada para el Día 06.
      </div>
    );
  }

  const isPhase1 = cursor <= sim.phase1Steps;
  const activeSideEstimate = Math.round(Math.sqrt(snap.activeNodes.size));
  const currentUmbral = snap.currentRound?.umbral ?? null;
  const maxDegreeBarCount = Math.max(
    1,
    snap.degreeCounts[4] ?? 0,
    snap.degreeCounts[3] ?? 0,
    snap.degreeCounts[2] ?? 0,
    snap.degreeCounts[1] ?? 0,
    snap.degreeCounts[0] ?? 0,
  );

  const inspectedNeighbors =
    inspectedNodeId !== null ? (sim.fullAdj.get(inspectedNodeId) ?? []) : [];
  const inspectedActiveNeighbors = inspectedNeighbors.filter(
    (n) =>
      snap.activeNodes.has(n) &&
      inspectedNodeId !== null &&
      snap.activeNodes.has(inspectedNodeId) &&
      (snap.phase !== "phase1" ||
        snap.activeEdges.some(
          ([a, b]) =>
            (a === inspectedNodeId && b === n) ||
            (a === n && b === inspectedNodeId),
        )),
  );
  const inspectedRemovedRound =
    inspectedNodeId !== null
      ? (sim.removedAtRound.get(inspectedNodeId) ?? null)
      : null;

  // Dynamic step label
  const stepLabel =
    cursor === 0
      ? "Paso: construir"
      : cursor < sim.phase1Steps
        ? "Sig. conexiones"
        : cursor === sim.phase1Steps
          ? "Iniciar while"
          : snap.subStep === "inspect"
            ? "Marcar to_remove"
            : snap.subStep === "mark"
              ? "Pelar capa (pop)"
              : "Sig. iteración";

  // SVG dimensions for small graphs
  const svgSize = 460;
  const svgPad = 46;
  const svgUsable = svgSize - svgPad * 2;
  const smallNodeRadius = sim.size <= 3 ? 22 : sim.size <= 5 ? 16 : 12;

  return (
    <div className="flex flex-col gap-5">
      {/* Barra de controles */}
      <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        {/* Fila 1: Presets + Velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar red de luces"
            className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
          >
            {(
              [
                { key: "statement", label: "Enunciado 3×3 (6)" },
                { key: "mini5", label: "5×5 (25)" },
                { key: "mini7", label: "7×7 (49)" },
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
              disabled={!realInputRaw}
              className={`min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40 ${
                datasetKey === "input"
                  ? "bg-surface-elevated font-semibold text-foreground shadow-sm ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              Sintético ({realDims.size}×{realDims.size})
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

        {/* Fila 2: Reproducción + Stepper de fases */}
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
                className="inline-flex min-h-8 min-w-32 items-center justify-center rounded-lg px-3 py-1 font-mono text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                {stepLabel}
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleNextRound}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-star focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. ronda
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

          {/* Stepper de fases del código real */}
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
              <span>connections</span>
              <span className="text-[11px] text-slate-400">
                {NUMBER_FORMATTER.format(snap.parsedLinesCount)}/
                {NUMBER_FORMATTER.format(sim.parsedLines.length)}
              </span>
            </button>

            <span aria-hidden="true" className="px-0.5 text-slate-600">
              →
            </span>

            <button
              type="button"
              onClick={handleJumpPhase2}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                !isPhase1
                  ? "bg-sky-400/15 text-foreground ring-1 ring-sky-400/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                  isFinished
                    ? "bg-star/20 text-star"
                    : !isPhase1
                      ? "bg-sky-400 text-slate-950"
                      : "bg-surface-elevated text-slate-400"
                }`}
              >
                {isFinished ? "★" : "2"}
              </span>
              <span>while pelado</span>
              <span className="text-[11px] text-slate-400">
                {snap.completedRounds}/{sim.rounds.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="font-mono text-[11px] text-slate-400">
            len(connections)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-foreground">
            {NUMBER_FORMATTER.format(snap.activeNodes.size)}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {NUMBER_FORMATTER.format(sim.nodeIds.length)}
            </span>
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {snap.activeNodes.size > 0
              ? `≈ ${activeSideEstimate}×${activeSideEstimate} luces`
              : "Sin cargar"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="font-mono text-[11px] text-slate-400">
            Capa / Ronda
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-sky-300">
            {snap.currentRound
              ? `${snap.currentRound.round} / ${sim.rounds.length}`
              : `0 / ${sim.rounds.length}`}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {snap.phase === "idle"
              ? "Pulsa Iniciar"
              : snap.phase === "phase1"
                ? "Construyendo grafo"
                : snap.phase === "done"
                  ? "Bucle terminado"
                  : snap.subStep === "inspect"
                    ? "1/3 · Evaluando grados"
                    : snap.subStep === "mark"
                      ? "2/3 · Marcando to_remove"
                      : "3/3 · pop() + discard()"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="font-mono text-[11px] text-slate-400">
            umbral / to_remove
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-amber-300">
            {currentUmbral !== null ? `≤ ${currentUmbral}` : "—"}
            {snap.currentRound ? (
              <span className="ml-1.5 text-xs font-normal text-rose-300">
                ({NUMBER_FORMATTER.format(snap.currentRound.toRemove.length)} nodos)
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {snap.currentRound
              ? `min=${snap.currentRound.minVecinos} · max=${snap.currentRound.maxVecinos}`
              : "3 si max==4, si no 1"}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 transition-colors ${
            isFinished
              ? "border-star/50 bg-star/10"
              : "border-border bg-surface"
          }`}
        >
          <p className="font-mono text-[11px] text-slate-400">
            Luz central (resultado)
          </p>
          <p
            className={`mt-1 font-mono text-xl font-bold ${
              isFinished ? "text-star" : "text-slate-500"
            }`}
          >
            {isFinished ? sim.finalKeys.join(", ") : "…"}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {isFinished
              ? "list(connections.keys())"
              : `${NUMBER_FORMATTER.format(snap.activeEdgeCount)} cables activos`}
          </p>
        </div>
      </div>

      {/* Cuerpo principal: Visor (izq.) + Inspector de grados y Lupa (der.) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Columna izquierda: Grafo / Cuadrícula */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {isSmallGraph
                  ? smallView === "tangled"
                    ? "Grafo enredado (como lo ve part1)"
                    : `Cuadrícula desenredada (${sim.size}×${sim.size})`
                  : largeView === "grid"
                    ? `Pista de luces (${sim.size}×${sim.size})`
                    : `Capas concéntricas (${sim.rounds.length} anillos)`}
              </h3>
              <p className="text-xs text-slate-400">
                Haz clic en cualquier luz para inspeccionar su{" "}
                <code className="font-mono text-slate-300">connections[id]</code>
              </p>
            </div>

            {/* Toggle de vista (Opción 1 ↔ Opción 2) */}
            {isSmallGraph ? (
              <div
                role="group"
                aria-label="Modo de vista del grafo"
                className="inline-flex items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
              >
                <button
                  type="button"
                  aria-pressed={smallView === "tangled"}
                  onClick={() => setSmallView("tangled")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    smallView === "tangled"
                      ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Enredado
                </button>
                <button
                  type="button"
                  aria-pressed={smallView === "grid"}
                  onClick={() => setSmallView("grid")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    smallView === "grid"
                      ? "bg-sky-400/15 font-semibold text-sky-300 ring-1 ring-sky-400/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Desenredado
                </button>
              </div>
            ) : (
              <div
                role="group"
                aria-label="Modo de vista del aeródromo"
                className="inline-flex items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
              >
                <button
                  type="button"
                  aria-pressed={largeView === "grid"}
                  onClick={() => setLargeView("grid")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    largeView === "grid"
                      ? "bg-sky-400/15 font-semibold text-sky-300 ring-1 ring-sky-400/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Cuadrícula
                </button>
                <button
                  type="button"
                  aria-pressed={largeView === "rings"}
                  onClick={() => setLargeView("rings")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    largeView === "rings"
                      ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Anillos radiales
                </button>
              </div>
            )}
          </div>

          {/* Lienzo SVG (pequeños) o Canvas (41×41) */}
          <div className="relative overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
            {isSmallGraph ? (
              <svg
                viewBox={`0 0 ${svgSize} ${svgSize}`}
                className="mx-auto block aspect-square w-full max-w-[520px]"
                role="img"
                aria-label={`Red de ${sim.nodeIds.length} luces`}
              >
                {/* Edges */}
                {sim.allEdges.map(([a, b]) => {
                  const la = sim.layouts.get(a);
                  const lb = sim.layouts.get(b);
                  if (!la || !lb) return null;

                  const ax =
                    smallView === "tangled"
                      ? svgPad + la.tangledX * svgUsable
                      : svgPad + ((la.col + 0.5) / sim.size) * svgUsable;
                  const ay =
                    smallView === "tangled"
                      ? svgPad + la.tangledY * svgUsable
                      : svgPad + ((la.row + 0.5) / sim.size) * svgUsable;
                  const bx =
                    smallView === "tangled"
                      ? svgPad + lb.tangledX * svgUsable
                      : svgPad + ((lb.col + 0.5) / sim.size) * svgUsable;
                  const by =
                    smallView === "tangled"
                      ? svgPad + lb.tangledY * svgUsable
                      : svgPad + ((lb.row + 0.5) / sim.size) * svgUsable;

                  const edgeKey = `${a}-${b}`;
                  const isActiveEdge =
                    snap.phase === "phase1"
                      ? snap.activeEdges.some(
                          ([ea, eb]) => ea === a && eb === b,
                        )
                      : snap.activeNodes.has(a) && snap.activeNodes.has(b);
                  const isRecent = snap.recentEdgeKeys.has(edgeKey);
                  const isCutNow =
                    snap.subStep === "peel" &&
                    ((snap.justRemoved.has(a) &&
                      (snap.activeNodes.has(b) || snap.justRemoved.has(b))) ||
                      (snap.justRemoved.has(b) && snap.activeNodes.has(a)));
                  const isMarkedEdge =
                    isActiveEdge &&
                    (snap.markedToRemove.has(a) || snap.markedToRemove.has(b));

                  if (
                    snap.phase === "idle" ||
                    (snap.phase === "phase1" && !isActiveEdge)
                  ) {
                    return (
                      <line
                        key={edgeKey}
                        x1={ax}
                        y1={ay}
                        x2={bx}
                        y2={by}
                        stroke="rgba(148,163,184,0.1)"
                        strokeWidth={1}
                        strokeDasharray="3 4"
                        className="transition-all duration-500"
                      />
                    );
                  }

                  return (
                    <line
                      key={edgeKey}
                      x1={ax}
                      y1={ay}
                      x2={bx}
                      y2={by}
                      stroke={
                        isRecent
                          ? "#34d399"
                          : isMarkedEdge
                            ? "rgba(251,113,133,0.75)"
                            : isCutNow
                              ? "rgba(244,63,94,0.35)"
                              : isActiveEdge
                                ? "rgba(56,189,248,0.55)"
                                : "rgba(100,116,139,0.12)"
                      }
                      strokeWidth={
                        isRecent
                          ? 3
                          : isMarkedEdge
                            ? 2.2
                            : isActiveEdge
                              ? 2
                              : 1
                      }
                      strokeDasharray={
                        isActiveEdge ? undefined : isCutNow ? "4 4" : "2 5"
                      }
                      className="transition-all duration-500"
                    />
                  );
                })}

                {/* Nodes */}
                {sim.nodeIds.map((id) => {
                  const l = sim.layouts.get(id);
                  if (!l) return null;

                  const cx =
                    smallView === "tangled"
                      ? svgPad + l.tangledX * svgUsable
                      : svgPad + ((l.col + 0.5) / sim.size) * svgUsable;
                  const cy =
                    smallView === "tangled"
                      ? svgPad + l.tangledY * svgUsable
                      : svgPad + ((l.row + 0.5) / sim.size) * svgUsable;

                  const isActive = snap.activeNodes.has(id);
                  const isMarked = snap.markedToRemove.has(id);
                  const isJustRemoved = snap.justRemoved.has(id);
                  const isWinner =
                    snap.phase === "done" && sim.finalKeys.includes(id);
                  const isSelected = inspectedNodeId === id;
                  const deg = snap.degrees.get(id) ?? 0;

                  const baseColor = isWinner
                    ? "#facc15"
                    : isMarked
                      ? "#fb7185"
                      : isActive
                        ? (DEGREE_META[deg]?.fill ?? "#38bdf8")
                        : "#334155";

                  return (
                    <g
                      key={id}
                      style={{
                        transform: `translate(${cx}px, ${cy}px)`,
                        transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
                      }}
                      className="cursor-pointer"
                      onClick={() => setSelectedNodeId(id)}
                    >
                      {isWinner ? (
                        <circle
                          r={smallNodeRadius + 8}
                          fill="rgba(250,204,21,0.16)"
                          stroke="rgba(250,204,21,0.65)"
                          strokeWidth={1.5}
                        />
                      ) : null}
                      {isMarked ? (
                        <circle
                          r={smallNodeRadius + 5}
                          fill="none"
                          stroke="#fb7185"
                          strokeWidth={1.6}
                          strokeDasharray="3 3"
                        />
                      ) : null}
                      {isSelected ? (
                        <circle
                          r={smallNodeRadius + 4}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={1.8}
                        />
                      ) : null}
                      <circle
                        r={smallNodeRadius}
                        fill={
                          isActive || isWinner
                            ? "#0b1324"
                            : isJustRemoved
                              ? "rgba(244,63,94,0.12)"
                              : "rgba(15,23,42,0.55)"
                        }
                        stroke={baseColor}
                        strokeWidth={isWinner ? 2.8 : isActive ? 2.2 : 1.2}
                        opacity={isActive || isWinner ? 1 : isJustRemoved ? 0.65 : 0.32}
                      />
                      {/* Degree micro-badge on active nodes */}
                      {isActive && !isWinner && sim.size <= 5 ? (
                        <g
                          transform={`translate(${smallNodeRadius * 0.72}, ${-smallNodeRadius * 0.72})`}
                        >
                          <circle r={7} fill={baseColor} />
                          <text
                            y={3}
                            textAnchor="middle"
                            className="fill-slate-950 font-mono text-[9px] font-bold"
                          >
                            {deg}
                          </text>
                        </g>
                      ) : null}
                      <text
                        y={4}
                        textAnchor="middle"
                        className={`select-none font-mono font-bold ${
                          sim.size <= 3
                            ? "text-xs"
                            : sim.size <= 5
                              ? "text-[11px]"
                              : "text-[9px]"
                        } ${
                          isWinner
                            ? "fill-star"
                            : isActive
                              ? "fill-slate-100"
                              : "fill-slate-500"
                        }`}
                      >
                        {id}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                className="mx-auto block aspect-square w-full max-w-[520px] cursor-crosshair"
                aria-label={`Mapa de ${sim.size} por ${sim.size} luces del aeródromo`}
              />
            )}
          </div>

          {/* Leyenda de grados */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[11px] text-slate-400">
            {[4, 3, 2, 0].map((deg) => (
              <span key={deg} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: DEGREE_META[deg].fill }}
                />
                <span className="font-mono text-slate-300">
                  {DEGREE_META[deg].label}
                </span>
                <span className="text-slate-500">· {DEGREE_META[deg].role}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full border border-dashed border-rose-400 bg-rose-500/30"
              />
              <span className="font-mono text-rose-300">to_remove</span>
            </span>
          </div>
        </div>

        {/* Columna derecha: Distribución de grados + Lupa + Historial */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Bloque 1: Distribución de grados (Opción 2) + paso de código real */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Distribución de grados{" "}
                <code className="font-mono text-xs text-slate-400">
                  len(vecinos)
                </code>
              </h3>
              {currentUmbral !== null ? (
                <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                  corte ≤ {currentUmbral}
                </span>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              {[4, 3, 2, 1, 0].map((deg) => {
                const count = snap.degreeCounts[deg] ?? 0;
                const pct = Math.round((count / maxDegreeBarCount) * 100);
                const isCut =
                  currentUmbral !== null && deg <= currentUmbral && count > 0;
                const meta = DEGREE_META[deg];
                return (
                  <div
                    key={deg}
                    className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                      isCut && snap.subStep === "mark"
                        ? "border-rose-400/50 bg-rose-500/10"
                        : "border-border/60 bg-background/50"
                    }`}
                  >
                    <span
                      className={`w-16 shrink-0 font-mono text-[11px] font-semibold ${meta.text}`}
                    >
                      deg = {deg}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800/90">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${meta.barBg}`}
                        style={{ width: `${count > 0 ? Math.max(pct, 3) : 0}%` }}
                      />
                    </div>
                    <span className="w-12 shrink-0 text-right font-mono text-[11px] text-slate-200">
                      {NUMBER_FORMATTER.format(count)}
                    </span>
                    <span className="w-14 shrink-0 text-right font-mono text-[10px] text-slate-500">
                      {isCut ? "← pop" : meta.role}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Estado literal del código Python */}
            <div className="flex min-h-[104px] flex-col justify-center rounded-xl border border-border/70 bg-[#0c120e] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
              {snap.phase === "idle" ? (
                <p className="text-slate-500">
                  # Listo para leer las conexiones del manual
                </p>
              ) : snap.phase === "phase1" && snap.lastParsedLine ? (
                <>
                  <p className="text-code">
                    # Fase 1 · Línea {snap.parsedLinesCount}/
                    {sim.parsedLines.length}
                  </p>
                  <p className="truncate text-slate-200">
                    {snap.lastParsedLine.origen} ↔ [
                    {snap.lastParsedLine.destinos.join(", ")}]
                  </p>
                  <p className="text-slate-500">
                    connections[{snap.lastParsedLine.origen}].add(num) &amp;
                    viceversa
                  </p>
                </>
              ) : snap.phase === "done" ? (
                <>
                  <p className="text-star">
                    # while len(connections) &gt; 2 → False
                  </p>
                  <p className="text-foreground">
                    return list(connections.keys()) →{" "}
                    <span className="font-bold text-star">
                      [{sim.finalKeys.join(", ")}]
                    </span>
                  </p>
                </>
              ) : snap.currentRound ? (
                <>
                  <p className="text-sky-300">
                    # Ronda {snap.currentRound.round} · max_vecinos=
                    {snap.currentRound.maxVecinos}, min_vecinos=
                    {snap.currentRound.minVecinos}
                  </p>
                  <p
                    className={
                      snap.subStep === "inspect"
                        ? "font-semibold text-amber-300"
                        : "text-slate-400"
                    }
                  >
                    umbral = {snap.currentRound.umbral}{" "}
                    <span className="text-slate-500">
                      ({snap.currentRound.maxVecinos === 4 ? "max == 4" : "max < 4"})
                    </span>
                  </p>
                  <p
                    className={`truncate ${
                      snap.subStep === "mark"
                        ? "font-semibold text-rose-300"
                        : "text-slate-400"
                    }`}
                  >
                    to_remove = [{snap.currentRound.toRemove.slice(0, 5).join(", ")}
                    {snap.currentRound.toRemove.length > 5
                      ? `, … (+${snap.currentRound.toRemove.length - 5})`
                      : ""}
                    ]
                  </p>
                  <p
                    className={`truncate ${
                      snap.subStep === "peel"
                        ? "font-semibold text-code"
                        : "text-slate-500"
                    }`}
                  >
                    pop(nodo) + connections[vecino].discard(nodo) → quedan{" "}
                    {NUMBER_FORMATTER.format(snap.currentRound.remainingAfter)}
                  </p>
                </>
              ) : null}
            </div>
          </div>

          {/* Bloque 2: Lupa SVG de adyacencia (Opción 1) */}
          {inspectedNodeId !== null ? (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
              <div className="flex min-h-6 items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Lupa · Luz{" "}
                    <span className="font-mono text-code">
                      #{inspectedNodeId}
                    </span>
                  </h3>
                  <p className="font-mono text-[11px] text-slate-400">
                    {inspectedRemovedRound !== null
                      ? `Capa ${inspectedRemovedRound} (eliminada en ronda ${inspectedRemovedRound})`
                      : "Centro exacto de la cuadrícula"}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    snap.phase === "done" &&
                    sim.finalKeys.includes(inspectedNodeId)
                      ? "border-star/45 bg-star/15 text-star"
                      : snap.markedToRemove.has(inspectedNodeId)
                        ? "border-rose-400/45 bg-rose-500/15 text-rose-300"
                        : snap.activeNodes.has(inspectedNodeId)
                          ? "border-sky-400/40 bg-sky-500/10 text-sky-300"
                          : "border-border bg-background/60 text-slate-400"
                  }`}
                >
                  {snap.phase === "done" &&
                  sim.finalKeys.includes(inspectedNodeId)
                    ? "★ Centro"
                    : snap.markedToRemove.has(inspectedNodeId)
                      ? "En to_remove"
                      : snap.activeNodes.has(inspectedNodeId)
                        ? `grado ${snap.degrees.get(inspectedNodeId) ?? 0}`
                        : "Eliminada"}
                </span>
              </div>

              <div className="overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
                <NodeLoupeSvg nodeId={inspectedNodeId} sim={sim} snap={snap} />
              </div>

              <div className="rounded-lg border border-border/70 bg-background/60 px-3 py-2 font-mono text-[11px] text-slate-300">
                <span className="text-slate-500">
                  connections[{inspectedNodeId}] ={" "}
                </span>
                {snap.activeNodes.has(inspectedNodeId) ? (
                  <span className="text-sky-300">
                    {"{"}
                    {inspectedActiveNeighbors.join(", ")}
                    {"}"}
                  </span>
                ) : (
                  <span className="text-rose-300">
                    pop() — eliminada del diccionario
                  </span>
                )}
              </div>
            </div>
          ) : null}

          {/* Bloque 3: Historial de capas peladas */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <h3
                id={`${baseId}-rounds-heading`}
                className="text-sm font-semibold text-foreground"
              >
                Capas peladas ({snap.completedRounds}/{sim.rounds.length})
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                clic para saltar
              </span>
            </div>
            <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">
              {sim.rounds.map((r) => {
                const targetCursor = sim.phase1Steps + r.round * 3;
                const isCurrent = snap.currentRound?.round === r.round;
                const isPast = snap.completedRounds >= r.round;
                return (
                  <button
                    key={r.round}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setCursor(targetCursor);
                    }}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors ${
                      isCurrent
                        ? "border-code/50 bg-code/10 text-foreground"
                        : isPast
                          ? "border-border/60 bg-background/60 text-slate-300 hover:border-border"
                          : "border-border/40 bg-background/30 text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <span>
                      Ronda {String(r.round).padStart(2, "0")} · umbral ≤{" "}
                      {r.umbral}
                    </span>
                    <span className="text-rose-300">
                      -{NUMBER_FORMATTER.format(r.toRemove.length)}
                    </span>
                    <span className="text-slate-400">
                      → {NUMBER_FORMATTER.format(r.remainingAfter)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
