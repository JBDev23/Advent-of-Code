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

interface Day07VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type ViewMode = "dual" | "map" | "tree";
type RuleKind = "at" | "offset" | "between";
type DfsEventKind = "enter" | "cache_hit" | "resolve";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface Point2D {
  x: number;
  y: number;
}

type Rule =
  | { kind: "at"; key: string; x: number; y: number; raw: string }
  | {
      kind: "offset";
      key: string;
      dx: number;
      dy: number;
      ref: string;
      raw: string;
    }
  | {
      kind: "between";
      key: string;
      ref1: string;
      ref2: string;
      raw: string;
    };

interface Phase1Batch {
  stepIndex: number;
  lineStart: number;
  lineEnd: number;
  lastRule: Rule;
  rulesCount: number;
  cacheCount: number;
  atCount: number;
  offsetCount: number;
  betweenCount: number;
  loadedAtKeys: string[];
}

interface StackFrame {
  node: string;
  depth: number;
  ruleKind: RuleKind;
  waitingFor: string | null;
}

interface DfsEvent {
  stepIndex: number; // 0-based within Phase 2
  kind: DfsEventKind;
  node: string;
  depth: number;
  parent: string | null;
  rule: Rule;
  stackSnapshot: StackFrame[];
  coord: Point2D | null;
  refCoord1: Point2D | null;
  refCoord2: Point2D | null;
  formula: string;
  resolvedCountAfter: number;
  cacheHitsAfter: number;
}

interface TreeNodeInfo {
  id: string;
  rule: Rule;
  depth: number;
  parent: string | null;
  children: string[];
  coord: Point2D;
  /** Normalized [0..1] tidy tree coordinates */
  treeX: number;
  treeY: number;
  enterEventIndex: number | null;
  resolveEventIndex: number;
}

interface TreeEdge {
  from: string; // parent
  to: string; // child
  slot: "ref" | "ref1" | "ref2";
}

interface Bounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface SimulationData {
  totalLines: number;
  rules: Map<string, Rule>;
  initialCache: Map<string, Point2D>;
  atOrder: string[];
  phase1Batches: Phase1Batch[];
  phase1Steps: number;
  dfsEvents: DfsEvent[];
  phase2Steps: number;
  totalSteps: number;
  treeNodes: Map<string, TreeNodeInfo>;
  treeNodeList: TreeNodeInfo[];
  treeEdges: TreeEdge[];
  maxDepth: number;
  visitedSet: Set<string>;
  noiseAtKeys: string[];
  unusedRulesCount: number;
  answer: Point2D | null;
  boundsActive: Bounds2D;
  boundsAll: Bounds2D;
}

