"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day11VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type OpKind = "add" | "reflect";
type CondOp = "<" | ">";
type SubStepKind = "check" | "exec" | "skip";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface InstructionRecord {
  index: number; // 0-based
  lineNumber: number; // 1-based
  rawLine: string;
  insTokens: string[];
  opTokens: [string, string, string];
  opKind: OpKind;
  operand: number; // X in (acc + X) or (X - acc)
  hasCondition: boolean;
  condTokens: [string, CondOp, string] | null;
  condOp: CondOp | null;
  condThreshold: number | null; // Y
  accBefore: number;
  condResult: boolean | null;
  executed: boolean;
  accAfter: number;
  delta: number;
  mirrorPivot: number | null; // X / 2 for reflection
  firstStepIndex: number; // 0-based index into steps[]
  finalStepIndex: number; // 0-based index into steps[]
}

interface ExecutionStep {
  stepIndex: number;
  instructionIndex: number;
  kind: SubStepKind;
  accDisplay: number;
  completedInstructions: number;
  execCountSoFar: number;
  skipCountSoFar: number;
  addCountSoFar: number;
  reflectCountSoFar: number;
  minAccSoFar: number;
  maxAccSoFar: number;
}

interface SimulationData {
  instructions: InstructionRecord[];
  steps: ExecutionStep[];
  initialAcc: number;
  finalAcc: number;
  totalExecuted: number;
  totalSkipped: number;
  totalAdds: number;
  totalReflects: number;
}

const INITIAL_ACC = 2026;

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
  "1x": { label: "1×", intervalMs: 900, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 260, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 70, batchSize: 2 },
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

function buildSimulation(raw: string): SimulationData {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const instructions: InstructionRecord[] = [];
  const steps: ExecutionStep[] = [];

  let acc = INITIAL_ACC;
  let execCount = 0;
  let skipCount = 0;
  let addCount = 0;
  let reflectCount = 0;
  let minAcc = INITIAL_ACC;
  let maxAcc = INITIAL_ACC;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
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
    let condTokens: [string, CondOp, string] | null = null;
    let condOp: CondOp | null = null;
    let condThreshold: number | null = null;
    let condResult: boolean | null = null;

    const accBefore = acc;

    if (hasCondition) {
      const cOp: CondOp = insTokens[5] === ">" ? ">" : "<";
      const cThr = Number(insTokens[6]);
      condTokens = [insTokens[4], cOp, insTokens[6]];
      condOp = cOp;
      condThreshold = cThr;
      condResult = cOp === ">" ? accBefore > cThr : accBefore < cThr;
    }

    const executed = !hasCondition || condResult === true;
    const accAfter = executed
      ? opKind === "add"
        ? accBefore + operand
        : operand - accBefore
      : accBefore;

    const delta = accAfter - accBefore;
    const mirrorPivot = opKind === "reflect" ? operand / 2 : null;

    const firstStepIndex = steps.length;

    if (hasCondition) {
      steps.push({
        stepIndex: steps.length,
        instructionIndex: instructions.length,
        kind: "check",
        accDisplay: accBefore,
        completedInstructions: instructions.length,
        execCountSoFar: execCount,
        skipCountSoFar: skipCount,
        addCountSoFar: addCount,
        reflectCountSoFar: reflectCount,
        minAccSoFar: minAcc,
        maxAccSoFar: maxAcc,
      });
    }

    if (executed) {
      execCount++;
      if (opKind === "add") addCount++;
      else reflectCount++;
    } else {
      skipCount++;
    }

    acc = accAfter;
    if (acc < minAcc) minAcc = acc;
    if (acc > maxAcc) maxAcc = acc;

    const finalStepIndex = steps.length;
    steps.push({
      stepIndex: finalStepIndex,
      instructionIndex: instructions.length,
      kind: executed ? "exec" : "skip",
      accDisplay: accAfter,
      completedInstructions: instructions.length + 1,
      execCountSoFar: execCount,
      skipCountSoFar: skipCount,
      addCountSoFar: addCount,
      reflectCountSoFar: reflectCount,
      minAccSoFar: minAcc,
      maxAccSoFar: maxAcc,
    });

    instructions.push({
      index: instructions.length,
      lineNumber: i + 1,
      rawLine,
      insTokens,
      opTokens,
      opKind,
      operand,
      hasCondition,
      condTokens,
      condOp,
      condThreshold,
      accBefore,
      condResult,
      executed,
      accAfter,
      delta,
      mirrorPivot,
      firstStepIndex,
      finalStepIndex,
    });
  }

  return {
    instructions,
    steps,
    initialAcc: INITIAL_ACC,
    finalAcc: acc,
    totalExecuted: execCount,
    totalSkipped: skipCount,
    totalAdds: addCount,
    totalReflects: reflectCount,
  };
}

interface NumberLineDomain {
  min: number;
  max: number;
  ticks: number[];
}

