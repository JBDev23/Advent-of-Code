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

interface Day07Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "mini" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type ViewMode = "dual" | "equations" | "map";
type PivotFilter = "relevant" | "x" | "resolved";
type SubStepKind = "eliminate" | "normalize" | "backsub";
type RuleKind = "at" | "offset" | "between";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface Frac {
  n: number;
  d: number;
}

interface Point2D {
  x: number;
  y: number;
}

interface PivotViewRow {
  pivot: string;
  equationStr: string;
  termCount: number;
  isResolved: boolean;
  mentionsX: boolean;
  isX: boolean;
  coord: Point2D | null;
  justUpdated: boolean;
  justCreated: boolean;
}

interface EquationRecord {
  eqIndex: number; // 0-based
  lineNumber: number; // 1-based
  rawLine: string;
  ruleKind: RuleKind;
  rawEquationStr: string;
  eliminatedVars: string[];
  afterElimStr: string;
  isRedundant: boolean;
  pivot: string | null;
  avoidedX: boolean;
  pivotValStr: string;
  normalizedStr: string;
  backSubUpdated: string[];
  newlyResolved: { id: string; x: number; y: number; inXComp: boolean }[];
  mentionsX: boolean;
  pivotsCountAfter: number;
  resolvedCountAfter: number;
  xLinkedCountAfter: number;
  xSolvedNow: boolean;
  /** Compact list of pivot rows to display in the table (all rows for mini, X-linked + recently touched for large) */
  visibleRows: PivotViewRow[];
  /** Lookup map of visible rows for quick inspector access */
  rowByVar: Map<string, PivotViewRow>;
}

interface Bounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface SimulationData {
  isMini: boolean;
  totalLines: number;
  records: EquationRecord[];
  /** For mini: 3 sub-steps per equation; for input: 1 step per equation */
  subStepsPerEq: number;
  totalSteps: number;
  xCompSet: Set<string>;
  xFirstSeenStep: number | null;
  xSolvedStep: number | null;
  answer: Point2D | null;
  finalResolvedMap: Map<string, Point2D>;
  boundsXComp: Bounds2D;
  boundsAll: Bounds2D;
}

const MINI_EXAMPLE_RAW = [
  "B is between A and X",
  "C is +30,-20 from B",
  "D is between C and X",
  "A is at 100,200",
  "D is at 145,235",
].join("\n");

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 750, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 180, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 40, batchSize: 6 },
  turbo: { label: "Turbo", intervalMs: 20, batchSize: 28 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function makeFrac(n: number, d = 1): Frac {
  if (n === 0) return { n: 0, d: 1 };
  const sign = d < 0 ? -1 : 1;
  const g = gcd(n, d);
  return { n: (sign * n) / g, d: Math.abs(d) / g };
}

function fAdd(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.d + b.n * a.d, a.d * b.d);
}

function fSub(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.d - b.n * a.d, a.d * b.d);
}

function fMul(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.n, a.d * b.d);
}

function fDiv(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.d, a.d * b.n);
}

function fStr(f: Frac): string {
  if (f.d === 1) return String(f.n);
  return `${f.n}/${f.d}`;
}

