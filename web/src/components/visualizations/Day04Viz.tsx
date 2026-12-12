"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Day04Part2Viz } from "@/components/visualizations/Day04Part2Viz";
import type { ChallengeDatasets } from "@/lib/challenges";

export type Day04VizMode = "per-barcode" | "giant-barcode";

interface Day04VizProps {
  datasets: ChallengeDatasets;
  mode?: Day04VizMode;
}

type DatasetKey = "statement" | "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type CostFilter = "all" | "1" | "2-3" | "4+";
type BarcodeColor = "r" | "o" | "y" | "g" | "b" | "v";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface ColorMeta {
  code: BarcodeColor;
  label: string;
  name: string;
  hex: string;
  softBg: string;
  textHex: string;
  borderHex: string;
}

interface ColumnEval {
  i: number;
  positions: number[];
  letras: BarcodeColor[];
  status: "ok" | "default" | "conflict";
  resolvedColor: BarcodeColor | null;
}

interface PeriodAttempt {
  L: number;
  columns: ColumnEval[];
  ins: BarcodeColor[];
  defaultColumns: boolean[];
  valid: boolean;
  conflictColumn: number | null;
  conflictColors: BarcodeColor[];
}

interface SolvedBarcode {
  index: number; // 0-based
  raw: string;
  chars: string[];
  attempts: PeriodAttempt[];
  winningL: number;
  winningIns: BarcodeColor[];
  winningDefaultMask: boolean[];
  reprinted: BarcodeColor[];
  cutoffTail: BarcodeColor[];
  cumulativeCount: number;
}

interface DetailedStep {
  barcodeIndex: number;
  attemptIndex: number; // index into SolvedBarcode.attempts
  L: number;
  colIndex: number; // 0..L-1 evaluated in this step
  outcome: "ok" | "default" | "conflict" | "accepted";
}

const STATEMENT_EXAMPLE_RAW = [
  "rgbrgbrgbr",
  "?rv",
  "o??v???y",
  "??bg?v??",
  "??b?????",
  "???",
].join("\n");

const COLOR_META: Record<BarcodeColor, ColorMeta> = {
  r: {
    code: "r",
    label: "R",
    name: "Rojo",
    hex: "#f43f5e",
    softBg: "rgba(244, 63, 94, 0.18)",
    textHex: "#fda4af",
    borderHex: "rgba(244, 63, 94, 0.55)",
  },
  o: {
    code: "o",
    label: "O",
    name: "Naranja",
    hex: "#f97316",
    softBg: "rgba(249, 115, 22, 0.18)",
    textHex: "#fdba74",
    borderHex: "rgba(249, 115, 22, 0.55)",
  },
  y: {
    code: "y",
    label: "Y",
    name: "Amarillo",
    hex: "#eab308",
    softBg: "rgba(234, 179, 8, 0.18)",
    textHex: "#fde047",
    borderHex: "rgba(234, 179, 8, 0.55)",
  },
  g: {
    code: "g",
    label: "G",
    name: "Verde",
    hex: "#22c55e",
    softBg: "rgba(34, 197, 94, 0.18)",
    textHex: "#86efac",
    borderHex: "rgba(34, 197, 94, 0.55)",
  },
  b: {
    code: "b",
    label: "B",
    name: "Azul",
    hex: "#3b82f6",
    softBg: "rgba(59, 130, 246, 0.18)",
    textHex: "#93c5fd",
    borderHex: "rgba(59, 130, 246, 0.55)",
  },
  v: {
    code: "v",
    label: "V",
    name: "Violeta",
    hex: "#a855f7",
    softBg: "rgba(168, 85, 247, 0.18)",
    textHex: "#d8b4fe",
    borderHex: "rgba(168, 85, 247, 0.55)",
  },
};

const DETAILED_SPEEDS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 680, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 220, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 55, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 24, batchSize: 8 },
};

