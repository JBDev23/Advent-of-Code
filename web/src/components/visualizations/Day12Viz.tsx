"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day12VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type Dir = "N" | "S" | "W" | "E";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 380, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 110, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 28, batchSize: 6 },
  turbo: { label: "Turbo", intervalMs: 12, batchSize: 32 },
};

const DIRS: readonly Dir[] = ["N", "S", "W", "E"];
const DIR_INDEX: Record<Dir, number> = { N: 0, S: 1, W: 2, E: 3 };
const CARDINAL_DELTA: Record<Dir, [number, number]> = {
  N: [-1, 0],
  S: [1, 0],
  W: [0, -1],
  E: [0, 1],
};
const CARDINAL_OPPOSITE: Record<Dir, Dir> = {
  N: "S",
  S: "N",
  W: "E",
  E: "W",
};

interface RoomDef {
  name: string;
  recursiveGrid: string[][]; // maps[0]
  mundaneGrid: string[][]; // maps[1]
  size: number;
}

type GateKey = string; // `${dir}:${index}`
function makeGateKey(dir: Dir, idx: number): GateKey {
  return `${dir}:${idx}`;
}
function parseGateKey(key: GateKey): { dir: Dir; idx: number } {
  const [dir, idxStr] = key.split(":");
  return { dir: dir as Dir, idx: Number(idxStr) };
}

type DistanceTable = Record<string, Record<GateKey, Record<GateKey, number>>>;

interface HeapItem {
  cost: number;
  stateKey: number;
}

class MinHeap {
  private data: HeapItem[] = [];

  get size(): number {
    return this.data.length;
  }