function formatEquation(
  coeffs: Map<string, Frac>,
  rx: Frac,
  ry: Frac,
  pivotFirst?: string | null,
): string {
  const keys = Array.from(coeffs.keys()).sort((a, b) => {
    if (pivotFirst && a === pivotFirst) return -1;
    if (pivotFirst && b === pivotFirst) return 1;
    if (a === "X") return 1;
    if (b === "X") return -1;
    return a.localeCompare(b);
  });

  if (keys.length === 0) {
    return `0 = (${fStr(rx)}, ${fStr(ry)})`;
  }

  const parts: string[] = [];
  keys.forEach((v, idx) => {
    const c = coeffs.get(v)!;
    const isNeg = c.n < 0;
    const absC: Frac = { n: Math.abs(c.n), d: c.d };
    const isOne = absC.n === 1 && absC.d === 1;
    const coeffText = isOne ? "" : `${fStr(absC)}·`;
    if (idx === 0) {
      parts.push(`${isNeg ? "-" : ""}${coeffText}${v}`);
    } else {
      parts.push(`${isNeg ? " - " : " + "}${coeffText}${v}`);
    }
  });

  return `${parts.join("")} = (${fStr(rx)}, ${fStr(ry)})`;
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

function buildSimulation(raw: string | null, isMini: boolean): SimulationData {
  const emptyBounds: Bounds2D = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  if (!raw) {
    return {
      isMini,
      totalLines: 0,
      records: [],
      subStepsPerEq: isMini ? 3 : 1,
      totalSteps: 0,
      xCompSet: new Set(),
      xFirstSeenStep: null,
      xSolvedStep: null,
      answer: null,
      finalResolvedMap: new Map(),
      boundsXComp: emptyBounds,
      boundsAll: emptyBounds,
    };
  }

  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Precompute connected component of "X" so we can highlight X's cluster on the 2D map
  const adj = new Map<string, Set<string>>();
  const addAdj = (a: string, b: string) => {
    let sa = adj.get(a);
    if (!sa) {
      sa = new Set();
      adj.set(a, sa);
    }
    sa.add(b);
    let sb = adj.get(b);
    if (!sb) {
      sb = new Set();
      adj.set(b, sb);
    }
    sb.add(a);
  };

  for (const line of lines) {
    const p = line.split(/\s+/);
    if (p.length === 5) {
      addAdj(p[0], p[4]);
    } else if (p.length === 6) {
      addAdj(p[0], p[3]);
      addAdj(p[0], p[5]);
    }
  }

  const xCompSet = new Set<string>(["X"]);
  const queue = ["X"];
  while (queue.length > 0) {
    const u = queue.pop()!;
    const neighbors = adj.get(u);
    if (!neighbors) continue;
    for (const w of neighbors) {
      if (!xCompSet.has(w)) {
        xCompSet.add(w);
        queue.push(w);
      }
    }
  }

  // Exact Gauss-Jordan RREF following part2 in solution.py
  const pivots = new Map<string, { coeffs: Map<string, Frac>; rx: Frac; ry: Frac }>();
  const resolvedSet = new Set<string>();
  const recentOrder: string[] = [];
  const records: EquationRecord[] = [];
  const subStepsPerEq = isMini ? 3 : 1;

  let xFirstSeenStep: number | null = null;
  let xSolvedStep: number | null = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const parts = line.split(/\s+/);
    const coeffs = new Map<string, Frac>();
    let rx = makeFrac(0);
    let ry = makeFrac(0);
    let ruleKind: RuleKind;

    if (parts.length === 4) {
      ruleKind = "at";
      const key = parts[0];
      const [xStr, yStr] = parts[3].split(",");
      coeffs.set(key, makeFrac(1));
      rx = makeFrac(Number.parseInt(xStr, 10));
      ry = makeFrac(Number.parseInt(yStr, 10));
    } else if (parts.length === 5) {
      ruleKind = "offset";
      const key = parts[0];
      const [dxStr, dyStr] = parts[2].split(",");
      const ref = parts[4];
      coeffs.set(key, fAdd(coeffs.get(key) ?? makeFrac(0), makeFrac(1)));
      coeffs.set(ref, fSub(coeffs.get(ref) ?? makeFrac(0), makeFrac(1)));
      rx = makeFrac(Number.parseInt(dxStr, 10));
      ry = makeFrac(Number.parseInt(dyStr, 10));
    } else if (parts.length === 6) {
      ruleKind = "between";
      const key = parts[0];
      const ref1 = parts[3];
      const ref2 = parts[5];
      coeffs.set(key, fAdd(coeffs.get(key) ?? makeFrac(0), makeFrac(2)));
      coeffs.set(ref1, fSub(coeffs.get(ref1) ?? makeFrac(0), makeFrac(1)));
      coeffs.set(ref2, fSub(coeffs.get(ref2) ?? makeFrac(0), makeFrac(1)));
    } else {
      continue;
    }

    for (const [v, c] of Array.from(coeffs.entries())) {
      if (c.n === 0) coeffs.delete(v);
    }

    const rawEquationStr = formatEquation(coeffs, rx, ry);
    const mentionsXRaw = coeffs.has("X");

    // Step 1: Eliminate variables that are already pivots
    const eliminatedVars: string[] = [];
    for (const v of Array.from(coeffs.keys())) {
      const pEntry = pivots.get(v);
      if (pEntry) {
        eliminatedVars.push(v);
        const factor = coeffs.get(v)!;
        coeffs.delete(v);
        for (const [pv, pc] of pEntry.coeffs.entries()) {
          if (pv === v) continue;
          const prev = coeffs.get(pv) ?? makeFrac(0);
          const next = fSub(prev, fMul(factor, pc));
          if (next.n === 0) coeffs.delete(pv);
          else coeffs.set(pv, next);
        }
        rx = fSub(rx, fMul(factor, pEntry.rx));
        ry = fSub(ry, fMul(factor, pEntry.ry));
      }
    }

    const afterElimStr = formatEquation(coeffs, rx, ry);

    const newlyResolved: { id: string; x: number; y: number; inXComp: boolean }[] = [];
    const backSubUpdated: string[] = [];
    let pivot: string | null = null;
    let avoidedX = false;
    let pivotValStr = "1";
    let normalizedStr = afterElimStr;
    let isRedundant = false;
    let xSolvedNow = false;

    if (coeffs.size === 0) {
      isRedundant = true;
    } else {
      // Step 2: Pick pivot avoiding "X" while any other variable exists
      const keys = Array.from(coeffs.keys());
      pivot = keys.find((v) => v !== "X") ?? "X";
      avoidedX = coeffs.has("X") && pivot !== "X";

      const pVal = coeffs.get(pivot)!;
      pivotValStr = fStr(pVal);

      for (const [v, c] of Array.from(coeffs.entries())) {
        coeffs.set(v, fDiv(c, pVal));
      }
      rx = fDiv(rx, pVal);
      ry = fDiv(ry, pVal);
      normalizedStr = formatEquation(coeffs, rx, ry, pivot);

      // Step 3: Back-substitute new pivot into all stored pivots
      for (const [existingV, eEntry] of pivots.entries()) {
        const factor = eEntry.coeffs.get(pivot);
        if (factor) {
          backSubUpdated.push(existingV);
          eEntry.coeffs.delete(pivot);
          for (const [pv, pc] of coeffs.entries()) {
            if (pv === pivot) continue;
            const prev = eEntry.coeffs.get(pv) ?? makeFrac(0);
            const next = fSub(prev, fMul(factor, pc));
            if (next.n === 0) eEntry.coeffs.delete(pv);
            else eEntry.coeffs.set(pv, next);
          }
          eEntry.rx = fSub(eEntry.rx, fMul(factor, rx));
          eEntry.ry = fSub(eEntry.ry, fMul(factor, ry));

          if (eEntry.coeffs.size === 1 && !resolvedSet.has(existingV)) {
            resolvedSet.add(existingV);
            newlyResolved.push({
              id: existingV,
              x: eEntry.rx.n / eEntry.rx.d,
              y: eEntry.ry.n / eEntry.ry.d,
              inXComp: xCompSet.has(existingV),
            });
          }
        }
      }

      pivots.set(pivot, { coeffs, rx, ry });
      recentOrder.push(pivot);

      if (coeffs.size === 1 && !resolvedSet.has(pivot)) {
        resolvedSet.add(pivot);
        newlyResolved.push({
          id: pivot,
          x: rx.n / rx.d,
          y: ry.n / ry.d,
          inXComp: xCompSet.has(pivot),
        });
        if (pivot === "X") {
          xSolvedNow = true;
        }
      }
    }

    const eqStepNum = (records.length + 1) * subStepsPerEq;
    const mentionsX = mentionsXRaw || coeffs.has("X") || pivot === "X";
    if (xFirstSeenStep === null && mentionsX) {
      xFirstSeenStep = records.length * subStepsPerEq + 1;
    }
    if (xSolvedNow && xSolvedStep === null) {
      xSolvedStep = eqStepNum;
    }

    // Count X-linked equations and build compact visible pivot rows
    let xLinkedCountAfter = 0;
    const xLinkedKeys: string[] = [];
    for (const [pv, entry] of pivots.entries()) {
      if (entry.coeffs.has("X")) {
        xLinkedCountAfter++;
        xLinkedKeys.push(pv);
      }
    }

    const updatedSet = new Set(backSubUpdated);
    const selectedKeys = new Set<string>();
    if (isMini) {
      for (const pv of pivots.keys()) selectedKeys.add(pv);
    } else {
      if (pivot) selectedKeys.add(pivot);
      for (const k of xLinkedKeys) selectedKeys.add(k);
      for (const k of backSubUpdated.slice(0, 8)) selectedKeys.add(k);
      for (let r = recentOrder.length - 1; r >= 0 && selectedKeys.size < 16; r--) {
        selectedKeys.add(recentOrder[r]);
      }
    }

    const visibleRows: PivotViewRow[] = [];
    const rowByVar = new Map<string, PivotViewRow>();
    for (const pv of selectedKeys) {
      const entry = pivots.get(pv);
      if (!entry) continue;
      const isRes = entry.coeffs.size === 1;
      const row: PivotViewRow = {
        pivot: pv,
        equationStr: formatEquation(entry.coeffs, entry.rx, entry.ry, pv),
        termCount: entry.coeffs.size,
        isResolved: isRes,
        mentionsX: entry.coeffs.has("X"),
        isX: pv === "X",
        coord: isRes
          ? { x: entry.rx.n / entry.rx.d, y: entry.ry.n / entry.ry.d }
          : null,
        justUpdated: updatedSet.has(pv),
        justCreated: pv === pivot,
      };
      visibleRows.push(row);
      rowByVar.set(pv, row);
    }

    // Sort visible rows: X first, then justCreated, then mentionsX, then justUpdated, then resolved
    visibleRows.sort((a, b) => {
      if (a.isX !== b.isX) return a.isX ? -1 : 1;
      if (a.justCreated !== b.justCreated) return a.justCreated ? -1 : 1;
      if (a.mentionsX !== b.mentionsX) return a.mentionsX ? -1 : 1;
      if (a.justUpdated !== b.justUpdated) return a.justUpdated ? -1 : 1;
      return a.pivot.localeCompare(b.pivot);
    });

    records.push({
      eqIndex: records.length,
      lineNumber: idx + 1,
      rawLine: line,
      ruleKind,
      rawEquationStr,
      eliminatedVars,
      afterElimStr,
      isRedundant,
      pivot,
      avoidedX,
      pivotValStr,
      normalizedStr,
      backSubUpdated,
      newlyResolved,
      mentionsX,
      pivotsCountAfter: pivots.size,
      resolvedCountAfter: resolvedSet.size,
      xLinkedCountAfter,
      xSolvedNow,
      visibleRows,
      rowByVar,
    });
  }

  // Final resolved coordinates for bounds calculation
  const finalResolvedMap = new Map<string, Point2D>();
  const xCompPoints: Point2D[] = [];
  const allPoints: Point2D[] = [];
  for (const [pv, entry] of pivots.entries()) {
    if (entry.coeffs.size === 1) {
      const pt = { x: entry.rx.n / entry.rx.d, y: entry.ry.n / entry.ry.d };
      finalResolvedMap.set(pv, pt);
      allPoints.push(pt);
      if (xCompSet.has(pv)) xCompPoints.push(pt);
    }
  }

  const xEntry = pivots.get("X");
  const answer =
    xEntry && xEntry.coeffs.size === 1
      ? { x: Math.round(xEntry.rx.n / xEntry.rx.d), y: Math.round(xEntry.ry.n / xEntry.ry.d) }
      : null;

  return {
    isMini,
    totalLines: lines.length,
    records,
    subStepsPerEq,
    totalSteps: records.length * subStepsPerEq,
    xCompSet,
    xFirstSeenStep,
    xSolvedStep,
    answer,
    finalResolvedMap,
    boundsXComp: computeBounds(xCompPoints.length > 0 ? xCompPoints : allPoints),
    boundsAll: computeBounds(allPoints),
  };
}