function computeDomain(
  inst: InstructionRecord | null,
  kind: SubStepKind | null,
): NumberLineDomain {
  if (!inst) {
    const center = INITIAL_ACC;
    const min = center - 500;
    const max = center + 500;
    return {
      min,
      max,
      ticks: [min, center - 250, center, center + 250, max],
    };
  }

  const anchors: number[] = [inst.accBefore];
  if (inst.hasCondition && inst.condThreshold !== null) {
    anchors.push(inst.condThreshold);
  }
  if (kind === "exec") {
    anchors.push(inst.accAfter);
    if (inst.mirrorPivot !== null) {
      anchors.push(inst.mirrorPivot);
    }
  } else if (kind === "check" && inst.condResult === true) {
    // Keep preview domain stable when transitioning from check -> exec
    anchors.push(inst.accAfter);
    if (inst.mirrorPivot !== null) {
      anchors.push(inst.mirrorPivot);
    }
  }

  let rawMin = Math.min(...anchors);
  let rawMax = Math.max(...anchors);
  let span = rawMax - rawMin;

  if (span === 0) {
    span = Math.max(10, Math.abs(rawMin) * 0.1 || 100);
    rawMin -= span / 2;
    rawMax += span / 2;
  }

  const pad = span * 0.22;
  const min = rawMin - pad;
  const max = rawMax + pad;
  const totalSpan = max - min;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Math.round(min + totalSpan * t),
  );

  return { min, max, ticks };
}

const PYTHON_LINES = [
  { line: 10, code: "def solve_ins(acc: int, ins: list[str]) -> int:" },
  { line: 13, code: "    if len(ins) == 3:" },
  { line: 14, code: '        if ins[1] == "+":' },
  { line: 15, code: "            new_acc = acc + int(ins[2])" },
  { line: 16, code: "        else:" },
  { line: 17, code: "            new_acc = int(ins[0]) - acc" },
  { line: 18, code: "    else:" },
  { line: 19, code: "        condition = ins[4:]" },
  { line: 21, code: '        if condition[1] == ">": result = acc > int(condition[2])' },
  { line: 24, code: "        else:                   result = acc < int(condition[2])" },
  { line: 26, code: "        if result: return solve_ins(acc, ins[:3])" },
  { line: 28, code: "        return acc" },
  { line: 30, code: "    return new_acc" },
] as const;

function getHighlightedPythonLines(
  inst: InstructionRecord | null,
  kind: SubStepKind | null,
): Set<number> {
  if (!inst || !kind) return new Set();
  if (kind === "check") {
    const condLine = inst.condOp === ">" ? 21 : 24;
    return new Set([18, 19, condLine]);
  }
  if (kind === "skip") {
    return new Set([28]);
  }
  // exec
  const lines = new Set<number>([13, 30]);
  if (inst.hasCondition) {
    lines.add(26);
  }
  if (inst.opKind === "add") {
    lines.add(14);
    lines.add(15);
  } else {
    lines.add(16);
    lines.add(17);
  }
  return lines;
}

