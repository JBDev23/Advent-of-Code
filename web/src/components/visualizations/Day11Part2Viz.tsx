"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day11Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type OpKind = "add" | "reflect";
type CondOp = "<" | ">";
type SubStepKind = "reverse" | "merge";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

type Interval = [number, number];

interface BranchSample {
  source: Interval;
  result: Interval;
  branch: "direct" | "bypass" | "applied";
}

interface DensityBin {
  startRatio: number; // 0..1
  endRatio: number; // 0..1
  count: number;
  intensity: number; // 0..1
}

interface ReverseInstructionRecord {
  stepOrder: number; // 0-based in reversed order
  originalLineNumber: number; // 1-based original line in file
  rawLine: string;
  opTokens: [string, string, string];
  opKind: OpKind;
  operand: number;
  hasCondition: boolean;
  condTokens: [string, CondOp, string] | null;
  condOp: CondOp | null;
  condThreshold: number | null;
  mirrorPivot: number | null;
  // Compact summary & visualizable snapshots (capped for 100k+ intervals)
  beforeCount: number;
  beforeIds: number;
  beforeMin: number;
  beforeMax: number;
  beforeIntervals: Interval[] | null; // exact list when <= MAX_EXACT_INTERVALS
  beforeBins: DensityBin[] | null; // density bins when > MAX_EXACT_INTERVALS
  preMergeCount: number;
  bypassCount: number;
  appliedCount: number;
  mergedDelta: number; // preMergeCount - afterCount
  afterCount: number;
  afterIds: number;
  afterMin: number;
  afterMax: number;
  afterIntervals: Interval[] | null; // exact list when <= MAX_EXACT_INTERVALS
  afterSample: Interval[]; // first few intervals for inspector pills
  afterBins: DensityBin[] | null;
  branchSamples: BranchSample[]; // up to 24 transitions for arrows/arcs
  firstStepIndex: number;
  finalStepIndex: number;
}

interface ExecutionStep {
  stepIndex: number;
  recordIndex: number;
  kind: SubStepKind;
}

interface SimulationData {
  records: ReverseInstructionRecord[];
  steps: ExecutionStep[];
  finalTotalIds: number;
  finalIntervalCount: number;
}

const TARGET_ACC = 2026;
const MAX_EXACT_INTERVALS = 80;
const DENSITY_BIN_COUNT = 110;

const FALLBACK_EXAMPLE = [
  "acc = acc + 48 if acc < 460",
  "acc = 1538 - acc",
  "acc = 2109 - acc if acc > 1055",
  "acc = acc + 513",
  "acc = acc + -8 if acc > 1554",
  "acc = 3937 - acc",
  "acc = 4773 - acc if acc > 2385",
  "acc = acc + 1 if acc > 2380",
  "acc = 4765 - acc if acc < 2382",
  "acc = acc + -1 if acc < 2384",
  "acc = 4769 - acc if acc < 2385",
  "acc = acc + -359",
].join("\n");

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 950, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 280, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 75, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 22, batchSize: 8 },
};

const EXACT_FORMATTER = new Intl.NumberFormat("es-ES");
const COMPACT_FORMATTER = new Intl.NumberFormat("es-ES", {
  notation: "compact",
  maximumFractionDigits: 2,
});

function formatExact(n: number): string {
  if (Number.isInteger(n)) {
    return EXACT_FORMATTER.format(n);
  }
  return new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(n);
}

function formatAxisLabel(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) {
    return COMPACT_FORMATTER.format(n);
  }
  return formatExact(n);
}

function formatSigned(n: number): string {
  if (n > 0) return `+${formatExact(n)}`;
  return formatExact(n);
}