const FAST_SPEEDS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 420, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 110, batchSize: 4 },
  "25x": { label: "25×", intervalMs: 32, batchSize: 25 },
  turbo: { label: "Turbo", intervalMs: 20, batchSize: 95 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function isBarcodeColor(ch: string): ch is BarcodeColor {
  return (
    ch === "r" ||
    ch === "o" ||
    ch === "y" ||
    ch === "g" ||
    ch === "b" ||
    ch === "v"
  );
}

/**
 * Exact mirror of 2026/day04/solution.py -> part1(data)
 */
function solveBarcode(raw: string, index: number, prevCount: number): SolvedBarcode {
  const chars = Array.from(raw);
  const attempts: PeriodAttempt[] = [];
  let winningIns: BarcodeColor[] = [];
  let winningDefaultMask: boolean[] = [];

  for (let L = 1; L <= chars.length; L++) {
    const ins: BarcodeColor[] = [];
    const defaultColumns: boolean[] = [];
    const columns: ColumnEval[] = [];
    let conflictColumn: number | null = null;
    let conflictColors: BarcodeColor[] = [];

    for (let i = 0; i < L; i++) {
      const letras = new Set<BarcodeColor>();
      const positions: number[] = [];
      let j = i;
      while (j < chars.length) {
        positions.push(j);
        const ch = chars[j];
        if (ch !== "?" && isBarcodeColor(ch)) {
          letras.add(ch);
        }
        j += L;
      }

      const letrasArr = Array.from(letras);
      if (letras.size > 1) {
        conflictColumn = i;
        conflictColors = letrasArr;
        columns.push({
          i,
          positions,
          letras: letrasArr,
          status: "conflict",
          resolvedColor: null,
        });
        break;
      } else if (letras.size === 1) {
        const color = letrasArr[0];
        ins.push(color);
        defaultColumns.push(false);
        columns.push({
          i,
          positions,
          letras: letrasArr,
          status: "ok",
          resolvedColor: color,
        });
      } else {
        ins.push("r");
        defaultColumns.push(true);
        columns.push({
          i,
          positions,
          letras: [],
          status: "default",
          resolvedColor: "r",
        });
      }
    }

    const valid = ins.length === L;
    attempts.push({
      L,
      columns,
      ins,
      defaultColumns,
      valid,
      conflictColumn,
      conflictColors,
    });

    if (valid) {
      winningIns = ins;
      winningDefaultMask = defaultColumns;
      break;
    }
  }

  const winningL = winningIns.length;
  const reprinted: BarcodeColor[] = Array.from(
    { length: chars.length },
    (_, idx) => winningIns[idx % winningL],
  );
  const remainder = chars.length % winningL;
  const cutoffTail: BarcodeColor[] =
    remainder === 0 ? [] : winningIns.slice(remainder);

  return {
    index,
    raw,
    chars,
    attempts,
    winningL,
    winningIns,
    winningDefaultMask,
    reprinted,
    cutoffTail,
    cumulativeCount: prevCount + winningL,
  };
}

function parseDataset(raw: string | null): {
  barcodes: SolvedBarcode[];
  isDetailed: boolean;
  steps: DetailedStep[];
  maxL: number;
} {
  if (!raw) {
    return { barcodes: [], isDetailed: true, steps: [], maxL: 1 };
  }

  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const barcodes: SolvedBarcode[] = [];
  let runningCount = 0;
  let maxL = 1;

  for (let idx = 0; idx < lines.length; idx++) {
    const solved = solveBarcode(lines[idx], idx, runningCount);
    runningCount = solved.cumulativeCount;
    if (solved.winningL > maxL) maxL = solved.winningL;
    barcodes.push(solved);
  }

  const isDetailed = barcodes.length <= 30;
  const steps: DetailedStep[] = [];

  if (isDetailed) {
    for (const barcode of barcodes) {
      barcode.attempts.forEach((attempt, attemptIdx) => {
        attempt.columns.forEach((col, colPos) => {
          const isLastValidCol =
            attempt.valid && colPos === attempt.columns.length - 1;
          const outcome: DetailedStep["outcome"] =
            col.status === "conflict"
              ? "conflict"
              : isLastValidCol
                ? "accepted"
                : col.status;

          steps.push({
            barcodeIndex: barcode.index,
            attemptIndex: attemptIdx,
            L: attempt.L,
            colIndex: col.i,
            outcome,
          });
        });
      });
    }
  }

  return { barcodes, isDetailed, steps, maxL };
}

function ColorChip({
  color,
  size = "sm",
  isDefault = false,
}: {
  color: BarcodeColor;
  size?: "xs" | "sm" | "md";
  isDefault?: boolean;
}) {
  const meta = COLOR_META[color];
  const sizeClass =
    size === "xs"
      ? "h-5 min-w-5 px-1 text-[10px]"
      : size === "md"
        ? "h-8 min-w-8 px-2 text-xs"
        : "h-6 min-w-6 px-1.5 text-[11px]";

  return (
    <span
      title={isDefault ? `${meta.name} (por defecto)` : meta.name}
      style={{
        backgroundColor: meta.softBg,
        borderColor: meta.borderHex,
        color: meta.textHex,
      }}
      className={`inline-flex items-center justify-center rounded-md border font-mono font-bold uppercase ${sizeClass} ${
        isDefault ? "border-dashed" : ""
      }`}
    >
      {meta.code}
    </span>
  );
}

export function Day04Viz({ datasets, mode = "per-barcode" }: Day04VizProps) {
  if (mode === "giant-barcode") {
    return <Day04Part2Viz datasets={datasets} />;
  }
  return <Day04Part1Viz datasets={datasets} />;
}

function Day04Part1Viz({ datasets }: { datasets: ChallengeDatasets }) {
  const baseId = useId();

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("statement");
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inspectedBarcodeIndex, setInspectedBarcodeIndex] = useState<
    number | null
  >(null);
  const [inspectedAttemptL, setInspectedAttemptL] = useState<number | null>(
    null,
  );
  const [costFilter, setCostFilter] = useState<CostFilter>("all");

  const activeRaw = useMemo(() => {
    if (datasetKey === "statement") return STATEMENT_EXAMPLE_RAW;
    if (datasetKey === "example") return datasets.example;
    return datasets.input;
  }, [datasetKey, datasets.example, datasets.input]);

  const parsed = useMemo(() => parseDataset(activeRaw), [activeRaw]);
  const { barcodes, isDetailed, steps, maxL } = parsed;

  const totalSteps = isDetailed ? steps.length : barcodes.length;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;

  useEffect(() => {
    if (!isActivePlaying) return;

    const cfg = isDetailed ? DETAILED_SPEEDS[speed] : FAST_SPEEDS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => Math.min(prev + cfg.batchSize, totalSteps));
    }, cfg.intervalMs);

    return () => window.clearInterval(timer);
  }, [isActivePlaying, isDetailed, speed, totalSteps]);

  // Determine solved barcodes count and active playback step
  const activeStep: DetailedStep | null = useMemo(() => {
    if (!isDetailed || cursor === 0 || steps.length === 0) return null;
    return steps[Math.min(cursor - 1, steps.length - 1)];
  }, [isDetailed, cursor, steps]);

  const solvedCount = useMemo(() => {
    if (cursor === 0 || barcodes.length === 0) return 0;
    if (!isDetailed) return Math.min(cursor, barcodes.length);
    if (!activeStep) return 0;
    return activeStep.outcome === "accepted"
      ? activeStep.barcodeIndex + 1
      : activeStep.barcodeIndex;
  }, [cursor, barcodes.length, isDetailed, activeStep]);

  const totalInstructions =
    solvedCount > 0 ? barcodes[solvedCount - 1].cumulativeCount : 0;

  // Which barcode is currently displayed in the folding stage?
  const isInspecting = inspectedBarcodeIndex !== null;

  const stageBarcode: SolvedBarcode | null = useMemo(() => {
    if (barcodes.length === 0) return null;
    if (inspectedBarcodeIndex !== null) {
      return barcodes[inspectedBarcodeIndex] ?? barcodes[0];
    }
    if (cursor === 0) return barcodes[0];
    if (isDetailed && activeStep) {
      return barcodes[activeStep.barcodeIndex] ?? barcodes[0];
    }
    return barcodes[Math.min(cursor - 1, barcodes.length - 1)] ?? barcodes[0];
  }, [barcodes, inspectedBarcodeIndex, cursor, isDetailed, activeStep]);

  // Which attempt L and how many columns of it are visible right now?
  const stageState = useMemo(() => {
    if (!stageBarcode) {
      return {
        attempt: null as PeriodAttempt | null,
        evaluatedColsCount: 0,
        activeColIndex: null as number | null,
        visibleAttempts: [] as PeriodAttempt[],
        isBarcodeSolvedInStage: false,
      };
    }

    // Manual inspection of any solved barcode (or preview before start)
    if (isInspecting) {
      const targetAttempt =
        stageBarcode.attempts.find((a) => a.L === inspectedAttemptL) ??
        stageBarcode.attempts[stageBarcode.attempts.length - 1];
      return {
        attempt: targetAttempt,
        evaluatedColsCount: targetAttempt.columns.length,
        activeColIndex:
          targetAttempt.conflictColumn !== null
            ? targetAttempt.conflictColumn
            : null,
        visibleAttempts: stageBarcode.attempts,
        isBarcodeSolvedInStage: targetAttempt.valid,
      };
    }

    // Before pressing play: show barcode #1 ready with L=1 preview (0 cols evaluated)
    if (cursor === 0) {
      const firstAttempt = stageBarcode.attempts[0] ?? null;
      return {
        attempt: firstAttempt,
        evaluatedColsCount: 0,
        activeColIndex: null,
        visibleAttempts: [],
        isBarcodeSolvedInStage: false,
      };
    }

    // Detailed step-by-step playback
    if (isDetailed && activeStep) {
      const attempt = stageBarcode.attempts[activeStep.attemptIndex];
      const evaluatedColsCount = activeStep.colIndex + 1;
      const visibleAttempts = stageBarcode.attempts.slice(
        0,
        activeStep.attemptIndex + 1,
      );
      return {
        attempt,
        evaluatedColsCount,
        activeColIndex: activeStep.colIndex,
        visibleAttempts,
        isBarcodeSolvedInStage: activeStep.outcome === "accepted",
      };
    }

    // Fast mode (synthetic dataset): show winning attempt of the latest solved barcode
    const winningAttempt =
      stageBarcode.attempts[stageBarcode.attempts.length - 1];
    return {
      attempt: winningAttempt,
      evaluatedColsCount: winningAttempt.columns.length,
      activeColIndex: null,
      visibleAttempts: stageBarcode.attempts,
      isBarcodeSolvedInStage: true,
    };
  }, [
    stageBarcode,
    isInspecting,
    inspectedAttemptL,
    cursor,
    isDetailed,
    activeStep,
  ]);

  // Histogram of winning L across solved barcodes
  const histogram = useMemo(() => {
    const counts = new Map<number, number>();
    for (let l = 1; l <= maxL; l++) counts.set(l, 0);
    for (let i = 0; i < solvedCount; i++) {
      const l = barcodes[i].winningL;
      counts.set(l, (counts.get(l) ?? 0) + 1);
    }
    let peak = 1;
    for (const v of counts.values()) {
      if (v > peak) peak = v;
    }
    return { counts, peak };
  }, [barcodes, solvedCount, maxL]);

  // Filtered solved containers list (capped window for large input)
  const visibleContainers = useMemo(() => {
    const solvedSlice = barcodes.slice(0, solvedCount);
    const filtered = solvedSlice.filter((b) => {
      if (costFilter === "all") return true;
      if (costFilter === "1") return b.winningL === 1;
      if (costFilter === "2-3") return b.winningL >= 2 && b.winningL <= 3;
      return b.winningL >= 4;
    });
    const maxItems = 72;
    const isTrimmed = filtered.length > maxItems;
    const items = isTrimmed ? filtered.slice(-maxItems).reverse() : [...filtered].reverse();
    return { items, totalFiltered: filtered.length, isTrimmed };
  }, [barcodes, solvedCount, costFilter]);

  function handleDatasetChange(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setIsPlaying(false);
    setCursor(0);
    setInspectedBarcodeIndex(null);
    setInspectedAttemptL(null);
    setCostFilter("all");
  }

  function handleTogglePlay() {
    setInspectedBarcodeIndex(null);
    setInspectedAttemptL(null);
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStepForward() {
    setIsPlaying(false);
    setInspectedBarcodeIndex(null);
    setInspectedAttemptL(null);
    setCursor((prev) => Math.min(prev + 1, totalSteps));
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
    setInspectedBarcodeIndex(null);
    setInspectedAttemptL(null);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setInspectedBarcodeIndex(null);
    setInspectedAttemptL(null);
    setCursor(totalSteps);
  }

  function handleInspectBarcode(barcodeIdx: number) {
    setIsPlaying(false);
    setInspectedBarcodeIndex(barcodeIdx);
    const target = barcodes[barcodeIdx];
    setInspectedAttemptL(target ? target.winningL : null);
  }

  function handleExitInspect() {
    setInspectedBarcodeIndex(null);
    setInspectedAttemptL(null);
  }

  const activeAttempt = stageState.attempt;
  const activeColEval: ColumnEval | null =
    activeAttempt && stageState.activeColIndex !== null
      ? (activeAttempt.columns[stageState.activeColIndex] ?? null)
      : null;

  const activePositionsSet = useMemo(() => {
    if (!activeColEval) return new Set<number>();
    return new Set(activeColEval.positions);
  }, [activeColEval]);

  const foldRows = useMemo(() => {
    if (!stageBarcode || !activeAttempt) return [];
    const L = activeAttempt.L;
    const rowCount = Math.ceil(stageBarcode.chars.length / L);
    return Array.from({ length: rowCount }, (_, r) =>
      Array.from({ length: L }, (_, c) => {
        const j = r * L + c;
        return j < stageBarcode.chars.length
          ? { j, ch: stageBarcode.chars[j] }
          : null;
      }),
    );
  }, [stageBarcode, activeAttempt]);

  const avgCost =
    solvedCount > 0 ? (totalInstructions / solvedCount).toFixed(2) : "—";

  return (
    <div className="flex flex-col gap-5">
      {/* Barra de controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        {/* Fila 1: Selector de dataset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Conjunto de datos"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            {(
              [
                {
                  key: "statement" as const,
                  label: "Enunciado (6)",
                  disabled: false,
                },
                {
                  key: "example" as const,
                  label: `example.txt (${datasets.example ? datasets.example.trim().split(/\r?\n/).filter(Boolean).length : 0})`,
                  disabled: !datasets.example,
                },
                {
                  key: "input" as const,
                  label: `Sintético (${datasets.input ? NUMBER_FORMATTER.format(datasets.input.trim().split(/\r?\n/).filter(Boolean).length) : 0})`,
                  disabled: !datasets.input,
                },
              ] as const
            ).map((opt) => {
              const selected = datasetKey === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => handleDatasetChange(opt.key)}
                  className={`min-h-8 rounded-lg px-3 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40 ${
                    selected
                      ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                      : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="font-mono text-[11px] text-slate-400">
            {isDetailed
              ? "Modo detallado: paso por columna i (L, i, j, letras, ins)"
              : "Modo rápido: 1 paso = 1 código de barras (pulsa cualquiera para inspeccionar)"}
          </span>
        </div>

        {/* Fila 2: Reproducción y velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={totalSteps === 0}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-code px-3.5 py-1.5 font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:opacity-40"
            >
              <span aria-hidden="true">{isActivePlaying ? "❚❚" : "▶"}</span>
              <span>
                {isActivePlaying
                  ? "Pausar"
                  : isFinished
                    ? "Repetir"
                    : cursor > 0
                      ? "Continuar"
                      : "Iniciar"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleStepForward}
              disabled={isFinished || totalSteps === 0}
              className="inline-flex min-h-8 items-center rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-slate-200 transition-colors hover:border-code/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:opacity-40"
            >
              {isDetailed ? "+1 columna" : "+1 código"}
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0 && !isInspecting}
              className="inline-flex min-h-8 items-center rounded-lg border border-border bg-background/60 px-3 py-1.5 text-slate-300 transition-colors hover:border-slate-500 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:opacity-40"
            >
              Reiniciar
            </button>

            <button
              type="button"
              onClick={handleJumpEnd}
              disabled={isFinished || totalSteps === 0}
              className="inline-flex min-h-8 items-center rounded-lg border border-border bg-background/60 px-3 py-1.5 text-slate-300 transition-colors hover:border-star/50 hover:text-star focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:opacity-40"
            >
              Ir al final
            </button>
          </div>

          <div
            role="group"
            aria-label="Velocidad de reproducción"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            {(["1x", "4x", "25x", "turbo"] as const).map((key) => {
              const selected = speed === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSpeed(key)}
                  className={`min-h-7 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                    selected
                      ? "bg-code/15 font-semibold text-code ring-1 ring-code/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {DETAILED_SPEEDS[key].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fila 3: Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              {isDetailed ? "Columnas evaluadas" : "Contenedores procesados"}:{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {NUMBER_FORMATTER.format(cursor)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(totalSteps)}
            </label>
            <span className="text-slate-400 tabular-nums">
              Resueltos:{" "}
              <span className="font-semibold text-code">
                {NUMBER_FORMATTER.format(solvedCount)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(barcodes.length)} · Total:{" "}
              <span className="font-semibold text-star">
                {NUMBER_FORMATTER.format(totalInstructions)}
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
            Instrucciones totales (count)
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-star">
              {NUMBER_FORMATTER.format(totalInstructions)}
            </span>
            {isFinished ? (
              <span className="rounded-full border border-code/40 bg-code/15 px-2 py-0.5 font-mono text-[11px] text-code">
                Completado
              </span>
            ) : (
              <span className="font-mono text-xs text-slate-500">
                media {avgCost}/código
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Suma de <code className="text-slate-300">len(ins)</code> mínimo por
            cada contenedor.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {isInspecting ? "Inspeccionando contenedor" : "Contenedor activo"}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold tabular-nums text-foreground">
              {stageBarcode
                ? `#${NUMBER_FORMATTER.format(stageBarcode.index + 1)}`
                : "—"}
            </span>
            {stageBarcode ? (
              <span className="truncate font-mono text-sm text-code">
                {stageBarcode.raw}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {stageBarcode
              ? `Longitud ${stageBarcode.chars.length} · ${stageBarcode.chars.filter((c) => c === "?").length} comodines '?'`
              : "Sin datos cargados."}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Periodo L y patrón ins
          </p>
          <div className="mt-1 flex min-h-8 flex-wrap items-center gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                stageState.isBarcodeSolvedInStage
                  ? "text-code"
                  : activeColEval?.status === "conflict"
                    ? "text-rose-400"
                    : "text-sky-300"
              }`}
            >
              {activeAttempt ? `L = ${activeAttempt.L}` : "—"}
            </span>
            {activeAttempt && stageState.evaluatedColsCount > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                {activeAttempt.columns
                  .slice(0, stageState.evaluatedColsCount)
                  .map((col) =>
                    col.resolvedColor ? (
                      <ColorChip
                        key={col.i}
                        color={col.resolvedColor}
                        size="xs"
                        isDefault={col.status === "default"}
                      />
                    ) : (
                      <span
                        key={col.i}
                        className="inline-flex h-5 items-center rounded-md border border-rose-500/50 bg-rose-500/15 px-1.5 font-mono text-[10px] font-bold text-rose-300"
                      >
                        ✕
                      </span>
                    ),
                  )}
              </div>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {cursor === 0 && !isInspecting
              ? "Pulsa Iniciar o +1 columna para plegar el código."
              : stageState.isBarcodeSolvedInStage
                ? `len(ins) == ${activeAttempt?.L} → patrón mínimo encontrado.`
                : activeColEval?.status === "conflict"
                  ? `Conflicto en columna i=${activeColEval.i} → break.`
                  : activeColEval
                    ? `Evaluando columna i=${activeColEval.i} de 0..${(activeAttempt?.L ?? 1) - 1}.`
                    : "Listo."}
          </p>
        </div>
      </div>

      {/* Escenario principal: Matriz de plegado (izq) + Intentos & Histograma (der) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,1fr)]">
        {/* Panel izquierdo: Tira original + Matriz de plegado por L + Reimpresión */}
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Matriz de plegado · Periodo{" "}
                <span className="text-code">
                  L = {activeAttempt?.L ?? "—"}
                </span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Cada columna <code className="text-slate-300">i</code> agrupa
                las posiciones{" "}
                <code className="text-slate-300">j = i, i+L, i+2L…</code>
              </p>
            </div>

            {isInspecting ? (
              <button
                type="button"
                onClick={handleExitInspect}
                className="rounded-lg border border-sky-400/40 bg-sky-400/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-400/20"
              >
                ← Volver a la reproducción
              </button>
            ) : null}
          </div>

          {/* Tira de código de barras original */}
          {stageBarcode ? (
            <div className="min-h-[6.5rem] rounded-xl border border-border/80 bg-background/60 p-3">
              <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
                <span className="shrink-0">Código dañado original</span>
                <span className="truncate">
                  {activeColEval
                    ? `Saltos j += ${activeAttempt?.L}: [${activeColEval.positions.join(", ")}]`
                    : `len(chars) = ${stageBarcode.chars.length}`}
                </span>
              </div>
              <div className="flex flex-nowrap items-end gap-1.5 overflow-x-auto px-1 pt-1 pb-1.5 [scrollbar-color:#3d5444_transparent] [scrollbar-width:thin]">
                {stageBarcode.chars.map((ch, idx) => {
                  const isKnown = isBarcodeColor(ch);
                  const meta = isKnown ? COLOR_META[ch] : null;
                  const isHighlighted = activePositionsSet.has(idx);
                  const isConflictBar =
                    isHighlighted && activeColEval?.status === "conflict";

                  return (
                    <div
                      key={idx}
                      className="flex flex-col items-center gap-1"
                    >
                      <div
                        style={
                          meta
                            ? {
                                backgroundColor: meta.softBg,
                                borderColor: isConflictBar
                                  ? "#fb7185"
                                  : isHighlighted
                                    ? "#38bdf8"
                                    : meta.borderHex,
                                color: meta.textHex,
                              }
                            : undefined
                        }
                        className={`flex h-11 w-8 flex-col items-center justify-center rounded-md border font-mono text-xs font-bold uppercase transition-all ${
                          !meta
                            ? isHighlighted
                              ? "border-sky-400 bg-slate-800/90 text-slate-200"
                              : "border-dashed border-slate-600 bg-slate-900/80 text-slate-500"
                            : ""
                        } ${
                          isHighlighted
                            ? "scale-105 shadow-md ring-2 ring-offset-1 ring-offset-background " +
                              (isConflictBar
                                ? "ring-rose-400/80"
                                : "ring-sky-400/70")
                            : ""
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={
                            meta ? { backgroundColor: meta.hex } : undefined
                          }
                          className={`mb-1 h-4 w-2 rounded-xs ${
                            !meta ? "bg-slate-600/50" : ""
                          }`}
                        />
                        <span>{ch}</span>
                      </div>
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isHighlighted
                            ? isConflictBar
                              ? "font-bold text-rose-300"
                              : "font-bold text-sky-300"
                            : "text-slate-500"
                        }`}
                      >
                        {idx}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Matriz plegada en L columnas (altura fija y columnas proporcionadas) */}
          {stageBarcode && activeAttempt ? (
            <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-background/70 p-3">
              <div className="h-[24.5rem] overflow-auto p-1 [scrollbar-color:#3d5444_transparent] [scrollbar-width:thin]">
                <div
                  style={{
                    gridTemplateColumns: `repeat(${activeAttempt.L}, minmax(3.75rem, 5.25rem))`,
                  }}
                  className={`mx-auto grid w-fit justify-center ${
                    foldRows.length >= 7 ? "gap-1" : "gap-1.5"
                  }`}
                >
                {/* Cabecera: slots de ins[0..L-1] */}
                {Array.from({ length: activeAttempt.L }, (_, colIdx) => {
                  const colEval =
                    colIdx < stageState.evaluatedColsCount
                      ? activeAttempt.columns[colIdx]
                      : null;
                  const isActiveCol = stageState.activeColIndex === colIdx;

                  let headerStyle =
                    "border-border/80 bg-surface/60 text-slate-500";
                  if (colEval?.status === "conflict") {
                    headerStyle =
                      "border-rose-500/70 bg-rose-500/15 text-rose-200";
                  } else if (colEval?.status === "ok") {
                    headerStyle =
                      "border-code/50 bg-code/10 text-emerald-200";
                  } else if (colEval?.status === "default") {
                    headerStyle =
                      "border-amber-400/50 bg-amber-400/10 text-amber-200";
                  }

                  return (
                    <div
                      key={`head-${colIdx}`}
                      className={`flex h-[3.85rem] flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-1 font-mono transition-all ${headerStyle} ${
                        isActiveCol
                          ? "ring-2 ring-sky-400/70 ring-offset-1 ring-offset-background"
                          : ""
                      }`}
                    >
                      <span className="text-[10px] text-slate-400">
                        ins[{colIdx}]
                      </span>
                      {colEval?.resolvedColor ? (
                        <div className="flex flex-col items-center gap-0.5">
                          <ColorChip
                            color={colEval.resolvedColor}
                            size="sm"
                            isDefault={colEval.status === "default"}
                          />
                          {colEval.status === "default" ? (
                            <span className="text-[9px] text-amber-300/90">
                              default
                            </span>
                          ) : null}
                        </div>
                      ) : colEval?.status === "conflict" ? (
                        <span className="inline-flex h-6 items-center rounded-md border border-rose-500/60 bg-rose-500/20 px-1.5 text-[10px] font-bold text-rose-200">
                          break
                        </span>
                      ) : (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-dashed border-slate-700 text-[11px] text-slate-600">
                          ·
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* Filas plegadas del código de barras */}
                {foldRows.map((row, rowIdx) =>
                  row.map((cell, colIdx) => {
                    const colEval =
                      colIdx < stageState.evaluatedColsCount
                        ? activeAttempt.columns[colIdx]
                        : null;
                    const isActiveCol = stageState.activeColIndex === colIdx;
                    const isConflictCol = colEval?.status === "conflict";
                    const isDense = foldRows.length >= 7;

                    if (!cell) {
                      return (
                        <div
                          key={`empty-${rowIdx}-${colIdx}`}
                          className={`flex items-center justify-center rounded-lg border border-dashed border-slate-800/80 bg-slate-950/30 font-mono text-[10px] text-slate-600 ${
                            isDense ? "h-7" : "h-10"
                          }`}
                          title="Fuera de longitud (se recorta al imprimir)"
                        >
                          corte
                        </div>
                      );
                    }

                    const meta = isBarcodeColor(cell.ch)
                      ? COLOR_META[cell.ch]
                      : null;

                    return (
                      <div
                        key={`cell-${cell.j}`}
                        style={
                          meta
                            ? {
                                backgroundColor: meta.softBg,
                                borderColor: isConflictCol
                                  ? "#fb7185"
                                  : meta.borderHex,
                                color: meta.textHex,
                              }
                            : undefined
                        }
                        className={`relative flex items-center justify-center rounded-lg border font-mono transition-all ${
                          isDense
                            ? "h-7 flex-row gap-1.5 px-2"
                            : "h-10 flex-col"
                        } ${
                          !meta
                            ? "border-dashed border-slate-700 bg-slate-900/70 text-slate-400"
                            : ""
                        } ${
                          isActiveCol
                            ? isConflictCol
                              ? "ring-2 ring-rose-400/80"
                              : "ring-2 ring-sky-400/70"
                            : ""
                        }`}
                      >
                        <span
                          className={`${isDense ? "text-xs" : "text-sm"} font-bold uppercase`}
                        >
                          {cell.ch}
                        </span>
                        <span className="text-[9px] text-slate-400 tabular-nums">
                          j={cell.j}
                        </span>
                      </div>
                    );
                  }),
                )}
                </div>
              </div>

              {/* Traza en vivo del código Python */}
              <div className="flex min-h-[2.35rem] flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface/80 px-3 py-2 font-mono text-xs">
                {cursor === 0 && !isInspecting ? (
                  <span className="text-slate-400">
                    for L in range(1, {stageBarcode.chars.length + 1}): listo
                    para empezar.
                  </span>
                ) : activeColEval ? (
                  <>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                      <span>
                        <span className="text-slate-500">L=</span>
                        <span className="font-semibold text-foreground">
                          {activeAttempt.L}
                        </span>
                      </span>
                      <span>
                        <span className="text-slate-500">i=</span>
                        <span className="font-semibold text-sky-300">
                          {activeColEval.i}
                        </span>
                      </span>
                      <span>
                        <span className="text-slate-500">letras=</span>
                        <span className="font-semibold text-foreground">
                          {`{${activeColEval.letras.map((c) => `'${c}'`).join(", ")}}`}
                        </span>
                      </span>
                    </div>
                    {activeColEval.status === "conflict" ? (
                      <span className="font-semibold text-rose-300">
                        len(letras) &gt; 1 → break
                      </span>
                    ) : stageState.isBarcodeSolvedInStage ? (
                      <span className="font-semibold text-code">
                        len(ins) == {activeAttempt.L} → break ✓
                      </span>
                    ) : activeColEval.status === "default" ? (
                      <span className="text-amber-300">
                        letras vacío → ins.append(&apos;r&apos;)
                      </span>
                    ) : (
                      <span className="text-emerald-300">
                        ins.append(&apos;{activeColEval.resolvedColor}&apos;)
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-code">
                    Patrón válido: ins = [
                    {activeAttempt.ins.map((c) => `'${c}'`).join(", ")}] → coste{" "}
                    {activeAttempt.L}
                  </span>
                )}
              </div>
            </div>
          ) : null}

          {/* Resultado reimpreso + recorte automático (siempre montado con altura estable) */}
          <div
            className={`min-h-[5.5rem] rounded-xl border p-3 transition-colors ${
              stageBarcode && stageState.isBarcodeSolvedInStage
                ? "border-code/35 bg-code/5"
                : "border-dashed border-border/70 bg-background/40"
            }`}
          >
            {stageBarcode && stageState.isBarcodeSolvedInStage ? (
              <>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-code">
                    Salida de la impresora (repitiendo{" "}
                    {stageBarcode.winningIns.join("")})
                  </span>
                  <span className="text-slate-400">
                    {stageBarcode.cutoffTail.length > 0
                      ? `Se recortan ${stageBarcode.cutoffTail.length} barras sobrantes`
                      : "Encaja exacto sin recorte"}
                  </span>
                </div>
                <div className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5">
                  {stageBarcode.reprinted.map((color, idx) => {
                    const wasWildcard = stageBarcode.chars[idx] === "?";
                    const meta = COLOR_META[color];
                    const isCycleStart =
                      idx > 0 && idx % stageBarcode.winningL === 0;
                    return (
                      <div
                        key={`rep-${idx}`}
                        className={`flex shrink-0 items-center ${isCycleStart ? "ml-1.5 border-l border-slate-600/70 pl-1.5" : ""}`}
                      >
                        <span
                          title={
                            wasWildcard
                              ? `Posición ${idx} (era '?') → rellenada con ${meta.name}`
                              : `Posición ${idx}: coincide con '${color}'`
                          }
                          style={{
                            backgroundColor: meta.softBg,
                            borderColor: meta.borderHex,
                            color: meta.textHex,
                          }}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md border font-mono text-xs font-bold uppercase ${
                            wasWildcard ? "border-dashed opacity-95" : ""
                          }`}
                        >
                          {color}
                        </span>
                      </div>
                    );
                  })}
                  {stageBarcode.cutoffTail.map((color, idx) => (
                    <span
                      key={`cut-${idx}`}
                      title="Recortado automáticamente por la impresora"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-700 bg-slate-900/40 font-mono text-xs text-slate-600 line-through"
                    >
                      {color}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex h-full min-h-[3.75rem] flex-col justify-center gap-1 font-mono text-xs">
                <span className="text-[11px] font-semibold text-slate-400">
                  Salida de la impresora
                </span>
                <span className="text-[11px] text-slate-500">
                  Esperando a encontrar un periodo L válido (len(ins) == L) para
                  reimprimir el código…
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Panel derecho: Banco de intentos L + Histograma de costes */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* Banco de intentos L = 1..N (de Opción 3) */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Intentos de periodo L
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                for L in range(1, {(stageBarcode?.chars.length ?? 0) + 1})
              </span>
            </div>

            <div className="h-[18.5rem] overflow-y-auto pr-0.5 [scrollbar-color:#3d5444_transparent] [scrollbar-width:thin]">
              {stageState.visibleAttempts.length === 0 ? (
                <p className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/80 bg-background/40 px-4 text-center font-mono text-xs text-slate-500">
                  Aquí irán apareciendo los periodos L probados (descartados por
                  conflicto y el ganador).
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                {stageState.visibleAttempts.map((attempt) => {
                  const isCurrent = activeAttempt?.L === attempt.L;
                  const isFinishedAttempt =
                    isInspecting ||
                    !isDetailed ||
                    !isCurrent ||
                    stageState.isBarcodeSolvedInStage ||
                    activeColEval?.status === "conflict";

                  const canClick =
                    isInspecting ||
                    !isDetailed ||
                    (stageBarcode !== null && stageBarcode.index < solvedCount);

                  return (
                    <button
                      key={attempt.L}
                      type="button"
                      disabled={!canClick}
                      onClick={() => {
                        if (!stageBarcode) return;
                        setIsPlaying(false);
                        setInspectedBarcodeIndex(stageBarcode.index);
                        setInspectedAttemptL(attempt.L);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left font-mono text-xs transition-colors ${
                        isCurrent
                          ? attempt.valid && isFinishedAttempt
                            ? "border-code/60 bg-code/10 text-foreground"
                            : attempt.conflictColumn !== null &&
                                isFinishedAttempt
                              ? "border-rose-500/60 bg-rose-500/10 text-rose-200"
                              : "border-sky-400/60 bg-sky-400/10 text-foreground"
                          : attempt.valid
                            ? "border-code/30 bg-background/50 text-slate-200 hover:border-code/60"
                            : "border-border/70 bg-background/40 text-slate-400 hover:border-slate-600"
                      } disabled:cursor-default`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold tabular-nums">
                          L = {attempt.L}
                        </span>
                        {attempt.valid && isFinishedAttempt ? (
                          <div className="flex items-center gap-1">
                            {attempt.ins.map((c, idx) => (
                              <ColorChip
                                key={idx}
                                color={c}
                                size="xs"
                                isDefault={attempt.defaultColumns[idx]}
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {!isFinishedAttempt ? (
                        <span className="text-[11px] text-sky-300">
                          probando i={stageState.activeColIndex}…
                        </span>
                      ) : attempt.valid ? (
                        <span className="rounded-full bg-code/20 px-2 py-0.5 text-[10px] font-semibold text-code">
                          válido ✓
                        </span>
                      ) : (
                        <span className="text-[11px] text-rose-300/90">
                          break i={attempt.conflictColumn} (
                          {attempt.conflictColors.join("≠")})
                        </span>
                      )}
                    </button>
                  );
                })}
                </div>
              )}
            </div>
          </div>

          {/* Histograma de distribución de costes L (de Opción 3) */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Distribución de costes L
              </h3>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {NUMBER_FORMATTER.format(solvedCount)} resueltos
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              {Array.from({ length: maxL }, (_, idx) => {
                const l = idx + 1;
                const countForL = histogram.counts.get(l) ?? 0;
                const pct =
                  solvedCount > 0 ? (countForL / histogram.peak) * 100 : 0;
                const contribution = countForL * l;

                return (
                  <div
                    key={`hist-${l}`}
                    className="grid grid-cols-[2.5rem_1fr_5.5rem] items-center gap-2 font-mono text-[11px]"
                  >
                    <span className="text-slate-300 tabular-nums">L={l}</span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-background/80">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-code to-star transition-all duration-150"
                      />
                    </div>
                    <span className="text-right text-slate-400 tabular-nums">
                      {NUMBER_FORMATTER.format(countForL)}{" "}
                      <span className="text-slate-600">
                        (+{NUMBER_FORMATTER.format(contribution)})
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Registro de contenedores resueltos */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              Contenedores reimpresos
            </h3>
            <p className="text-xs text-slate-400">
              Pulsa cualquier contenedor para inspeccionar su matriz de plegado
              y sus intentos descartados.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filtrar por coste L"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-[11px]"
          >
            {(
              [
                { key: "all", label: "Todos" },
                { key: "1", label: "L = 1" },
                { key: "2-3", label: "L = 2–3" },
                { key: "4+", label: "L ≥ 4" },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setCostFilter(f.key)}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  costFilter === f.key
                    ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {visibleContainers.items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/80 bg-background/40 px-4 py-6 text-center font-mono text-xs text-slate-500">
            {solvedCount === 0
              ? "Todavía no se ha reimpreso ningún contenedor. Pulsa Iniciar para comenzar."
              : "Ningún contenedor resuelto coincide con este filtro."}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {visibleContainers.items.map((item) => {
                const isSelected = inspectedBarcodeIndex === item.index;
                return (
                  <button
                    key={item.index}
                    type="button"
                    onClick={() => handleInspectBarcode(item.index)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left font-mono text-xs transition-colors ${
                      isSelected
                        ? "border-sky-400/70 bg-sky-400/10 ring-1 ring-sky-400/40"
                        : "border-border/70 bg-background/50 hover:border-code/50 hover:bg-surface-elevated/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 tabular-nums">
                          #{item.index + 1}
                        </span>
                        <span className="truncate font-semibold text-slate-200">
                          {item.raw}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {item.winningIns.map((c, idx) => (
                          <ColorChip
                            key={idx}
                            color={c}
                            size="xs"
                            isDefault={item.winningDefaultMask[idx]}
                          />
                        ))}
                      </div>
                    </div>

                    <span className="shrink-0 rounded-lg border border-star/30 bg-star/10 px-2 py-1 font-bold text-star tabular-nums">
                      +{item.winningL}
                    </span>
                  </button>
                );
              })}
            </div>
            {visibleContainers.isTrimmed ? (
              <p className="text-center font-mono text-[11px] text-slate-500">
                Mostrando los últimos 72 de{" "}
                {NUMBER_FORMATTER.format(visibleContainers.totalFiltered)}{" "}
                contenedores filtrados.
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
