"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day05VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "statement" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type ButtonKind = "digit" | "mul" | "div" | "replace" | "oct" | "bksp";
type SortOrder = "asc" | "desc";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface ParsedButton {
  raw: string;
  cmd: string;
  kind: ButtonKind;
  shortDesc: string;
}

interface ButtonExecResult {
  nextValue: number;
  codeExpr: string;
  ruleLabel: string;
}

interface PathStep {
  from: number;
  button: string;
  to: number;
}

interface EvalStep {
  globalIndex: number; // 0-based across all 3 rounds
  round: number; // 0, 1, 2 (for paso in range(3))
  rowIndex: number; // index in round.sourceNumbers
  colIndex: number; // index in buttons
  from: number;
  button: ParsedButton;
  to: number;
  codeExpr: string;
  ruleLabel: string;
  isNew: boolean; // first time `to` enters siguiente_nivel in this round
  uniqueCountSoFar: number; // |siguiente_nivel| after this step
  duplicatesSoFar: number; // duplicates in this round after this step
  path: PathStep[];
}

interface RoundData {
  round: number; // 0, 1, 2
  sourceNumbers: number[]; // sorted nivel_actual entering this round
  targetNumbers: number[]; // sorted siguiente_nivel produced by this round
  targetSum: number;
  startStepIndex: number; // inclusive
  endStepIndex: number; // exclusive
  totalEvals: number;
  uniqueCount: number;
  duplicateCount: number;
  /** Map from target value -> first path discovered in this round */
  firstPathByValue: Map<number, PathStep[]>;
  /** Matrix[rowIndex][colIndex] -> EvalStep */
  matrix: EvalStep[][];
}

interface SimulationData {
  buttons: ParsedButton[];
  rounds: RoundData[];
  steps: EvalStep[];
  totalSteps: number;
  finalNumbers: number[];
  finalSum: number;
  finalPathByValue: Map<number, PathStep[]>;
}