interface Snapshot {
  phase: "idle" | "phase1" | "phase2" | "done";
  parsedLinesCount: number;
  rulesCount: number;
  cacheCount: number;
  atCount: number;
  offsetCount: number;
  betweenCount: number;
  loadedAtSet: Set<string>;
  currentBatch: Phase1Batch | null;
  currentEvent: DfsEvent | null;
  callStack: StackFrame[];
  activeNode: string | null;
  resolvedNodes: Map<string, Point2D>;
  enteredNodes: Set<string>;
  hitNodes: Set<string>;
  resolvedTreeCount: number;
  cacheHitsCount: number;
}

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 650, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 180, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 40, batchSize: 3 },
  turbo: { label: "Turbo", intervalMs: 20, batchSize: 10 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

const RULE_META: Record<
  RuleKind,
  {
    label: string;
    short: string;
    fill: string;
    stroke: string;
    badge: string;
    text: string;
  }
> = {
  at: {
    label: "Ancla (at)",
    short: "at",
    fill: "#10b981",
    stroke: "#34d399",
    badge: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35",
    text: "text-emerald-300",
  },
  offset: {
    label: "Vector (offset)",
    short: "offset",
    fill: "#0ea5e9",
    stroke: "#38bdf8",
    badge: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/35",
    text: "text-sky-300",
  },
  between: {
    label: "Punto medio (between)",
    short: "between",
    fill: "#f59e0b",
    stroke: "#fbbf24",
    badge: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35",
    text: "text-amber-300",
  },
};

function formatSigned(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

function formatCoord(p: Point2D | null | undefined): string {
  if (!p) return "?, ?";
  return `${p.x}, ${p.y}`;
}

function computeBounds(points: Point2D[]): Bounds2D {
  if (points.length === 0) {
    return { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = Math.max(10, maxX - minX);
  const spanY = Math.max(10, maxY - minY);
  const padX = spanX * 0.1;
  const padY = spanY * 0.12;
  return {
    minX: minX - padX,
    maxX: maxX + padX,
    minY: minY - padY,
    maxY: maxY + padY,
  };
}

function parseLine(raw: string): Rule | null {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 4) {
    const [xStr, yStr] = parts[3].split(",");
    const x = Number.parseInt(xStr, 10);
    const y = Number.parseInt(yStr, 10);
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    return { kind: "at", key: parts[0], x, y, raw: raw.trim() };
  }
  if (parts.length === 5) {
    const [dxStr, dyStr] = parts[2].split(",");
    const dx = Number.parseInt(dxStr, 10);
    const dy = Number.parseInt(dyStr, 10);
    if (Number.isNaN(dx) || Number.isNaN(dy)) return null;
    return {
      kind: "offset",
      key: parts[0],
      dx,
      dy,
      ref: parts[4],
      raw: raw.trim(),
    };
  }
  if (parts.length === 6) {
    return {
      kind: "between",
      key: parts[0],
      ref1: parts[3],
      ref2: parts[5],
      raw: raw.trim(),
    };
  }
  return null;
}

function buildSimulation(raw: string | null): SimulationData {
  const emptyBounds: Bounds2D = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  if (!raw) {
    return {
      totalLines: 0,
      rules: new Map(),
      initialCache: new Map(),
      atOrder: [],
      phase1Batches: [],
      phase1Steps: 0,
      dfsEvents: [],
      phase2Steps: 0,
      totalSteps: 0,
      treeNodes: new Map(),
      treeNodeList: [],
      treeEdges: [],
      maxDepth: 0,
      visitedSet: new Set(),
      noiseAtKeys: [],
      unusedRulesCount: 0,
      answer: null,
      boundsActive: emptyBounds,
      boundsAll: emptyBounds,
    };
  }

  const rawLines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsedRules: Rule[] = [];
  for (const line of rawLines) {
    const r = parseLine(line);
    if (r) parsedRules.push(r);
  }

  // Phase 1: parse into rules & initial cache (exact Python semantics)
  const rules = new Map<string, Rule>();
  const initialCache = new Map<string, Point2D>();
  const atOrder: string[] = [];

  const batchSize =
    parsedRules.length <= 20 ? 1 : Math.max(1, Math.ceil(parsedRules.length / 24));
  const phase1Batches: Phase1Batch[] = [];

  let atCount = 0;
  let offsetCount = 0;
  let betweenCount = 0;

  for (let start = 0; start < parsedRules.length; start += batchSize) {
    const end = Math.min(parsedRules.length, start + batchSize);
    const loadedAtKeys: string[] = [];

    for (let i = start; i < end; i++) {
      const r = parsedRules[i];
      rules.set(r.key, r);
      if (r.kind === "at") {
        initialCache.set(r.key, { x: r.x, y: r.y });
        atOrder.push(r.key);
        loadedAtKeys.push(r.key);
        atCount++;
      } else if (r.kind === "offset") {
        offsetCount++;
      } else {
        betweenCount++;
      }
    }

    phase1Batches.push({
      stepIndex: phase1Batches.length,
      lineStart: start,
      lineEnd: end,
      lastRule: parsedRules[end - 1],
      rulesCount: rules.size,
      cacheCount: initialCache.size,
      atCount,
      offsetCount,
      betweenCount,
      loadedAtKeys,
    });
  }

  // Phase 2: exact DFS findShovel(cache, rules, "SHOVEL")
  const cache = new Map<string, Point2D>(initialCache);
  const dfsEvents: DfsEvent[] = [];
  const callStack: StackFrame[] = [];
  const treeNodes = new Map<string, TreeNodeInfo>();
  const treeEdges: TreeEdge[] = [];
  const visitedSet = new Set<string>();
  let resolvedCounter = 0;
  let cacheHitsCounter = 0;
  let maxDepth = 0;

  function findShovel(
    location: string,
    depth: number,
    parent: string | null,
    slot: "ref" | "ref1" | "ref2" | null,
  ): Point2D {
    maxDepth = Math.max(maxDepth, depth);
    visitedSet.add(location);
    const rule = rules.get(location)!;

    if (parent !== null && slot !== null) {
      treeEdges.push({ from: parent, to: location, slot });
    }

    if (cache.has(location)) {
      const coord = cache.get(location)!;
      cacheHitsCounter++;
      resolvedCounter++;

      const hitFrame: StackFrame = {
        node: location,
        depth,
        ruleKind: rule.kind,
        waitingFor: null,
      };
      const eventIndex = dfsEvents.length;
      dfsEvents.push({
        stepIndex: eventIndex,
        kind: "cache_hit",
        node: location,
        depth,
        parent,
        rule,
        stackSnapshot: [...callStack, hitFrame],
        coord,
        refCoord1: null,
        refCoord2: null,
        formula: `cache["${location}"] → (${coord.x}, ${coord.y})`,
        resolvedCountAfter: resolvedCounter,
        cacheHitsAfter: cacheHitsCounter,
      });

      if (!treeNodes.has(location)) {
        treeNodes.set(location, {
          id: location,
          rule,
          depth,
          parent,
          children: [],
          coord,
          treeX: 0.5,
          treeY: 0,
          enterEventIndex: null,
          resolveEventIndex: eventIndex,
        });
      }
      return coord;
    }

    const waitingInitial = rule.kind === "offset" ? rule.ref : rule.kind === "between" ? rule.ref1 : null;
    const frame: StackFrame = {
      node: location,
      depth,
      ruleKind: rule.kind,
      waitingFor: waitingInitial,
    };
    callStack.push(frame);

    const enterEventIndex = dfsEvents.length;
    dfsEvents.push({
      stepIndex: enterEventIndex,
      kind: "enter",
      node: location,
      depth,
      parent,
      rule,
      stackSnapshot: callStack.map((f) => ({ ...f })),
      coord: null,
      refCoord1: null,
      refCoord2: null,
      formula:
        rule.kind === "offset"
          ? `Necesita ${rule.ref} para sumar (${formatSigned(rule.dx)}, ${formatSigned(rule.dy)})`
          : rule.kind === "between"
            ? `Necesita ${rule.ref1} y ${rule.ref2} para el punto medio`
            : rule.raw,
      resolvedCountAfter: resolvedCounter,
      cacheHitsAfter: cacheHitsCounter,
    });

    let res: Point2D;
    let refCoord1: Point2D | null = null;
    let refCoord2: Point2D | null = null;
    let formula = "";
    const children: string[] = [];

    if (rule.kind === "at") {
      res = { x: rule.x, y: rule.y };
      formula = `(${res.x}, ${res.y})`;
    } else if (rule.kind === "offset") {
      children.push(rule.ref);
      const r1 = findShovel(rule.ref, depth + 1, location, "ref");
      refCoord1 = r1;
      res = { x: r1.x + rule.dx, y: r1.y + rule.dy };
      formula = `(${r1.x} ${formatSigned(rule.dx)}, ${r1.y} ${formatSigned(rule.dy)}) = (${res.x}, ${res.y})`;
    } else {
      children.push(rule.ref1, rule.ref2);
      const r1 = findShovel(rule.ref1, depth + 1, location, "ref1");
      frame.waitingFor = rule.ref2;
      const r2 = findShovel(rule.ref2, depth + 1, location, "ref2");
      refCoord1 = r1;
      refCoord2 = r2;
      res = {
        x: Math.floor((r1.x + r2.x) / 2),
        y: Math.floor((r1.y + r2.y) / 2),
      };
      formula = `((${r1.x}+${r2.x})//2, (${r1.y}+${r2.y})//2) = (${res.x}, ${res.y})`;
    }

    cache.set(location, res);
    resolvedCounter++;
    frame.waitingFor = null;

    const resolveEventIndex = dfsEvents.length;
    dfsEvents.push({
      stepIndex: resolveEventIndex,
      kind: "resolve",
      node: location,
      depth,
      parent,
      rule,
      stackSnapshot: callStack.map((f) => ({ ...f })),
      coord: res,
      refCoord1,
      refCoord2,
      formula,
      resolvedCountAfter: resolvedCounter,
      cacheHitsAfter: cacheHitsCounter,
    });

    callStack.pop();

    treeNodes.set(location, {
      id: location,
      rule,
      depth,
      parent,
      children,
      coord: res,
      treeX: 0.5,
      treeY: 0,
      enterEventIndex,
      resolveEventIndex,
    });

    return res;
  }

  let answer: Point2D | null = null;
  if (rules.has("SHOVEL")) {
    answer = findShovel("SHOVEL", 0, null, null);
  }

  // Assign tidy tree layout (leaf-order X, depth Y)
  if (treeNodes.has("SHOVEL")) {
    let leafCounter = 0;
    const rawX = new Map<string, number>();

    function layoutSubtree(id: string): number {
      const info = treeNodes.get(id)!;
      if (info.children.length === 0) {
        const x = leafCounter++;
        rawX.set(id, x);
        return x;
      }
      const childXs = info.children.map((cid) => layoutSubtree(cid));
      const avg = childXs.reduce((a, b) => a + b, 0) / childXs.length;
      rawX.set(id, avg);
      return avg;
    }

    layoutSubtree("SHOVEL");
    const maxLeaf = Math.max(1, leafCounter - 1);
    const denomDepth = Math.max(1, maxDepth);

    for (const [id, info] of treeNodes.entries()) {
      const rx = rawX.get(id) ?? 0;
      info.treeX = leafCounter <= 1 ? 0.5 : rx / maxLeaf;
      info.treeY = maxDepth === 0 ? 0.5 : info.depth / denomDepth;
    }
  }

  const treeNodeList = Array.from(treeNodes.values()).sort(
    (a, b) => a.depth - b.depth || a.treeX - b.treeX,
  );

  const noiseAtKeys: string[] = [];
  for (const key of initialCache.keys()) {
    if (!visitedSet.has(key)) {
      noiseAtKeys.push(key);
    }
  }

  const activeCoords = treeNodeList.map((n) => n.coord);
  const allCoords = [
    ...activeCoords,
    ...noiseAtKeys.map((k) => initialCache.get(k)!),
  ];

  return {
    totalLines: parsedRules.length,
    rules,
    initialCache,
    atOrder,
    phase1Batches,
    phase1Steps: phase1Batches.length,
    dfsEvents,
    phase2Steps: dfsEvents.length,
    totalSteps: phase1Batches.length + dfsEvents.length,
    treeNodes,
    treeNodeList,
    treeEdges,
    maxDepth,
    visitedSet,
    noiseAtKeys,
    unusedRulesCount: Math.max(0, rules.size - visitedSet.size),
    answer,
    boundsActive: computeBounds(activeCoords),
    boundsAll: computeBounds(allCoords),
  };
}

function buildSnapshot(sim: SimulationData, cursor: number): Snapshot {
  if (cursor <= 0 || sim.totalSteps === 0) {
    return {
      phase: "idle",
      parsedLinesCount: 0,
      rulesCount: 0,
      cacheCount: 0,
      atCount: 0,
      offsetCount: 0,
      betweenCount: 0,
      loadedAtSet: new Set(),
      currentBatch: null,
      currentEvent: null,
      callStack: [],
      activeNode: null,
      resolvedNodes: new Map(),
      enteredNodes: new Set(),
      hitNodes: new Set(),
      resolvedTreeCount: 0,
      cacheHitsCount: 0,
    };
  }

  // Phase 1
  if (cursor <= sim.phase1Steps) {
    const batchIdx = cursor - 1;
    const batch = sim.phase1Batches[batchIdx];
    const loadedAtSet = new Set<string>();
    for (let i = 0; i <= batchIdx; i++) {
      for (const k of sim.phase1Batches[i].loadedAtKeys) {
        loadedAtSet.add(k);
      }
    }
    return {
      phase: "phase1",
      parsedLinesCount: batch.lineEnd,
      rulesCount: batch.rulesCount,
      cacheCount: batch.cacheCount,
      atCount: batch.atCount,
      offsetCount: batch.offsetCount,
      betweenCount: batch.betweenCount,
      loadedAtSet,
      currentBatch: batch,
      currentEvent: null,
      callStack: [],
      activeNode: null,
      resolvedNodes: new Map(),
      enteredNodes: new Set(),
      hitNodes: new Set(),
      resolvedTreeCount: 0,
      cacheHitsCount: 0,
    };
  }

  // Phase 2 or Done
  const lastBatch = sim.phase1Batches[sim.phase1Batches.length - 1];
  const loadedAtSet = new Set<string>(sim.initialCache.keys());
  const eventCount = Math.min(sim.phase2Steps, cursor - sim.phase1Steps);
  const currentEvent = eventCount > 0 ? sim.dfsEvents[eventCount - 1] : null;
  const isDone = cursor >= sim.totalSteps;

  const resolvedNodes = new Map<string, Point2D>();
  const enteredNodes = new Set<string>();
  const hitNodes = new Set<string>();

  for (let i = 0; i < eventCount; i++) {
    const ev = sim.dfsEvents[i];
    if (ev.kind === "enter") {
      enteredNodes.add(ev.node);
    } else if (ev.kind === "cache_hit") {
      hitNodes.add(ev.node);
      if (ev.coord) resolvedNodes.set(ev.node, ev.coord);
    } else if (ev.kind === "resolve") {
      enteredNodes.add(ev.node);
      if (ev.coord) resolvedNodes.set(ev.node, ev.coord);
    }
  }

  const callStack = isDone
    ? []
    : currentEvent
      ? currentEvent.stackSnapshot
      : [];

  return {
    phase: isDone ? "done" : "phase2",
    parsedLinesCount: lastBatch ? lastBatch.lineEnd : sim.totalLines,
    rulesCount: sim.rules.size,
    cacheCount: sim.initialCache.size + (currentEvent ? currentEvent.resolvedCountAfter - currentEvent.cacheHitsAfter : 0),
    atCount: lastBatch ? lastBatch.atCount : 0,
    offsetCount: lastBatch ? lastBatch.offsetCount : 0,
    betweenCount: lastBatch ? lastBatch.betweenCount : 0,
    loadedAtSet,
    currentBatch: lastBatch ?? null,
    currentEvent,
    callStack,
    activeNode: currentEvent ? currentEvent.node : null,
    resolvedNodes,
    enteredNodes,
    hitNodes,
    resolvedTreeCount: currentEvent ? currentEvent.resolvedCountAfter : 0,
    cacheHitsCount: currentEvent ? currentEvent.cacheHitsAfter : 0,
  };
}

function getLineageSet(sim: SimulationData, nodeId: string | null): Set<string> {
  const set = new Set<string>();
  if (!nodeId || !sim.treeNodes.has(nodeId)) return set;

  // Ancestors up to SHOVEL
  let curr: string | null = nodeId;
  while (curr) {
    set.add(curr);
    curr = sim.treeNodes.get(curr)?.parent ?? null;
  }

  // Direct children & subtree
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    set.add(id);
    const info = sim.treeNodes.get(id);
    if (info) {
      for (const c of info.children) {
        if (!set.has(c)) stack.push(c);
      }
    }
  }
  return set;
}

export function Day07Viz({ datasets }: Day07VizProps) {
  const baseId = useId();
  const hasExample = Boolean(datasets.example);
  const hasInput = Boolean(datasets.input);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>(
    hasExample ? "example" : "input",
  );
  const [viewMode, setViewMode] = useState<ViewMode>("dual");
  const [speedKey, setSpeedKey] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [showNoise, setShowNoise] = useState<boolean>(true);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const treeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapHitTargetsRef = useRef<{ id: string; x: number; y: number; r: number }[]>([]);
  const treeHitTargetsRef = useRef<{ id: string; x: number; y: number; r: number }[]>([]);
  const [canvasTick, setCanvasTick] = useState(0);

  const rawData = datasetKey === "example" ? datasets.example : datasets.input;
  const sim = useMemo(() => buildSimulation(rawData), [rawData]);
  const snap = useMemo(() => buildSnapshot(sim, cursor), [sim, cursor]);

  const isSmall = sim.treeNodeList.length <= 20;
  const isFinished = cursor >= sim.totalSteps && sim.totalSteps > 0;
  const isPhase1 = cursor <= sim.phase1Steps;
  const speedConfig = SPEED_CONFIGS[speedKey];

  const focusNodeId = selectedNode ?? hoveredNode ?? snap.activeNode ?? (isFinished ? "SHOVEL" : null);
  const lineageSet = useMemo(
    () => getLineageSet(sim, selectedNode ?? hoveredNode),
    [sim, selectedNode, hoveredNode],
  );

  // Playback loop
  useEffect(() => {
    if (!isPlaying) return;
    if (cursor >= sim.totalSteps) {
      const stopTimer = setTimeout(() => setIsPlaying(false), 0);
      return () => clearTimeout(stopTimer);
    }

    const timer = setInterval(() => {
      setCursor((prev) => {
        const next = Math.min(sim.totalSteps, prev + speedConfig.batchSize);
        if (next >= sim.totalSteps) {
          setIsPlaying(false);
        }
        return next;
      });
    }, speedConfig.intervalMs);

    return () => clearInterval(timer);
  }, [isPlaying, cursor, sim.totalSteps, speedConfig]);

  // ResizeObserver for crisp HiDPI canvases when switching viewMode or resizing window
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setCanvasTick((t) => t + 1);
    });
    if (mapCanvasRef.current) observer.observe(mapCanvasRef.current);
    if (treeCanvasRef.current) observer.observe(treeCanvasRef.current);
    return () => observer.disconnect();
  }, [viewMode]);

  // Draw 2D Volcanic Map (Option 1)
  useEffect(() => {
    if (viewMode !== "map" && viewMode !== "dual") return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Background volcanic slate
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, "#101b30");
    bgGrad.addColorStop(1, "#0c120e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const padLeft = 48;
    const padRight = 22;
    const padTop = 24;
    const padBottom = 32;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(40, h - padTop - padBottom);

    const bounds = showNoise && sim.noiseAtKeys.length > 0 ? sim.boundsAll : sim.boundsActive;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);

    // Preserve aspect ratio gently while fitting plot
    const scale = Math.min(plotW / spanX, plotH / spanY);
    const offsetX = padLeft + (plotW - spanX * scale) / 2;
    const offsetY = padTop + (plotH - spanY * scale) / 2;

    const toX = (x: number) => offsetX + (x - bounds.minX) * scale;
    const toY = (y: number) => offsetY + (bounds.maxY - y) * scale; // Y grows upward like Cartesian map

    // Topographic grid lines
    const gridCols = 5;
    const gridRows = 4;
    ctx.strokeStyle = "rgba(51, 65, 85, 0.35)";
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "rgba(148, 163, 184, 0.65)";

    for (let i = 0; i <= gridCols; i++) {
      const valX = bounds.minX + (spanX * i) / gridCols;
      const px = toX(valX);
      ctx.beginPath();
      ctx.moveTo(px, padTop);
      ctx.lineTo(px, h - padBottom);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText(String(Math.round(valX)), px, h - 12);
    }

    for (let j = 0; j <= gridRows; j++) {
      const valY = bounds.minY + (spanY * j) / gridRows;
      const py = toY(valY);
      ctx.beginPath();
      ctx.moveTo(padLeft, py);
      ctx.lineTo(w - padRight, py);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round(valY)), padLeft - 7, py + 3);
    }

    const targets: { id: string; x: number; y: number; r: number }[] = [];
    const hasHighlight = lineageSet.size > 0;

    // 1. Noise "at" anchors (dimmed)
    if (showNoise) {
      for (const key of sim.noiseAtKeys) {
        if (!snap.loadedAtSet.has(key)) continue;
        const p = sim.initialCache.get(key);
        if (!p) continue;
        const px = toX(p.x);
        const py = toY(p.y);
        ctx.beginPath();
        ctx.arc(px, py, isSmall ? 4.5 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(100, 116, 139, 0.32)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }

    // 2. Relevant "at" anchors loaded in Phase 1 (before they are hit in Phase 2)
    for (const info of sim.treeNodeList) {
      if (info.rule.kind !== "at") continue;
      if (!snap.loadedAtSet.has(info.id)) continue;
      if (snap.resolvedNodes.has(info.id)) continue;
      const px = toX(info.coord.x);
      const py = toY(info.coord.y);
      ctx.beginPath();
      ctx.arc(px, py, isSmall ? 5.5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(16, 185, 129, 0.35)";
      ctx.fill();
      ctx.strokeStyle = "rgba(52, 211, 153, 0.7)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (isSmall) {
        ctx.fillStyle = "rgba(167, 243, 208, 0.8)";
        ctx.textAlign = "left";
        ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(info.id, px + 8, py - 4);
      }
    }

    // 3. Resolved geometry: offset vectors & between midpoint segments
    for (const info of sim.treeNodeList) {
      const coord = snap.resolvedNodes.get(info.id);
      if (!coord) continue;
      const inLineage = !hasHighlight || lineageSet.has(info.id);
      const isCurrent = snap.activeNode === info.id && snap.currentEvent?.kind === "resolve";
      const isSelected = selectedNode === info.id || hoveredNode === info.id;

      if (info.rule.kind === "offset") {
        const refCoord = snap.resolvedNodes.get(info.rule.ref);
        if (!refCoord) continue;
        const x1 = toX(refCoord.x);
        const y1 = toY(refCoord.y);
        const x2 = toX(coord.x);
        const y2 = toY(coord.y);

        ctx.save();
        ctx.strokeStyle = isCurrent || isSelected
          ? "#38bdf8"
          : inLineage
            ? "rgba(56, 189, 248, 0.62)"
            : "rgba(56, 189, 248, 0.12)";
        ctx.lineWidth = isCurrent || isSelected ? 2.4 : isSmall ? 1.8 : 1.15;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Arrowhead
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const dist = Math.hypot(x2 - x1, y2 - y1);
        if (dist > 8) {
          const headLen = isCurrent || isSelected ? 8 : isSmall ? 7 : 5;
          ctx.fillStyle = ctx.strokeStyle;
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(
            x2 - headLen * Math.cos(angle - Math.PI / 6),
            y2 - headLen * Math.sin(angle - Math.PI / 6),
          );
          ctx.lineTo(
            x2 - headLen * Math.cos(angle + Math.PI / 6),
            y2 - headLen * Math.sin(angle + Math.PI / 6),
          );
          ctx.closePath();
          ctx.fill();
        }

        if ((isSmall || isCurrent || isSelected) && dist > 20) {
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillStyle = "#7dd3fc";
          ctx.textAlign = "center";
          ctx.fillText(
            `${formatSigned(info.rule.dx)},${formatSigned(info.rule.dy)}`,
            mx,
            my - 6,
          );
        }
        ctx.restore();
      } else if (info.rule.kind === "between") {
        const c1 = snap.resolvedNodes.get(info.rule.ref1);
        const c2 = snap.resolvedNodes.get(info.rule.ref2);
        if (!c1 || !c2) continue;
        const x1 = toX(c1.x);
        const y1 = toY(c1.y);
        const x2 = toX(c2.x);
        const y2 = toY(c2.y);

        ctx.save();
        ctx.setLineDash(isCurrent || isSelected ? [5, 3] : [3, 3]);
        ctx.strokeStyle = isCurrent || isSelected
          ? "#fbbf24"
          : inLineage
            ? "rgba(251, 191, 36, 0.5)"
            : "rgba(251, 191, 36, 0.1)";
        ctx.lineWidth = isCurrent || isSelected ? 2.2 : isSmall ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Resolved nodes
    const pendingLabels: {
      px: number;
      py: number;
      r: number;
      label: string;
      isShovel: boolean;
      priority: number;
    }[] = [];

    for (const info of sim.treeNodeList) {
      const coord = snap.resolvedNodes.get(info.id);
      if (!coord) continue;
      const px = toX(coord.x);
      const py = toY(coord.y);
      const isShovel = info.id === "SHOVEL";
      const isCurrent = snap.activeNode === info.id;
      const isSelected = selectedNode === info.id || hoveredNode === info.id;
      const inLineage = !hasHighlight || lineageSet.has(info.id);

      const baseR = isShovel ? (isSmall ? 8 : 6.5) : isSmall ? 5.5 : 3.4;
      const r = isCurrent || isSelected ? baseR + 2 : baseR;
      targets.push({ id: info.id, x: px, y: py, r: Math.max(10, r + 5) });

      ctx.save();
      if (!inLineage && !isShovel) {
        ctx.globalAlpha = 0.22;
      }

      if (isShovel) {
        // Golden beacon rings for SHOVEL
        ctx.beginPath();
        ctx.arc(px, py, r + 9, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, r + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.7)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (isCurrent || isSelected) {
        ctx.beginPath();
        ctx.arc(px, py, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle =
          info.rule.kind === "at"
            ? "rgba(52, 211, 153, 0.8)"
            : info.rule.kind === "offset"
              ? "rgba(56, 189, 248, 0.8)"
              : "rgba(251, 191, 36, 0.8)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = isShovel ? "#fbbf24" : RULE_META[info.rule.kind].fill;
      ctx.fill();
      ctx.strokeStyle = isShovel ? "#fef3c7" : "#0f1511";
      ctx.lineWidth = isShovel ? 2 : 1.2;
      ctx.stroke();

      if (isSmall || isShovel || isCurrent || isSelected) {
        pendingLabels.push({
          px,
          py,
          r,
          label: isShovel ? `★ SHOVEL (${coord.x},${coord.y})` : info.id,
          isShovel,
          priority: isSelected ? 3 : isShovel ? 2 : isCurrent ? 1 : 0,
        });
      }

      ctx.restore();
    }

    // 5. Labels on top of all dots & lines (SHOVEL and selected/hovered last)
    pendingLabels.sort((a, b) => a.priority - b.priority);
    for (const item of pendingLabels) {
      ctx.save();
      ctx.font = item.isShovel
        ? "700 11px ui-monospace, SFMono-Regular, Menlo, monospace"
        : "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const textW = ctx.measureText(item.label).width;
      const padH = 5;
      const boxW = textW + padH * 2;
      const boxH = 18;
      let lx = item.px + item.r + 6;
      if (lx + boxW > w - 8) {
        lx = Math.max(8, item.px - item.r - 6 - boxW);
      }
      const ly = Math.max(
        padTop + 4,
        Math.min(h - padBottom - boxH - 2, item.py - boxH / 2),
      );

      ctx.fillStyle = "rgba(9, 14, 26, 0.92)";
      ctx.strokeStyle = item.isShovel
        ? "rgba(251, 191, 36, 0.7)"
        : "rgba(71, 85, 105, 0.85)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(lx, ly, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = item.isShovel ? "#fde68a" : "#e2e8f0";
      ctx.fillText(item.label, lx + padH, ly + 12.5);
      ctx.restore();
    }

    mapHitTargetsRef.current = targets;
    ctx.restore();
  }, [
    viewMode,
    sim,
    snap,
    showNoise,
    isSmall,
    selectedNode,
    hoveredNode,
    lineageSet,
    canvasTick,
  ]);

  // Draw DFS Dependency Tree (Option 2)
  useEffect(() => {
    if (viewMode !== "tree" && viewMode !== "dual") return;
    const canvas = treeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, "#0e172a");
    bgGrad.addColorStop(1, "#0c120e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const padX = isSmall ? 54 : 24;
    const padTop = 34;
    const padBottom = 26;
    const plotW = Math.max(40, w - padX * 2);
    const plotH = Math.max(40, h - padTop - padBottom);

    const toX = (nx: number) => padX + nx * plotW;
    const toY = (ny: number) => padTop + ny * plotH;

    // Subtle horizontal depth guides
    const depthStep = sim.maxDepth > 10 ? 4 : 1;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    for (let d = 0; d <= sim.maxDepth; d += depthStep) {
      const py = toY(sim.maxDepth === 0 ? 0.5 : d / sim.maxDepth);
      ctx.strokeStyle = "rgba(51, 65, 85, 0.24)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX - 8, py);
      ctx.lineTo(w - 14, py);
      ctx.stroke();
      ctx.fillStyle = "rgba(100, 116, 139, 0.65)";
      ctx.textAlign = "left";
      ctx.fillText(`d=${d}`, 6, py + 3);
    }

    const stackSet = new Set(snap.callStack.map((f) => f.node));
    const hasHighlight = lineageSet.size > 0;
    const targets: { id: string; x: number; y: number; r: number }[] = [];

    // 1. Edges
    for (const edge of sim.treeEdges) {
      const pInfo = sim.treeNodes.get(edge.from);
      const cInfo = sim.treeNodes.get(edge.to);
      if (!pInfo || !cInfo) continue;

      const x1 = toX(pInfo.treeX);
      const y1 = toY(pInfo.treeY);
      const x2 = toX(cInfo.treeX);
      const y2 = toY(cInfo.treeY);

      const childResolved = snap.resolvedNodes.has(cInfo.id);
      const childEntered = snap.enteredNodes.has(cInfo.id) || snap.hitNodes.has(cInfo.id);
      const onActiveStack = stackSet.has(pInfo.id) && stackSet.has(cInfo.id);
      const inLineage = !hasHighlight || (lineageSet.has(pInfo.id) && lineageSet.has(cInfo.id));

      ctx.save();
      if (!inLineage && !onActiveStack) {
        ctx.globalAlpha = 0.16;
      }

      if (onActiveStack) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = isSmall ? 2.6 : 2;
      } else if (childResolved) {
        ctx.strokeStyle =
          pInfo.rule.kind === "offset"
            ? "rgba(56, 189, 248, 0.62)"
            : "rgba(251, 191, 36, 0.58)";
        ctx.lineWidth = isSmall ? 2 : 1.2;
      } else if (childEntered) {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.2;
      } else {
        ctx.strokeStyle = "rgba(51, 65, 85, 0.25)";
        ctx.lineWidth = 0.8;
      }

      const midY = (y1 + y2) / 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(x1, midY, x2, midY, x2, y2);
      ctx.stroke();

      // Small upward flow arrow when child just returned to parent
      if (
        snap.activeNode === cInfo.id &&
        (snap.currentEvent?.kind === "resolve" || snap.currentEvent?.kind === "cache_hit")
      ) {
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.bezierCurveTo(x2, midY, x1, midY, x1, y1);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 2. Nodes
    const pendingTreeLabels: {
      px: number;
      py: number;
      r: number;
      label: string;
      isShovel: boolean;
      priority: number;
    }[] = [];

    for (const info of sim.treeNodeList) {
      const px = toX(info.treeX);
      const py = toY(info.treeY);
      const isShovel = info.id === "SHOVEL";
      const isResolved = snap.resolvedNodes.has(info.id);
      const isInStack = stackSet.has(info.id);
      const isCurrent = snap.activeNode === info.id;
      const isSelected = selectedNode === info.id || hoveredNode === info.id;
      const inLineage = !hasHighlight || lineageSet.has(info.id);

      const baseR = isShovel ? (isSmall ? 14 : 6.5) : isSmall ? 11 : 3.2;
      const r = isCurrent || isSelected ? baseR + 1.8 : baseR;
      targets.push({ id: info.id, x: px, y: py, r: Math.max(9, r + 4) });

      ctx.save();
      if (!inLineage && !isInStack && !isShovel) {
        ctx.globalAlpha = 0.2;
      }

      // Outer pulse ring for active stack / current node
      if (isCurrent || isSelected) {
        ctx.beginPath();
        ctx.arc(px, py, r + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = isShovel
          ? "#fde68a"
          : isResolved
            ? "#34d399"
            : "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (isInStack) {
        ctx.beginPath();
        ctx.arc(px, py, r + 3, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);

      if (isResolved) {
        ctx.fillStyle = isShovel ? "#fbbf24" : RULE_META[info.rule.kind].fill;
        ctx.fill();
        ctx.strokeStyle = isShovel ? "#fef3c7" : "#0f1511";
        ctx.lineWidth = isShovel ? 2 : 1.1;
        ctx.stroke();
      } else if (isInStack) {
        ctx.fillStyle = "#172554";
        ctx.fill();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (info.rule.kind === "at" && snap.loadedAtSet.has(info.id)) {
        ctx.fillStyle = "rgba(16, 185, 129, 0.25)";
        ctx.fill();
        ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#0f172a";
        ctx.fill();
        ctx.strokeStyle = "rgba(71, 85, 105, 0.5)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (isSmall) {
        ctx.textAlign = "center";
        ctx.font = "700 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillStyle = isResolved ? "#0f1511" : "#e2e8f0";
        ctx.fillText(isShovel ? "★" : info.id, px, py + 3.5);

        // Node name & status underneath/above
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillStyle = isShovel ? "#fde68a" : "#cbd5e1";
        if (isShovel) {
          ctx.fillText("SHOVEL", px, py - r - 6);
        }
        const coord = snap.resolvedNodes.get(info.id);
        if (coord) {
          ctx.fillStyle = "#94a3b8";
          ctx.fillText(`(${coord.x},${coord.y})`, px, py + r + 13);
        } else if (isInStack) {
          ctx.fillStyle = "#7dd3fc";
          ctx.fillText("?", px, py + r + 13);
        }
      } else if (isShovel || isCurrent || isSelected) {
        pendingTreeLabels.push({
          px,
          py,
          r,
          label: isShovel
            ? "★ SHOVEL"
            : `${info.id}${isResolved ? ` (${info.coord.x},${info.coord.y})` : " (?)"}`,
          isShovel,
          priority: isSelected ? 3 : isShovel ? 2 : 1,
        });
      }

      ctx.restore();
    }

    // 3. Tree labels on top of all nodes & edges
    pendingTreeLabels.sort((a, b) => a.priority - b.priority);
    for (const item of pendingTreeLabels) {
      ctx.save();
      ctx.font = "700 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const textW = ctx.measureText(item.label).width;
      const padH = 5;
      const boxW = textW + padH * 2;
      const boxH = 18;
      let lx = item.px + item.r + 6;
      if (lx + boxW > w - 8) {
        lx = Math.max(8, item.px - item.r - 6 - boxW);
      }
      const ly = Math.max(6, Math.min(h - boxH - 6, item.py - boxH / 2));

      ctx.fillStyle = "rgba(9, 14, 26, 0.92)";
      ctx.strokeStyle = item.isShovel
        ? "rgba(251, 191, 36, 0.7)"
        : "rgba(71, 85, 105, 0.85)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(lx, ly, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = item.isShovel ? "#fde68a" : "#e2e8f0";
      ctx.fillText(item.label, lx + padH, ly + 12.5);
      ctx.restore();
    }

    treeHitTargetsRef.current = targets;
    ctx.restore();
  }, [
    viewMode,
    sim,
    snap,
    isSmall,
    selectedNode,
    hoveredNode,
    lineageSet,
    canvasTick,
  ]);

  function findHitNode(
    e: MouseEvent<HTMLCanvasElement>,
    targets: { id: string; x: number; y: number; r: number }[],
  ): string | null {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const t of targets) {
      const d = Math.hypot(mx - t.x, my - t.y);
      if (d <= t.r && d < bestDist) {
        bestDist = d;
        bestId = t.id;
      }
    }
    return bestId;
  }

  function handleCanvasClick(
    e: MouseEvent<HTMLCanvasElement>,
    source: "map" | "tree",
  ) {
    const hit = findHitNode(
      e,
      source === "map" ? mapHitTargetsRef.current : treeHitTargetsRef.current,
    );
    setSelectedNode((prev) => (hit && prev === hit ? null : hit));
  }

  function handleCanvasMove(
    e: MouseEvent<HTMLCanvasElement>,
    source: "map" | "tree",
  ) {
    const hit = findHitNode(
      e,
      source === "map" ? mapHitTargetsRef.current : treeHitTargetsRef.current,
    );
    setHoveredNode(hit);
  }

  function handleSelectDataset(next: DatasetKey) {
    setDatasetKey(next);
    setCursor(0);
    setIsPlaying(false);
    setSelectedNode(null);
    setHoveredNode(null);
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setSelectedNode(null);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(sim.totalSteps, prev + 1));
  }

  function handleNextResolve() {
    setIsPlaying(false);
    if (cursor < sim.phase1Steps) {
      setCursor(sim.phase1Steps);
      return;
    }
    const startIdx = Math.max(0, cursor - sim.phase1Steps);
    for (let i = startIdx; i < sim.dfsEvents.length; i++) {
      if (sim.dfsEvents[i].kind === "resolve" || sim.dfsEvents[i].kind === "cache_hit") {
        setCursor(sim.phase1Steps + i + 1);
        return;
      }
    }
    setCursor(sim.totalSteps);
  }

  function handleJumpPhase2() {
    setIsPlaying(false);
    setCursor(sim.phase1Steps);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(sim.totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setSelectedNode(null);
    setCursor(0);
  }

  const inspectedInfo = focusNodeId ? sim.treeNodes.get(focusNodeId) ?? null : null;
  const inspectedCoord = focusNodeId ? snap.resolvedNodes.get(focusNodeId) ?? null : null;

  const progressPct =
    sim.totalSteps > 0 ? Math.round((cursor / sim.totalSteps) * 100) : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Barra superior: Datasets, Velocidad, Controles y Stepper de Fases */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Selector de dataset */}
          <div
            role="group"
            aria-label="Seleccionar conjunto de datos"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/70 p-1"
          >
            {hasExample ? (
              <button
                type="button"
                aria-pressed={datasetKey === "example"}
                onClick={() => handleSelectDataset("example")}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === "example"
                    ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Ejemplo (8 reglas)
              </button>
            ) : null}
            {hasInput ? (
              <button
                type="button"
                aria-pressed={datasetKey === "input"}
                onClick={() => handleSelectDataset("input")}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === "input"
                    ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Sintético ({NUMBER_FORMATTER.format(datasets.input?.split("\n").length ?? 0)} líneas)
              </button>
            ) : null}
          </div>

          {/* Velocidad */}
          <div
            role="group"
            aria-label="Velocidad de reproducción"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/70 p-1 font-mono text-xs"
          >
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={speedKey === key}
                onClick={() => setSpeedKey(key)}
                className={`rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  speedKey === key
                    ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-border"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIGS[key].label}
              </button>
            ))}
          </div>
        </div>

        {/* Controles de reproducción + Stepper de fases */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-code px-4 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true">{isPlaying ? "⏸" : isFinished ? "↻" : "▶"}</span>
              <span>{isPlaying ? "Pausar" : isFinished ? "Repetir" : "Iniciar"}</span>
            </button>

            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1">
              <button
                type="button"
                onClick={handleStep}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Paso +1
              </button>
              <button
                type="button"
                onClick={handleNextResolve}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-amber-300 transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. resuelto
              </button>
              <button
                type="button"
                onClick={handleJumpEnd}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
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
              <span>rules &amp; cache</span>
              <span className="text-[11px] text-slate-400">
                {NUMBER_FORMATTER.format(snap.parsedLinesCount)}/
                {NUMBER_FORMATTER.format(sim.totalLines)}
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
              <span>findShovel(&quot;SHOVEL&quot;)</span>
              <span className="text-[11px] text-slate-400">
                {snap.resolvedTreeCount}/{sim.treeNodeList.length}
              </span>
            </button>
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="flex items-center gap-3">
          <progress
            aria-label="Progreso de la simulación"
            value={cursor}
            max={Math.max(1, sim.totalSteps)}
            className="aoc-progress h-2 w-full flex-1"
          />
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
            Paso {NUMBER_FORMATTER.format(cursor)} /{" "}
            {NUMBER_FORMATTER.format(sim.totalSteps)} ({progressPct}%)
          </span>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] text-slate-400">
            len(rules) / ruido ignorado
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {NUMBER_FORMATTER.format(snap.rulesCount)}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              reglas
            </span>
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-500">
            {sim.unusedRulesCount > 0
              ? `${NUMBER_FORMATTER.format(sim.unusedRulesCount)} sin tocar (${Math.round((sim.unusedRulesCount / Math.max(1, sim.rules.size)) * 100)}%)`
              : "Todas relevantes"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] text-slate-400">
            Resueltos / cache hits
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-300">
            {snap.resolvedTreeCount}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {sim.treeNodeList.length} nodos
            </span>
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-500">
            {snap.cacheHitsCount} hits directos en cache (at)
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] text-slate-400">
            Pila recursiva (depth)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-sky-300">
            {snap.callStack.length}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / máx {sim.maxDepth + 1}
            </span>
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            {snap.phase === "idle"
              ? "Pulsa Iniciar"
              : snap.phase === "phase1"
                ? "Parseando líneas..."
                : snap.phase === "done"
                  ? "Pila vacía · completado"
                  : snap.currentEvent?.kind === "enter"
                    ? `Bajando → ${snap.currentEvent.node}`
                    : snap.currentEvent?.kind === "cache_hit"
                      ? `Hit en cache → ${snap.currentEvent.node}`
                      : `Subiendo ← ${snap.currentEvent?.node}`}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 transition-colors ${
            isFinished
              ? "border-star/50 bg-star/10"
              : "border-border bg-surface"
          }`}
        >
          <p className="truncate font-mono text-[11px] text-slate-400">
            SHOVEL (resultado)
          </p>
          <p
            className={`mt-1 truncate font-mono text-xl font-bold tabular-nums ${
              isFinished ? "text-star" : "text-slate-500"
            }`}
          >
            {isFinished && sim.answer ? `${sim.answer.x},${sim.answer.y}` : "?, ?"}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            {isFinished
              ? "cache['SHOVEL'] resuelto"
              : "Esperando retorno raíz"}
          </p>
        </div>
      </div>

      {/* Zona principal: Visor (Mapa 2D / Árbol DFS / Dual) + Panel lateral (Call Stack + Código + Inspector) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Columna izquierda: Visor gráfico */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {viewMode === "dual"
                  ? "Vista Dual · Mapa 2D Volcánico + Árbol DFS"
                  : viewMode === "map"
                    ? "Mapa 2D Volcánico (Coordenadas y Triangulación)"
                    : "Árbol de Dependencias Recursivo (findShovel)"}
              </h3>
              <p className="text-xs text-slate-400">
                Haz clic en cualquier nodo para fijar e inspeccionar su linaje en ambas vistas
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {viewMode !== "tree" && sim.noiseAtKeys.length > 0 ? (
                <button
                  type="button"
                  aria-pressed={showNoise}
                  onClick={() => setShowNoise((prev) => !prev)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                    showNoise
                      ? "border-slate-500/60 bg-slate-800/80 text-slate-200"
                      : "border-border bg-background/60 text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {showNoise ? "Ruido: visible" : "Ruido: oculto"}
                </button>
              ) : null}

              {/* Toggle de vista (Opción 1 / Opción 2 / Dual) */}
              <div
                role="group"
                aria-label="Modo de visualización"
                className="inline-flex items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
              >
                {(
                  [
                    { key: "dual", label: "Dual" },
                    { key: "map", label: "Mapa 2D" },
                    { key: "tree", label: "Árbol DFS" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={viewMode === item.key}
                    onClick={() => setViewMode(item.key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                      viewMode === item.key
                        ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Contenedor de los canvas */}
          <div
            className={`grid gap-3 ${
              viewMode === "dual" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
            }`}
          >
            {viewMode === "map" || viewMode === "dual" ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                {viewMode === "dual" ? (
                  <div className="flex items-center justify-between gap-2 px-1 font-mono text-[11px] text-slate-400">
                    <span className="truncate">Mapa 2D · Terreno (x, y)</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {snap.resolvedNodes.size} pts
                    </span>
                  </div>
                ) : null}
                <div className="relative overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
                  <canvas
                    ref={mapCanvasRef}
                    onClick={(e) => handleCanvasClick(e, "map")}
                    onMouseMove={(e) => handleCanvasMove(e, "map")}
                    onMouseLeave={() => setHoveredNode(null)}
                    aria-label="Mapa 2D de coordenadas y triangulación de SHOVEL"
                    className={`block w-full cursor-crosshair ${
                      viewMode === "dual" ? "h-[360px] xl:h-[420px]" : "h-[440px]"
                    }`}
                  />
                </div>
              </div>
            ) : null}

            {viewMode === "tree" || viewMode === "dual" ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                {viewMode === "dual" ? (
                  <div className="flex items-center justify-between gap-2 px-1 font-mono text-[11px] text-slate-400">
                    <span className="truncate">Árbol DFS · Bajada → Subida</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      prof. {sim.maxDepth}
                    </span>
                  </div>
                ) : null}
                <div className="relative overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
                  <canvas
                    ref={treeCanvasRef}
                    onClick={(e) => handleCanvasClick(e, "tree")}
                    onMouseMove={(e) => handleCanvasMove(e, "tree")}
                    onMouseLeave={() => setHoveredNode(null)}
                    aria-label="Árbol de dependencias recursivo de findShovel"
                    className={`block w-full cursor-pointer ${
                      viewMode === "dual" ? "h-[360px] xl:h-[420px]" : "h-[440px]"
                    }`}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Leyenda */}
          <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 font-mono text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Ancla <code>at</code> (cache)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                Vector <code>offset</code>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Punto medio <code>between</code>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-star ring-2 ring-star/40" />
                <code>SHOVEL</code>
              </span>
            </div>
            <button
              type="button"
              disabled={!selectedNode}
              onClick={() => setSelectedNode(null)}
              className={`shrink-0 text-xs transition-opacity ${
                selectedNode
                  ? "text-code hover:underline"
                  : "pointer-events-none opacity-0"
              }`}
            >
              Limpiar ({selectedNode ?? ""})
            </button>
          </div>
        </div>

        {/* Columna derecha: Traza de código + Pila de llamadas + Inspector */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          {/* Traza del código real (altura fija para evitar saltos) */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="truncate font-mono text-xs font-semibold uppercase tracking-wider text-code">
                solution.py · en vivo
              </h3>
              <span className="shrink-0 whitespace-nowrap rounded-md bg-background/80 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                {snap.phase === "idle"
                  ? "Inicio"
                  : snap.phase === "phase1"
                    ? "Fase 1 · Parseo"
                    : snap.phase === "done"
                      ? "Retorno final"
                      : `Fase 2 · ${snap.currentEvent?.kind ?? "DFS"}`}
              </span>
            </div>

            <div className="flex h-[108px] flex-col justify-center overflow-y-auto">
              {snap.phase === "idle" ? (
                <p className="font-mono text-xs leading-relaxed text-slate-400">
                  Pulsa <strong className="text-foreground">Iniciar</strong> o{" "}
                  <strong className="text-foreground">Paso +1</strong> para parsear
                  las instrucciones en <code>rules</code> y <code>cache</code> y
                  ejecutar <code>findShovel(cache, rules, &quot;SHOVEL&quot;)</code>.
                </p>
              ) : snap.phase === "phase1" && snap.currentBatch ? (
                <div className="space-y-2 font-mono text-xs">
                  <div className="rounded-lg border border-border/70 bg-background/70 p-2.5 text-slate-200">
                    <div className="text-[11px] tabular-nums text-slate-400">
                      Línea {snap.currentBatch.lineEnd} / {sim.totalLines}:
                    </div>
                    <div className="mt-1 truncate text-code">
                      {snap.currentBatch.lastRule.raw}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] tabular-nums">
                    <div className="rounded-lg bg-emerald-500/10 px-2 py-1 text-emerald-300">
                      at: {snap.atCount}
                    </div>
                    <div className="rounded-lg bg-sky-500/10 px-2 py-1 text-sky-300">
                      offset: {snap.offsetCount}
                    </div>
                    <div className="rounded-lg bg-amber-500/10 px-2 py-1 text-amber-300">
                      between: {snap.betweenCount}
                    </div>
                  </div>
                </div>
              ) : snap.currentEvent ? (
                <div className="rounded-lg border border-border/70 bg-background/75 p-2.5 font-mono text-xs leading-relaxed">
                  {snap.currentEvent.kind === "cache_hit" ? (
                    <>
                      <div className="truncate text-emerald-300">
                        if location in cache: return cache[&quot;{snap.currentEvent.node}&quot;]
                      </div>
                      <div className="mt-1 truncate text-slate-300">
                        → {snap.currentEvent.formula}
                      </div>
                    </>
                  ) : snap.currentEvent.kind === "enter" ? (
                    <>
                      <div className="truncate text-sky-300">
                        findShovel(cache, rules, &quot;{snap.currentEvent.node}&quot;)
                      </div>
                      <div className="mt-1 truncate text-slate-400">
                        regla: <span className="text-slate-200">{snap.currentEvent.rule.raw}</span>
                      </div>
                      <div className="mt-1 truncate text-slate-300">
                        ↓ {snap.currentEvent.formula}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="truncate text-amber-300">
                        cache[&quot;{snap.currentEvent.node}&quot;] = res
                      </div>
                      <div className="mt-1 break-all text-slate-200">
                        ↑ {snap.currentEvent.formula}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {/* Pila de llamadas (altura fija para evitar saltos) */}
          <div
            aria-labelledby={`${baseId}-stack-heading`}
            className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id={`${baseId}-stack-heading`}
                className="truncate text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Pila de llamadas (Call Stack)
              </h3>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-slate-400">
                {snap.callStack.length} marcos
              </span>
            </div>

            <div className="h-[168px] overflow-y-auto pr-1">
              {snap.callStack.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 px-3 text-center font-mono text-xs text-slate-500">
                  {isFinished
                    ? "findShovel(\"SHOVEL\") finalizó y devolvió la respuesta."
                    : "La pila se llenará al comenzar la Fase 2."}
                </div>
              ) : (
                <div className="flex flex-col-reverse gap-1.5">
                  {snap.callStack.map((frame, idx) => {
                    const isTop = idx === snap.callStack.length - 1;
                    return (
                      <button
                        key={`${frame.node}-${frame.depth}`}
                        type="button"
                        onClick={() => setSelectedNode(frame.node)}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                          isTop
                            ? "border-sky-400/60 bg-sky-500/15 text-foreground"
                            : "border-border/70 bg-background/60 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="shrink-0 text-[10px] tabular-nums text-slate-500">
                            #{frame.depth}
                          </span>
                          <span className="truncate font-semibold">
                            {frame.node}
                          </span>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${RULE_META[frame.ruleKind].badge}`}
                          >
                            {RULE_META[frame.ruleKind].short}
                          </span>
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-[10px] text-slate-400">
                          {frame.waitingFor
                            ? `espera ${frame.waitingFor}`
                            : "devolviendo"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Inspector de nodo (altura fija para evitar saltos) */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="truncate text-xs font-semibold uppercase tracking-wider text-slate-300">
                Inspector de nodo
              </h3>
              <span
                className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[10px] ${
                  inspectedInfo
                    ? RULE_META[inspectedInfo.rule.kind].badge
                    : "bg-background/60 text-slate-500"
                }`}
              >
                {inspectedInfo ? RULE_META[inspectedInfo.rule.kind].short : "sin nodo"}
              </span>
            </div>

            <div className="flex h-[132px] flex-col justify-between">
              {inspectedInfo ? (
                <div className="flex h-full flex-col justify-between font-mono text-xs">
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-bold text-foreground">
                        {inspectedInfo.id === "SHOVEL"
                          ? "★ SHOVEL"
                          : inspectedInfo.id}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-slate-400">
                        profundidad {inspectedInfo.depth}
                      </span>
                    </div>
                    <div className="truncate rounded-lg bg-background/70 px-2.5 py-2 text-slate-300" title={inspectedInfo.rule.raw}>
                      {inspectedInfo.rule.raw}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400">En cache:</span>
                      <span
                        className={
                          inspectedCoord
                            ? "font-semibold tabular-nums text-emerald-300"
                            : "text-slate-500"
                        }
                      >
                        {inspectedCoord
                          ? `(${formatCoord(inspectedCoord)})`
                          : "pendiente (?)"}
                      </span>
                    </div>
                  </div>

                  <div className="flex min-h-6 items-center gap-1.5 pt-1">
                    <span className="shrink-0 text-[11px] text-slate-400">
                      Depende de:
                    </span>
                    {inspectedInfo.children.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {inspectedInfo.children.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => setSelectedNode(cid)}
                            className="rounded-md border border-border bg-background/80 px-2 py-0.5 text-[11px] text-sky-300 hover:border-sky-400/60"
                          >
                            {cid}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        ninguno (hoja at)
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 px-3 text-center font-mono text-xs text-slate-500">
                  Haz clic o pasa el ratón por cualquier punto del mapa o nodo
                  del árbol para inspeccionarlo.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