export function Day07Part2Viz({ datasets }: Day07Part2VizProps) {
  const baseId = useId();
  const hasInput = Boolean(datasets.input);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("mini");
  const [viewMode, setViewMode] = useState<ViewMode>("dual");
  const [speedKey, setSpeedKey] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [pivotFilter, setPivotFilter] = useState<PivotFilter>("relevant");
  const [onlyXCluster, setOnlyXCluster] = useState<boolean>(true);
  const [selectedVar, setSelectedVar] = useState<string | null>(null);
  const [hoveredVar, setHoveredVar] = useState<string | null>(null);

  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapHitTargetsRef = useRef<{ id: string; x: number; y: number; r: number }[]>([]);
  const [canvasTick, setCanvasTick] = useState(0);

  const rawData = datasetKey === "mini" ? MINI_EXAMPLE_RAW : datasets.input;
  const sim = useMemo(
    () => buildSimulation(rawData, datasetKey === "mini"),
    [rawData, datasetKey],
  );

  const isFinished = cursor >= sim.totalSteps && sim.totalSteps > 0;
  const speedConfig = SPEED_CONFIGS[speedKey];

  // Decode cursor -> (currentRecord, subStep)
  const { currentRecord, subStep, completedEqCount } = useMemo(() => {
    if (cursor <= 0 || sim.records.length === 0) {
      return {
        currentRecord: null as EquationRecord | null,
        subStep: "backsub" as SubStepKind,
        completedEqCount: 0,
      };
    }
    const zeroBased = Math.min(sim.totalSteps - 1, cursor - 1);
    const eqIdx = Math.floor(zeroBased / sim.subStepsPerEq);
    const subIdx = zeroBased % sim.subStepsPerEq;
    const subKind: SubStepKind =
      sim.subStepsPerEq === 1
        ? "backsub"
        : subIdx === 0
          ? "eliminate"
          : subIdx === 1
            ? "normalize"
            : "backsub";
    const completed =
      subKind === "backsub" ? eqIdx + 1 : eqIdx;
    return {
      currentRecord: sim.records[eqIdx] ?? null,
      subStep: subKind,
      completedEqCount: completed,
    };
  }, [cursor, sim]);

  // Reconstruct resolved points up to completedEqCount
  const { resolvedPoints, latestWaveSet } = useMemo(() => {
    const map = new Map<string, { x: number; y: number; inXComp: boolean }>();
    for (let i = 0; i < completedEqCount; i++) {
      for (const pt of sim.records[i].newlyResolved) {
        map.set(pt.id, { x: pt.x, y: pt.y, inXComp: pt.inXComp });
      }
    }
    const wave = new Set<string>();
    if (currentRecord && subStep === "backsub") {
      for (const pt of currentRecord.newlyResolved) {
        wave.add(pt.id);
      }
    }
    return { resolvedPoints: map, latestWaveSet: wave };
  }, [sim.records, completedEqCount, currentRecord, subStep]);

  const activeRows = useMemo(() => {
    const baseRecord =
      subStep === "backsub"
        ? currentRecord
        : completedEqCount > 0
          ? sim.records[completedEqCount - 1]
          : null;
    const rows = baseRecord ? baseRecord.visibleRows : [];
    if (pivotFilter === "x") return rows.filter((r) => r.mentionsX || r.isX);
    if (pivotFilter === "resolved") return rows.filter((r) => r.isResolved);
    return rows;
  }, [currentRecord, subStep, completedEqCount, sim.records, pivotFilter]);

  const xSolvedSoFar =
    sim.xSolvedStep !== null && cursor >= sim.xSolvedStep;

  const focusVar =
    selectedVar ??
    hoveredVar ??
    (xSolvedSoFar ? "X" : currentRecord?.pivot ?? null);

  const inspectedRow = useMemo(() => {
    if (!focusVar) return null;
    const rec =
      subStep === "backsub"
        ? currentRecord
        : completedEqCount > 0
          ? sim.records[completedEqCount - 1]
          : null;
    const fromTable = rec?.rowByVar.get(focusVar) ?? null;
    if (fromTable) return fromTable;
    const resolvedPt = resolvedPoints.get(focusVar);
    if (resolvedPt) {
      return {
        pivot: focusVar,
        equationStr: `${focusVar} = (${Math.round(resolvedPt.x)}, ${Math.round(resolvedPt.y)})`,
        termCount: 1,
        isResolved: true,
        mentionsX: focusVar === "X",
        isX: focusVar === "X",
        coord: { x: resolvedPt.x, y: resolvedPt.y },
        justUpdated: false,
        justCreated: false,
      };
    }
    return null;
  }, [focusVar, subStep, currentRecord, completedEqCount, sim.records, resolvedPoints]);

  // Playback interval
  useEffect(() => {
    if (!isPlaying) return;
    if (cursor >= sim.totalSteps) {
      const t = setTimeout(() => setIsPlaying(false), 0);
      return () => clearTimeout(t);
    }
    const timer = setInterval(() => {
      setCursor((prev) => {
        const next = Math.min(sim.totalSteps, prev + speedConfig.batchSize);
        if (next >= sim.totalSteps) setIsPlaying(false);
        return next;
      });
    }, speedConfig.intervalMs);
    return () => clearInterval(timer);
  }, [isPlaying, cursor, sim.totalSteps, speedConfig]);

  // ResizeObserver for crisp HiDPI map canvas
  useEffect(() => {
    const observer = new ResizeObserver(() => setCanvasTick((t) => t + 1));
    if (mapCanvasRef.current) observer.observe(mapCanvasRef.current);
    return () => observer.disconnect();
  }, [viewMode]);

  // Draw 2D Collapse Map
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

    // Background
    const bgGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      18,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72,
    );
    bgGrad.addColorStop(0, "#121b31");
    bgGrad.addColorStop(1, "#0c120e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const padLeft = 48;
    const padRight = 22;
    const padTop = 24;
    const padBottom = 32;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(40, h - padTop - padBottom);

    const bounds = onlyXCluster && !sim.isMini ? sim.boundsXComp : sim.boundsAll;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    const scale = Math.min(plotW / spanX, plotH / spanY);
    const offsetX = padLeft + (plotW - spanX * scale) / 2;
    const offsetY = padTop + (plotH - spanY * scale) / 2;

    const toX = (x: number) => offsetX + (x - bounds.minX) * scale;
    const toY = (y: number) => offsetY + (bounds.maxY - y) * scale;

    // Grid
    const gridCols = 4;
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
    const pendingLabels: {
      px: number;
      py: number;
      r: number;
      label: string;
      isX: boolean;
      priority: number;
    }[] = [];

    // Draw points (non-X first, then wave, then X last so X dot is always on top)
    const entries = Array.from(resolvedPoints.entries()).filter(
      ([, pt]) => !onlyXCluster || sim.isMini || pt.inXComp,
    );

    entries.sort(([idA], [idB]) => {
      if (idA === "X") return 1;
      if (idB === "X") return -1;
      const wA = latestWaveSet.has(idA) ? 1 : 0;
      const wB = latestWaveSet.has(idB) ? 1 : 0;
      return wA - wB;
    });

    for (const [id, pt] of entries) {
      const px = toX(pt.x);
      const py = toY(pt.y);
      const isX = id === "X";
      const isWave = latestWaveSet.has(id);
      const isSelected = selectedVar === id || hoveredVar === id;
      const baseR = isX ? (sim.isMini ? 8 : 6.5) : sim.isMini ? 5.5 : 2.8;
      const r = isSelected || isWave ? baseR + 1.6 : baseR;

      targets.push({ id, x: px, y: py, r: Math.max(9, r + 4) });

      ctx.save();
      if (isX) {
        // Golden X beacon rings
        ctx.beginPath();
        ctx.arc(px, py, r + 11, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, r + 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.75)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (isWave) {
        ctx.beginPath();
        ctx.arc(px, py, r + 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (isSelected) {
        ctx.beginPath();
        ctx.arc(px, py, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = isX
        ? "#fbbf24"
        : isWave
          ? "#34d399"
          : pt.inXComp
            ? "#38bdf8"
            : "rgba(148, 163, 184, 0.55)";
      ctx.fill();
      ctx.strokeStyle = isX ? "#fef3c7" : "#0f1511";
      ctx.lineWidth = isX ? 2 : 1;
      ctx.stroke();

      if (sim.isMini || isX || isSelected || (isWave && latestWaveSet.size <= 3)) {
        pendingLabels.push({
          px,
          py,
          r,
          label: isX
            ? `★ X (${Math.round(pt.x)},${Math.round(pt.y)})`
            : sim.isMini
              ? `${id} (${Math.round(pt.x)},${Math.round(pt.y)})`
              : `${id} (${Math.round(pt.x)},${Math.round(pt.y)})`,
          isX,
          priority: isSelected ? 3 : isX ? 2 : isWave ? 1 : 0,
        });
      }
      ctx.restore();
    }

    // Empty state watermark before any variable collapses
    if (entries.length === 0) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.5)";
      ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(
        "Ninguna variable ha colapsado aún a (x, y)",
        w / 2,
        h / 2,
      );
    }

    // Final top pass: labels on top of all dots
    pendingLabels.sort((a, b) => a.priority - b.priority);
    for (const item of pendingLabels) {
      ctx.save();
      ctx.font = item.isX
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
      ctx.strokeStyle = item.isX
        ? "rgba(251, 191, 36, 0.75)"
        : "rgba(71, 85, 105, 0.85)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(lx, ly, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = item.isX ? "#fde68a" : "#e2e8f0";
      ctx.fillText(item.label, lx + padH, ly + 12.5);
      ctx.restore();
    }

    mapHitTargetsRef.current = targets;
    ctx.restore();
  }, [
    viewMode,
    sim,
    resolvedPoints,
    latestWaveSet,
    onlyXCluster,
    selectedVar,
    hoveredVar,
    canvasTick,
  ]);

  function findHitVar(e: MouseEvent<HTMLCanvasElement>): string | null {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const t of mapHitTargetsRef.current) {
      const d = Math.hypot(mx - t.x, my - t.y);
      if (d <= t.r && d < bestDist) {
        bestDist = d;
        bestId = t.id;
      }
    }
    return bestId;
  }

  function handleSelectDataset(next: DatasetKey) {
    setDatasetKey(next);
    setCursor(0);
    setIsPlaying(false);
    setSelectedVar(null);
    setHoveredVar(null);
    setPivotFilter("relevant");
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setSelectedVar(null);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(sim.totalSteps, prev + 1));
  }

  function handleJumpToX() {
    setIsPlaying(false);
    if (sim.xFirstSeenStep !== null && cursor < sim.xFirstSeenStep) {
      setCursor(sim.xFirstSeenStep);
      return;
    }
    // Otherwise jump to next equation mentioning X or triggering a cascade
    const curEq = Math.floor(Math.max(0, cursor - 1) / sim.subStepsPerEq);
    for (let i = curEq + 1; i < sim.records.length; i++) {
      if (sim.records[i].mentionsX || sim.records[i].newlyResolved.length >= 3) {
        setCursor((i + 1) * sim.subStepsPerEq);
        return;
      }
    }
    setCursor(sim.totalSteps);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(sim.totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setSelectedVar(null);
    setCursor(0);
  }

  const progressPct =
    sim.totalSteps > 0 ? Math.round((cursor / sim.totalSteps) * 100) : 0;

  const pivotsCount =
    completedEqCount > 0
      ? sim.records[completedEqCount - 1].pivotsCountAfter
      : 0;
  const resolvedCount =
    completedEqCount > 0
      ? sim.records[completedEqCount - 1].resolvedCountAfter
      : 0;
  const xLinkedCount =
    completedEqCount > 0
      ? sim.records[completedEqCount - 1].xLinkedCountAfter
      : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Barra superior */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Selector de dataset */}
          <div
            role="group"
            aria-label="Seleccionar sistema de ecuaciones"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/70 p-1"
          >
            <button
              type="button"
              aria-pressed={datasetKey === "mini"}
              onClick={() => handleSelectDataset("mini")}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "mini"
                  ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Mini sistema (5 ec. con X)
            </button>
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
                Sintético ({NUMBER_FORMATTER.format(datasets.input?.split("\n").length ?? 0)} ec.)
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

        {/* Controles + Indicador de los 3 pasos de Gauss-Jordan */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-code px-4 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true">
                {isPlaying ? "⏸" : isFinished ? "↻" : "▶"}
              </span>
              <span>
                {isPlaying ? "Pausar" : isFinished ? "Repetir" : "Iniciar"}
              </span>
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
                onClick={handleJumpToX}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-amber-300 transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sim.xFirstSeenStep !== null && cursor < sim.xFirstSeenStep
                  ? `Ir a X (l.${Math.ceil(sim.xFirstSeenStep / sim.subStepsPerEq)})`
                  : "Sig. evento X"}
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

          {/* Indicador de subpasos de Gauss-Jordan */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-[11px]">
            {(
              [
                { key: "eliminate", num: "1", label: "Eliminar" },
                { key: "normalize", num: "2", label: "Pivote ≠ X" },
                { key: "backsub", num: "3", label: "Back-sub" },
              ] as const
            ).map((s, idx) => {
              const active = cursor > 0 && !isFinished && subStep === s.key;
              return (
                <div key={s.key} className="inline-flex items-center gap-1">
                  {idx > 0 ? (
                    <span aria-hidden="true" className="text-slate-600">
                      →
                    </span>
                  ) : null}
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 ${
                      active
                        ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                        : "text-slate-400"
                    }`}
                  >
                    <span className="text-[10px] opacity-75">{s.num}.</span>
                    <span>{s.label}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Progreso */}
        <div className="flex items-center gap-3">
          <progress
            aria-label="Progreso de Gauss-Jordan"
            value={cursor}
            max={Math.max(1, sim.totalSteps)}
            className="aoc-progress h-2 w-full flex-1"
          />
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
            {currentRecord
              ? `Ec. ${currentRecord.lineNumber}/${sim.totalLines}`
              : `Ec. 0/${sim.totalLines}`}{" "}
            ({progressPct}%)
          </span>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] text-slate-400">
            len(pivots)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {NUMBER_FORMATTER.format(pivotsCount)}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {NUMBER_FORMATTER.format(sim.totalLines)}
            </span>
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            Ecuaciones en forma RREF
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] text-slate-400">
            Variables colapsadas
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-300">
            {NUMBER_FORMATTER.format(resolvedCount)}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              exactas
            </span>
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-500">
            {currentRecord && subStep === "backsub" && currentRecord.newlyResolved.length > 0
              ? `+${currentRecord.newlyResolved.length} en este paso`
              : "len(coeffs) == 1"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <p className="truncate font-mono text-[11px] text-slate-400">
            Ecuaciones ligadas a X
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-300">
            {NUMBER_FORMATTER.format(xLinkedCount)}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            {xSolvedSoFar
              ? "X aislada como pivote final"
              : xLinkedCount > 0
                ? "Evitando X como pivote"
                : sim.xFirstSeenStep !== null
                  ? `X entra en línea ${Math.ceil(sim.xFirstSeenStep / sim.subStepsPerEq)}`
                  : "Esperando aparición de X"}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 transition-colors ${
            xSolvedSoFar
              ? "border-star/50 bg-star/10"
              : "border-border bg-surface"
          }`}
        >
          <p className="truncate font-mono text-[11px] text-slate-400">
            Gran X (resultado)
          </p>
          <p
            className={`mt-1 truncate font-mono text-xl font-bold tabular-nums ${
              xSolvedSoFar ? "text-star" : "text-slate-500"
            }`}
          >
            {xSolvedSoFar && sim.answer
              ? `${sim.answer.x},${sim.answer.y}`
              : "?, ?"}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            {xSolvedSoFar
              ? "pivots['X'] con 1 término"
              : "Incógnita acoplada"}
          </p>
        </div>
      </div>

      {/* Cuerpo principal: Vista Dual (Pizarra Gauss-Jordan + Mapa 2D) + Panel lateral */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-foreground">
                {viewMode === "dual"
                  ? "Vista Dual · Pizarra Gauss-Jordan + Mapa 2D"
                  : viewMode === "equations"
                    ? "Pizarra de Ecuaciones (Gauss-Jordan con Fraction)"
                    : "Mapa 2D de Colapso (Coordenadas resueltas)"}
              </h3>
              <p className="truncate text-xs text-slate-400">
                Cada ecuación elimina pivotes, evita elegir X y colapsa incógnitas al mapa 2D
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {viewMode !== "equations" && !sim.isMini ? (
                <button
                  type="button"
                  aria-pressed={onlyXCluster}
                  onClick={() => setOnlyXCluster((p) => !p)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                    onlyXCluster
                      ? "border-amber-500/50 bg-amber-500/10 text-amber-300"
                      : "border-border bg-background/60 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {onlyXCluster ? "Zona: componente X" : "Zona: mapa completo"}
                </button>
              ) : null}

              <div
                role="group"
                aria-label="Modo de visualización"
                className="inline-flex items-center gap-0.5 rounded-xl border border-border/80 bg-background/75 p-1"
              >
                {(
                  [
                    { key: "dual", label: "Dual" },
                    { key: "equations", label: "Ecuaciones" },
                    { key: "map", label: "Mapa 2D" },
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

          <div
            className={`grid gap-3 ${
              viewMode === "dual" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
            }`}
          >
            {/* Panel A: Pizarra Gauss-Jordan */}
            {viewMode === "equations" || viewMode === "dual" ? (
              <div className="flex min-w-0 flex-col gap-2.5">
                {viewMode === "dual" ? (
                  <div className="flex items-center justify-between gap-2 px-1 font-mono text-[11px] text-slate-400">
                    <span className="truncate">Pizarra Gauss-Jordan (RREF)</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {pivotsCount} pivotes
                    </span>
                  </div>
                ) : null}

                {/* Ecuación entrante (altura fija) */}
                <div className="flex h-[156px] flex-col justify-between rounded-xl border border-border/80 bg-[#0c120e] p-3 font-mono text-xs">
                  {currentRecord ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] text-slate-400">
                          Línea {currentRecord.lineNumber}:{" "}
                          <span className="text-slate-200">
                            {currentRecord.rawLine}
                          </span>
                        </span>
                        {currentRecord.avoidedX ? (
                          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/40">
                            evitó X
                          </span>
                        ) : currentRecord.pivot === "X" ? (
                          <span className="shrink-0 rounded bg-star/20 px-1.5 py-0.5 text-[10px] font-bold text-star ring-1 ring-star/50">
                            pivote ★ X
                          </span>
                        ) : null}
                      </div>

                      <div className="space-y-1.5 text-[11px]">
                        <div
                          className={`truncate rounded px-2 py-1 ${
                            subStep === "eliminate"
                              ? "bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/35"
                              : "bg-surface/50 text-slate-400"
                          }`}
                          title={currentRecord.afterElimStr}
                        >
                          <span className="text-slate-500">1. Elim: </span>
                          {currentRecord.eliminatedVars.length > 0
                            ? `-${currentRecord.eliminatedVars.slice(0, 3).join(",")}${currentRecord.eliminatedVars.length > 3 ? "…" : ""} → `
                            : "sin pivotes → "}
                          <span className="text-slate-200">
                            {currentRecord.afterElimStr}
                          </span>
                        </div>

                        <div
                          className={`truncate rounded px-2 py-1 ${
                            subStep === "normalize"
                              ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/35"
                              : "bg-surface/50 text-slate-400"
                          }`}
                          title={currentRecord.normalizedStr}
                        >
                          <span className="text-slate-500">2. Norm: </span>
                          {currentRecord.pivot ? (
                            <>
                              <span className="text-code">
                                {currentRecord.pivot}
                              </span>
                              <span className="text-slate-500">
                                {" "}
                                (÷{currentRecord.pivotValStr}) →{" "}
                              </span>
                              <span className="text-slate-200">
                                {currentRecord.normalizedStr}
                              </span>
                            </>
                          ) : (
                            "ecuación redundante (0 = 0)"
                          )}
                        </div>

                        <div
                          className={`truncate rounded px-2 py-1 ${
                            subStep === "backsub"
                              ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-500/35"
                              : "bg-surface/50 text-slate-400"
                          }`}
                        >
                          <span className="text-slate-500">3. Back-sub: </span>
                          {currentRecord.backSubUpdated.length > 0
                            ? `${currentRecord.backSubUpdated.length} pivotes actualizados`
                            : "ningún pivote previo afectado"}
                          {currentRecord.newlyResolved.length > 0
                            ? ` · ★ ${currentRecord.newlyResolved.length} resueltas`
                            : ""}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-center text-center text-slate-500">
                      Pulsa Iniciar o Paso +1 para procesar la primera ecuación.
                    </div>
                  )}
                </div>

                {/* Tabla de pivots (altura fija) */}
                <div className="flex h-[254px] flex-col rounded-xl border border-border/80 bg-[#0c120e] p-2.5">
                  <div className="mb-2 flex items-center justify-between gap-2 px-1">
                    <span className="font-mono text-[11px] font-semibold text-slate-300">
                      pivots activos
                    </span>
                    <div className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-surface/60 p-0.5 font-mono text-[10px]">
                      {(
                        [
                          { key: "relevant", label: "Activas" },
                          { key: "x", label: "Con X" },
                          { key: "resolved", label: "Resueltas" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          aria-pressed={pivotFilter === f.key}
                          onClick={() => setPivotFilter(f.key)}
                          className={`rounded px-1.5 py-0.5 transition-colors ${
                            pivotFilter === f.key
                              ? "bg-code/20 font-semibold text-code"
                              : "text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 space-y-1 overflow-y-auto pr-1 font-mono text-[11px]">
                    {activeRows.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-center text-slate-500">
                        {cursor === 0
                          ? "Tabla pivots vacía."
                          : "Sin ecuaciones para este filtro todavía."}
                      </div>
                    ) : (
                      activeRows.map((row) => {
                        const isSel = selectedVar === row.pivot;
                        return (
                          <button
                            key={row.pivot}
                            type="button"
                            onClick={() =>
                              setSelectedVar((prev) =>
                                prev === row.pivot ? null : row.pivot,
                              )
                            }
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                              row.isX
                                ? "border-star/60 bg-star/15 text-amber-100"
                                : isSel
                                  ? "border-sky-400/70 bg-sky-500/15 text-foreground"
                                  : row.justCreated || row.justUpdated
                                    ? "border-emerald-500/40 bg-emerald-500/10 text-slate-200"
                                    : "border-border/60 bg-surface/40 text-slate-300 hover:border-slate-600"
                            }`}
                          >
                            <span className="truncate" title={row.equationStr}>
                              {row.equationStr}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                                row.isX
                                  ? "bg-star/25 text-star"
                                  : row.isResolved
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : row.mentionsX
                                      ? "bg-amber-500/20 text-amber-300"
                                      : "bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {row.isX
                                ? "★ X"
                                : row.isResolved
                                  ? "ok"
                                  : row.mentionsX
                                    ? "f(X)"
                                    : `${row.termCount}v`}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Panel B: Mapa 2D de Colapso */}
            {viewMode === "map" || viewMode === "dual" ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                {viewMode === "dual" ? (
                  <div className="flex items-center justify-between gap-2 px-1 font-mono text-[11px] text-slate-400">
                    <span className="truncate">Mapa 2D · Colapso de incógnitas</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {resolvedPoints.size} pts
                    </span>
                  </div>
                ) : null}
                <div className="relative overflow-hidden rounded-xl border border-border/80 bg-[#0c120e]">
                  <canvas
                    ref={mapCanvasRef}
                    onClick={(e) => {
                      const hit = findHitVar(e);
                      setSelectedVar((prev) => (hit && prev === hit ? null : hit));
                    }}
                    onMouseMove={(e) => setHoveredVar(findHitVar(e))}
                    onMouseLeave={() => setHoveredVar(null)}
                    aria-label="Mapa 2D de variables resueltas por Gauss-Jordan"
                    className={`block w-full cursor-crosshair ${
                      viewMode === "dual" ? "h-[420px]" : "h-[440px]"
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
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                Recién colapsada
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                Resuelta (comp. X)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                Depende de <code>X</code>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-star ring-2 ring-star/40" />
                <code>★ X</code>
              </span>
            </div>
            <button
              type="button"
              disabled={!selectedVar}
              onClick={() => setSelectedVar(null)}
              className={`shrink-0 text-xs transition-opacity ${
                selectedVar
                  ? "text-code hover:underline"
                  : "pointer-events-none opacity-0"
              }`}
            >
              Limpiar ({selectedVar ?? ""})
            </button>
          </div>
        </div>

        {/* Columna derecha: Traza de código + Cascada + Inspector */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          {/* Traza solution.py */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="truncate font-mono text-xs font-semibold uppercase tracking-wider text-code">
                solution.py · part2
              </h3>
              <span className="shrink-0 whitespace-nowrap rounded-md bg-background/80 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                {cursor === 0
                  ? "Inicio"
                  : isFinished
                    ? "Resuelto"
                    : subStep === "eliminate"
                      ? "Paso 1/3"
                      : subStep === "normalize"
                        ? "Paso 2/3"
                        : "Paso 3/3"}
              </span>
            </div>

            <div className="flex h-[116px] flex-col justify-center overflow-y-auto rounded-lg border border-border/70 bg-background/75 p-2.5 font-mono text-[11px] leading-relaxed">
              {!currentRecord ? (
                <p className="text-slate-400">
                  Recorre cada línea convirtiéndola en ecuación lineal exacta con{" "}
                  <code className="text-code">Fraction</code> y actualiza{" "}
                  <code className="text-code">pivots</code>.
                </p>
              ) : subStep === "eliminate" ? (
                <div className="space-y-1">
                  <div className="text-sky-300">
                    # 1. Eliminar pivotes existentes
                  </div>
                  <div className="text-slate-300">
                    for v in list(coeffs): if v in pivots: ...
                  </div>
                  <div className="truncate text-slate-400">
                    sustituidos:{" "}
                    <span className="text-slate-200">
                      {currentRecord.eliminatedVars.length > 0
                        ? currentRecord.eliminatedVars.join(", ")
                        : "ninguno"}
                    </span>
                  </div>
                </div>
              ) : subStep === "normalize" ? (
                <div className="space-y-1">
                  <div className="text-amber-300">
                    # 2. Elegir pivote (evitar &quot;X&quot;)
                  </div>
                  <div className="text-slate-300">
                    pivot = next((v for v in coeffs if v != &quot;X&quot;), &quot;X&quot;)
                  </div>
                  <div className="truncate text-slate-400">
                    elegido:{" "}
                    <span className="font-semibold text-code">
                      {currentRecord.pivot ?? "—"}
                    </span>{" "}
                    (p_val = {currentRecord.pivotValStr})
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-emerald-300">
                    # 3. Sustituir pivote en pivots guardados
                  </div>
                  <div className="text-slate-300">
                    if &quot;{currentRecord.pivot}&quot; in e_coeffs: ...
                  </div>
                  <div className="truncate text-slate-400">
                    pivots[{`"${currentRecord.pivot}"`}] guardado ·{" "}
                    <span className="text-emerald-300">
                      {currentRecord.newlyResolved.length} colapsos
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Cascada de colapso (altura fija) */}
          <div
            aria-labelledby={`${baseId}-cascade-heading`}
            className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id={`${baseId}-cascade-heading`}
                className="truncate text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Cascada de colapso
              </h3>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-emerald-300">
                +{currentRecord && subStep === "backsub" ? currentRecord.newlyResolved.length : 0} en este paso
              </span>
            </div>

            <div className="h-[168px] overflow-y-auto pr-1">
              {!currentRecord ||
              subStep !== "backsub" ||
              currentRecord.newlyResolved.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 px-3 text-center font-mono text-xs text-slate-500">
                  {cursor === 0
                    ? "Aquí aparecerán las variables que colapsen a (x, y) en cada paso."
                    : "Ninguna variable colapsó a valor exacto en este paso."}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {currentRecord.newlyResolved.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setSelectedVar(pt.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        pt.id === "X"
                          ? "border-star/70 bg-star/15 text-star"
                          : "border-emerald-500/35 bg-emerald-500/10 text-slate-200 hover:border-emerald-400/60"
                      }`}
                    >
                      <span className="truncate font-semibold">
                        {pt.id === "X" ? "★ X" : pt.id}
                      </span>
                      <span className="shrink-0 tabular-nums text-emerald-300">
                        ({Math.round(pt.x)}, {Math.round(pt.y)})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Inspector de variable (altura fija) */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="truncate text-xs font-semibold uppercase tracking-wider text-slate-300">
                Inspector de variable
              </h3>
              <span
                className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[10px] ${
                  inspectedRow?.isX
                    ? "bg-star/20 text-star"
                    : inspectedRow?.isResolved
                      ? "bg-emerald-500/15 text-emerald-300"
                      : inspectedRow?.mentionsX
                        ? "bg-amber-500/15 text-amber-300"
                        : "bg-background/60 text-slate-500"
                }`}
              >
                {inspectedRow
                  ? inspectedRow.isX
                    ? "objetivo X"
                    : inspectedRow.isResolved
                      ? "resuelta"
                      : inspectedRow.mentionsX
                        ? "depende de X"
                        : "acoplada"
                  : "sin variable"}
              </span>
            </div>

            <div className="flex h-[126px] flex-col justify-between">
              {inspectedRow ? (
                <div className="flex h-full flex-col justify-between font-mono text-xs">
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-bold text-foreground">
                        {inspectedRow.isX ? "★ X" : inspectedRow.pivot}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-slate-400">
                        {inspectedRow.termCount}{" "}
                        {inspectedRow.termCount === 1 ? "término" : "términos"}
                      </span>
                    </div>
                    <div
                      className="truncate rounded-lg bg-background/70 px-2.5 py-2 text-slate-300"
                      title={inspectedRow.equationStr}
                    >
                      {inspectedRow.equationStr}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">Coordenada exacta:</span>
                    <span
                      className={
                        inspectedRow.coord
                          ? "font-semibold tabular-nums text-emerald-300"
                          : "text-slate-500"
                      }
                    >
                      {inspectedRow.coord
                        ? `(${Math.round(inspectedRow.coord.x)}, ${Math.round(inspectedRow.coord.y)})`
                        : "aún indeterminada"}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 px-3 text-center font-mono text-xs text-slate-500">
                  Haz clic en cualquier ecuación de la pizarra o punto del mapa
                  para inspeccionar su estado.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