function reverseSimple(
  start: number,
  end: number,
  opKind: OpKind,
  operand: number,
): Interval {
  if (opKind === "add") {
    return [start - operand, end - operand];
  }
  return [operand - end, operand - start];
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  const sorted = intervals
    .slice()
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Interval[] = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    const last = merged[merged.length - 1];
    if (start <= last[1] + 1) {
      if (end > last[1]) last[1] = end;
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

function buildDensityBins(
  intervals: Interval[],
  minVal: number,
  maxVal: number,
): DensityBin[] {
  const span = Math.max(1, maxVal - minVal);
  const counts = new Array<number>(DENSITY_BIN_COUNT).fill(0);
  for (const [s, e] of intervals) {
    const b0 = Math.max(
      0,
      Math.min(
        DENSITY_BIN_COUNT - 1,
        Math.floor(((s - minVal) / span) * DENSITY_BIN_COUNT),
      ),
    );
    const b1 = Math.max(
      0,
      Math.min(
        DENSITY_BIN_COUNT - 1,
        Math.floor(((e - minVal) / span) * DENSITY_BIN_COUNT),
      ),
    );
    for (let b = b0; b <= b1; b++) {
      counts[b]++;
    }
  }
  let maxCount = 1;
  for (const c of counts) {
    if (c > maxCount) maxCount = c;
  }
  const bins: DensityBin[] = [];
  for (let i = 0; i < DENSITY_BIN_COUNT; i++) {
    if (counts[i] > 0) {
      bins.push({
        startRatio: i / DENSITY_BIN_COUNT,
        endRatio: (i + 1) / DENSITY_BIN_COUNT,
        count: counts[i],
        intensity: Math.max(0.25, Math.log1p(counts[i]) / Math.log1p(maxCount)),
      });
    }
  }
  return bins;
}

function buildSimulation(raw: string): SimulationData {
  const rawLines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const totalLines = rawLines.length;
  const records: ReverseInstructionRecord[] = [];
  const steps: ExecutionStep[] = [];

  let validIntervals: Interval[] = [[TARGET_ACC, TARGET_ACC]];

  for (let revIdx = 0; revIdx < totalLines; revIdx++) {
    const origIdx = totalLines - 1 - revIdx;
    const rawLine = rawLines[origIdx];
    const rhs = rawLine.split("=")[1]?.trim() ?? "";
    const insTokens = rhs.split(/\s+/).filter(Boolean);
    if (insTokens.length < 3) continue;

    const opTokens: [string, string, string] = [
      insTokens[0],
      insTokens[1],
      insTokens[2],
    ];
    const opKind: OpKind = insTokens[1] === "+" ? "add" : "reflect";
    const operand =
      opKind === "add" ? Number(insTokens[2]) : Number(insTokens[0]);

    const hasCondition = insTokens.length > 3;
    const condOp: CondOp | null = hasCondition
      ? insTokens[5] === ">"
        ? ">"
        : "<"
      : null;
    const condThreshold: number | null = hasCondition
      ? Number(insTokens[6])
      : null;
    const condTokens: [string, CondOp, string] | null =
      hasCondition && condOp
        ? [insTokens[4], condOp, insTokens[6]]
        : null;
    const mirrorPivot = opKind === "reflect" ? operand / 2 : null;

    // Before stats
    const beforeCount = validIntervals.length;
    let beforeIds = 0;
    let beforeMin = validIntervals[0][0];
    let beforeMax = validIntervals[0][1];
    for (const [s, e] of validIntervals) {
      beforeIds += e - s + 1;
      if (s < beforeMin) beforeMin = s;
      if (e > beforeMax) beforeMax = e;
    }

    const beforeIntervals =
      beforeCount <= MAX_EXACT_INTERVALS
        ? validIntervals.map(([s, e]): Interval => [s, e])
        : null;
    const beforeBins =
      beforeCount > MAX_EXACT_INTERVALS
        ? buildDensityBins(validIntervals, beforeMin, beforeMax)
        : null;

    // Reverse every interval
    const candidates: Interval[] = [];
    const branchSamples: BranchSample[] = [];
    let bypassCount = 0;
    let appliedCount = 0;

    for (const [start, end] of validIntervals) {
      if (!hasCondition || condOp === null || condThreshold === null) {
        const res = reverseSimple(start, end, opKind, operand);
        candidates.push(res);
        appliedCount++;
        if (branchSamples.length < 24) {
          branchSamples.push({
            source: [start, end],
            result: res,
            branch: "direct",
          });
        }
      } else if (condOp === ">") {
        // Branch 1: condition was FALSE (acc <= threshold) -> unchanged
        const a1 = start;
        const b1 = Math.min(end, condThreshold);
        if (a1 <= b1) {
          candidates.push([a1, b1]);
          bypassCount++;
          if (branchSamples.length < 24) {
            branchSamples.push({
              source: [start, end],
              result: [a1, b1],
              branch: "bypass",
            });
          }
        }
        // Branch 2: condition was TRUE (acc > threshold) -> invert op & clip > threshold
        const [ns, ne] = reverseSimple(start, end, opKind, operand);
        const a2 = Math.max(ns, condThreshold + 1);
        if (a2 <= ne) {
          candidates.push([a2, ne]);
          appliedCount++;
          if (branchSamples.length < 24) {
            branchSamples.push({
              source: [start, end],
              result: [a2, ne],
              branch: "applied",
            });
          }
        }
      } else {
        // condOp === "<"
        // Branch 1: condition was FALSE (acc >= threshold) -> unchanged
        const a1 = Math.max(start, condThreshold);
        const b1 = end;
        if (a1 <= b1) {
          candidates.push([a1, b1]);
          bypassCount++;
          if (branchSamples.length < 24) {
            branchSamples.push({
              source: [start, end],
              result: [a1, b1],
              branch: "bypass",
            });
          }
        }
        // Branch 2: condition was TRUE (acc < threshold) -> invert op & clip < threshold
        const [ns, ne] = reverseSimple(start, end, opKind, operand);
        const b2 = Math.min(ne, condThreshold - 1);
        if (ns <= b2) {
          candidates.push([ns, b2]);
          appliedCount++;
          if (branchSamples.length < 24) {
            branchSamples.push({
              source: [start, end],
              result: [ns, b2],
              branch: "applied",
            });
          }
        }
      }
    }

    const preMergeCount = candidates.length;
    const merged = mergeIntervals(candidates);
    const afterCount = merged.length;
    const mergedDelta = Math.max(0, preMergeCount - afterCount);

    let afterIds = 0;
    let afterMin = merged[0]?.[0] ?? 0;
    let afterMax = merged[0]?.[1] ?? 0;
    for (const [s, e] of merged) {
      afterIds += e - s + 1;
      if (s < afterMin) afterMin = s;
      if (e > afterMax) afterMax = e;
    }

    const afterIntervals =
      afterCount <= MAX_EXACT_INTERVALS
        ? merged.map(([s, e]): Interval => [s, e])
        : null;
    const afterSample = merged.slice(0, 10);
    const afterBins =
      afterCount > MAX_EXACT_INTERVALS
        ? buildDensityBins(merged, afterMin, afterMax)
        : null;

    const firstStepIndex = steps.length;
    steps.push({
      stepIndex: firstStepIndex,
      recordIndex: records.length,
      kind: "reverse",
    });

    if (mergedDelta > 0) {
      steps.push({
        stepIndex: steps.length,
        recordIndex: records.length,
        kind: "merge",
      });
    }
    const finalStepIndex = steps.length - 1;

    records.push({
      stepOrder: records.length,
      originalLineNumber: origIdx + 1,
      rawLine,
      opTokens,
      opKind,
      operand,
      hasCondition,
      condTokens,
      condOp,
      condThreshold,
      mirrorPivot,
      beforeCount,
      beforeIds,
      beforeMin,
      beforeMax,
      beforeIntervals,
      beforeBins,
      preMergeCount,
      bypassCount,
      appliedCount,
      mergedDelta,
      afterCount,
      afterIds,
      afterMin,
      afterMax,
      afterIntervals,
      afterSample,
      afterBins,
      branchSamples,
      firstStepIndex,
      finalStepIndex,
    });

    validIntervals = merged;
  }

  let finalTotalIds = 0;
  for (const [s, e] of validIntervals) {
    finalTotalIds += e - s + 1;
  }

  return {
    records,
    steps,
    finalTotalIds,
    finalIntervalCount: validIntervals.length,
  };
}

interface NumberLineDomain {
  min: number;
  max: number;
}

function computeDomain(rec: ReverseInstructionRecord | null): NumberLineDomain {
  if (!rec) {
    return { min: TARGET_ACC - 400, max: TARGET_ACC + 400 };
  }

  const anchors: number[] = [
    rec.beforeMin,
    rec.beforeMax,
    rec.afterMin,
    rec.afterMax,
  ];
  if (rec.hasCondition && rec.condThreshold !== null) {
    anchors.push(rec.condThreshold);
  }
  if (rec.mirrorPivot !== null) {
    anchors.push(rec.mirrorPivot);
  }

  let rawMin = Math.min(...anchors);
  let rawMax = Math.max(...anchors);
  let span = rawMax - rawMin;
  if (span === 0) {
    span = Math.max(20, Math.abs(rawMin) * 0.1 || 100);
    rawMin -= span / 2;
    rawMax += span / 2;
  }
  const pad = span * 0.18;
  return { min: rawMin - pad, max: rawMax + pad };
}

const PYTHON_LINES = [
  { line: 44, code: "def reverse_ins(start: int, end: int, ins: list[str]):" },
  { line: 46, code: '    if len(ins) == 3 and ins[1] == "+": return [(start - X, end - X)]' },
  { line: 49, code: "    if len(ins) == 3:                 return [(X - end, X - start)]" },
  { line: 55, code: '    if cond == ">":  # rama NO cumple (<= Y) + rama SÍ cumple (> Y)' },
  { line: 58, code: "        candidates += [(start, min(end, Y)), (max(ns, Y+1), ne)]" },
  { line: 64, code: '    else:            # rama NO cumple (>= Y) + rama SÍ cumple (< Y)' },
  { line: 67, code: "        candidates += [(max(start, Y), end), (ns, min(ne, Y-1))]" },
  { line: 77, code: "def merge_intervals(intervals):  # fusiona si start <= last_end + 1" },
  { line: 101, code: "for line in reversed(lines):" },
  { line: 106, code: "    new_valid.extend(reverse_ins(start, end, ins))" },
  { line: 108, code: "    valid_intervals = merge_intervals(new_valid)" },
] as const;

function getHighlightedPythonLines(
  rec: ReverseInstructionRecord | null,
  kind: SubStepKind | null,
): Set<number> {
  if (!rec || !kind) return new Set();
  if (kind === "merge") {
    return new Set([77, 108]);
  }
  const lines = new Set<number>([101, 106]);
  if (!rec.hasCondition) {
    lines.add(rec.opKind === "add" ? 46 : 49);
  } else if (rec.condOp === ">") {
    lines.add(55);
    lines.add(58);
    lines.add(rec.opKind === "add" ? 46 : 49);
  } else {
    lines.add(64);
    lines.add(67);
    lines.add(rec.opKind === "add" ? 46 : 49);
  }
  return lines;
}

export function Day11Part2Viz({ datasets }: Day11Part2VizProps) {
  const baseId = useId();
  const hasInput = Boolean(datasets.input && datasets.input.trim().length > 0);
  const exampleRaw =
    datasets.example && datasets.example.trim().length > 0
      ? datasets.example
      : FALLBACK_EXAMPLE;

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("example");
  const [speedKey, setSpeedKey] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const timerRef = useRef<number | null>(null);
  const tapeContainerRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const rawData = useMemo(() => {
    if (datasetKey === "input" && hasInput && datasets.input) {
      return datasets.input;
    }
    return exampleRaw;
  }, [datasetKey, hasInput, datasets.input, exampleRaw]);

  const sim = useMemo(() => buildSimulation(rawData), [rawData]);
  const totalSteps = sim.steps.length;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;

  const activeStep =
    cursor > 0 ? sim.steps[Math.min(cursor - 1, totalSteps - 1)] : null;
  const activeRec = activeStep
    ? sim.records[activeStep.recordIndex] ?? null
    : null;
  const activeKind = activeStep?.kind ?? null;

  const currentIntervalCount = activeRec ? activeRec.afterCount : 1;
  const currentTotalIds = activeRec ? activeRec.afterIds : 1;
  const currentMin = activeRec ? activeRec.afterMin : TARGET_ACC;
  const currentMax = activeRec ? activeRec.afterMax : TARGET_ACC;
  const currentSample: Interval[] = activeRec
    ? activeRec.afterSample
    : [[TARGET_ACC, TARGET_ACC]];

  useEffect(() => {
    if (!isPlaying) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const cfg = SPEED_CONFIGS[speedKey];
    timerRef.current = window.setInterval(() => {
      setCursor((prev) => {
        const next = prev + cfg.batchSize;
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
  }, [isPlaying, speedKey, totalSteps]);

  // Keep active reversed instruction centered inside tape without page scroll
  useEffect(() => {
    const container = tapeContainerRef.current;
    const row = activeRowRef.current;
    if (!container || !row) return;
    const targetTop =
      row.offsetTop - container.clientHeight / 2 + row.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: speedKey === "turbo" || speedKey === "25x" ? "auto" : "smooth",
    });
  }, [activeRec?.stepOrder, speedKey]);

  function handleSelectDataset(nextKey: DatasetKey) {
    setIsPlaying(false);
    setCursor(0);
    setDatasetKey(nextKey);
  }

  function handleTogglePlay() {
    if (totalSteps === 0) return;
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStepBack() {
    setIsPlaying(false);
    setCursor((prev) => Math.max(0, prev - 1));
  }

  function handleStepForward() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(totalSteps, prev + 1));
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleJumpToRecord(rec: ReverseInstructionRecord) {
    setIsPlaying(false);
    setCursor(rec.finalStepIndex + 1);
  }

  // SVG number-line geometry with glitch-free rAF camera & motion
  const svgWidth = 920;
  const svgHeight = 264;
  const padX = 64;
  const trackLeft = padX - 16;
  const trackTop = 24;
  const trackWidth = svgWidth - trackLeft * 2;
  const trackHeight = 172;
  const beforeY = 82;
  const afterY = 158;

  const targetDomain = useMemo(() => computeDomain(activeRec), [activeRec]);
  const isFastPlayback =
    isPlaying && (speedKey === "25x" || speedKey === "turbo");
  const animDurationMs = isFastPlayback
    ? 0
    : isPlaying && speedKey === "4x"
      ? 180
      : 460;
  const animKey = `${datasetKey}:${cursor}`;

  const [animState, setAnimState] = useState<{
    key: string;
    min: number;
    max: number;
    progress: number;
    dataset: DatasetKey;
  }>(() => ({
    key: animKey,
    min: targetDomain.min,
    max: targetDomain.max,
    progress: 1,
    dataset: datasetKey,
  }));

  const currentDomainRef = useRef<{
    min: number;
    max: number;
    dataset: DatasetKey;
  }>({
    min: targetDomain.min,
    max: targetDomain.max,
    dataset: datasetKey,
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const datasetChanged = currentDomainRef.current.dataset !== datasetKey;
    const shouldSnapAll =
      prefersReduced || animDurationMs === 0 || datasetChanged || cursor === 0;

    if (shouldSnapAll) {
      currentDomainRef.current = {
        min: targetDomain.min,
        max: targetDomain.max,
        dataset: datasetKey,
      };
      const rafId = window.requestAnimationFrame(() => {
        setAnimState({
          key: animKey,
          min: targetDomain.min,
          max: targetDomain.max,
          progress: 1,
          dataset: datasetKey,
        });
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    const prevMin = currentDomainRef.current.min;
    const prevMax = currentDomainRef.current.max;
    const endMin = targetDomain.min;
    const endMax = targetDomain.max;

    const oldSpan = Math.max(1, prevMax - prevMin);
    const newSpan = Math.max(1, endMax - endMin);
    const scaleRatio = Math.max(oldSpan, newSpan) / Math.min(oldSpan, newSpan);
    const snapCamera = scaleRatio > 12;

    const startMin = snapCamera ? endMin : prevMin;
    const startMax = snapCamera ? endMax : prevMax;
    let startTime: number | null = null;
    let rafId = 0;

    function tick(now: number) {
      if (startTime === null) startTime = now;
      const raw = Math.min(1, (now - startTime) / animDurationMs);
      const camT = 1 - Math.pow(1 - raw, 4);
      const motionT =
        raw < 0.5
          ? 4 * raw * raw * raw
          : 1 - Math.pow(-2 * raw + 2, 3) / 2;

      const min = startMin + (endMin - startMin) * camT;
      const max = startMax + (endMax - startMax) * camT;

      currentDomainRef.current = { min, max, dataset: datasetKey };
      setAnimState({
        key: animKey,
        min,
        max,
        progress: motionT,
        dataset: datasetKey,
      });

      if (raw < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    targetDomain.min,
    targetDomain.max,
    cursor,
    datasetKey,
    animDurationMs,
    animKey,
  ]);

  const isInstant =
    isFastPlayback || cursor === 0 || animState.dataset !== datasetKey;
  const isCurrentFrame = animState.key === animKey;

  const prevSpan = Math.max(1, animState.max - animState.min);
  const nextSpan = Math.max(1, targetDomain.max - targetDomain.min);
  const pendingScaleJump =
    Math.max(prevSpan, nextSpan) / Math.min(prevSpan, nextSpan) > 12;

  const renderMin =
    isInstant || (!isCurrentFrame && pendingScaleJump)
      ? targetDomain.min
      : animState.min;
  const renderMax =
    isInstant || (!isCurrentFrame && pendingScaleJump)
      ? targetDomain.max
      : animState.max;
  const animT = isInstant ? 1 : isCurrentFrame ? animState.progress : 0;

  const renderTicks = useMemo(() => {
    const totalSpan = renderMax - renderMin;
    return [0, 0.25, 0.5, 0.75, 1].map((t) =>
      Math.round(renderMin + totalSpan * t),
    );
  }, [renderMin, renderMax]);

  function toX(value: number): number {
    const span = renderMax - renderMin;
    if (span === 0) return svgWidth / 2;
    const ratio = (value - renderMin) / span;
    return padX + ratio * (svgWidth - padX * 2);
  }

  function clampLabelX(x: number, halfWidth: number): number {
    return Math.max(halfWidth + 8, Math.min(svgWidth - halfWidth - 8, x));
  }

  const highlightedPyLines = useMemo(
    () => getHighlightedPythonLines(activeRec, activeKind),
    [activeRec, activeKind],
  );

  const statusBadge = useMemo(() => {
    if (!activeRec || !activeKind) {
      return {
        label: "Objetivo final: [2.026, 2.026]",
        cls: "border-slate-600/60 bg-slate-800/70 text-slate-300",
      };
    }
    if (activeKind === "merge") {
      return {
        label: `Fusión: ${formatExact(activeRec.preMergeCount)} → ${formatExact(activeRec.afterCount)} intervalos`,
        cls: "border-violet-400/50 bg-violet-500/15 text-violet-300",
      };
    }
    if (activeRec.hasCondition) {
      return {
        label: `Bifurca if acc ${activeRec.condOp} ${formatAxisLabel(activeRec.condThreshold!)}`,
        cls: "border-sky-400/50 bg-sky-500/15 text-sky-300",
      };
    }
    return activeRec.opKind === "add"
      ? {
          label: `Invierte suma (${formatSigned(-activeRec.operand)})`,
          cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300",
        }
      : {
          label: `Invierte espejo (${formatAxisLabel(activeRec.operand)} − [a,b])`,
          cls: "border-amber-400/50 bg-amber-500/15 text-amber-300",
        };
  }, [activeRec, activeKind]);

  const xThreshold =
    activeRec?.hasCondition && activeRec.condThreshold !== null
      ? toX(activeRec.condThreshold)
      : null;
  const xPivot =
    activeRec?.mirrorPivot !== null && activeRec !== null
      ? toX(activeRec.mirrorPivot)
      : null;

  const isDensityMode = Boolean(activeRec && activeRec.afterIntervals === null);

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">
      {/* Barra superior: selector de dataset + controles */}
      <div className="flex flex-col gap-4 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar conjunto de datos"
            className="inline-flex rounded-xl border border-border bg-background/70 p-1"
          >
            <button
              type="button"
              onClick={() => handleSelectDataset("example")}
              aria-pressed={datasetKey === "example"}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                datasetKey === "example"
                  ? "bg-surface-elevated text-code ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Ejemplo (12)
            </button>
            {hasInput ? (
              <button
                type="button"
                onClick={() => handleSelectDataset("input")}
                aria-pressed={datasetKey === "input"}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                  datasetKey === "input"
                    ? "bg-surface-elevated text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Sintético ({datasets.input ? datasets.input.trim().split(/\r?\n/).filter(Boolean).length : 0})
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Velocidad de reproducción"
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-background/70 p-1"
          >
            <span className="px-2 font-mono text-[11px] text-slate-400">
              Vel:
            </span>
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => {
              const cfg = SPEED_CONFIGS[key];
              const active = speedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSpeedKey(key)}
                  aria-pressed={active}
                  className={`rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                    active
                      ? "bg-surface-elevated text-star ring-1 ring-star/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Transporte + Progreso */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex w-32 items-center justify-center gap-2 rounded-xl bg-code px-4 py-2 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true">
                {isPlaying ? "❚❚" : isFinished ? "↻" : "▶"}
              </span>
              <span>
                {isPlaying ? "Pausar" : isFinished ? "Repetir" : "Reproducir"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleStepBack}
              disabled={cursor <= 0}
              aria-label="Paso anterior"
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs text-slate-200 transition-colors hover:border-code/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ← Paso
            </button>

            <button
              type="button"
              onClick={handleStepForward}
              disabled={isFinished}
              aria-label="Paso siguiente"
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs text-slate-200 transition-colors hover:border-code/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Paso →
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0 && !isPlaying}
              className="rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-xs text-slate-300 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reiniciar
            </button>

            <button
              type="button"
              onClick={handleJumpEnd}
              disabled={isFinished}
              className="rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-xs text-slate-300 transition-colors hover:border-star/50 hover:text-star disabled:cursor-not-allowed disabled:opacity-40"
            >
              Final ⏭
            </button>
          </div>

          <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-400">
            <span>
              Inversa{" "}
              <strong className="text-foreground">
                {activeRec ? activeRec.stepOrder + 1 : 0}
              </strong>{" "}
              / {sim.records.length}
            </span>
            <span className="text-slate-600">·</span>
            <span>
              Paso <strong className="text-foreground">{cursor}</strong> /{" "}
              {totalSteps}
            </span>
          </div>
        </div>

        <progress
          aria-label="Progreso de propagación inversa de intervalos"
          className="aoc-progress h-2 w-full"
          value={cursor}
          max={Math.max(1, totalSteps)}
        />
      </div>

      {/* KPIs principales (altura estable) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          className={`min-w-0 rounded-xl border p-3.5 transition-colors ${
            isFinished
              ? "border-star/50 bg-star/10"
              : "border-border bg-background/60"
          }`}
        >
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {isFinished ? "★★ Total IDs Válidos" : "IDs válidos acumulados"}
          </p>
          <p
            className={`mt-1 truncate font-mono text-lg font-bold tabular-nums sm:text-xl ${
              isFinished ? "text-star" : "text-code"
            }`}
            title={formatExact(currentTotalIds)}
          >
            {formatExact(currentTotalIds)}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            Objetivo final: acc = 2.026
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-background/60 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Operación inversa
          </p>
          <div className="mt-1.5 flex h-6 items-center">
            <span
              title={statusBadge.label}
              className={`inline-block max-w-full truncate whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium ${statusBadge.cls}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500">
            {activeRec
              ? `Línea original #${activeRec.originalLineNumber}`
              : "Recorrido de abajo → arriba"}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-background/60 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Intervalos activos
          </p>
          <p className="mt-1 truncate font-mono text-lg font-bold tabular-nums text-foreground">
            {formatExact(currentIntervalCount)}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-500">
            {activeRec
              ? activeRec.mergedDelta > 0
                ? `${formatExact(activeRec.preMergeCount)} cand. (−${formatExact(activeRec.mergedDelta)} fus.)`
                : `${formatExact(activeRec.preMergeCount)} candidatos`
              : "1 intervalo semilla"}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-background/60 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Extensión [mín, máx]
          </p>
          <p
            className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-slate-200"
            title={`${formatExact(currentMin)} .. ${formatExact(currentMax)}`}
          >
            {formatAxisLabel(currentMin)} … {formatAxisLabel(currentMax)}
          </p>
          <p className="mt-1 truncate font-mono text-[11px] text-slate-500">
            {isDensityMode ? "Modo densidad (alta escala)" : "Vista exacta por intervalo"}
          </p>
        </div>
      </div>

      {/* OPCIÓN 2 ADAPTADA: Recta del almacén en reversa (Intervalos, Espejos y Bifurcaciones) */}
      <section
        aria-labelledby={`${baseId}-rev-numberline-heading`}
        className="rounded-2xl border border-border bg-background/70 p-4"
      >
        <div className="mb-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3
              id={`${baseId}-rev-numberline-heading`}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Recta del almacén en reversa · Intervalos, Espejos y Bifurcaciones
            </h3>
            <p className="text-xs text-slate-400">
              <span className="text-slate-300">Arriba</span> intervalos de
              salida → <span className="text-emerald-300">Abajo</span>{" "}
              preimágenes válidas (
              <span className="text-sky-300">rama omitida</span> +{" "}
              <span className="text-amber-300">rama invertida</span>)
            </p>
          </div>
          <div
            title={
              activeRec
                ? activeRec.rawLine
                : "Inicio en reversa: valid_intervals = [(2026, 2026)]"
            }
            className="flex h-8 items-center justify-between gap-3 overflow-hidden rounded-lg border border-border bg-surface px-3 font-mono text-xs text-slate-300"
          >
            {activeRec ? (
              <span className="min-w-0 truncate whitespace-nowrap">
                <span className="tabular-nums text-slate-400">
                  Línea #{activeRec.originalLineNumber}:
                </span>{" "}
                <strong className="text-foreground">{activeRec.rawLine}</strong>
              </span>
            ) : (
              <span className="truncate whitespace-nowrap text-slate-400">
                Semilla inversa: valid_intervals = [(2.026, 2.026)]
              </span>
            )}
            {isDensityMode ? (
              <span className="shrink-0 whitespace-nowrap rounded bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                Mapa de densidad · {formatExact(currentIntervalCount)} int.
              </span>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Recta numérica inversa mostrando cómo los intervalos válidos se trasladan, reflejan y bifurcan hacia atrás"
            className="h-auto w-full min-w-[600px]"
          >
            <defs>
              <clipPath id={`${baseId}-track-clip`}>
                <rect
                  x={trackLeft}
                  y={trackTop}
                  width={trackWidth}
                  height={trackHeight}
                  rx={12}
                />
              </clipPath>
            </defs>

            {/* Fondo del carril */}
            <rect
              x={trackLeft}
              y={trackTop}
              width={trackWidth}
              height={trackHeight}
              rx={12}
              fill="#0c1324"
              stroke="#1e2b45"
              strokeWidth={1}
            />

            {/* Zona condicional (if acc > Y / if acc < Y) */}
            {activeRec?.hasCondition &&
            activeRec.condOp !== null &&
            xThreshold !== null ? (
              <g opacity={0.25 + 0.75 * animT}>
                <g clipPath={`url(#${baseId}-track-clip)`}>
                  {activeRec.condOp === "<" ? (
                    <rect
                      x={trackLeft}
                      y={trackTop}
                      width={Math.max(
                        0,
                        Math.min(trackWidth, xThreshold - trackLeft),
                      )}
                      height={trackHeight}
                      fill="rgba(16, 185, 129, 0.08)"
                    />
                  ) : (
                    <rect
                      x={Math.max(trackLeft, xThreshold)}
                      y={trackTop}
                      width={Math.max(
                        0,
                        trackLeft + trackWidth - Math.max(trackLeft, xThreshold),
                      )}
                      height={trackHeight}
                      fill="rgba(16, 185, 129, 0.08)"
                    />
                  )}

                  <line
                    x1={xThreshold}
                    y1={trackTop + 2}
                    x2={xThreshold}
                    y2={trackTop + trackHeight - 2}
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />

                  <text
                    x={
                      activeRec.condOp === "<"
                        ? Math.max(
                            trackLeft + 62,
                            (trackLeft + Math.min(trackLeft + trackWidth, xThreshold)) /
                              2,
                          )
                        : Math.min(
                            trackLeft + trackWidth - 62,
                            (Math.max(trackLeft, xThreshold) +
                              (trackLeft + trackWidth)) /
                              2,
                          )
                    }
                    y={41}
                    textAnchor="middle"
                    className="fill-emerald-300/85 font-mono text-[10px] font-semibold"
                  >
                    {`RAMA SÍ (${activeRec.condOp} Y)`}
                  </text>
                </g>

                <g transform={`translate(${clampLabelX(xThreshold, 84)}, 14)`}>
                  <rect
                    x={-84}
                    y={-11}
                    width={168}
                    height={20}
                    rx={6}
                    fill="#161f19"
                    stroke="#38bdf8"
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    className="fill-sky-200 font-mono text-[10px]"
                  >
                    {`Umbral Y = ${formatAxisLabel(activeRec.condThreshold!)}`}
                  </text>
                </g>
              </g>
            ) : null}

            {/* Espejo vertical X/2 cuando la operación es reflexión */}
            {activeRec &&
            activeRec.opKind === "reflect" &&
            xPivot !== null ? (
              <g opacity={0.25 + 0.75 * animT}>
                <g clipPath={`url(#${baseId}-track-clip)`}>
                  <line
                    x1={xPivot}
                    y1={trackTop + 10}
                    x2={xPivot}
                    y2={trackTop + trackHeight - 6}
                    stroke="#fbbf24"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                </g>
                <g transform={`translate(${clampLabelX(xPivot, 90)}, 244)`}>
                  <rect
                    x={-90}
                    y={-11}
                    width={180}
                    height={20}
                    rx={6}
                    fill="#1d1810"
                    stroke="#fbbf24"
                    strokeOpacity={0.6}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    className="fill-amber-300 font-mono text-[10px] font-semibold"
                  >
                    {`Espejo X/2 = ${formatAxisLabel(activeRec.mirrorPivot!)}`}
                  </text>
                </g>
              </g>
            ) : null}

            {/* Etiquetas de carriles */}
            <text
              x={trackLeft + 10}
              y={beforeY - 14}
              className="fill-slate-500 font-mono text-[9px] uppercase tracking-wider"
            >
              Después (salida)
            </text>
            <text
              x={trackLeft + 10}
              y={afterY - 14}
              className="fill-code/80 font-mono text-[9px] uppercase tracking-wider"
            >
              Antes (preimágenes válidas)
            </text>

            {/* Dos ejes horizontales: salida (arriba) y preimagen (abajo) */}
            <line
              x1={padX - 8}
              y1={beforeY}
              x2={svgWidth - padX + 8}
              y2={beforeY}
              stroke="#243351"
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
            <line
              x1={padX - 8}
              y1={afterY}
              x2={svgWidth - padX + 8}
              y2={afterY}
              stroke="#334566"
              strokeWidth={2}
            />

            {/* Ticks del eje inferior */}
            {renderTicks.map((tick, idx) => {
              const tx = toX(tick);
              return (
                <g key={`${idx}-${tick}`}>
                  <line
                    x1={tx}
                    y1={afterY - 4}
                    x2={tx}
                    y2={afterY + 5}
                    stroke="#475d85"
                    strokeWidth={1.5}
                  />
                  <text
                    x={tx}
                    y={afterY + 21}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {formatAxisLabel(tick)}
                  </text>
                </g>
              );
            })}

            {/* Líneas de flujo (muestra de bifurcaciones / traslaciones / reflexiones) */}
            {activeRec ? (
              <g clipPath={`url(#${baseId}-track-clip)`}>
                {activeRec.branchSamples.map((sample, idx) => {
                  const sx = toX((sample.source[0] + sample.source[1]) / 2);
                  const tx = toX((sample.result[0] + sample.result[1]) / 2);
                  const midY = (beforeY + afterY) / 2;
                  const curX = sx + (tx - sx) * animT;
                  const curY = beforeY + (afterY - beforeY) * animT;
                  const strokeColor =
                    sample.branch === "bypass"
                      ? "#38bdf8"
                      : activeRec.opKind === "reflect"
                        ? "#fbbf24"
                        : "#34d399";
                  return (
                    <path
                      key={idx}
                      d={`M ${sx} ${beforeY + 4} C ${sx} ${midY} ${curX} ${midY} ${curX} ${curY - 4}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={1.4}
                      strokeOpacity={0.35 + 0.3 * animT}
                      strokeDasharray={
                        sample.branch === "bypass" ? "3 3" : undefined
                      }
                    />
                  );
                })}
              </g>
            ) : null}

            {/* Intervalos de SALIDA (carril superior) */}
            {activeRec ? (
              <g clipPath={`url(#${baseId}-track-clip)`}>
                {activeRec.beforeIntervals ? (
                  activeRec.beforeIntervals.map(([s, e], idx) => {
                    const x1 = toX(s);
                    const x2 = toX(e);
                    const w = Math.max(5, x2 - x1);
                    const x = x2 - x1 < 5 ? (x1 + x2) / 2 - 2.5 : x1;
                    return (
                      <rect
                        key={idx}
                        x={x}
                        y={beforeY - 5}
                        width={w}
                        height={10}
                        rx={3}
                        fill="#475569"
                        fillOpacity={0.75}
                        stroke="#94a3b8"
                        strokeWidth={1}
                      >
                        <title>{`[${formatExact(s)}, ${formatExact(e)}]`}</title>
                      </rect>
                    );
                  })
                ) : activeRec.beforeBins ? (
                  activeRec.beforeBins.map((bin, idx) => {
                    const bx1 = toX(
                      activeRec.beforeMin +
                        (activeRec.beforeMax - activeRec.beforeMin) *
                          bin.startRatio,
                    );
                    const bx2 = toX(
                      activeRec.beforeMin +
                        (activeRec.beforeMax - activeRec.beforeMin) *
                          bin.endRatio,
                    );
                    return (
                      <rect
                        key={idx}
                        x={bx1}
                        y={beforeY - 5}
                        width={Math.max(2, bx2 - bx1)}
                        height={10}
                        rx={1.5}
                        fill="#64748b"
                        fillOpacity={bin.intensity * 0.75}
                      />
                    );
                  })
                ) : null}
              </g>
            ) : null}

            {/* Intervalos VÁLIDOS resultantes (carril inferior) */}
            <g clipPath={`url(#${baseId}-track-clip)`}>
              {!activeRec ? (
                /* Semilla inicial [2026, 2026] */
                <g>
                  <circle
                    cx={toX(TARGET_ACC)}
                    cy={afterY}
                    r={12}
                    fill="#34d399"
                    opacity={0.2}
                  />
                  <circle
                    cx={toX(TARGET_ACC)}
                    cy={afterY}
                    r={6.5}
                    fill="#34d399"
                    stroke="#0f1511"
                    strokeWidth={2}
                  />
                </g>
              ) : activeRec.afterIntervals ? (
                activeRec.afterIntervals.map(([s, e], idx) => {
                  const x1 = toX(s);
                  const x2 = toX(e);
                  const w = Math.max(6, x2 - x1);
                  const x = x2 - x1 < 6 ? (x1 + x2) / 2 - 3 : x1;
                  const fill =
                    activeKind === "merge"
                      ? "#a78bfa"
                      : activeRec.opKind === "reflect"
                        ? "#fbbf24"
                        : "#34d399";
                  return (
                    <rect
                      key={idx}
                      x={x}
                      y={afterY - 6}
                      width={w}
                      height={12}
                      rx={4}
                      fill={fill}
                      fillOpacity={0.25 + 0.75 * animT}
                      stroke="#0f1511"
                      strokeWidth={1.2}
                    >
                      <title>{`[${formatExact(s)}, ${formatExact(e)}] (${formatExact(e - s + 1)} IDs)`}</title>
                    </rect>
                  );
                })
              ) : activeRec.afterBins ? (
                activeRec.afterBins.map((bin, idx) => {
                  const bx1 = toX(
                    activeRec.afterMin +
                      (activeRec.afterMax - activeRec.afterMin) *
                        bin.startRatio,
                  );
                  const bx2 = toX(
                    activeRec.afterMin +
                      (activeRec.afterMax - activeRec.afterMin) * bin.endRatio,
                  );
                  const fill =
                    activeKind === "merge"
                      ? "#a78bfa"
                      : activeRec.opKind === "reflect"
                        ? "#fbbf24"
                        : "#34d399";
                  return (
                    <rect
                      key={idx}
                      x={bx1}
                      y={afterY - 7}
                      width={Math.max(2.5, bx2 - bx1)}
                      height={14}
                      rx={1.5}
                      fill={fill}
                      fillOpacity={bin.intensity * (0.3 + 0.7 * animT)}
                    />
                  );
                })
              ) : null}
            </g>

            {/* Etiqueta inferior resumen */}
            <g transform={`translate(${svgWidth / 2}, 216)`}>
              <rect
                x={-138}
                y={-11}
                width={276}
                height={20}
                rx={8}
                fill="#161f19"
                stroke={activeKind === "merge" ? "#a78bfa" : "#34d399"}
                strokeOpacity={0.7}
                strokeWidth={1}
              />
              <text
                x={0}
                y={3}
                textAnchor="middle"
                className="fill-foreground font-mono text-[11px] font-semibold"
              >
                {`${formatExact(currentIntervalCount)} ${currentIntervalCount === 1 ? "intervalo" : "intervalos"} · ${formatExact(currentTotalIds)} IDs`}
              </text>
            </g>
          </svg>
        </div>
      </section>

      {/* OPCIÓN 1 ADAPTADA: Cinta invertida + Motor de intervalos (reverse_ins & merge_intervals) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Izquierda: Cinta de programa en orden inverso */}
        <section
          aria-labelledby={`${baseId}-rev-tape-heading`}
          className="flex flex-col overflow-hidden rounded-2xl border border-border bg-background/70 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-border/70 bg-surface-elevated/50 px-4 py-2.5">
            <h3
              id={`${baseId}-rev-tape-heading`}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Programa invertido ({sim.records.length})
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              Abajo → Arriba
            </span>
          </div>

          <div
            ref={tapeContainerRef}
            className="max-h-[450px] overflow-y-auto p-2"
          >
            <ul className="flex flex-col gap-1">
              {sim.records.map((rec) => {
                const isActive = activeRec?.stepOrder === rec.stepOrder;
                const isDone =
                  activeRec !== null && rec.stepOrder < activeRec.stepOrder;

                return (
                  <li key={rec.stepOrder}>
                    <button
                      ref={isActive ? activeRowRef : null}
                      type="button"
                      onClick={() => handleJumpToRecord(rec)}
                      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        isActive
                          ? "border-code/60 bg-code/10 text-foreground ring-1 ring-code/30"
                          : isDone
                            ? "border-transparent bg-surface/50 text-slate-300 hover:bg-surface-elevated/60"
                            : "border-transparent bg-transparent text-slate-400 hover:bg-surface-elevated/40"
                      }`}
                    >
                      <span className="w-7 shrink-0 text-[11px] text-slate-500 tabular-nums">
                        #{String(rec.originalLineNumber).padStart(3, "0")}
                      </span>

                      <span
                        aria-hidden="true"
                        className={`w-4 shrink-0 text-center text-[11px] font-bold ${
                          isActive
                            ? "text-code"
                            : isDone
                              ? rec.hasCondition
                                ? "text-sky-400"
                                : rec.opKind === "add"
                                  ? "text-emerald-400"
                                  : "text-amber-400"
                              : "text-slate-600"
                        }`}
                      >
                        {isActive ? "◀" : isDone ? "✓" : "·"}
                      </span>

                      <span
                        className="min-w-0 flex-1 truncate"
                        title={rec.rawLine}
                      >
                        <span className="text-slate-500">acc = </span>
                        <span
                          className={
                            rec.opKind === "add"
                              ? "text-emerald-300"
                              : "text-amber-300"
                          }
                        >
                          {rec.opTokens.join(" ")}
                        </span>
                        {rec.hasCondition && rec.condTokens ? (
                          <span className="text-sky-300/90">
                            {" "}
                            if {rec.condTokens.join(" ")}
                          </span>
                        ) : null}
                      </span>

                      <span className="shrink-0 rounded bg-surface-elevated/80 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-400">
                        {formatAxisLabel(rec.afterCount)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Derecha: Motor reverse_ins + merge_intervals + código real */}
        <section
          aria-labelledby={`${baseId}-rev-cpu-heading`}
          className="flex flex-col gap-4 rounded-2xl border border-border bg-background/70 p-4 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
            <h3
              id={`${baseId}-rev-cpu-heading`}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Motor Inverso · <code className="text-code">reverse_ins()</code> y{" "}
              <code className="text-violet-300">merge_intervals()</code>
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              Propagación por rangos
            </span>
          </div>

          {/* 1. Intervalos activos (strip fija sin saltos) */}
          <div className="rounded-xl border border-border bg-surface/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                1. <code className="text-slate-200">valid_intervals</code>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {formatExact(currentIntervalCount)}{" "}
                {currentIntervalCount === 1 ? "intervalo" : "intervalos"}
              </span>
            </div>

            <div className="mt-2 flex h-8 items-center overflow-x-auto">
              <div className="flex flex-nowrap items-center gap-1.5 font-mono text-xs">
                {currentSample.map(([s, e], idx) => (
                  <span
                    key={`${idx}-${s}-${e}`}
                    className="shrink-0 whitespace-nowrap rounded-md border border-code/40 bg-code/10 px-2 py-0.5 text-code tabular-nums"
                    title={`${formatExact(e - s + 1)} IDs`}
                  >
                    {s === e
                      ? `[${formatExact(s)}]`
                      : `[${formatExact(s)}, ${formatExact(e)}]`}
                  </span>
                ))}
                {currentIntervalCount > currentSample.length ? (
                  <span className="shrink-0 whitespace-nowrap rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-[11px] text-slate-400">
                    +{formatExact(currentIntervalCount - currentSample.length)}{" "}
                    más…
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* 2. Regla inversa + 3. Bifurcación / Fusión */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Regla de inversión */}
            <div
              className={`flex min-h-[6.75rem] min-w-0 flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                activeRec
                  ? activeRec.opKind === "add"
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-amber-500/40 bg-amber-500/10"
                  : "border-border bg-surface/80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  2. Inversa aritmética
                </span>
                {activeRec ? (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      activeRec.opKind === "add"
                        ? "bg-emerald-400/20 text-emerald-300"
                        : "bg-amber-400/20 text-amber-300"
                    }`}
                  >
                    {activeRec.opKind === "add" ? "TRASLACIÓN" : "ESPEJO"}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-500">
                    ESPERA
                  </span>
                )}
              </div>

              {activeRec ? (
                <div className="mt-2 space-y-1 font-mono text-xs">
                  <p
                    className="truncate whitespace-nowrap text-slate-200"
                    title={
                      activeRec.opKind === "add"
                        ? `[start - ${formatExact(activeRec.operand)}, end - ${formatExact(activeRec.operand)}]`
                        : `[${formatExact(activeRec.operand)} - end, ${formatExact(activeRec.operand)} - start]`
                    }
                  >
                    {activeRec.opKind === "add"
                      ? `[s − ${formatAxisLabel(activeRec.operand)}, e − ${formatAxisLabel(activeRec.operand)}]`
                      : `[${formatAxisLabel(activeRec.operand)} − e, ${formatAxisLabel(activeRec.operand)} − s]`}
                  </p>
                  <p className="truncate whitespace-nowrap text-[11px] text-slate-400">
                    {activeRec.opKind === "add"
                      ? `Desplaza cada rango ${formatSigned(-activeRec.operand)}`
                      : `Refleja cada rango sobre X/2 = ${formatAxisLabel(activeRec.mirrorPivot!)}`}
                  </p>
                </div>
              ) : (
                <div className="mt-2 space-y-1 font-mono text-xs text-slate-500">
                  <p className="truncate whitespace-nowrap">
                    Esperando instrucción…
                  </p>
                  <p className="text-[11px] text-slate-600">—</p>
                </div>
              )}
            </div>

            {/* Ramas condicionales y fusión */}
            <div
              className={`flex min-h-[6.75rem] min-w-0 flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                activeKind === "merge"
                  ? "border-violet-500/50 bg-violet-500/10"
                  : activeRec?.hasCondition
                    ? "border-sky-500/40 bg-sky-500/10"
                    : "border-border bg-surface/80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  3. Ramas y fusión
                </span>
                {activeKind === "merge" ? (
                  <span className="shrink-0 rounded-full bg-violet-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-300">
                    MERGE
                  </span>
                ) : activeRec?.hasCondition ? (
                  <span className="shrink-0 rounded-full bg-sky-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                    2 RAMAS
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    1 RAMA
                  </span>
                )}
              </div>

              {activeRec ? (
                <div className="mt-2 space-y-1 font-mono text-xs tabular-nums">
                  <p className="truncate whitespace-nowrap text-slate-200">
                    <span className="text-sky-300">
                      {formatExact(activeRec.bypassCount)} omitida
                    </span>{" "}
                    ·{" "}
                    <span className="text-emerald-300">
                      {formatExact(activeRec.appliedCount)} invertida
                    </span>
                  </p>
                  <p className="truncate whitespace-nowrap text-[11px] text-slate-400">
                    {activeRec.mergedDelta > 0
                      ? `merge_intervals fusiona ${formatExact(activeRec.mergedDelta)} → ${formatExact(activeRec.afterCount)}`
                      : `Sin solapes → ${formatExact(activeRec.afterCount)} intervalos`}
                  </p>
                </div>
              ) : (
                <div className="mt-2 space-y-1 font-mono text-xs text-slate-500">
                  <p className="truncate whitespace-nowrap">
                    Esperando instrucción…
                  </p>
                  <p className="text-[11px] text-slate-600">—</p>
                </div>
              )}
            </div>
          </div>

          {/* 4. Rastreador del código real de solution.py (Parte 2) */}
          <div className="overflow-hidden rounded-xl border border-border bg-[#121a15]">
            <div className="flex items-center justify-between border-b border-border/60 bg-surface-elevated/40 px-3 py-1.5">
              <span className="font-mono text-[11px] font-medium text-slate-300">
                Seguimiento en vivo · 2026/day11/solution.py (Parte 2)
              </span>
              <span className="whitespace-nowrap font-mono text-[10px] text-slate-500">
                {activeKind === "merge"
                  ? "Subpaso: merge_intervals()"
                  : activeKind === "reverse"
                    ? "Subpaso: reverse_ins()"
                    : "valid_intervals = [(2026, 2026)]"}
              </span>
            </div>
            <div className="overflow-x-auto p-2.5 font-mono text-[11px] leading-5">
              {PYTHON_LINES.map((entry) => {
                const isLit = highlightedPyLines.has(entry.line);
                const litClass =
                  activeKind === "merge"
                    ? "bg-violet-500/15 text-violet-200 ring-1 ring-inset ring-violet-500/30"
                    : activeRec?.hasCondition
                      ? "bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-500/30"
                      : activeRec?.opKind === "reflect"
                        ? "bg-amber-500/15 text-amber-200 ring-1 ring-inset ring-amber-500/30"
                        : "bg-emerald-500/15 text-emerald-200 ring-1 ring-inset ring-emerald-500/30";

                return (
                  <div
                    key={entry.line}
                    className={`flex items-center gap-3 rounded px-2 py-0.5 transition-colors ${
                      isLit ? litClass : "text-slate-400"
                    }`}
                  >
                    <span className="w-5 shrink-0 select-none text-right text-[10px] text-slate-600">
                      {entry.line}
                    </span>
                    <span className="whitespace-pre">{entry.code}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