  push(item: HeapItem): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.data[parent].cost <= this.data[i].cost) break;
      const tmp = this.data[parent];
      this.data[parent] = this.data[i];
      this.data[i] = tmp;
      i = parent;
    }
  }

  pop(): HeapItem | undefined {
    const n = this.data.length;
    if (n === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (n > 1) {
      this.data[0] = last;
      let i = 0;
      while (true) {
        const left = i * 2 + 1;
        const right = i * 2 + 2;
        let smallest = i;
        if (left < this.data.length && this.data[left].cost < this.data[smallest].cost) {
          smallest = left;
        }
        if (right < this.data.length && this.data[right].cost < this.data[smallest].cost) {
          smallest = right;
        }
        if (smallest === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[smallest];
        this.data[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }

  peekTop(limit = 6): HeapItem[] {
    return [...this.data].sort((a, b) => a.cost - b.cost).slice(0, limit);
  }
}

interface DistanceEntry {
  from: GateKey;
  to: GateKey;
  cost: number;
}

export interface DijkstraNodeInfo {
  r: number;
  c: number;
  dir: Dir;
  idx: number;
  cost: number;
}

export interface ReconstructedSegment {
  stepOrder: number;
  r: number;
  c: number;
  roomName: string;
  entryDir: Dir;
  entryIdx: number;
  exitDir: Dir;
  exitIdx: number;
  intraCost: number;
  stepOutCost: number; // 1 if stepping to neighbor, 0 if final exit
  cumulativeCost: number;
}

export interface ReconstructionTreeLevel {
  level: number; // 0 = mundane, 1..9 = recursive
  roomName: string;
  width: number;
  originGate: GateKey;
  destGate: GateKey;
  totalCost: number;
  // For level > 0:
  segments: ReconstructedSegment[];
  // For level === 0:
  mundanePath: [number, number][];
}

export type VizStep =
  | {
      phase: "bfs";
      level: 0;
      roomName: string;
      startGate: Dir;
      current: [number, number];
      dist: number;
      visitedCells: Map<number, number>; // r * size + c -> dist
      frontierCells: number[];
      foundGate: Dir | null;
      discoveredDistances: DistanceEntry[];
      codeLineHint: string;
      narration: string;
    }
  | {
      phase: "dijkstra";
      level: number; // 1..9
      width: number;
      roomName: string;
      startLabel: GateKey;
      current: DijkstraNodeInfo;
      visitedCells: Set<number>; // r * size + c
      activeEdge: {
        kind: "intra" | "inter";
        fromR: number;
        fromC: number;
        toR: number;
        toC: number;
        weight: number;
      } | null;
      heapPreview: DijkstraNodeInfo[];
      foundDest: { label: GateKey; cost: number } | null;
      discoveredDistances: DistanceEntry[];
      codeLineHint: string;
      narration: string;
    }
  | {
      phase: "level_summary";
      level: number; // 1..9
      width: number;
      roomName: string;
      routesCount: number;
      sampleDistances: DistanceEntry[];
      codeLineHint: string;
      narration: string;
    }
  | {
      phase: "final";
      level: 9;
      width: number;
      roomName: "T";
      bestOrigin: GateKey;
      bestDest: GateKey;
      bestCost: number;
      allWtoE: DistanceEntry[];
      codeLineHint: string;
      narration: string;
    }
  | {
      phase: "path_walk";
      level: 9;
      width: number;
      roomName: "T";
      bestOrigin: GateKey;
      bestDest: GateKey;
      bestCost: number;
      segments: ReconstructedSegment[];
      currentSegmentIndex: number;
      codeLineHint: string;
      narration: string;
    };

interface SimulationResult {
  rooms: Record<string, RoomDef>;
  roomOrder: string[];
  size: number;
  steps: VizStep[];
  pathWalkStartIndex: number;
  finalAnswer: number;
  bestOrigin: GateKey;
  bestDest: GateKey;
  // Reconstruction data (populated for small datasets like example)
  canReconstruct: boolean;
  levelTables: DistanceTable[]; // index 0..9
  levelParents: Array<
    Record<string, Record<GateKey, Map<number, number>>>
  >; // level 1..9 -> room -> startLabel -> stateKey -> prevStateKey
  levelWidths: number[]; // width at each level 0..9
  mundanePaths: Record<string, Record<GateKey, Record<GateKey, [number, number][]>>>;
}

const ROOM_COLORS: readonly string[] = [
  "#38bdf8",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
  "#60a5fa",
  "#f97316",
  "#a3e635",
];

function getRoomColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return ROOM_COLORS[Math.abs(hash) % ROOM_COLORS.length];
}

function parseRooms(raw: string): { rooms: Record<string, RoomDef>; roomOrder: string[]; size: number } {
  const rooms: Record<string, RoomDef> = {};
  const roomOrder: string[] = [];
  const blocks = raw.trim().split(/\r?\n\r?\n\r?\n/);

  for (const block of blocks) {
    const parts = block.split(/\r?\n\r?\n/);
    if (parts.length < 3) continue;
    const header = parts[0];
    const name = header.split('"')[1];
    const recursiveGrid = parts[1].split(/\r?\n/).map((line) => line.trim().split(""));
    const mundaneGrid = parts[2].split(/\r?\n/).map((line) => line.trim().split(""));
    rooms[name] = {
      name,
      recursiveGrid,
      mundaneGrid,
      size: recursiveGrid[0]?.length ?? 0,
    };
    roomOrder.push(name);
  }

  const size = rooms["T"]?.size ?? rooms[roomOrder[0]]?.size ?? 0;
  return { rooms, roomOrder, size };
}

function encodeState(
  r: number,
  c: number,
  dir: Dir,
  idx: number,
  size: number,
  width: number,
): number {
  const cellDir = (r * size + c) * 4 + DIR_INDEX[dir];
  return cellDir * width + idx;
}

function decodeState(
  stateKey: number,
  size: number,
  width: number,
): { r: number; c: number; dir: Dir; idx: number } {
  const idx = stateKey % width;
  const cellDir = Math.floor(stateKey / width);
  const dirIdx = cellDir % 4;
  const cell = Math.floor(cellDir / 4);
  const c = cell % size;
  const r = Math.floor(cell / size);
  return { r, c, dir: DIRS[dirIdx], idx };
}

function runSimulation(raw: string, isExample: boolean): SimulationResult {
  const { rooms, roomOrder, size } = parseRooms(raw);
  const steps: VizStep[] = [];
  const canReconstruct = isExample || roomOrder.length <= 6;

  let roomDistances: DistanceTable = {};
  const levelTables: DistanceTable[] = [];
  const levelParents: Array<Record<string, Record<GateKey, Map<number, number>>>> = [];
  const levelWidths: number[] = [1];
  const mundanePaths: Record<string, Record<GateKey, Record<GateKey, [number, number][]>>> = {};

  // Phase 1: Level 0 BFS on mundane grids
  for (const roomName of roomOrder) {
    const grid = rooms[roomName].mundaneGrid;
    const rows = grid.length;
    const cols = grid[0].length;

    const gates: Record<Dir, [number, number]> = {
      N: [0, grid[0].indexOf(".")],
      S: [rows - 1, grid[rows - 1].indexOf(".")],
      E: [grid.findIndex((row) => row[cols - 1] === "."), cols - 1],
      W: [grid.findIndex((row) => row[0] === "."), 0],
    };

    const coordToGate = new Map<number, Dir>();
    for (const dir of DIRS) {
      const [gr, gc] = gates[dir];
      coordToGate.set(gr * cols + gc, dir);
    }

    const distances: Record<GateKey, Record<GateKey, number>> = {};
    if (canReconstruct) {
      mundanePaths[roomName] = {};
    }

    const shouldRecordDetailedBfs = isExample || roomName === "T";

    for (const startDir of DIRS) {
      const startKey = makeGateKey(startDir, 0);
      distances[startKey] = {};
      if (canReconstruct) {
        mundanePaths[roomName][startKey] = {};
      }

      const [sr, sc] = gates[startDir];
      const queue: Array<[number, number, number]> = [[sr, sc, 0]];
      const visited = new Map<number, number>([[sr * cols + sc, 0]]);
      const parent = new Map<number, number>();
      const discoveredList: DistanceEntry[] = [];

      let head = 0;
      while (head < queue.length) {
        const [r, c, dist] = queue[head++];
        const cellKey = r * cols + c;
        const hitGate = coordToGate.get(cellKey);
        let foundGate: Dir | null = null;

        if (hitGate && hitGate !== startDir) {
          foundGate = hitGate;
          const destKey = makeGateKey(hitGate, 0);
          distances[startKey][destKey] = dist;
          discoveredList.push({ from: startKey, to: destKey, cost: dist });

          if (canReconstruct) {
            const path: [number, number][] = [];
            let cur: number | undefined = cellKey;
            while (cur !== undefined) {
              path.push([Math.floor(cur / cols), cur % cols]);
              cur = parent.get(cur);
            }
            path.reverse();
            mundanePaths[roomName][startKey][destKey] = path;
          }
        }

        for (const dir of DIRS) {
          const [dr, dc] = CARDINAL_DELTA[dir];
          const nr = r + dr;
          const nc = c + dc;
          const nKey = nr * cols + nc;
          if (
            nr >= 0 &&
            nr < rows &&
            nc >= 0 &&
            nc < cols &&
            grid[nr][nc] !== "#" &&
            !visited.has(nKey)
          ) {
            visited.set(nKey, dist + 1);
            parent.set(nKey, cellKey);
            queue.push([nr, nc, dist + 1]);
          }
        }

        if (shouldRecordDetailedBfs) {
          const frontierCells: number[] = [];
          for (let q = head; q < queue.length; q++) {
            frontierCells.push(queue[q][0] * cols + queue[q][1]);
          }
          steps.push({
            phase: "bfs",
            level: 0,
            roomName,
            startGate: startDir,
            current: [r, c],
            dist,
            visitedCells: new Map(visited),
            frontierCells,
            foundGate,
            discoveredDistances: [...discoveredList],
            codeLineHint: "L67-L83 · BFS en sala mundana",
            narration: foundGate
              ? `BFS en Room "${roomName}" desde ${startDir}: alcanza puerta ${foundGate} en ${dist} pasos.`
              : `BFS en Room "${roomName}" desde ${startDir}: visitando (${r}, ${c}) con dist=${dist}.`,
          });
        }
      }
    }

    roomDistances[roomName] = distances;
  }

  levelTables.push(roomDistances);

  // Phase 2: 9 recursive compression iterations
  let width = 1;
  let level9TParents: Record<GateKey, Map<number, number>> = {};
  let level8Distances: DistanceTable = {};
  let level8Width = 1;

  for (let iter = 0; iter < 9; iter++) {
    const level = iter + 1;
    const newRoomDistances: DistanceTable = {};
    const iterParents: Record<string, Record<GateKey, Map<number, number>>> = {};
    if (iter === 8) {
      level8Distances = roomDistances;
      level8Width = width;
    }

    for (const roomName of roomOrder) {
      const rMap = rooms[roomName].recursiveGrid;
      const stateToOuter = new Map<number, GateKey>();

      for (let c = 0; c < size; c++) {
        for (const gateKey of Object.keys(roomDistances[rMap[0][c]] ?? {})) {
          const { dir, idx } = parseGateKey(gateKey);
          if (dir === "N") {
            stateToOuter.set(
              encodeState(0, c, "N", idx, size, width),
              makeGateKey("N", c * width + idx),
            );
          }
        }
        for (const gateKey of Object.keys(roomDistances[rMap[size - 1][c]] ?? {})) {
          const { dir, idx } = parseGateKey(gateKey);
          if (dir === "S") {
            stateToOuter.set(
              encodeState(size - 1, c, "S", idx, size, width),
              makeGateKey("S", c * width + idx),
            );
          }
        }
      }

      for (let r = 0; r < size; r++) {
        for (const gateKey of Object.keys(roomDistances[rMap[r][0]] ?? {})) {
          const { dir, idx } = parseGateKey(gateKey);
          if (dir === "W") {
            stateToOuter.set(
              encodeState(r, 0, "W", idx, size, width),
              makeGateKey("W", r * width + idx),
            );
          }
        }
        for (const gateKey of Object.keys(roomDistances[rMap[r][size - 1]] ?? {})) {
          const { dir, idx } = parseGateKey(gateKey);
          if (dir === "E") {
            stateToOuter.set(
              encodeState(r, size - 1, "E", idx, size, width),
              makeGateKey("E", r * width + idx),
            );
          }
        }
      }

      newRoomDistances[roomName] = {};
      const trackParentsForRoom = canReconstruct || (iter === 8 && roomName === "T");
      if (trackParentsForRoom) {
        iterParents[roomName] = {};
      }

      // Choose one representative W-origin on Room "T" per level to record detailed Dijkstra steps
      let recordedDetailedForRoom = false;
      let totalRoutesForRoom = 0;
      const roomSampleDistances: DistanceEntry[] = [];

      for (const [startState, startLabel] of stateToOuter.entries()) {
        const heap = new MinHeap();
        heap.push({ cost: 0, stateKey: startState });
        const visitedStates = new Set<number>();
        const bestDist = new Map<number, number>([[startState, 0]]);
        const parentMap = trackParentsForRoom ? new Map<number, number>() : null;
        const destinations: Record<GateKey, number> = {};
        const discoveredList: DistanceEntry[] = [];

        const recordThisDijkstra =
          roomName === "T" &&
          !recordedDetailedForRoom &&
          parseGateKey(startLabel).dir === "W";
        if (recordThisDijkstra) {
          recordedDetailedForRoom = true;
        }

        const visitedCells = new Set<number>();

        while (heap.size > 0) {
          const popped = heap.pop()!;
          const { cost, stateKey } = popped;
          if (visitedStates.has(stateKey)) continue;
          visitedStates.add(stateKey);

          const { r, c, dir, idx } = decodeState(stateKey, size, width);
          visitedCells.add(r * size + c);

          let foundDest: { label: GateKey; cost: number } | null = null;
          const outerLabel = stateToOuter.get(stateKey);
          if (outerLabel !== undefined && stateKey !== startState) {
            destinations[outerLabel] = cost;
            foundDest = { label: outerLabel, cost };
            discoveredList.push({ from: startLabel, to: outerLabel, cost });
          }

          let activeEdge: {
            kind: "intra" | "inter";
            fromR: number;
            fromC: number;
            toR: number;
            toC: number;
            weight: number;
          } | null = null;

          const subRoom = rMap[r][c];
          const gateKey = makeGateKey(dir, idx);
          const neighbors = roomDistances[subRoom]?.[gateKey] ?? {};

          for (const [otherGate, weight] of Object.entries(neighbors)) {
            const { dir: otherDir, idx: otherIdx } = parseGateKey(otherGate);
            const nextState = encodeState(r, c, otherDir, otherIdx, size, width);
            if (!visitedStates.has(nextState)) {
              const newCost = cost + weight;
              const prevBest = bestDist.get(nextState);
              if (prevBest === undefined || newCost < prevBest) {
                bestDist.set(nextState, newCost);
                if (parentMap) parentMap.set(nextState, stateKey);
                heap.push({ cost: newCost, stateKey: nextState });
                activeEdge = {
                  kind: "intra",
                  fromR: r,
                  fromC: c,
                  toR: r,
                  toC: c,
                  weight,
                };
              }
            }
          }

          const [dr, dc] = CARDINAL_DELTA[dir];
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
            const neighborState = encodeState(
              nr,
              nc,
              CARDINAL_OPPOSITE[dir],
              idx,
              size,
              width,
            );
            if (!visitedStates.has(neighborState)) {
              const newCost = cost + 1;
              const prevBest = bestDist.get(neighborState);
              if (prevBest === undefined || newCost < prevBest) {
                bestDist.set(neighborState, newCost);
                if (parentMap) parentMap.set(neighborState, stateKey);
                heap.push({ cost: newCost, stateKey: neighborState });
                activeEdge = {
                  kind: "inter",
                  fromR: r,
                  fromC: c,
                  toR: nr,
                  toC: nc,
                  weight: 1,
                };
              }
            }
          }

          if (recordThisDijkstra && steps.length < 1800) {
            const heapPreview = heap.peekTop(5).map((item) => {
              const dec = decodeState(item.stateKey, size, width);
              return { ...dec, cost: item.cost };
            });

            steps.push({
              phase: "dijkstra",
              level,
              width: width * size,
              roomName,
              startLabel,
              current: { r, c, dir, idx, cost },
              visitedCells: new Set(visitedCells),
              activeEdge,
              heapPreview,
              foundDest,
              discoveredDistances: [...discoveredList],
              codeLineHint: "L125-L148 · Dijkstra sobre subsalas",
              narration: foundDest
                ? `Nivel ${level} · Room "${roomName}" desde ${startLabel}: alcanza puerta exterior ${foundDest.label} con coste ${foundDest.cost.toLocaleString("es-ES")}.`
                : `Nivel ${level} · Room "${roomName}" (${startLabel}): pop (${r},${c}) ${dir}:${idx} coste=${cost.toLocaleString("es-ES")}.`,
            });
          }
        }

        if (Object.keys(destinations).length > 0) {
          newRoomDistances[roomName][startLabel] = destinations;
          totalRoutesForRoom += Object.keys(destinations).length;
          if (roomSampleDistances.length < 16) {
            for (const [to, cVal] of Object.entries(destinations)) {
              if (roomSampleDistances.length >= 16) break;
              roomSampleDistances.push({ from: startLabel, to, cost: cVal });
            }
          }
        }

        if (parentMap) {
          iterParents[roomName][startLabel] = parentMap;
        }
      }

      if (roomName === "T" || isExample) {
        steps.push({
          phase: "level_summary",
          level,
          width: width * size,
          roomName,
          routesCount: totalRoutesForRoom,
          sampleDistances: roomSampleDistances,
          codeLineHint: "L150-L153 · Guardar new_room_distances",
          narration: `Nivel ${level} completado para Room "${roomName}" (${width * size}×${width * size} bloques): ${totalRoutesForRoom} rutas puerta→puerta comprimidas.`,
        });
      }
    }

    roomDistances = newRoomDistances;
    width *= size;
    levelTables.push(roomDistances);
    levelWidths.push(width);
    if (iter === 8 && iterParents["T"]) {
      level9TParents = iterParents["T"];
    }
    if (canReconstruct) {
      levelParents.push(iterParents);
    }
  }

  // Phase 3: Best W -> E in T
  let bestCost = Infinity;
  let bestOrigin: GateKey = "W:0";
  let bestDest: GateKey = "E:0";
  const allWtoE: DistanceEntry[] = [];

  for (const [origin, destinations] of Object.entries(roomDistances["T"] ?? {})) {
    if (origin.startsWith("W:")) {
      for (const [dest, cost] of Object.entries(destinations)) {
        if (dest.startsWith("E:")) {
          allWtoE.push({ from: origin, to: dest, cost });
          if (cost < bestCost) {
            bestCost = cost;
            bestOrigin = origin;
            bestDest = dest;
          }
        }
      }
    }
  }

  allWtoE.sort((a, b) => a.cost - b.cost);

  steps.push({
    phase: "final",
    level: 9,
    width,
    roomName: "T",
    bestOrigin,
    bestDest,
    bestCost,
    allWtoE: allWtoE.slice(0, 12),
    codeLineHint: "L155-L163 · Mínimo W → E en Room T",
    narration: `Resultado final en Room "T": ${bestOrigin} → ${bestDest} con coste mínimo ${bestCost.toLocaleString("es-ES")}.`,
  });

  // Phase 4: Animate winning W -> E path across Room "T" (Level 9)
  const pathWalkStartIndex = steps.length;
  const winParentMap = level9TParents[bestOrigin];
  if (winParentMap && rooms["T"]) {
    const rMap = rooms["T"].recursiveGrid;
    const { dir: destDir, idx: destGlobalIdx } = parseGateKey(bestDest);
    const endR = destDir === "E" ? Math.floor(destGlobalIdx / level8Width) : 0;
    const endC = size - 1;
    const endLocalIdx = destGlobalIdx % level8Width;
    const endState = encodeState(endR, endC, destDir, endLocalIdx, size, level8Width);

    const chain: number[] = [];
    let cur: number | undefined = endState;
    const guard = new Set<number>();
    while (cur !== undefined && !guard.has(cur)) {
      guard.add(cur);
      chain.push(cur);
      cur = winParentMap.get(cur);
    }
    chain.reverse();

    const walkSegments: ReconstructedSegment[] = [];
    let cumulative = 0;
    let i = 0;
    while (i < chain.length) {
      const s1 = decodeState(chain[i], size, level8Width);
      const subRoom = rMap[s1.r][s1.c];
      let exitState = s1;
      let intraCost = 0;
      if (i + 1 < chain.length) {
        const s2 = decodeState(chain[i + 1], size, level8Width);
        if (s2.r === s1.r && s2.c === s1.c) {
          exitState = s2;
          intraCost =
            level8Distances[subRoom]?.[makeGateKey(s1.dir, s1.idx)]?.[
              makeGateKey(s2.dir, s2.idx)
            ] ?? 0;
          i += 2;
        } else {
          i += 1;
        }
      } else {
        i += 1;
      }
      const stepOutCost = i < chain.length ? 1 : 0;
      cumulative += intraCost + stepOutCost;
      walkSegments.push({
        stepOrder: walkSegments.length + 1,
        r: s1.r,
        c: s1.c,
        roomName: subRoom,
        entryDir: s1.dir,
        entryIdx: s1.idx,
        exitDir: exitState.dir,
        exitIdx: exitState.idx,
        intraCost,
        stepOutCost,
        cumulativeCost: cumulative,
      });
    }

    for (let segIdx = 0; segIdx < walkSegments.length; segIdx++) {
      const seg = walkSegments[segIdx];
      const isLast = segIdx === walkSegments.length - 1;
      steps.push({
        phase: "path_walk",
        level: 9,
        width,
        roomName: "T",
        bestOrigin,
        bestDest,
        bestCost,
        segments: walkSegments,
        currentSegmentIndex: segIdx,
        codeLineHint: "Recorrido final · Oeste → Este",
        narration: isLast
          ? `¡Llegada al Este (${bestDest})! Subsala "${seg.roomName}" (${seg.r},${seg.c}) · coste total ${bestCost.toLocaleString("es-ES")}.`
          : `Recorrido W→E (${segIdx + 1}/${walkSegments.length}): cruzando "${seg.roomName}" (${seg.r},${seg.c}) · acumulado ${seg.cumulativeCost.toLocaleString("es-ES")}.`,
      });
    }
  }

  return {
    rooms,
    roomOrder,
    size,
    steps,
    pathWalkStartIndex: Math.min(pathWalkStartIndex, Math.max(0, steps.length - 1)),
    finalAnswer: bestCost,
    bestOrigin,
    bestDest,
    canReconstruct,
    levelTables,
    levelParents,
    levelWidths,
    mundanePaths,
  };
}

function reconstructLevelSegments(
  sim: SimulationResult,
  level: number,
  roomName: string,
  originGate: GateKey,
  destGate: GateKey,
): ReconstructionTreeLevel | null {
  if (!sim.canReconstruct) return null;

  if (level === 0) {
    const path = sim.mundanePaths[roomName]?.[originGate]?.[destGate] ?? [];
    const cost = sim.levelTables[0]?.[roomName]?.[originGate]?.[destGate] ?? 0;
    return {
      level: 0,
      roomName,
      width: 1,
      originGate,
      destGate,
      totalCost: cost,
      segments: [],
      mundanePath: path,
    };
  }

  const parentMap = sim.levelParents[level - 1]?.[roomName]?.[originGate];
  if (!parentMap) return null;

  const size = sim.size;
  const subWidth = sim.levelWidths[level - 1];
  const rMap = sim.rooms[roomName].recursiveGrid;

  const { dir: destDir, idx: destGlobalIdx } = parseGateKey(destGate);
  let endR = 0;
  let endC = 0;
  const endLocalIdx = destGlobalIdx % subWidth;
  if (destDir === "N") {
    endR = 0;
    endC = Math.floor(destGlobalIdx / subWidth);
  } else if (destDir === "S") {
    endR = size - 1;
    endC = Math.floor(destGlobalIdx / subWidth);
  } else if (destDir === "W") {
    endC = 0;
    endR = Math.floor(destGlobalIdx / subWidth);
  } else {
    endC = size - 1;
    endR = Math.floor(destGlobalIdx / subWidth);
  }

  const endState = encodeState(endR, endC, destDir, endLocalIdx, size, subWidth);
  const stateChain: number[] = [];
  let cur: number | undefined = endState;
  const guard = new Set<number>();
  while (cur !== undefined && !guard.has(cur)) {
    guard.add(cur);
    stateChain.push(cur);
    cur = parentMap.get(cur);
  }
  stateChain.reverse();

  // Pair consecutive states inside the same sub-room (intra) and cross-doorways (inter)
  const segments: ReconstructedSegment[] = [];
  let cumulative = 0;
  let i = 0;
  while (i < stateChain.length) {
    const s1 = decodeState(stateChain[i], size, subWidth);
    const subRoom = rMap[s1.r][s1.c];
    let exitState = s1;
    let intraCost = 0;

    if (i + 1 < stateChain.length) {
      const s2 = decodeState(stateChain[i + 1], size, subWidth);
      if (s2.r === s1.r && s2.c === s1.c) {
        exitState = s2;
        intraCost =
          sim.levelTables[level - 1]?.[subRoom]?.[makeGateKey(s1.dir, s1.idx)]?.[
            makeGateKey(s2.dir, s2.idx)
          ] ?? 0;
        i += 2;
      } else {
        i += 1;
      }
    } else {
      i += 1;
    }

    const stepOutCost = i < stateChain.length ? 1 : 0;
    cumulative += intraCost + stepOutCost;

    segments.push({
      stepOrder: segments.length + 1,
      r: s1.r,
      c: s1.c,
      roomName: subRoom,
      entryDir: s1.dir,
      entryIdx: s1.idx,
      exitDir: exitState.dir,
      exitIdx: exitState.idx,
      intraCost,
      stepOutCost,
      cumulativeCost: cumulative,
    });
  }

  const totalCost =
    sim.levelTables[level]?.[roomName]?.[originGate]?.[destGate] ?? cumulative;

  return {
    level,
    roomName,
    width: sim.levelWidths[level],
    originGate,
    destGate,
    totalCost,
    segments,
    mundanePath: [],
  };
}

export function Day12Viz({ datasets }: Day12VizProps) {
  const hasInput = Boolean(datasets.input);
  const [datasetKey, setDatasetKey] = useState<DatasetKey>("example");
  const [speedKey, setSpeedKey] = useState<SpeedKey>("4x");
  const [isPlaying, setIsPlaying] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [hoveredCell, setHoveredCell] = useState<[number, number] | null>(null);

  // Path reconstruction drill-down stack (for example)
  const [drillStack, setDrillStack] = useState<
    Array<{ level: number; roomName: string; originGate: GateKey; destGate: GateKey }>
  >([]);
  const [reconStep, setReconStep] = useState<number>(Infinity);
  const [isReconPlaying, setIsReconPlaying] = useState(false);

  const baseId = useId();
  const timerRef = useRef<number | null>(null);
  const reconTimerRef = useRef<number | null>(null);

  const activeRaw =
    datasetKey === "input" && datasets.input
      ? datasets.input
      : (datasets.example ?? "");

  const simulation = useMemo(() => {
    if (!activeRaw.trim()) return null;
    return runSimulation(activeRaw, datasetKey === "example");
  }, [activeRaw, datasetKey]);

  const inputGridSize = useMemo(() => {
    if (!datasets.input || !datasets.input.trim()) return 0;
    const firstBlock = datasets.input.trim().split(/\r?\n\r?\n\r?\n/)[0] ?? "";
    const parts = firstBlock.split(/\r?\n\r?\n/);
    const recLines = (parts[1] ?? "").trim().split(/\r?\n/).filter(Boolean);
    return recLines.length;
  }, [datasets.input]);

  const totalSteps = simulation?.steps.length ?? 0;
  const clampedStep = Math.min(stepIndex, Math.max(0, totalSteps - 1));
  const currentStep = simulation?.steps[clampedStep] ?? null;

  function resetDrillStack(
    next:
      | typeof drillStack
      | ((prev: typeof drillStack) => typeof drillStack),
  ) {
    setIsReconPlaying(false);
    setReconStep(Infinity);
    setDrillStack(next);
  }

  // Reset playback and drill-down when dataset changes
  function handleDatasetChange(next: DatasetKey) {
    setIsPlaying(false);
    setDatasetKey(next);
    setStepIndex(0);
    setHoveredCell(null);
    resetDrillStack([]);
  }

  // Initialize default root drill-down when simulation loads
  const activeDrill = useMemo(() => {
    if (!simulation || !simulation.canReconstruct) return null;
    if (drillStack.length > 0) {
      return drillStack;
    }
    return [
      {
        level: 9,
        roomName: "T",
        originGate: simulation.bestOrigin,
        destGate: simulation.bestDest,
      },
    ];
  }, [simulation, drillStack]);

  const currentDrillTarget = activeDrill ? activeDrill[activeDrill.length - 1] : null;

  const reconstructedView = useMemo(() => {
    if (!simulation || !currentDrillTarget) return null;
    return reconstructLevelSegments(
      simulation,
      currentDrillTarget.level,
      currentDrillTarget.roomName,
      currentDrillTarget.originGate,
      currentDrillTarget.destGate,
    );
  }, [simulation, currentDrillTarget]);

  const reconTotalSteps = reconstructedView
    ? reconstructedView.level === 0
      ? reconstructedView.mundanePath.length
      : reconstructedView.segments.length
    : 0;
  const clampedReconStep = Math.min(reconStep, reconTotalSteps);

  // Reconstruction animation timer
  useEffect(() => {
    if (!isReconPlaying || reconTotalSteps === 0) return;
    reconTimerRef.current = window.setInterval(() => {
      setReconStep((prev) => {
        const next = prev + 1;
        if (next >= reconTotalSteps) {
          setIsReconPlaying(false);
          return reconTotalSteps;
        }
        return next;
      });
    }, 160);

    return () => {
      if (reconTimerRef.current !== null) {
        window.clearInterval(reconTimerRef.current);
      }
    };
  }, [isReconPlaying, reconTotalSteps]);

  // Playback timer (auto-paces path_walk so the W -> E finale always animates smoothly)
  const isInPathWalk = currentStep?.phase === "path_walk";
  useEffect(() => {
    if (!isPlaying || totalSteps === 0 || !simulation) return;
    const cfg = SPEED_CONFIGS[speedKey];
    const intervalMs = isInPathWalk
      ? Math.min(140, Math.max(70, cfg.intervalMs))
      : cfg.intervalMs;
    timerRef.current = window.setInterval(() => {
      setStepIndex((prev) => {
        const curPhase = simulation.steps[prev]?.phase;
        if (curPhase === "path_walk") {
          const next = prev + 1;
          if (next >= totalSteps - 1) {
            setIsPlaying(false);
            return totalSteps - 1;
          }
          return next;
        }
        const rawNext = prev + cfg.batchSize;
        // Stop right at the start of path_walk instead of jumping past it in Turbo mode
        if (
          prev < simulation.pathWalkStartIndex &&
          rawNext >= simulation.pathWalkStartIndex
        ) {
          return simulation.pathWalkStartIndex;
        }
        if (rawNext >= totalSteps - 1) {
          setIsPlaying(false);
          return totalSteps - 1;
        }
        return rawNext;
      });
    }, intervalMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, [isPlaying, speedKey, totalSteps, isInPathWalk, simulation]);

  if (!simulation || !currentStep) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-slate-400">
        No hay datos disponibles para visualizar el Día 12.
      </div>
    );
  }

  const activeRoomDef = simulation.rooms[currentStep.roomName];
  const gridSize = simulation.size;
  const cellSize = gridSize <= 5 ? 56 : gridSize <= 10 ? 32 : 18;
  const svgDim = gridSize * cellSize;

  return (
    <div className="flex flex-col gap-5">
      {/* Barra superior de controles */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        {/* Selector de dataset */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-slate-400">Dataset:</span>
          <button
            type="button"
            onClick={() => handleDatasetChange("example")}
            className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
              datasetKey === "example"
                ? "bg-code/20 text-code ring-1 ring-code/40"
                : "border border-border bg-background/60 text-slate-300 hover:text-foreground"
            }`}
          >
            Ejemplo (5×5)
          </button>
          {hasInput ? (
            <button
              type="button"
              onClick={() => handleDatasetChange("input")}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                datasetKey === "input"
                  ? "bg-code/20 text-code ring-1 ring-code/40"
                  : "border border-border bg-background/60 text-slate-300 hover:text-foreground"
              }`}
            >
              Sintético ({inputGridSize}×{inputGridSize})
            </button>
          ) : null}
        </div>

        {/* Controles de reproducción */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (clampedStep >= totalSteps - 1) {
                setStepIndex(0);
                setIsPlaying(true);
              } else {
                setIsPlaying((p) => !p);
              }
            }}
            className="min-w-[5.25rem] rounded-lg bg-code px-3.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90"
          >
            {isPlaying
              ? "Pausar"
              : clampedStep >= totalSteps - 1
                ? "Repetir"
                : "Iniciar"}
          </button>
          <button
            type="button"
            disabled={isPlaying || clampedStep >= totalSteps - 1}
            onClick={() => setStepIndex((s) => Math.min(totalSteps - 1, s + 1))}
            className="rounded-lg border border-border bg-background/70 px-3 py-1.5 font-mono text-xs text-slate-200 transition-colors hover:border-code/50 disabled:opacity-40"
          >
            Paso +1
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setStepIndex(0);
            }}
            className="rounded-lg border border-border bg-background/70 px-3 py-1.5 font-mono text-xs text-slate-300 transition-colors hover:text-foreground"
          >
            Reiniciar
          </button>
          <button
            type="button"
            onClick={() => {
              setStepIndex(simulation.pathWalkStartIndex);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/25"
          >
            Recorrido W→E
          </button>

          <div className="ml-1 flex items-center gap-1 rounded-lg border border-border bg-background/60 p-0.5">
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSpeedKey(key)}
                className={`rounded-md px-2 py-1 font-mono text-[11px] transition-colors ${
                  speedKey === key
                    ? "bg-surface-elevated text-code"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIGS[key].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Barra de progreso interactiva */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/80 bg-surface/60 px-4 py-2.5 sm:flex-nowrap">
        <label
          htmlFor={`${baseId}-scrubber`}
          className="min-w-[8rem] shrink-0 font-mono text-xs tabular-nums text-slate-400"
        >
          Paso {clampedStep + 1} / {totalSteps}
        </label>
        <input
          id={`${baseId}-scrubber`}
          type="range"
          min={0}
          max={Math.max(0, totalSteps - 1)}
          value={clampedStep}
          onChange={(e) => {
            setIsPlaying(false);
            setStepIndex(Number(e.target.value));
          }}
          className="h-1.5 min-w-[120px] flex-1 cursor-pointer accent-sky-400"
        />
        <span className="w-56 shrink-0 truncate rounded-md border border-border bg-background/70 px-2 py-0.5 text-center font-mono text-[11px] text-slate-300">
          {currentStep.codeLineHint}
        </span>
      </div>

      {/* Tarjetas de métricas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Fase / Nivel
          </p>
          <p className="mt-1 truncate font-mono text-base font-semibold tabular-nums text-foreground">
            {currentStep.phase === "bfs"
              ? "Nivel 0 · BFS"
              : currentStep.phase === "path_walk"
                ? "Recorrido W → E"
                : currentStep.phase === "final"
                  ? "Nivel 9 · Final"
                  : `Nivel ${currentStep.level} / 9`}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Sala activa
          </p>
          <p className="mt-1 truncate font-mono text-base font-semibold text-code">
            Room &quot;{currentStep.roomName}&quot;
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Escala virtual
          </p>
          <p className="mt-1 truncate font-mono text-base font-semibold tabular-nums text-foreground">
            {currentStep.phase === "bfs"
              ? `${gridSize}×${gridSize} celdas`
              : `${currentStep.width.toLocaleString("es-ES")} salas`}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {currentStep.phase === "path_walk" ? "Acumulado W→E" : "Mejor W→E en T"}
          </p>
          <p className="mt-1 truncate font-mono text-base font-semibold tabular-nums text-star">
            {currentStep.phase === "path_walk"
              ? currentStep.segments[currentStep.currentSegmentIndex].cumulativeCost.toLocaleString("es-ES")
              : currentStep.phase === "final" || clampedStep === totalSteps - 1
                ? simulation.finalAnswer.toLocaleString("es-ES")
                : "Calculando..."}
          </p>
        </div>
      </div>

      {/* Vista Dual: Cuadrícula espacial + Estado de puertas (altura fija para evitar saltos) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Panel izquierdo: Cuadrícula espacial */}
        <div className="flex h-[460px] flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:h-[500px] lg:col-span-7">
          <div className="flex h-[3.75rem] shrink-0 items-start justify-between gap-2 overflow-hidden">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-semibold leading-5 text-foreground">
                {currentStep.phase === "bfs"
                  ? `Sala mundana "${currentStep.roomName}" (${gridSize}×${gridSize})`
                  : currentStep.phase === "path_walk"
                    ? `Recorrido ganador Oeste → Este en Room "T" (${gridSize}×${gridSize})`
                    : `Plantilla recursiva "${currentStep.roomName}" (${gridSize}×${gridSize})`}
              </h3>
              <p className="mt-0.5 line-clamp-2 h-[2.25rem] overflow-hidden text-xs leading-[1.125rem] text-slate-400">
                {currentStep.narration}
              </p>
            </div>
            <span className="min-w-[6.75rem] shrink-0 rounded-lg border border-border bg-background/80 px-2.5 py-1 text-center font-mono text-[11px] tabular-nums text-slate-300">
              {hoveredCell
                ? `(${hoveredCell[0]}, ${hoveredCell[1]})`
                : "Pasa el ratón"}
            </span>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-3">
            <svg
              viewBox={`0 0 ${svgDim} ${svgDim}`}
              preserveAspectRatio="xMidYMid meet"
              className="block max-h-full w-full"
              onMouseLeave={() => setHoveredCell(null)}
            >
              {currentStep.phase === "bfs" && activeRoomDef
                ? activeRoomDef.mundaneGrid.map((row, r) =>
                    row.map((ch, c) => {
                      const key = r * gridSize + c;
                      const x = c * cellSize;
                      const y = r * cellSize;
                      const isWall = ch === "#";
                      const isCurrent =
                        currentStep.current[0] === r && currentStep.current[1] === c;
                      const isFrontier = currentStep.frontierCells.includes(key);
                      const dist = currentStep.visitedCells.get(key);

                      let fill = "#0f172a";
                      if (isWall) fill = "#1e293b";
                      else if (isCurrent) fill = "#facc15";
                      else if (isFrontier) fill = "rgba(34, 211, 238, 0.55)";
                      else if (dist !== undefined) fill = "rgba(56, 189, 248, 0.28)";

                      return (
                        <g key={key} onMouseEnter={() => setHoveredCell([r, c])}>
                          <rect
                            x={x + 1}
                            y={y + 1}
                            width={cellSize - 2}
                            height={cellSize - 2}
                            rx={gridSize <= 5 ? 5 : 2}
                            fill={fill}
                            stroke={isCurrent ? "#fef08a" : "rgba(51,65,85,0.45)"}
                            strokeWidth={isCurrent ? 2 : 0.8}
                          />
                          {!isWall && cellSize >= 24 ? (
                            <text
                              x={x + cellSize / 2}
                              y={y + cellSize / 2 + 4}
                              textAnchor="middle"
                              fontSize={11}
                              fontFamily="monospace"
                              fill={isCurrent ? "#0f172a" : "#cbd5e1"}
                              pointerEvents="none"
                            >
                              {dist !== undefined ? dist : "."}
                            </text>
                          ) : null}
                        </g>
                      );
                    }),
                  )
                : activeRoomDef
                  ? activeRoomDef.recursiveGrid.map((row, r) =>
                      row.map((subName, c) => {
                        const key = r * gridSize + c;
                        const x = c * cellSize;
                        const y = r * cellSize;
                        const isDijkstra = currentStep.phase === "dijkstra";
                        const isPathWalk = currentStep.phase === "path_walk";
                        const walkSegIdx = isPathWalk
                          ? currentStep.segments.findIndex(
                              (s, idx) =>
                                idx <= currentStep.currentSegmentIndex &&
                                s.r === r &&
                                s.c === c,
                            )
                          : -1;
                        const isWalkHead =
                          isPathWalk &&
                          currentStep.segments[currentStep.currentSegmentIndex].r === r &&
                          currentStep.segments[currentStep.currentSegmentIndex].c === c;
                        const isCurrent =
                          (isDijkstra &&
                            currentStep.current.r === r &&
                            currentStep.current.c === c) ||
                          isWalkHead;
                        const isVisited =
                          (isDijkstra && currentStep.visitedCells.has(key)) ||
                          walkSegIdx !== -1;
                        const baseColor = getRoomColor(subName);

                        return (
                          <g key={key} onMouseEnter={() => setHoveredCell([r, c])}>
                            <rect
                              x={x + 1}
                              y={y + 1}
                              width={cellSize - 2}
                              height={cellSize - 2}
                              rx={gridSize <= 5 ? 5 : 2}
                              fill={
                                isCurrent
                                  ? "rgba(250, 204, 21, 0.35)"
                                  : isPathWalk && isVisited
                                    ? "rgba(52, 211, 153, 0.25)"
                                    : isVisited
                                      ? "rgba(56, 189, 248, 0.22)"
                                      : "#0f172a"
                              }
                              stroke={
                                isCurrent
                                  ? "#facc15"
                                  : isPathWalk && isVisited
                                    ? "#34d399"
                                    : isVisited
                                      ? "#38bdf8"
                                      : "rgba(51,65,85,0.5)"
                              }
                              strokeWidth={isCurrent ? 2.2 : isPathWalk && isVisited ? 1.6 : 0.8}
                            />
                            <text
                              x={x + cellSize / 2}
                              y={y + cellSize / 2 + (gridSize <= 5 ? 5 : 3.5)}
                              textAnchor="middle"
                              fontSize={gridSize <= 5 ? 16 : 10}
                              fontFamily="monospace"
                              fontWeight="bold"
                              fill={isCurrent ? "#fde047" : baseColor}
                              pointerEvents="none"
                            >
                              {subName}
                            </text>
                          </g>
                        );
                      }),
                    )
                  : null}

              {/* Arco activo en Dijkstra (intra-sala o cruce +1) */}
              {currentStep.phase === "dijkstra" && currentStep.activeEdge ? (
                <line
                  x1={currentStep.activeEdge.fromC * cellSize + cellSize / 2}
                  y1={currentStep.activeEdge.fromR * cellSize + cellSize / 2}
                  x2={currentStep.activeEdge.toC * cellSize + cellSize / 2}
                  y2={currentStep.activeEdge.toR * cellSize + cellSize / 2}
                  stroke={
                    currentStep.activeEdge.kind === "inter" ? "#34d399" : "#f472b6"
                  }
                  strokeWidth={2.5}
                  strokeDasharray={
                    currentStep.activeEdge.kind === "inter" ? "4 3" : undefined
                  }
                />
              ) : null}

              {/* Trazado animado Oeste (W) → Este (E) en path_walk */}
              {currentStep.phase === "path_walk" && currentStep.segments.length > 0 ? (
                <g pointerEvents="none">
                  <polyline
                    fill="none"
                    stroke="#34d399"
                    strokeWidth={gridSize <= 5 ? 4 : 2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity={0.9}
                    points={[
                      `0,${currentStep.segments[0].r * cellSize + cellSize / 2}`,
                      ...currentStep.segments
                        .slice(0, currentStep.currentSegmentIndex + 1)
                        .map(
                          (s) =>
                            `${s.c * cellSize + cellSize / 2},${s.r * cellSize + cellSize / 2}`,
                        ),
                      ...(currentStep.currentSegmentIndex ===
                      currentStep.segments.length - 1
                        ? [
                            `${svgDim},${currentStep.segments[currentStep.segments.length - 1].r * cellSize + cellSize / 2}`,
                          ]
                        : []),
                    ].join(" ")}
                  />
                  {/* Punto activo avanzando */}
                  <circle
                    cx={
                      currentStep.segments[currentStep.currentSegmentIndex].c *
                        cellSize +
                      cellSize / 2
                    }
                    cy={
                      currentStep.segments[currentStep.currentSegmentIndex].r *
                        cellSize +
                      cellSize / 2
                    }
                    r={gridSize <= 5 ? 7 : 4.5}
                    fill="#facc15"
                    stroke="#0f172a"
                    strokeWidth={2}
                  />
                </g>
              ) : null}
            </svg>
          </div>
        </div>

        {/* Panel derecho: Estado de room_distances y cola (altura fija sincronizada) */}
        <div className="flex h-[460px] flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:h-[500px] lg:col-span-5">
          <div className="h-[2.75rem] shrink-0 overflow-hidden">
            <h3 className="truncate text-sm font-semibold text-foreground">
              {currentStep.phase === "dijkstra"
                ? `Cola de prioridad (heapq) · ${currentStep.startLabel}`
                : currentStep.phase === "path_walk"
                  ? "Recorrido ganador W → E en Room T"
                  : currentStep.phase === "final"
                    ? "Rutas W → E en Room T"
                    : "Distancias puerta → puerta"}
            </h3>
            <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-slate-400">
              {currentStep.phase === "dijkstra"
                ? `(${currentStep.current.r},${currentStep.current.c}) ${currentStep.current.dir}:${currentStep.current.idx} · coste ${currentStep.current.cost.toLocaleString("es-ES")}`
                : currentStep.phase === "path_walk"
                  ? `Tramo ${currentStep.currentSegmentIndex + 1} / ${currentStep.segments.length} · ${currentStep.bestOrigin} → ${currentStep.bestDest}`
                  : currentStep.phase === "bfs"
                    ? `Puerta origen: ${currentStep.startGate}:0`
                    : "Resumen de compresión del nivel"}
            </p>
          </div>

          {/* Bloque superior de altura fija para evitar saltos entre fases */}
          <div className="h-[146px] shrink-0 overflow-hidden rounded-xl border border-border/80 bg-background/60 p-3">
            {currentStep.phase === "dijkstra" ? (
              <>
                <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Top en heapq
                </p>
                {currentStep.heapPreview.length === 0 ? (
                  <p className="font-mono text-xs text-slate-500">Cola vacía</p>
                ) : (
                  <ul className="flex flex-col gap-1 font-mono text-xs tabular-nums">
                    {currentStep.heapPreview.slice(0, 4).map((item, i) => (
                      <li
                        key={`${item.r}-${item.c}-${item.dir}-${item.idx}-${i}`}
                        className="flex items-center justify-between rounded-md bg-surface px-2.5 py-0.5 text-slate-300"
                      >
                        <span>
                          ({item.r},{item.c}) {item.dir}:{item.idx}
                        </span>
                        <span className="text-code">
                          {item.cost.toLocaleString("es-ES")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : currentStep.phase === "path_walk" ? (
              <div className="flex h-full flex-col justify-between font-mono text-xs">
                <p className="text-[11px] uppercase tracking-wider text-emerald-400">
                  Tramo activo ({currentStep.currentSegmentIndex + 1}/{currentStep.segments.length})
                </p>
                {(() => {
                  const seg = currentStep.segments[currentStep.currentSegmentIndex];
                  return (
                    <div className="flex flex-col gap-1 text-slate-300">
                      <div className="flex justify-between">
                        <span>Subsala:</span>
                        <span className="font-semibold text-code">
                          &quot;{seg.roomName}&quot; ({seg.r},{seg.c})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Puertas:</span>
                        <span>
                          {seg.entryDir}:{seg.entryIdx} → {seg.exitDir}:{seg.exitIdx}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Coste tramo:</span>
                        <span className="tabular-nums text-emerald-300">
                          +{seg.intraCost.toLocaleString("es-ES")}
                          {seg.stepOutCost > 0 ? " + 1" : ""}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Acumulado:</span>
                        <span className="font-semibold tabular-nums text-star">
                          {seg.cumulativeCost.toLocaleString("es-ES")}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="flex h-full flex-col justify-center gap-1.5 font-mono text-xs text-slate-400">
                <p className="text-[11px] uppercase tracking-wider text-slate-500">
                  {currentStep.phase === "bfs"
                    ? "Cola BFS (deque)"
                    : currentStep.phase === "final"
                      ? "Mejor ruta encontrada"
                      : "Compresión de nivel"}
                </p>
                <p className="text-slate-300">
                  {currentStep.phase === "bfs"
                    ? `En frontera: ${currentStep.frontierCells.length} casillas · dist actual ${currentStep.dist}`
                    : currentStep.phase === "final"
                      ? `${currentStep.bestOrigin} → ${currentStep.bestDest} = ${currentStep.bestCost.toLocaleString("es-ES")}`
                      : `${currentStep.routesCount} rutas comprimidas en "${currentStep.roomName}"`}
                </p>
              </div>
            )}
          </div>

          {/* Lista inferior con scroll interno fijo */}
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-border/80 bg-background/60 p-3">
            <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              {currentStep.phase === "path_walk"
                ? "Secuencia de subsalas W → E"
                : currentStep.phase === "final"
                  ? "Mejores rutas W → E"
                  : `room_distances["${currentStep.roomName}"]`}
            </p>
            <div className="flex flex-col gap-1.5 font-mono text-xs tabular-nums">
              {currentStep.phase === "path_walk"
                ? currentStep.segments.map((seg, idx) => {
                    const isHead = idx === currentStep.currentSegmentIndex;
                    const isDone = idx < currentStep.currentSegmentIndex;
                    return (
                      <div
                        key={seg.stepOrder}
                        className={`flex items-center justify-between rounded-md px-2.5 py-1.5 ${
                          isHead
                            ? "bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/50"
                            : isDone
                              ? "bg-emerald-500/10 text-emerald-300"
                              : "bg-surface text-slate-500"
                        }`}
                      >
                        <span>
                          #{seg.stepOrder} &quot;{seg.roomName}&quot; ({seg.r},{seg.c})
                        </span>
                        <span className="font-semibold">
                          {seg.cumulativeCost.toLocaleString("es-ES")}
                        </span>
                      </div>
                    );
                  })
                : (currentStep.phase === "bfs" || currentStep.phase === "dijkstra"
                    ? currentStep.discoveredDistances
                    : currentStep.phase === "level_summary"
                      ? currentStep.sampleDistances
                      : currentStep.allWtoE
                  ).map((entry, idx) => {
                    const isBest =
                      currentStep.phase === "final" &&
                      entry.from === currentStep.bestOrigin &&
                      entry.to === currentStep.bestDest;
                    return (
                      <div
                        key={`${entry.from}-${entry.to}-${idx}`}
                        className={`flex items-center justify-between rounded-md px-2.5 py-1.5 ${
                          isBest
                            ? "bg-star/15 text-star ring-1 ring-star/40"
                            : "bg-surface text-slate-300"
                        }`}
                      >
                        <span>
                          {entry.from} → {entry.to}
                        </span>
                        <span className="font-semibold">
                          {entry.cost.toLocaleString("es-ES")}
                        </span>
                      </div>
                    );
                  })}
              {(currentStep.phase === "bfs" || currentStep.phase === "dijkstra") &&
              currentStep.discoveredDistances.length === 0 ? (
                <p className="text-slate-500">Aún no ha alcanzado puertas destino.</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Reconstrucción interactiva del camino final (Example) */}
      {simulation.canReconstruct && reconstructedView && activeDrill ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-code/30 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Reconstrucción fractal del camino ganador ({simulation.finalAnswer.toLocaleString("es-ES")} pasos)
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Haz clic en cualquier subsala del recorrido para descender desde el Nivel 9 hasta las celdas #/. del Nivel 0.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isReconPlaying) {
                    setIsReconPlaying(false);
                  } else {
                    if (clampedReconStep >= reconTotalSteps || clampedReconStep === 0) {
                      setReconStep(1);
                    }
                    setIsReconPlaying(true);
                  }
                }}
                className="min-w-[7.5rem] rounded-lg bg-emerald-400 px-3 py-1.5 text-center font-mono text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90"
              >
                {isReconPlaying
                  ? "Pausar camino"
                  : clampedReconStep >= reconTotalSteps
                    ? "Animar camino"
                    : "Continuar"}
              </button>
              <button
                type="button"
                disabled={isReconPlaying || clampedReconStep >= reconTotalSteps}
                onClick={() => setReconStep((s) => Math.min(reconTotalSteps, s + 1))}
                className="rounded-lg border border-border bg-background/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 hover:border-emerald-400/50 disabled:opacity-40"
              >
                +1
              </button>
              <span className="min-w-[3.25rem] text-center font-mono text-xs tabular-nums text-slate-400">
                {clampedReconStep}/{reconTotalSteps}
              </span>
              {activeDrill.length > 1 ? (
                <button
                  type="button"
                  onClick={() => resetDrillStack((prev) => prev.slice(0, -1))}
                  className="rounded-lg border border-border bg-background/70 px-3 py-1.5 font-mono text-xs text-slate-200 hover:border-code/50"
                >
                  ← Subir un nivel
                </button>
              ) : null}
            </div>
          </div>

          {/* Breadcrumb jerárquico */}
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            {activeDrill.map((node, idx) => (
              <button
                key={`${node.level}-${node.roomName}-${idx}`}
                type="button"
                onClick={() => resetDrillStack(activeDrill.slice(0, idx + 1))}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  idx === activeDrill.length - 1
                    ? "bg-code/20 text-code ring-1 ring-code/40"
                    : "bg-background/60 text-slate-400 hover:text-slate-200"
                }`}
              >
                N{node.level} &quot;{node.roomName}&quot; ({node.originGate}→{node.destGate})
              </button>
            ))}
          </div>

          {reconstructedView.level === 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex items-center justify-center rounded-xl border border-border bg-[#0c120e] p-4">
                <svg
                  viewBox={`0 0 ${gridSize * 48} ${gridSize * 48}`}
                  className="max-h-64 w-full max-w-[260px]"
                >
                  {simulation.rooms[reconstructedView.roomName].mundaneGrid.map(
                    (row, r) =>
                      row.map((ch, c) => {
                        const pathIdx = reconstructedView.mundanePath.findIndex(
                          ([pr, pc]) => pr === r && pc === c,
                        );
                        const isVisible = pathIdx !== -1 && pathIdx < clampedReconStep;
                        const isHead =
                          pathIdx !== -1 && pathIdx === clampedReconStep - 1;
                        return (
                          <g key={`${r}-${c}`}>
                            <rect
                              x={c * 48 + 2}
                              y={r * 48 + 2}
                              width={44}
                              height={44}
                              rx={6}
                              fill={
                                ch === "#"
                                  ? "#1e293b"
                                  : isHead
                                    ? "rgba(250, 204, 21, 0.38)"
                                    : isVisible
                                      ? "rgba(52, 211, 153, 0.32)"
                                      : "#0f172a"
                              }
                              stroke={
                                isHead
                                  ? "#facc15"
                                  : isVisible
                                    ? "#34d399"
                                    : "rgba(51,65,85,0.45)"
                              }
                              strokeWidth={isHead ? 2.5 : isVisible ? 2 : 1}
                            />
                            {isVisible ? (
                              <text
                                x={c * 48 + 24}
                                y={r * 48 + 29}
                                textAnchor="middle"
                                fontSize={14}
                                fontFamily="monospace"
                                fontWeight="bold"
                                fill={isHead ? "#fef08a" : "#6ee7b7"}
                              >
                                {pathIdx}
                              </text>
                            ) : null}
                          </g>
                        );
                      }),
                  )}
                  {clampedReconStep > 1 ? (
                    <polyline
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity={0.85}
                      points={reconstructedView.mundanePath
                        .slice(0, clampedReconStep)
                        .map(([pr, pc]) => `${pc * 48 + 24},${pr * 48 + 24}`)
                        .join(" ")}
                    />
                  ) : null}
                  {clampedReconStep > 0 ? (
                    <circle
                      cx={reconstructedView.mundanePath[clampedReconStep - 1][1] * 48 + 24}
                      cy={reconstructedView.mundanePath[clampedReconStep - 1][0] * 48 + 24}
                      r={6}
                      fill="#facc15"
                      stroke="#0f172a"
                      strokeWidth={2}
                    />
                  ) : null}
                </svg>
              </div>
              <div className="flex flex-col justify-center gap-2 font-mono text-xs text-slate-300">
                <p className="text-sm font-semibold text-emerald-400">
                  Nivel 0 · Sala mundana &quot;{reconstructedView.roomName}&quot;
                </p>
                <p>
                  Ruta exacta: {reconstructedView.originGate} → {reconstructedView.destGate}
                </p>
                <p>
                  Longitud en celdas: {reconstructedView.totalCost} pasos (
                  {reconstructedView.mundanePath.length} casillas)
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex items-center justify-center rounded-xl border border-border bg-[#0c120e] p-4 lg:col-span-5">
                <svg
                  viewBox={`0 0 ${gridSize * 52} ${gridSize * 52}`}
                  className="max-h-72 w-full max-w-[280px]"
                >
                  {simulation.rooms[reconstructedView.roomName].recursiveGrid.map(
                    (row, r) =>
                      row.map((subName, c) => {
                        const seg = reconstructedView.segments.find(
                          (s) => s.r === r && s.c === c,
                        );
                        const isVisible =
                          seg !== undefined && seg.stepOrder <= clampedReconStep;
                        const isHead =
                          seg !== undefined && seg.stepOrder === clampedReconStep;
                        return (
                          <g
                            key={`${r}-${c}`}
                            className={seg ? "cursor-pointer" : undefined}
                            onClick={() => {
                              if (!seg) return;
                              resetDrillStack([
                                ...activeDrill,
                                {
                                  level: reconstructedView.level - 1,
                                  roomName: seg.roomName,
                                  originGate: makeGateKey(seg.entryDir, seg.entryIdx),
                                  destGate: makeGateKey(seg.exitDir, seg.exitIdx),
                                },
                              ]);
                            }}
                          >
                            <rect
                              x={c * 52 + 2}
                              y={r * 52 + 2}
                              width={48}
                              height={48}
                              rx={6}
                              fill={
                                isHead
                                  ? "rgba(250, 204, 21, 0.32)"
                                  : isVisible
                                    ? "rgba(56, 189, 248, 0.24)"
                                    : "#0f172a"
                              }
                              stroke={
                                isHead
                                  ? "#facc15"
                                  : isVisible
                                    ? "#38bdf8"
                                    : "rgba(51,65,85,0.4)"
                              }
                              strokeWidth={isHead ? 2.5 : isVisible ? 2 : 1}
                            />
                            <text
                              x={c * 52 + 26}
                              y={r * 52 + 28}
                              textAnchor="middle"
                              fontSize={15}
                              fontFamily="monospace"
                              fontWeight="bold"
                              fill={isHead ? "#fef08a" : getRoomColor(subName)}
                            >
                              {subName}
                            </text>
                            {isVisible && seg ? (
                              <text
                                x={c * 52 + 26}
                                y={r * 52 + 43}
                                textAnchor="middle"
                                fontSize={10}
                                fontFamily="monospace"
                                fill={isHead ? "#fde047" : "#94a3b8"}
                              >
                                #{seg.stepOrder}
                              </text>
                            ) : null}
                          </g>
                        );
                      }),
                  )}
                  {clampedReconStep > 1 ? (
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity={0.85}
                      points={reconstructedView.segments
                        .slice(0, clampedReconStep)
                        .map((s) => `${s.c * 52 + 26},${s.r * 52 + 26}`)
                        .join(" ")}
                    />
                  ) : null}
                  {clampedReconStep > 0 ? (
                    <circle
                      cx={reconstructedView.segments[clampedReconStep - 1].c * 52 + 26}
                      cy={reconstructedView.segments[clampedReconStep - 1].r * 52 + 26}
                      r={5.5}
                      fill="#facc15"
                      stroke="#0f172a"
                      strokeWidth={2}
                    />
                  ) : null}
                </svg>
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border border-border/80 bg-background/60 p-3 lg:col-span-7">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-border text-[11px] text-slate-400">
                    <tr>
                      <th className="py-1.5 pr-2">#</th>
                      <th className="py-1.5 pr-2">Subsala</th>
                      <th className="py-1.5 pr-2">Puertas</th>
                      <th className="py-1.5 pr-2 text-right">Coste interno</th>
                      <th className="py-1.5 text-right">Acumulado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 text-slate-300">
                    {reconstructedView.segments.map((seg) => {
                      const isActiveSeg = seg.stepOrder === clampedReconStep;
                      const isVisitedSeg = seg.stepOrder <= clampedReconStep;
                      return (
                        <tr
                          key={seg.stepOrder}
                          onClick={() =>
                            resetDrillStack([
                              ...activeDrill,
                              {
                                level: reconstructedView.level - 1,
                                roomName: seg.roomName,
                                originGate: makeGateKey(seg.entryDir, seg.entryIdx),
                                destGate: makeGateKey(seg.exitDir, seg.exitIdx),
                              },
                            ])
                          }
                          className={`cursor-pointer transition-colors hover:bg-code/10 ${
                            isActiveSeg
                              ? "bg-amber-400/15"
                              : !isVisitedSeg
                                ? "opacity-35"
                                : ""
                          }`}
                        >
                        <td className="py-1.5 pr-2 text-slate-400">{seg.stepOrder}</td>
                        <td className="py-1.5 pr-2 font-semibold text-code">
                          &quot;{seg.roomName}&quot; ({seg.r},{seg.c})
                        </td>
                        <td className="py-1.5 pr-2">
                          {seg.entryDir}:{seg.entryIdx} → {seg.exitDir}:{seg.exitIdx}
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          {seg.intraCost.toLocaleString("es-ES")}
                          {seg.stepOutCost > 0 ? " +1" : ""}
                        </td>
                        <td className="py-1.5 text-right text-star">
                          {seg.cumulativeCost.toLocaleString("es-ES")}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