const STATEMENT_EXAMPLE_RAW = "[9] [*9] [/2] [1->9] [oct] [bksp]";

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 650, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 180, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 38, batchSize: 3 },
  turbo: { label: "Turbo", intervalMs: 22, batchSize: 14 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

const KIND_STYLES: Record<
  ButtonKind,
  {
    label: string;
    keyBg: string;
    keyBorder: string;
    keyText: string;
    activeRing: string;
    badgeBg: string;
  }
> = {
  digit: {
    label: "Dígito",
    keyBg: "bg-emerald-500/12 hover:bg-emerald-500/20",
    keyBorder: "border-emerald-500/40",
    keyText: "text-emerald-300",
    activeRing: "ring-2 ring-emerald-400 bg-emerald-500/30 shadow-[0_0_16px_rgba(52,211,153,0.45)]",
    badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  },
  mul: {
    label: "Multiplicar",
    keyBg: "bg-sky-500/12 hover:bg-sky-500/20",
    keyBorder: "border-sky-500/40",
    keyText: "text-sky-300",
    activeRing: "ring-2 ring-sky-400 bg-sky-500/30 shadow-[0_0_16px_rgba(56,189,248,0.45)]",
    badgeBg: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  },
  div: {
    label: "Dividir",
    keyBg: "bg-indigo-500/12 hover:bg-indigo-500/20",
    keyBorder: "border-indigo-500/40",
    keyText: "text-indigo-300",
    activeRing: "ring-2 ring-indigo-400 bg-indigo-500/30 shadow-[0_0_16px_rgba(129,140,248,0.45)]",
    badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
  },
  replace: {
    label: "Reemplazar",
    keyBg: "bg-amber-500/12 hover:bg-amber-500/20",
    keyBorder: "border-amber-500/40",
    keyText: "text-amber-300",
    activeRing: "ring-2 ring-amber-400 bg-amber-500/30 shadow-[0_0_16px_rgba(251,191,36,0.45)]",
    badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  },
  oct: {
    label: "Octal",
    keyBg: "bg-violet-500/12 hover:bg-violet-500/20",
    keyBorder: "border-violet-500/40",
    keyText: "text-violet-300",
    activeRing: "ring-2 ring-violet-400 bg-violet-500/30 shadow-[0_0_16px_rgba(167,139,250,0.45)]",
    badgeBg: "bg-violet-500/15 text-violet-300 border-violet-500/35",
  },
  bksp: {
    label: "Borrar",
    keyBg: "bg-rose-500/12 hover:bg-rose-500/20",
    keyBorder: "border-rose-500/40",
    keyText: "text-rose-300",
    activeRing: "ring-2 ring-rose-400 bg-rose-500/30 shadow-[0_0_16px_rgba(251,113,133,0.45)]",
    badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
};

function parseButton(raw: string): ParsedButton {
  const cmd = raw.slice(1, -1);
  if (cmd === "oct") {
    return { raw, cmd, kind: "oct", shortDesc: "Base 8" };
  }
  if (cmd === "bksp") {
    return { raw, cmd, kind: "bksp", shortDesc: "÷ 10" };
  }
  if (cmd.startsWith("*")) {
    return { raw, cmd, kind: "mul", shortDesc: `× ${cmd.slice(1)}` };
  }
  if (cmd.startsWith("/")) {
    return { raw, cmd, kind: "div", shortDesc: `// ${cmd.slice(1)}` };
  }
  if (cmd.includes("->")) {
    return { raw, cmd, kind: "replace", shortDesc: cmd };
  }
  return { raw, cmd, kind: "digit", shortDesc: `Añadir ${cmd}` };
}

/**
 * Exact mirror of 2026/day05/solution.py -> ejecutar_boton(valor_actual, boton)
 */
function executeButton(valorActual: number, button: ParsedButton): ButtonExecResult {
  const { cmd } = button;

  if (cmd === "oct") {
    const octalStr = valorActual.toString(8);
    const nextValue = Number.parseInt(octalStr, 10);
    return {
      nextValue,
      codeExpr: `int(f"{${valorActual}:o}") -> ${nextValue}`,
      ruleLabel: "Representación octal",
    };
  }

  if (cmd === "bksp") {
    const nextValue = Math.floor(valorActual / 10);
    return {
      nextValue,
      codeExpr: `${valorActual} // 10 -> ${nextValue}`,
      ruleLabel: "Quitar último dígito",
    };
  }

  if (cmd.startsWith("*")) {
    const factor = Number.parseInt(cmd.slice(1), 10);
    const nextValue = valorActual * factor;
    return {
      nextValue,
      codeExpr: `${valorActual} * ${factor} -> ${nextValue}`,
      ruleLabel: `Multiplicar por ${factor}`,
    };
  }

  if (cmd.startsWith("/")) {
    const divisor = Number.parseInt(cmd.slice(1), 10);
    const nextValue = Math.floor(valorActual / divisor);
    return {
      nextValue,
      codeExpr: `${valorActual} // ${divisor} -> ${nextValue}`,
      ruleLabel: `División entera entre ${divisor}`,
    };
  }

  if (cmd.includes("->")) {
    const [a, b] = cmd.split("->");
    const nuevoTexto = String(valorActual).split(a).join(b);
    const nextValue = Number.parseInt(nuevoTexto, 10);
    return {
      nextValue,
      codeExpr: `int("${valorActual}".replace("${a}", "${b}")) -> ${nextValue}`,
      ruleLabel: `Reemplazar "${a}" por "${b}"`,
    };
  }

  if (/^\d+$/.test(cmd)) {
    if (valorActual === 0) {
      const nextValue = Number.parseInt(cmd, 10);
      return {
        nextValue,
        codeExpr: `0 -> int("${cmd}") -> ${nextValue}`,
        ruleLabel: `Reemplazar 0 por ${cmd}`,
      };
    }
    const nextValue = Number.parseInt(`${valorActual}${cmd}`, 10);
    return {
      nextValue,
      codeExpr: `int(f"{${valorActual}}${cmd}") -> ${nextValue}`,
      ruleLabel: `Añadir dígito ${cmd}`,
    };
  }

  return {
    nextValue: valorActual,
    codeExpr: `${valorActual} -> ${valorActual}`,
    ruleLabel: "Sin cambio",
  };
}

/**
 * Exact mirror of 2026/day05/solution.py -> part1(data)
 */
function buildSimulation(raw: string): SimulationData {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const buttons = tokens.map(parseButton);

  let currentLevel: number[] = [0];
  let prevPathByValue = new Map<number, PathStep[]>([[0, []]]);

  const rounds: RoundData[] = [];
  const steps: EvalStep[] = [];

  for (let round = 0; round < 3; round++) {
    const startStepIndex = steps.length;
    const nextSet = new Set<number>();
    const firstPathByValue = new Map<number, PathStep[]>();
    const matrix: EvalStep[][] = [];
    let duplicates = 0;

    for (let rowIndex = 0; rowIndex < currentLevel.length; rowIndex++) {
      const numero = currentLevel[rowIndex];
      const basePath = prevPathByValue.get(numero) ?? [];
      const rowSteps: EvalStep[] = [];

      for (let colIndex = 0; colIndex < buttons.length; colIndex++) {
        const button = buttons[colIndex];
        const exec = executeButton(numero, button);
        const isNew = !nextSet.has(exec.nextValue);
        const stepPath: PathStep[] = [
          ...basePath,
          { from: numero, button: button.raw, to: exec.nextValue },
        ];

        if (isNew) {
          nextSet.add(exec.nextValue);
          firstPathByValue.set(exec.nextValue, stepPath);
        } else {
          duplicates++;
        }

        const step: EvalStep = {
          globalIndex: steps.length,
          round,
          rowIndex,
          colIndex,
          from: numero,
          button,
          to: exec.nextValue,
          codeExpr: exec.codeExpr,
          ruleLabel: exec.ruleLabel,
          isNew,
          uniqueCountSoFar: nextSet.size,
          duplicatesSoFar: duplicates,
          path: stepPath,
        };

        steps.push(step);
        rowSteps.push(step);
      }

      matrix.push(rowSteps);
    }

    const targetNumbers = Array.from(nextSet).sort((a, b) => a - b);
    const targetSum = targetNumbers.reduce((acc, n) => acc + n, 0);

    rounds.push({
      round,
      sourceNumbers: currentLevel,
      targetNumbers,
      targetSum,
      startStepIndex,
      endStepIndex: steps.length,
      totalEvals: steps.length - startStepIndex,
      uniqueCount: targetNumbers.length,
      duplicateCount: duplicates,
      firstPathByValue,
      matrix,
    });

    currentLevel = targetNumbers;
    prevPathByValue = firstPathByValue;
  }

  const finalRound = rounds[rounds.length - 1];
  return {
    buttons,
    rounds,
    steps,
    totalSteps: steps.length,
    finalNumbers: finalRound ? finalRound.targetNumbers : [0],
    finalSum: finalRound ? finalRound.targetSum : 0,
    finalPathByValue: finalRound ? finalRound.firstPathByValue : new Map(),
  };
}

export function Day05Viz({ datasets }: Day05VizProps) {
  const baseId = useId();
  const matrixScrollRef = useRef<HTMLDivElement | null>(null);

  // Prefer the synthetic dataset when populated, falling back to example.txt.
  const realInputRaw = useMemo(() => {
    const inp = datasets.input?.trim();
    if (inp) return inp;
    const ex = datasets.example?.trim();
    if (ex) return ex;
    return null;
  }, [datasets.input, datasets.example]);

  const realButtonCount = useMemo(() => {
    if (!realInputRaw) return 0;
    return realInputRaw.split(/\s+/).filter(Boolean).length;
  }, [realInputRaw]);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("statement");
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0); // 0..totalSteps (number of evaluations completed)
  const [isPlaying, setIsPlaying] = useState(false);

  // Inspection state
  const [manualRoundTab, setManualRoundTab] = useState<number | null>(null);
  const [inspectedValue, setInspectedValue] = useState<{
    round: number;
    value: number;
    path: PathStep[];
  } | null>(null);

  // Final numbers filter/sort
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [searchQuery, setSearchQuery] = useState("");

  const activeRaw =
    datasetKey === "input" && realInputRaw ? realInputRaw : STATEMENT_EXAMPLE_RAW;

  const sim = useMemo(() => buildSimulation(activeRaw), [activeRaw]);
  const totalSteps = sim.totalSteps;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;

  useEffect(() => {
    if (!isActivePlaying) return;
    const { intervalMs, batchSize } = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        const next = Math.min(prev + batchSize, totalSteps);
        if (next >= totalSteps) {
          setIsPlaying(false);
        }
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, totalSteps]);

  const activeStep: EvalStep | null =
    cursor > 0 ? (sim.steps[cursor - 1] ?? null) : null;

  // Which round (0, 1, 2) is currently executing based on cursor
  const currentAutoRound = useMemo(() => {
    if (cursor === 0) return 0;
    if (activeStep) return activeStep.round;
    return 2;
  }, [cursor, activeStep]);

  const displayedRoundIndex =
    manualRoundTab !== null ? manualRoundTab : currentAutoRound;
  const displayedRound = sim.rounds[displayedRoundIndex];

  // Keep active row visible inside the fixed-height matrix container without scrolling the page
  useEffect(() => {
    const container = matrixScrollRef.current;
    if (!container || !activeStep || activeStep.round !== displayedRoundIndex) {
      return;
    }
    const headerHeight = 40;
    const rowHeight = 40;
    const rowTop = headerHeight + activeStep.rowIndex * rowHeight;
    const rowBottom = rowTop + rowHeight;
    const visibleTop = container.scrollTop + headerHeight;
    const visibleBottom = container.scrollTop + container.clientHeight;

    if (rowTop < visibleTop) {
      container.scrollTop = Math.max(0, rowTop - headerHeight);
    } else if (rowBottom > visibleBottom) {
      container.scrollTop = rowBottom - container.clientHeight;
    }
  }, [activeStep, displayedRoundIndex]);

  // Discovered values in `siguiente_nivel` for the currently displayed round up to cursor
  const displayedRoundProgress = useMemo(() => {
    if (!displayedRound) {
      return {
        evaluatedCount: 0,
        uniqueValues: [] as number[],
        uniqueSum: 0,
        duplicatesCount: 0,
        isComplete: false,
      };
    }

    const evalsInRound = Math.max(
      0,
      Math.min(cursor - displayedRound.startStepIndex, displayedRound.totalEvals),
    );
    const isComplete = evalsInRound >= displayedRound.totalEvals;

    if (isComplete) {
      return {
        evaluatedCount: displayedRound.totalEvals,
        uniqueValues: displayedRound.targetNumbers,
        uniqueSum: displayedRound.targetSum,
        duplicatesCount: displayedRound.duplicateCount,
        isComplete: true,
      };
    }

    const uniqueSet = new Set<number>();
    let duplicatesCount = 0;
    for (let i = 0; i < evalsInRound; i++) {
      const step = sim.steps[displayedRound.startStepIndex + i];
      if (step.isNew) {
        uniqueSet.add(step.to);
      } else {
        duplicatesCount++;
      }
    }
    const uniqueValues = Array.from(uniqueSet).sort((a, b) => a - b);
    const uniqueSum = uniqueValues.reduce((acc, n) => acc + n, 0);

    return {
      evaluatedCount: evalsInRound,
      uniqueValues,
      uniqueSum,
      duplicatesCount,
      isComplete: false,
    };
  }, [displayedRound, cursor, sim.steps]);

  // Filtered & sorted discovered numbers for the bottom panel
  const visibleDiscoveredNumbers = useMemo(() => {
    const query = searchQuery.trim();
    let list = displayedRoundProgress.uniqueValues;
    if (query) {
      list = list.filter((n) => String(n).includes(query));
    }
    if (sortOrder === "desc") {
      return [...list].reverse();
    }
    return list;
  }, [displayedRoundProgress.uniqueValues, searchQuery, sortOrder]);

  // Cumulative stats across all rounds up to cursor
  const cumulativeStats = useMemo(() => {
    let totalUniqueAdded = 0;
    let totalDuplicates = 0;
    for (let i = 0; i < cursor; i++) {
      if (sim.steps[i].isNew) totalUniqueAdded++;
      else totalDuplicates++;
    }
    return { totalUniqueAdded, totalDuplicates };
  }, [cursor, sim.steps]);

  // Next round boundary for "Siguiente ronda" button
  const nextRoundBoundary = useMemo(() => {
    for (const r of sim.rounds) {
      if (cursor < r.endStepIndex) {
        return r.endStepIndex;
      }
    }
    return totalSteps;
  }, [sim.rounds, cursor, totalSteps]);

  function handleDatasetChange(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setIsPlaying(false);
    setCursor(0);
    setManualRoundTab(null);
    setInspectedValue(null);
    setSearchQuery("");
  }

  function handleTogglePlay() {
    setManualRoundTab(null);
    setInspectedValue(null);
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStepForward() {
    setIsPlaying(false);
    setManualRoundTab(null);
    setInspectedValue(null);
    setCursor((prev) => Math.min(prev + 1, totalSteps));
  }

  function handleNextRound() {
    setIsPlaying(false);
    setManualRoundTab(null);
    setInspectedValue(null);
    setCursor(nextRoundBoundary);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setManualRoundTab(null);
    setInspectedValue(null);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setManualRoundTab(null);
    setInspectedValue(null);
    setCursor(0);
  }

  function handleInspectNumber(roundIdx: number, value: number) {
    const round = sim.rounds[roundIdx];
    const path = round?.firstPathByValue.get(value) ?? [];
    setIsPlaying(false);
    setInspectedValue({ round: roundIdx, value, path });
  }

  const activeButtonRaw = inspectedValue
    ? (inspectedValue.path[inspectedValue.path.length - 1]?.button ?? null)
    : (activeStep?.button.raw ?? null);

  return (
    <div className="flex flex-col gap-5">
      {/* Barra de controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        {/* Fila 1: Dataset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Conjunto de datos"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <button
              type="button"
              onClick={() => handleDatasetChange("statement")}
              aria-pressed={datasetKey === "statement"}
              className={`rounded-lg px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code ${
                datasetKey === "statement"
                  ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Enunciado (6 botones)
            </button>
            <button
              type="button"
              disabled={!realInputRaw}
              onClick={() => handleDatasetChange("input")}
              aria-pressed={datasetKey === "input"}
              className={`rounded-lg px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40 ${
                datasetKey === "input"
                  ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sintético ({realButtonCount} botones)
            </button>
          </div>
        </div>

        {/* Fila 2: Controles de reproducción + Velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 rounded-xl bg-code/20 px-3.5 py-2 font-mono text-xs font-semibold text-code ring-1 ring-code/40 transition-colors hover:bg-code/30 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code"
            >
              <span aria-hidden="true">{isActivePlaying ? "❚❚" : "▶"}</span>
              <span>
                {isActivePlaying
                  ? "Pausar"
                  : isFinished
                    ? "Repetir"
                    : "Reproducir"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleStepForward}
              disabled={isFinished}
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code"
            >
              Paso +1
            </button>

            <button
              type="button"
              onClick={handleNextRound}
              disabled={isFinished}
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code"
            >
              Sig. ronda ⏭
            </button>

            <button
              type="button"
              onClick={handleJumpEnd}
              disabled={isFinished}
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code"
            >
              Final
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0 && !inspectedValue}
              className="rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-xs text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code"
            >
              Reiniciar
            </button>
          </div>

          <div
            role="group"
            aria-label="Velocidad de reproducción"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => {
              const cfg = SPEED_CONFIGS[key];
              const isSelected = speed === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSpeed(key)}
                  aria-pressed={isSelected}
                  className={`rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code ${
                    isSelected
                      ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
            <span>
              {isFinished
                ? "Completado · 3 rondas BFS"
                : cursor === 0
                  ? "Listo · nivel_actual = {0}"
                  : `Ronda ${currentAutoRound + 1}/3 · for numero in nivel_actual → for boton in buttons`}
            </span>
            <span>
              {NUMBER_FORMATTER.format(cursor)} /{" "}
              {NUMBER_FORMATTER.format(totalSteps)} evaluaciones
            </span>
          </div>
          <progress
            id={`${baseId}-progress`}
            className="aoc-progress h-2 w-full"
            max={totalSteps || 1}
            value={cursor}
            aria-label="Progreso de la simulación del microondas"
          />
        </div>
      </div>

      {/* Zona superior combinada: Microondas Fancy (izq) + Flujo de 4 Niveles BFS (der) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Panel Izquierdo: Microondas Fancy Interactivo */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
                Fancy Microwave · MK-V
              </p>
              <h3 className="text-sm font-semibold text-foreground">
                {inspectedValue
                  ? `Inspección de ruta → ${NUMBER_FORMATTER.format(inspectedValue.value)}`
                  : "Ejecución en vivo de ejecutar_boton()"}
              </h3>
            </div>
            {inspectedValue ? (
              <button
                type="button"
                onClick={() => setInspectedValue(null)}
                className="rounded-lg border border-star/40 bg-star/10 px-2.5 py-1 font-mono text-[11px] text-star hover:bg-star/20"
              >
                Volver a vivo
              </button>
            ) : null}
          </div>

          {/* Pantalla LED del microondas */}
          <div className="relative flex h-[140px] flex-col justify-between overflow-hidden rounded-xl border-2 border-slate-700/80 bg-[#0c120e] p-4 shadow-[inset_0_2px_14px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-emerald-500/70">
              <span>COOK TIME DISPLAY</span>
              <span>
                {inspectedValue
                  ? `PASO ${inspectedValue.round + 1}/3`
                  : activeStep
                    ? `PASO ${activeStep.round + 1}/3`
                    : "INICIO · PASO 0"}
              </span>
            </div>

            {/* Valor principal */}
            {inspectedValue ? (
              <div className="mt-3 flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-4xl font-bold tracking-wider text-star drop-shadow-[0_0_12px_rgba(251,191,36,0.4)] sm:text-5xl">
                    {inspectedValue.value}
                  </span>
                  <span className="rounded-md border border-star/40 bg-star/15 px-2 py-0.5 font-mono text-[11px] text-star">
                    alcanzable
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1 font-mono text-xs text-slate-300">
                  <span className="text-slate-400">0</span>
                  {inspectedValue.path.map((p, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1">
                      <span className="text-slate-500">→</span>
                      <span className="rounded bg-surface-elevated px-1.5 py-0.5 text-[11px] text-star">
                        {p.button}
                      </span>
                      <span className="text-emerald-300">{p.to}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : activeStep ? (
              <div className="mt-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2.5 font-mono">
                    <span className="text-2xl font-semibold text-slate-400">
                      {activeStep.from}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${KIND_STYLES[activeStep.button.kind].badgeBg}`}
                    >
                      {activeStep.button.raw}
                    </span>
                    <span className="text-slate-500">→</span>
                    <span className="text-3xl font-bold tracking-wider text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.45)] sm:text-4xl">
                      {activeStep.to}
                    </span>
                  </div>

                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                      activeStep.isNew
                        ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-600/60 bg-slate-800/70 text-slate-400"
                    }`}
                  >
                    {activeStep.isNew ? "+ nuevo en set" : "duplicado"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-emerald-500/15 pt-2 font-mono text-xs">
                  <span className="truncate text-emerald-300/90">
                    {activeStep.codeExpr}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {activeStep.ruleLabel}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-4xl font-bold tracking-wider text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.45)] sm:text-5xl">
                    0
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    nivel_actual = {"{0}"}
                  </span>
                </div>
                <p className="font-mono text-xs text-slate-400">
                  Pulsa <span className="text-code">Reproducir</span> o{" "}
                  <span className="text-foreground">Paso +1</span> para iniciar el
                  bucle de 3 rondas.
                </p>
              </div>
            )}
          </div>

          {/* Teclado físico de botones */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
              <span>Botones disponibles ({sim.buttons.length})</span>
              <span>Se ilumina el botón activo</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {sim.buttons.map((btn) => {
                const style = KIND_STYLES[btn.kind];
                const isPressed = activeButtonRaw === btn.raw;
                return (
                  <div
                    key={btn.raw}
                    className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 font-mono transition-all ${
                      isPressed
                        ? `${style.activeRing} scale-[0.97] border-transparent text-foreground`
                        : `${style.keyBg} ${style.keyBorder} ${style.keyText}`
                    }`}
                  >
                    <span className="text-sm font-bold tracking-tight">
                      {btn.raw}
                    </span>
                    <span className="mt-0.5 text-[10px] opacity-75">
                      {btn.shortDesc}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Leyenda de tipos de botón */}
          <div className="flex flex-wrap gap-1.5 border-t border-border/70 pt-3">
            {(
              ["digit", "mul", "div", "replace", "oct", "bksp"] as ButtonKind[]
            ).map((kind) => (
              <span
                key={kind}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${KIND_STYLES[kind].badgeBg}`}
              >
                {KIND_STYLES[kind].label}
              </span>
            ))}
          </div>
        </div>

        {/* Panel Derecho: 4 Niveles BFS + KPIs + Traza del Código */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
                  Expansión por niveles · for paso in range(3)
                </p>
                <h3 className="text-sm font-semibold text-foreground">
                  Flujo de conjuntos: nivel_actual → siguiente_nivel
                </h3>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Haz clic en una ronda para ver su matriz
              </span>
            </div>

            {/* Tarjetas de las 4 etapas: Paso 0 + Rondas 1, 2, 3 */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {/* Paso 0 */}
              <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-background/50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-200">
                    Paso 0 · Inicio
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                    nivel_actual
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between font-mono">
                  <span className="text-2xl font-bold text-foreground">1</span>
                  <span className="text-xs text-slate-400">{"{ 0 }"}</span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                  Estado inicial en pantalla
                </p>
              </div>

              {/* Rondas 1, 2, 3 */}
              {sim.rounds.map((r) => {
                const evalsDone = Math.max(
                  0,
                  Math.min(cursor - r.startStepIndex, r.totalEvals),
                );
                const isDone = evalsDone >= r.totalEvals;
                const isRunning = evalsDone > 0 && !isDone;
                const isSelectedTab = displayedRoundIndex === r.round;

                let uniqueLive = 0;
                let dupLive = 0;
                if (isDone) {
                  uniqueLive = r.uniqueCount;
                  dupLive = r.duplicateCount;
                } else if (evalsDone > 0) {
                  const lastInRound = sim.steps[r.startStepIndex + evalsDone - 1];
                  uniqueLive = lastInRound.uniqueCountSoFar;
                  dupLive = lastInRound.duplicatesSoFar;
                }

                return (
                  <button
                    key={r.round}
                    type="button"
                    onClick={() => setManualRoundTab(r.round)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code ${
                      isSelectedTab
                        ? "border-code/60 bg-surface-elevated ring-1 ring-code/35"
                        : "border-border/80 bg-background/50 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        Paso {r.round + 1}{" "}
                        <span className="font-normal text-slate-400">
                          (paso={r.round})
                        </span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                          isDone
                            ? "bg-emerald-500/15 text-emerald-300"
                            : isRunning
                              ? "bg-star/15 text-star"
                              : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {isDone
                          ? "Listo"
                          : isRunning
                            ? `${evalsDone}/${r.totalEvals}`
                            : "Pendiente"}
                      </span>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2 font-mono">
                      <div>
                        <span className="text-2xl font-bold text-foreground">
                          {NUMBER_FORMATTER.format(uniqueLive)}
                        </span>
                        <span className="ml-1.5 text-[11px] text-slate-400">
                          únicos
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {r.sourceNumbers.length} × {sim.buttons.length} ={" "}
                        {r.totalEvals}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-slate-500">
                      <span>{dupLive} dup. filtrados</span>
                      {r.round === 2 && isDone ? (
                        <span className="font-semibold text-star">
                          Σ {NUMBER_FORMATTER.format(r.targetSum)}
                        </span>
                      ) : isDone ? (
                        <span className="text-emerald-400/80">
                          Σ {NUMBER_FORMATTER.format(r.targetSum)}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mini traza del código real */}
          <div className="rounded-xl border border-border/80 bg-background/70 p-3.5 font-mono text-xs">
            <div className="mb-2 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-slate-400">
              <span className="shrink-0">Traza de part1() · solution.py</span>
              <span className="truncate">
                {activeStep
                  ? `paso=${activeStep.round} · numero=${activeStep.from} · boton=${activeStep.button.raw}`
                  : "En espera"}
              </span>
            </div>
            <div className="space-y-1 overflow-x-auto whitespace-nowrap text-[11px] leading-relaxed">
              <div
                className={`rounded px-2 py-0.5 ${
                  activeStep
                    ? "bg-surface-elevated/80 text-slate-200"
                    : "text-slate-500"
                }`}
              >
                <span className="text-slate-500">39 </span>
                for paso in range(3):{" "}
                {activeStep ? (
                  <span className="text-code">
                    # paso = {activeStep.round} (Ronda {activeStep.round + 1}/3)
                  </span>
                ) : null}
              </div>
              <div
                className={`rounded px-2 py-0.5 ${
                  activeStep
                    ? "bg-surface-elevated/80 text-slate-200"
                    : "text-slate-500"
                }`}
              >
                <span className="text-slate-500">42 </span>
                {"    "}for numero in nivel_actual:{" "}
                {activeStep ? (
                  <span className="text-sky-300">
                    # numero = {activeStep.from}
                  </span>
                ) : null}
              </div>
              <div
                className={`rounded px-2 py-0.5 ${
                  activeStep
                    ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-500/30"
                    : "text-slate-500"
                }`}
              >
                <span className="text-slate-500">44 </span>
                {"        "}nuevo = ejecutar_boton(numero, boton){" "}
                {activeStep ? (
                  <span className="font-semibold text-emerald-300">
                    # → {activeStep.to}
                  </span>
                ) : null}
              </div>
              <div
                className={`rounded px-2 py-0.5 ${
                  activeStep
                    ? activeStep.isNew
                      ? "bg-emerald-500/10 text-emerald-300"
                      : "bg-slate-800/70 text-slate-400"
                    : "text-slate-500"
                }`}
              >
                <span className="text-slate-500">46 </span>
                {"        "}siguiente_nivel.add(nuevo){" "}
                {activeStep ? (
                  <span>
                    #{" "}
                    {activeStep.isNew
                      ? `añadido (|set|=${activeStep.uniqueCountSoFar})`
                      : "ya existía en set"}
                  </span>
                ) : null}
              </div>
              <div
                className={`rounded px-2 py-0.5 ${
                  isFinished
                    ? "bg-star/15 font-semibold text-star ring-1 ring-star/40"
                    : "text-slate-500"
                }`}
              >
                <span className="text-slate-500">50 </span>
                return sum(nivel_actual){" "}
                {isFinished ? (
                  <span># = {NUMBER_FORMATTER.format(sim.finalSum)}</span>
                ) : null}
              </div>
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Ronda visible
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-foreground">
                {displayedRoundIndex + 1} / 3
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Únicos ronda
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-code">
                {NUMBER_FORMATTER.format(displayedRoundProgress.uniqueValues.length)}
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Dup. filtrados
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-300">
                {NUMBER_FORMATTER.format(cumulativeStats.totalDuplicates)}
              </p>
            </div>
            <div className="rounded-xl border border-star/35 bg-star/8 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-star/80">
                {isFinished ? "Respuesta P1" : "Suma ronda"}
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-star">
                {NUMBER_FORMATTER.format(
                  isFinished ? sim.finalSum : displayedRoundProgress.uniqueSum,
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Zona media: Matriz en vivo nivel_actual × botones */}
      {displayedRound ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
                Matriz de transiciones · Paso {displayedRoundIndex + 1} de 3
              </p>
              <h3 className="text-sm font-semibold text-foreground">
                nivel_actual ({displayedRound.sourceNumbers.length} filas) ×
                buttons ({sim.buttons.length} columnas)
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-2.5 w-2.5 rounded-sm border border-emerald-400/60 bg-emerald-500/25" />
                Nuevo en set
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <span className="h-2.5 w-2.5 rounded-sm border border-slate-600/60 bg-slate-800/60" />
                Duplicado
              </span>
              {manualRoundTab !== null ? (
                <button
                  type="button"
                  onClick={() => setManualRoundTab(null)}
                  className="rounded-lg border border-code/40 bg-code/10 px-2 py-0.5 text-code hover:bg-code/20"
                >
                  Seguir ronda activa
                </button>
              ) : null}
            </div>
          </div>

          <div
            ref={matrixScrollRef}
            className="h-96 overflow-auto rounded-xl border border-border/80 bg-background/50"
          >
            <table className="w-full min-w-[540px] table-fixed border-collapse font-mono text-xs">
              <thead className="sticky top-0 z-10 bg-surface-elevated">
                <tr className="h-10 border-b border-border">
                  <th className="sticky left-0 z-20 w-20 bg-surface-elevated px-3 text-left text-[11px] font-semibold text-slate-300">
                    numero
                  </th>
                  {sim.buttons.map((btn, colIdx) => {
                    const isActiveCol =
                      activeStep !== null &&
                      activeStep.round === displayedRoundIndex &&
                      activeStep.colIndex === colIdx;
                    return (
                      <th
                        key={btn.raw}
                        className={`px-2 text-center text-[11px] font-semibold transition-colors ${
                          isActiveCol
                            ? "bg-[#2a2926] text-star"
                            : `bg-surface-elevated ${KIND_STYLES[btn.kind].keyText}`
                        }`}
                      >
                        {btn.raw}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {displayedRound.sourceNumbers.map((num, rowIdx) => {
                  const rowSteps = displayedRound.matrix[rowIdx];
                  const isActiveRow =
                    activeStep !== null &&
                    activeStep.round === displayedRoundIndex &&
                    activeStep.rowIndex === rowIdx;

                  return (
                    <tr
                      key={num}
                      className={`h-10 ${isActiveRow ? "bg-surface-elevated/45" : ""}`}
                    >
                      <td
                        className={`sticky left-0 z-10 h-10 border-r border-border/60 px-3 font-semibold ${
                          isActiveRow
                            ? "bg-surface-elevated text-star"
                            : "bg-[#121a15] text-slate-200"
                        }`}
                      >
                        {num}
                      </td>
                      {rowSteps.map((cell) => {
                        const isEvaluated = cell.globalIndex < cursor;
                        const isCurrent =
                          activeStep !== null &&
                          activeStep.globalIndex === cell.globalIndex;
                        const isInspectedCell =
                          inspectedValue !== null &&
                          inspectedValue.round === displayedRoundIndex &&
                          inspectedValue.value === cell.to &&
                          cell.isNew;

                        if (!isEvaluated) {
                          return (
                            <td
                              key={cell.colIndex}
                              className="h-10 p-1 text-center"
                            >
                              <div className="flex h-8 w-full items-center justify-center text-slate-700">
                                ·
                              </div>
                            </td>
                          );
                        }

                        return (
                          <td
                            key={cell.colIndex}
                            className="h-10 p-1 text-center"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                handleInspectNumber(displayedRoundIndex, cell.to)
                              }
                              title={`${cell.from} ${cell.button.raw} → ${cell.to} (${cell.isNew ? "nuevo en siguiente_nivel" : "duplicado"})`}
                              className={`flex h-8 w-full items-center justify-center rounded-lg px-1 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code ${
                                isCurrent
                                  ? "bg-star/25 font-bold text-star ring-2 ring-star"
                                  : isInspectedCell
                                    ? "bg-star/20 font-bold text-star ring-1 ring-star/70"
                                    : cell.isNew
                                      ? "bg-emerald-500/15 font-semibold text-emerald-300 hover:bg-emerald-500/25"
                                      : "bg-slate-800/45 text-slate-500 hover:bg-slate-800/80 hover:text-slate-300"
                              }`}
                            >
                              {cell.to}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Zona inferior: Conjunto siguiente_nivel (y resultado final sum(nivel_actual)) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
              {displayedRoundIndex === 2
                ? "Conjunto final · sum(nivel_actual)"
                : `Conjunto siguiente_nivel · Paso ${displayedRoundIndex + 1}`}
            </p>
            <h3 className="text-sm font-semibold text-foreground">
              {NUMBER_FORMATTER.format(displayedRoundProgress.uniqueValues.length)}{" "}
              números únicos · Suma:{" "}
              <span className="font-mono text-star">
                {NUMBER_FORMATTER.format(displayedRoundProgress.uniqueSum)}
              </span>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar número..."
              aria-label="Filtrar números alcanzables"
              className="w-36 rounded-xl border border-border bg-background/70 px-3 py-1.5 font-mono text-xs text-foreground placeholder:text-slate-500 focus:border-code focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
              }
              className="rounded-xl border border-border bg-surface-elevated px-3 py-1.5 font-mono text-xs text-slate-300 hover:border-slate-500 hover:text-foreground"
            >
              Orden: {sortOrder === "asc" ? "Menor ↑" : "Mayor ↓"}
            </button>
          </div>
        </div>

        {/* Tarjeta de receta cuando se inspecciona un número */}
        {inspectedValue ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-star/40 bg-star/10 px-4 py-3 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-star">
                {NUMBER_FORMATTER.format(inspectedValue.value)}:
              </span>
              <span className="text-slate-300">0</span>
              {inspectedValue.path.map((step, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5">
                  <span className="text-slate-500">→</span>
                  <span className="rounded-md border border-star/35 bg-surface px-1.5 py-0.5 text-[11px] text-star">
                    {step.button}
                  </span>
                  <span className="font-semibold text-emerald-300">
                    {step.to}
                  </span>
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setInspectedValue(null)}
              className="text-[11px] text-slate-400 hover:text-foreground"
            >
              Cerrar ✕
            </button>
          </div>
        ) : null}

        <div className="h-44 overflow-y-auto rounded-xl border border-border/60 bg-background/35 p-3">
          {visibleDiscoveredNumbers.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center font-mono text-xs text-slate-400">
              {displayedRoundProgress.uniqueValues.length === 0
                ? "Todavía no se ha descubierto ningún número en esta ronda. Pulsa Reproducir o Paso +1."
                : "Ningún número coincide con el filtro actual."}
            </div>
          ) : (
            <div className="flex flex-wrap content-start gap-1.5">
              {visibleDiscoveredNumbers.map((val) => {
                const isSelected =
                  inspectedValue?.round === displayedRoundIndex &&
                  inspectedValue.value === val;
                const isJustAdded =
                  activeStep !== null &&
                  activeStep.round === displayedRoundIndex &&
                  activeStep.to === val &&
                  activeStep.isNew;

                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleInspectNumber(displayedRoundIndex, val)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code ${
                      isSelected
                        ? "border-star bg-star/20 font-bold text-star ring-1 ring-star/50"
                        : isJustAdded
                          ? "border-emerald-400 bg-emerald-500/20 font-semibold text-emerald-200"
                          : "border-border/80 bg-background/60 text-slate-200 hover:border-code/50 hover:bg-surface-elevated"
                    }`}
                  >
                    {NUMBER_FORMATTER.format(val)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