export function Day11Viz({ datasets }: Day11VizProps) {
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
  const activeInst = activeStep
    ? sim.instructions[activeStep.instructionIndex] ?? null
    : null;
  const activeKind = activeStep?.kind ?? null;

  const currentAcc = activeStep ? activeStep.accDisplay : sim.initialAcc;
  const completedCount = activeStep ? activeStep.completedInstructions : 0;
  const execSoFar = activeStep ? activeStep.execCountSoFar : 0;
  const skipSoFar = activeStep ? activeStep.skipCountSoFar : 0;
  const addSoFar = activeStep ? activeStep.addCountSoFar : 0;
  const reflectSoFar = activeStep ? activeStep.reflectCountSoFar : 0;
  const minAccSoFar = activeStep ? activeStep.minAccSoFar : sim.initialAcc;
  const maxAccSoFar = activeStep ? activeStep.maxAccSoFar : sim.initialAcc;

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

  // Keep active instruction centered inside the program tape without scrolling the page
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
  }, [activeInst?.index, speedKey]);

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

  function handleJumpToInstruction(inst: InstructionRecord) {
    setIsPlaying(false);
    setCursor(inst.finalStepIndex + 1);
  }

  // Geometry for SVG number line (Option 2) with glitch-free camera & Bézier motion
  const svgWidth = 920;
  const svgHeight = 252;
  const padX = 64;
  const trackLeft = padX - 16;
  const trackTop = 22;
  const trackWidth = svgWidth - trackLeft * 2;
  const trackHeight = 162;
  const axisY = 150;

  const targetDomain = useMemo(
    () => computeDomain(activeInst, activeKind),
    [activeInst, activeKind],
  );

  const isFastPlayback =
    isPlaying && (speedKey === "25x" || speedKey === "turbo");
  const animDurationMs = isFastPlayback
    ? 0
    : isPlaying && speedKey === "4x"
      ? 170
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

    // If scale jumps by more than 12× (e.g. 2026 -> 807M), snap camera cleanly
    // to targetDomain and still animate the dot/arc smoothly inside the new frame.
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
      // Camera settles slightly faster than dot so destination is framed cleanly
      const camT = 1 - Math.pow(1 - raw, 4);
      // Smooth ease-in-out cubic for dot & arc travel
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

  // On frame 0 of a new step (before rAF ticks), hold animT at 0 so there is ZERO flash!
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
    () => getHighlightedPythonLines(activeInst, activeKind),
    [activeInst, activeKind],
  );

  // Determine badge/status for current instruction
  const statusBadge = useMemo(() => {
    if (!activeInst || !activeKind) {
      return {
        label: "Listo · acc = 2026",
        cls: "border-slate-600/60 bg-slate-800/70 text-slate-300",
      };
    }
    if (activeKind === "check") {
      return activeInst.condResult
        ? {
            label: "Condición TRUE → abrir ALU",
            cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300",
          }
        : {
            label: "Condición FALSE → omitir",
            cls: "border-rose-400/50 bg-rose-500/15 text-rose-300",
          };
    }
    if (activeKind === "skip") {
      return {
        label: "Omitida · acc sin cambios",
        cls: "border-rose-400/40 bg-rose-500/10 text-rose-300",
      };
    }
    return activeInst.opKind === "add"
      ? {
          label: `Traslación (${formatSigned(activeInst.operand)})`,
          cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300",
        }
      : {
          label: `Reflexión (${formatExact(activeInst.operand)} − acc)`,
          cls: "border-amber-400/50 bg-amber-500/15 text-amber-300",
        };
  }, [activeInst, activeKind]);

  // SVG coordinates for active elements
  const xBefore = activeInst ? toX(activeInst.accBefore) : toX(INITIAL_ACC);
  const xAfter = activeInst ? toX(activeInst.accAfter) : toX(INITIAL_ACC);
  const xThreshold =
    activeInst?.hasCondition && activeInst.condThreshold !== null
      ? toX(activeInst.condThreshold)
      : null;
  const xPivot =
    activeInst?.mirrorPivot !== null && activeInst !== null
      ? toX(activeInst.mirrorPivot)
      : null;

  // Smart arc height & De Casteljau Bézier trajectory for translation / reflection
  const arcDist = Math.abs(xAfter - xBefore);
  const curveLift =
    activeInst?.opKind === "reflect"
      ? Math.max(54, Math.min(116, 44 + arcDist * 0.22))
      : Math.max(38, Math.min(84, 30 + arcDist * 0.14));
  const midX = (xBefore + xAfter) / 2;
  const ctrlY = axisY - curveLift;

  // Exact point & sub-curve along quadratic Bézier (P0 -> P1 -> P2) at t = animT
  const bezierQ1X = xBefore + (midX - xBefore) * animT;
  const bezierQ1Y = axisY + (ctrlY - axisY) * animT;
  const bezierR1X = midX + (xAfter - midX) * animT;
  const bezierR1Y = ctrlY + (axisY - ctrlY) * animT;
  const bezierDotX = bezierQ1X + (bezierR1X - bezierQ1X) * animT;
  const bezierDotY = bezierQ1Y + (bezierR1Y - bezierQ1Y) * animT;
  const arcPeakY = axisY - curveLift / 2;

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">
      {/* Barra superior: selector de dataset + controles */}
      <div className="flex flex-col gap-4 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Selector de entrada */}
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

          {/* Velocidad */}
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
              Inst.{" "}
              <strong className="text-foreground">
                {activeInst ? activeInst.lineNumber : 0}
              </strong>{" "}
              / {sim.instructions.length}
            </span>
            <span className="text-slate-600">·</span>
            <span>
              Paso <strong className="text-foreground">{cursor}</strong> /{" "}
              {totalSteps}
            </span>
          </div>
        </div>

        <progress
          aria-label="Progreso de ejecución del programa"
          className="aoc-progress h-2 w-full"
          value={cursor}
          max={Math.max(1, totalSteps)}
        />
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          className={`rounded-xl border p-3.5 transition-colors ${
            isFinished
              ? "border-star/50 bg-star/10"
              : "border-border bg-background/60"
          }`}
        >
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {isFinished ? "★ ID Ubicación Final" : "Registro acc"}
          </p>
          <p
            className={`mt-1 truncate font-mono text-lg font-bold tabular-nums sm:text-xl ${
              isFinished ? "text-star" : "text-code"
            }`}
            title={formatExact(currentAcc)}
          >
            {formatExact(currentAcc)}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            Inicio: {formatExact(sim.initialAcc)} (π)
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-background/60 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Estado del paso
          </p>
          <div className="mt-1.5 flex h-6 items-center">
            <span
              title={statusBadge.label}
              className={`inline-block max-w-full truncate whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium ${statusBadge.cls}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            Completadas: {completedCount} / {sim.instructions.length}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-background/60 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Ejecutadas / Omitidas
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
            <span className="text-emerald-400">{execSoFar}</span>
            <span className="mx-1.5 text-slate-600">/</span>
            <span className="text-rose-400">{skipSoFar}</span>
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {addSoFar} sumas · {reflectSoFar} reflexiones
          </p>
        </div>

        <div className="rounded-xl border border-border bg-background/60 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Rango visto de acc
          </p>
          <p
            className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-slate-200"
            title={`${formatExact(minAccSoFar)} .. ${formatExact(maxAccSoFar)}`}
          >
            {formatAxisLabel(minAccSoFar)} … {formatAxisLabel(maxAccSoFar)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            Auto-zoom activo en recta
          </p>
        </div>
      </div>

      {/* OPCIÓN 2: Recta numérica geométrica ("Traslaciones y Espejos") */}
      <section
        aria-labelledby={`${baseId}-numberline-heading`}
        className="rounded-2xl border border-border bg-background/70 p-4"
      >
        <div className="mb-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3
              id={`${baseId}-numberline-heading`}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Recta del almacén · Traslaciones y Espejos
            </h3>
            <p className="text-xs text-slate-400">
              <span className="text-emerald-300">+X</span> desplaza{" "}
              <code className="font-mono text-slate-200">acc</code> ·{" "}
              <span className="text-amber-300">X − acc</span> refleja sobre el
              espejo <code className="font-mono text-slate-200">X/2</code> ·{" "}
              <span className="text-sky-300">if acc &lt;/&gt; Y</span> activa la
              zona sombreada
            </p>
          </div>
          <div
            title={activeInst ? activeInst.rawLine : "Posición inicial: acc = 2026"}
            className="flex h-8 items-center overflow-hidden rounded-lg border border-border bg-surface px-3 font-mono text-xs text-slate-300"
          >
            {activeInst ? (
              <span className="truncate whitespace-nowrap">
                <span className="tabular-nums text-slate-400">
                  Línea #{activeInst.lineNumber}:
                </span>{" "}
                <strong className="text-foreground">{activeInst.rawLine}</strong>
              </span>
            ) : (
              <span className="truncate whitespace-nowrap text-slate-400">
                Posición inicial del artículo π = 2.026
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Recta numérica geométrica mostrando la posición del acumulador, barreras condicionales, traslaciones y reflexiones especulares"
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

            {/* Fondo sutil del carril */}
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

            {/* Zona válida de la condición (if acc < Y / if acc > Y) */}
            {activeInst?.hasCondition &&
            activeInst.condOp !== null &&
            xThreshold !== null ? (
              <g opacity={activeKind === "check" ? 0.2 + 0.8 * animT : 1}>
                <g clipPath={`url(#${baseId}-track-clip)`}>
                  {activeInst.condOp === "<" ? (
                    <rect
                      x={trackLeft}
                      y={trackTop}
                      width={Math.max(
                        0,
                        Math.min(trackWidth, xThreshold - trackLeft),
                      )}
                      height={trackHeight}
                      fill={
                        activeInst.condResult
                          ? "rgba(16, 185, 129, 0.10)"
                          : "rgba(56, 189, 248, 0.08)"
                      }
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
                      fill={
                        activeInst.condResult
                          ? "rgba(16, 185, 129, 0.10)"
                          : "rgba(56, 189, 248, 0.08)"
                      }
                    />
                  )}

                  {/* Barrera vertical Y */}
                  <line
                    x1={xThreshold}
                    y1={trackTop + 2}
                    x2={xThreshold}
                    y2={trackTop + trackHeight - 2}
                    stroke={activeInst.condResult ? "#34d399" : "#fb7185"}
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />

                  {/* Etiqueta dentro/fuera en la esquina superior de la zona válida */}
                  <text
                    x={
                      activeInst.condOp === "<"
                        ? Math.max(
                            trackLeft + 56,
                            (trackLeft + Math.min(trackLeft + trackWidth, xThreshold)) /
                              2,
                          )
                        : Math.min(
                            trackLeft + trackWidth - 56,
                            (Math.max(trackLeft, xThreshold) +
                              (trackLeft + trackWidth)) /
                              2,
                          )
                    }
                    y={42}
                    textAnchor="middle"
                    className={`font-mono text-[10px] font-semibold ${
                      activeInst.condResult
                        ? "fill-emerald-300"
                        : "fill-sky-300/80"
                    }`}
                  >
                    {activeInst.condResult ? "✓ ZONA ACTIVA" : "ZONA VÁLIDA"}
                  </text>
                </g>

                {/* Etiqueta umbral Y */}
                <g transform={`translate(${clampLabelX(xThreshold, 84)}, 15)`}>
                  <rect
                    x={-84}
                    y={-11}
                    width={168}
                    height={20}
                    rx={6}
                    fill="#161f19"
                    stroke={activeInst.condResult ? "#34d399" : "#fb7185"}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    className="fill-slate-200 font-mono text-[10px]"
                  >
                    {`acc ${activeInst.condOp} ${formatAxisLabel(activeInst.condThreshold!)}`}
                  </text>
                </g>
              </g>
            ) : null}

            {/* Eje horizontal principal */}
            <line
              x1={padX - 8}
              y1={axisY}
              x2={svgWidth - padX + 8}
              y2={axisY}
              stroke="#334566"
              strokeWidth={2}
            />

            {/* Marcas (ticks) del eje */}
            {renderTicks.map((tick, idx) => {
              const tx = toX(tick);
              return (
                <g key={`${idx}-${tick}`}>
                  <line
                    x1={tx}
                    y1={axisY - 5}
                    x2={tx}
                    y2={axisY + 5}
                    stroke="#475d85"
                    strokeWidth={1.5}
                  />
                  <text
                    x={tx}
                    y={axisY + 22}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {formatAxisLabel(tick)}
                  </text>
                </g>
              );
            })}

            {/* Espejo vertical X/2 cuando la operación es reflexión y se ejecuta */}
            {activeInst &&
            activeKind === "exec" &&
            activeInst.opKind === "reflect" &&
            xPivot !== null ? (
              <g opacity={0.25 + 0.75 * animT}>
                <g clipPath={`url(#${baseId}-track-clip)`}>
                  <line
                    x1={xPivot}
                    y1={36}
                    x2={xPivot}
                    y2={176}
                    stroke="#fbbf24"
                    strokeWidth={2.5}
                    strokeDasharray="4 4"
                  />
                  <circle
                    cx={xPivot}
                    cy={axisY}
                    r={4.5}
                    fill="#0f1511"
                    stroke="#fbbf24"
                    strokeWidth={2}
                  />
                </g>
                <g transform={`translate(${clampLabelX(xPivot, 90)}, 232)`}>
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
                    {`Espejo X/2 = ${formatAxisLabel(activeInst.mirrorPivot!)}`}
                  </text>
                </g>
              </g>
            ) : null}

            {/* Vector de traslación (+X) o arco de reflexión (X - acc) en paso "exec" */}
            {activeInst && activeKind === "exec" && arcDist > 2 ? (
              activeInst.opKind === "add" ? (
                <g>
                  <g clipPath={`url(#${baseId}-track-clip)`}>
                    {/* Guía tenue del recorrido completo */}
                    <path
                      d={`M ${xBefore} ${axisY} Q ${midX} ${ctrlY} ${xAfter} ${axisY}`}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={1.5}
                      strokeOpacity={0.22 * animT}
                      strokeDasharray="4 4"
                    />
                    {/* Estela activa que llega exactamente hasta el punto acc */}
                    {animT > 0.01 ? (
                      <path
                        d={`M ${xBefore} ${axisY} Q ${bezierQ1X} ${bezierQ1Y} ${bezierDotX} ${bezierDotY}`}
                        fill="none"
                        stroke="#34d399"
                        strokeWidth={2.5}
                      />
                    ) : null}
                  </g>
                  <g
                    opacity={Math.min(1, animT * 1.6)}
                    transform={`translate(${clampLabelX(midX, 68)}, ${Math.max(44, arcPeakY - 16)})`}
                  >
                    <rect
                      x={-68}
                      y={-11}
                      width={136}
                      height={20}
                      rx={10}
                      fill="#0c2620"
                      stroke="#34d399"
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      className="fill-emerald-300 font-mono text-[11px] font-semibold"
                    >
                      {formatSigned(activeInst.operand)}
                    </text>
                  </g>
                </g>
              ) : (
                <g>
                  <g clipPath={`url(#${baseId}-track-clip)`}>
                    {/* Guía tenue del salto especular */}
                    <path
                      d={`M ${xBefore} ${axisY} Q ${midX} ${ctrlY} ${xAfter} ${axisY}`}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={1.5}
                      strokeOpacity={0.22 * animT}
                      strokeDasharray="4 4"
                    />
                    {/* Estela especular que acompaña exactamente al punto sobre el espejo */}
                    {animT > 0.01 ? (
                      <path
                        d={`M ${xBefore} ${axisY} Q ${bezierQ1X} ${bezierQ1Y} ${bezierDotX} ${bezierDotY}`}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth={2.5}
                        strokeDasharray="6 3"
                      />
                    ) : null}
                  </g>
                  <g
                    opacity={Math.min(1, animT * 1.6)}
                    transform={`translate(${clampLabelX(midX, 76)}, ${Math.max(44, arcPeakY - 18)})`}
                  >
                    <rect
                      x={-76}
                      y={-11}
                      width={152}
                      height={20}
                      rx={10}
                      fill="#261c0a"
                      stroke="#fbbf24"
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      className="fill-amber-300 font-mono text-[11px] font-semibold"
                    >
                      {`Refleja (${formatSigned(activeInst.delta)})`}
                    </text>
                  </g>
                </g>
              )
            ) : null}

            {/* Indicador de bloqueo en paso "skip" */}
            {activeInst && activeKind === "skip" ? (
              <g opacity={0.3 + 0.7 * animT}>
                <circle
                  cx={xBefore}
                  cy={axisY}
                  r={10 + 8 * animT}
                  fill="rgba(244, 63, 94, 0.14)"
                  stroke="#fb7185"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
                <text
                  x={clampLabelX(xBefore, 80)}
                  y={axisY - 26}
                  textAnchor="middle"
                  className="fill-rose-300 font-mono text-[11px] font-semibold"
                >
                  ✕ Bloqueado (sin cambio)
                </text>
              </g>
            ) : null}

            {/* Fantasma de posición anterior cuando hubo movimiento */}
            {activeInst && activeKind === "exec" && arcDist > 4 ? (
              <g opacity={0.35 + 0.65 * animT}>
                <circle
                  cx={xBefore}
                  cy={axisY}
                  r={6}
                  fill="#0f1511"
                  stroke="#64748b"
                  strokeWidth={2}
                />
                {arcDist > 70 ? (
                  <text
                    x={clampLabelX(xBefore, 52)}
                    y={axisY + 38}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {`antes: ${formatAxisLabel(activeInst.accBefore)}`}
                  </text>
                ) : null}
              </g>
            ) : null}

            {/* Punto activo de acc (viaja exactamente en la punta del arco Bézier) */}
            {(() => {
              const isMoving =
                activeInst !== null && activeKind === "exec" && arcDist > 2;
              const cx = isMoving ? bezierDotX : xBefore;
              const cy = isMoving ? bezierDotY : axisY;
              const shownAcc = isMoving
                ? Math.round(
                    activeInst.accBefore +
                      (activeInst.accAfter - activeInst.accBefore) * animT,
                  )
                : currentAcc;
              const accent =
                activeKind === "skip"
                  ? "#fb7185"
                  : activeKind === "exec" && activeInst?.opKind === "reflect"
                    ? "#fbbf24"
                    : "#34d399";
              return (
                <g>
                  <circle cx={cx} cy={cy} r={13} fill={accent} opacity={0.2} />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={7.5}
                    fill={accent}
                    stroke="#0f1511"
                    strokeWidth={2}
                  />
                  <g transform={`translate(${clampLabelX(cx, 82)}, ${axisY + 52})`}>
                    <rect
                      x={-82}
                      y={-12}
                      width={164}
                      height={22}
                      rx={8}
                      fill="#161f19"
                      stroke={accent}
                      strokeWidth={1.2}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[11px] font-bold"
                    >
                      {`acc = ${formatAxisLabel(shownAcc)}`}
                    </text>
                  </g>
                </g>
              );
            })()}
          </svg>
        </div>
      </section>

      {/* OPCIÓN 1: Ordenador Retro de Logística (Cinta de Programa + CPU solve_ins) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Izquierda: Cinta de programa */}
        <section
          aria-labelledby={`${baseId}-tape-heading`}
          className="flex flex-col overflow-hidden rounded-2xl border border-border bg-background/70 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-border/70 bg-surface-elevated/50 px-4 py-2.5">
            <h3
              id={`${baseId}-tape-heading`}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Cinta de programa ({sim.instructions.length})
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              Clic para saltar
            </span>
          </div>

          <div
            ref={tapeContainerRef}
            className="max-h-[430px] overflow-y-auto p-2"
          >
            <ul className="flex flex-col gap-1">
              {sim.instructions.map((inst) => {
                const isActive = activeInst?.index === inst.index;
                const isDone =
                  activeInst !== null &&
                  (inst.index < activeInst.index ||
                    (isActive && activeKind !== "check"));
                const wasSkipped = isDone && !inst.executed;
                const wasExecuted = isDone && inst.executed;

                return (
                  <li key={inst.index}>
                    <button
                      ref={isActive ? activeRowRef : null}
                      type="button"
                      onClick={() => handleJumpToInstruction(inst)}
                      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        isActive
                          ? "border-code/60 bg-code/10 text-foreground ring-1 ring-code/30"
                          : wasSkipped
                            ? "border-transparent bg-transparent text-slate-500 hover:bg-surface-elevated/40"
                            : wasExecuted
                              ? "border-transparent bg-surface/50 text-slate-300 hover:bg-surface-elevated/60"
                              : "border-transparent bg-transparent text-slate-400 hover:bg-surface-elevated/40"
                      }`}
                    >
                      <span className="w-7 shrink-0 text-[11px] text-slate-500 tabular-nums">
                        {String(inst.lineNumber).padStart(3, "0")}
                      </span>

                      <span
                        aria-hidden="true"
                        className={`w-4 shrink-0 text-center text-[11px] font-bold ${
                          isActive
                            ? "text-code"
                            : wasSkipped
                              ? "text-rose-400/70"
                              : wasExecuted
                                ? inst.opKind === "add"
                                  ? "text-emerald-400"
                                  : "text-amber-400"
                                : "text-slate-600"
                        }`}
                      >
                        {isActive
                          ? "▶"
                          : wasSkipped
                            ? "⊘"
                            : wasExecuted
                              ? "✓"
                              : "·"}
                      </span>

                      <span
                        className={`min-w-0 flex-1 truncate ${
                          wasSkipped ? "line-through decoration-rose-500/50" : ""
                        }`}
                        title={inst.rawLine}
                      >
                        <span className="text-slate-500">acc = </span>
                        <span
                          className={
                            inst.opKind === "add"
                              ? "text-emerald-300"
                              : "text-amber-300"
                          }
                        >
                          {inst.opTokens.join(" ")}
                        </span>
                        {inst.hasCondition && inst.condTokens ? (
                          <span className="text-sky-300/90">
                            {" "}
                            if {inst.condTokens.join(" ")}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Derecha: Unidad Central de Proceso (solve_ins + código real) */}
        <section
          aria-labelledby={`${baseId}-cpu-heading`}
          className="flex flex-col gap-4 rounded-2xl border border-border bg-background/70 p-4 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
            <h3
              id={`${baseId}-cpu-heading`}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Ordenador de Logística · Unidad <code className="text-code">solve_ins()</code>
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              1 registro · sin pila
            </span>
          </div>

          {/* 1. Decodificador de tokens (ins) */}
          <div className="rounded-xl border border-border bg-surface/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                1. Decodificador · <code className="text-slate-200">ins</code>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {activeInst
                  ? `len(ins) == ${activeInst.insTokens.length}`
                  : "En espera"}
              </span>
            </div>

            <div className="mt-2 flex h-8 items-center overflow-x-auto">
              {activeInst ? (
                <div className="flex flex-nowrap items-center gap-1.5 font-mono text-xs">
                  {activeInst.insTokens.map((tok, idx) => {
                    const isOpPart = idx < 3;
                    const isIf = idx === 3;
                    return (
                      <span
                        key={`${idx}-${tok}`}
                        className={`shrink-0 whitespace-nowrap rounded-md border px-2 py-0.5 ${
                          isOpPart
                            ? activeInst.opKind === "add"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                            : isIf
                              ? "border-slate-600/60 bg-slate-800 text-slate-400"
                              : "border-sky-500/40 bg-sky-500/10 text-sky-200"
                        }`}
                      >
                        <span className="mr-1 text-[10px] text-slate-500">
                          [{idx}]
                        </span>
                        {tok}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="truncate whitespace-nowrap font-mono text-xs text-slate-500">
                  Pulsa <strong>Reproducir</strong> o <strong>Paso →</strong>{" "}
                  para cargar la primera instrucción.
                </p>
              )}
            </div>
          </div>

          {/* 2. Compuerta condicional + 3. ALU */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Compuerta condicional */}
            <div
              className={`flex min-h-[6.75rem] min-w-0 flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                activeInst?.hasCondition
                  ? activeInst.condResult
                    ? "border-emerald-500/50 bg-emerald-500/10"
                    : "border-rose-500/50 bg-rose-500/10"
                  : "border-border bg-surface/80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  2. Compuerta <code className="text-sky-300">if</code>
                </span>
                {activeInst?.hasCondition ? (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      activeInst.condResult
                        ? "bg-emerald-400/20 text-emerald-300"
                        : "bg-rose-400/20 text-rose-300"
                    }`}
                  >
                    {activeInst.condResult ? "TRUE" : "FALSE"}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    DIRECTA
                  </span>
                )}
              </div>

              {activeInst ? (
                activeInst.hasCondition && activeInst.condThreshold !== null ? (
                  <div className="mt-2 space-y-1 font-mono text-xs">
                    <p
                      className="truncate whitespace-nowrap text-slate-300 tabular-nums"
                      title={`${formatExact(activeInst.accBefore)} ${activeInst.condOp} ${formatExact(activeInst.condThreshold)}`}
                    >
                      <span className="text-code">
                        {formatExact(activeInst.accBefore)}
                      </span>{" "}
                      <strong className="text-sky-300">
                        {activeInst.condOp}
                      </strong>{" "}
                      <span className="text-slate-200">
                        {formatExact(activeInst.condThreshold)}
                      </span>
                    </p>
                    <p
                      className={`truncate whitespace-nowrap text-[11px] ${
                        activeInst.condResult
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }`}
                    >
                      {activeInst.condResult
                        ? "→ Llama a solve_ins(acc, ins[:3])"
                        : "→ return acc (se omite)"}
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 space-y-1 font-mono text-xs text-slate-400">
                    <p className="truncate whitespace-nowrap">
                      Sin condición (<code className="text-slate-300">len == 3</code>)
                    </p>
                    <p className="truncate whitespace-nowrap text-[11px] text-slate-500">
                      → Paso directo a la ALU
                    </p>
                  </div>
                )
              ) : (
                <div className="mt-2 space-y-1 font-mono text-xs text-slate-500">
                  <p className="truncate whitespace-nowrap">
                    Esperando instrucción…
                  </p>
                  <p className="text-[11px] text-slate-600">—</p>
                </div>
              )}
            </div>

            {/* ALU */}
            <div
              className={`flex min-h-[6.75rem] min-w-0 flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                activeInst && activeKind === "exec"
                  ? activeInst.opKind === "add"
                    ? "border-emerald-500/50 bg-emerald-500/10"
                    : "border-amber-500/50 bg-amber-500/10"
                  : activeKind === "skip"
                    ? "border-border/60 bg-surface/40 opacity-60"
                    : "border-border bg-surface/80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  3. ALU · <code className="text-slate-200">new_acc</code>
                </span>
                {activeInst ? (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      activeInst.opKind === "add"
                        ? "bg-emerald-400/20 text-emerald-300"
                        : "bg-amber-400/20 text-amber-300"
                    }`}
                  >
                    {activeInst.opKind === "add" ? "SUMA" : "REFLEXIÓN"}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-500">
                    INACTIVA
                  </span>
                )}
              </div>

              {activeInst ? (
                activeKind === "skip" ? (
                  <div className="mt-2 space-y-1 font-mono text-xs text-slate-400">
                    <p className="truncate whitespace-nowrap">
                      ALU bloqueada por compuerta.
                    </p>
                    <p
                      className="truncate whitespace-nowrap text-[11px] tabular-nums text-slate-500"
                      title={`acc = ${formatExact(activeInst.accBefore)}`}
                    >
                      acc permanece en {formatExact(activeInst.accBefore)}
                    </p>
                  </div>
                ) : activeKind === "check" ? (
                  <div className="mt-2 space-y-1 font-mono text-xs text-slate-400">
                    <p className="truncate whitespace-nowrap">
                      Evaluando condición…
                    </p>
                    <p
                      className="truncate whitespace-nowrap text-[11px] text-slate-500"
                      title={activeInst.opTokens.join(" ")}
                    >
                      Preparada: {activeInst.opTokens.join(" ")}
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 space-y-1 font-mono text-xs tabular-nums">
                    <p
                      className="truncate whitespace-nowrap text-slate-200"
                      title={
                        activeInst.opKind === "add"
                          ? `${formatExact(activeInst.accBefore)} + ${formatExact(activeInst.operand)}`
                          : `${formatExact(activeInst.operand)} - ${formatExact(activeInst.accBefore)}`
                      }
                    >
                      {activeInst.opKind === "add" ? (
                        <>
                          {formatExact(activeInst.accBefore)}{" "}
                          <span className="text-emerald-300">+</span>{" "}
                          {formatExact(activeInst.operand)}
                        </>
                      ) : (
                        <>
                          {formatExact(activeInst.operand)}{" "}
                          <span className="text-amber-300">−</span>{" "}
                          {formatExact(activeInst.accBefore)}
                        </>
                      )}
                    </p>
                    <p
                      className="truncate whitespace-nowrap font-bold text-foreground"
                      title={`= ${formatExact(activeInst.accAfter)} (Δ ${formatSigned(activeInst.delta)})`}
                    >
                      = {formatExact(activeInst.accAfter)}{" "}
                      <span className="font-normal text-slate-400">
                        (Δ {formatSigned(activeInst.delta)})
                      </span>
                    </p>
                  </div>
                )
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

          {/* 4. Rastreador del código real de solution.py */}
          <div className="overflow-hidden rounded-xl border border-border bg-[#121a15]">
            <div className="flex items-center justify-between border-b border-border/60 bg-surface-elevated/40 px-3 py-1.5">
              <span className="font-mono text-[11px] font-medium text-slate-300">
                Seguimiento en vivo · 2026/day11/solution.py
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                {activeKind === "check"
                  ? "Subpaso: evaluar condición"
                  : activeKind === "exec"
                    ? "Subpaso: calcular new_acc"
                    : activeKind === "skip"
                      ? "Subpaso: return acc"
                      : "acc = 2026"}
              </span>
            </div>
            <div className="overflow-x-auto p-2.5 font-mono text-[11px] leading-5">
              {PYTHON_LINES.map((entry) => {
                const isLit = highlightedPyLines.has(entry.line);
                const litClass =
                  activeKind === "skip"
                    ? "bg-rose-500/15 text-rose-200 ring-1 ring-inset ring-rose-500/30"
                    : activeKind === "check"
                      ? "bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-500/30"
                      : activeInst?.opKind === "reflect"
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
