"use client";

import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

export type Day02VizMode = "sequence" | "greedy";

interface Day02VizProps {
  datasets: ChallengeDatasets;
  mode: Day02VizMode;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type WaypointColor = "r" | "o" | "y" | "g" | "b" | "v";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface ColorMeta {
  code: WaypointColor;
  label: string;
  name: string;
  hex: string;
  softBg: string;
  textHex: string;
}

interface StepRecord {
  stepIndex: number; // 1-based
  sourceIndex: number; // 0-based index in rawProgram
  fromColor: WaypointColor;
  toColor: WaypointColor;
  fromPos: number;
  toPos: number;
  dist: number;
  totalDist: number;
}

const WAYPOINT_ORDER: readonly WaypointColor[] = ["r", "o", "y", "g", "b", "v"];

const COLOR_META: Record<WaypointColor, ColorMeta> = {
  r: {
    code: "r",
    label: "R",
    name: "Rojo",
    hex: "#f43f5e",
    softBg: "rgba(244, 63, 94, 0.18)",
    textHex: "#fda4af",
  },
  o: {
    code: "o",
    label: "O",
    name: "Naranja",
    hex: "#f97316",
    softBg: "rgba(249, 115, 22, 0.18)",
    textHex: "#fdba74",
  },
  y: {
    code: "y",
    label: "Y",
    name: "Amarillo",
    hex: "#eab308",
    softBg: "rgba(234, 179, 8, 0.18)",
    textHex: "#fde047",
  },
  g: {
    code: "g",
    label: "G",
    name: "Verde",
    hex: "#22c55e",
    softBg: "rgba(34, 197, 94, 0.18)",
    textHex: "#86efac",
  },
  b: {
    code: "b",
    label: "B",
    name: "Azul",
    hex: "#3b82f6",
    softBg: "rgba(59, 130, 246, 0.18)",
    textHex: "#93c5fd",
  },
  v: {
    code: "v",
    label: "V",
    name: "Violeta",
    hex: "#a855f7",
    softBg: "rgba(168, 85, 247, 0.18)",
    textHex: "#d8b4fe",
  },
};

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 650, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 180, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 40, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 24, batchSize: 16 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");
const TRACK_WINDOW_SIZE = 15;

function parseProgram(raw: string | null): WaypointColor[] {
  if (!raw) return [];
  const result: WaypointColor[] = [];
  for (const ch of raw.trim().toLowerCase()) {
    if (
      ch === "r" ||
      ch === "o" ||
      ch === "y" ||
      ch === "g" ||
      ch === "b" ||
      ch === "v"
    ) {
      result.push(ch);
    }
  }
  return result;
}

function getStepDistance(fromColor: WaypointColor, toColor: WaypointColor): number {
  const fromIdx = WAYPOINT_ORDER.indexOf(fromColor);
  const toIdx = WAYPOINT_ORDER.indexOf(toColor);
  return toIdx > fromIdx ? toIdx - fromIdx : 6 - fromIdx + toIdx;
}

function getPriorityCandidates(
  fromColor: WaypointColor,
): { color: WaypointColor; dist: number }[] {
  const fromIdx = WAYPOINT_ORDER.indexOf(fromColor);
  return [6, 5, 4, 3, 2, 1].map((dist) => ({
    color: WAYPOINT_ORDER[(fromIdx + dist) % 6],
    dist,
  }));
}

function buildSteps(
  program: WaypointColor[],
  mode: Day02VizMode,
): { steps: StepRecord[]; executedProgram: WaypointColor[] } {
  const steps: StepRecord[] = [];
  const executedProgram: WaypointColor[] = [];
  let currentColor: WaypointColor = "r";
  let currentPos = 0;

  if (mode === "sequence") {
    for (let i = 0; i < program.length; i++) {
      const nextColor = program[i];
      const dist = getStepDistance(currentColor, nextColor);
      const nextPos = currentPos + dist;

      steps.push({
        stepIndex: i + 1,
        sourceIndex: i,
        fromColor: currentColor,
        toColor: nextColor,
        fromPos: currentPos,
        toPos: nextPos,
        dist,
        totalDist: nextPos,
      });
      executedProgram.push(nextColor);

      currentColor = nextColor;
      currentPos = nextPos;
    }

    return { steps, executedProgram };
  }

  // Greedy mode (Part 2): always pick the remaining color with largest distance (6 -> 1)
  const queues: Record<WaypointColor, number[]> = {
    r: [],
    o: [],
    y: [],
    g: [],
    b: [],
    v: [],
  };
  for (let i = 0; i < program.length; i++) {
    queues[program[i]].push(i);
  }

  for (let i = 0; i < program.length; i++) {
    const candidates = getPriorityCandidates(currentColor);
    const chosen = candidates.find((c) => queues[c.color].length > 0);
    if (!chosen) break;

    const sourceIndex = queues[chosen.color].shift()!;
    const nextPos = currentPos + chosen.dist;

    steps.push({
      stepIndex: i + 1,
      sourceIndex,
      fromColor: currentColor,
      toColor: chosen.color,
      fromPos: currentPos,
      toPos: nextPos,
      dist: chosen.dist,
      totalDist: nextPos,
    });
    executedProgram.push(chosen.color);

    currentColor = chosen.color;
    currentPos = nextPos;
  }

  return { steps, executedProgram };
}

export function Day02Viz({ datasets, mode }: Day02VizProps) {
  const baseId = useId();
  const isGreedy = mode === "greedy";

  const exampleProgram = useMemo(
    () => parseProgram(datasets.example),
    [datasets.example],
  );
  const realProgram = useMemo(
    () => parseProgram(datasets.input),
    [datasets.input],
  );

  const [datasetKey, setDatasetKey] = useState<DatasetKey>(
    exampleProgram.length > 0 ? "example" : "input",
  );
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const rawProgram = datasetKey === "example" ? exampleProgram : realProgram;

  const { steps: allSteps, executedProgram } = useMemo(
    () => buildSteps(rawProgram, mode),
    [rawProgram, mode],
  );

  // Baseline Part 1 total distance for comparison in Part 2
  const part1TotalDist = useMemo(() => {
    if (!isGreedy) return null;
    const { steps } = buildSteps(rawProgram, "sequence");
    return steps.length > 0 ? steps[steps.length - 1].totalDist : 0;
  }, [rawProgram, isGreedy]);

  const total = allSteps.length;
  const isFinished = total > 0 && cursor >= total;
  const isActivePlaying = isPlaying && !isFinished;

  // Advance playback on timer
  useEffect(() => {
    if (!isActivePlaying) return;

    const { intervalMs, batchSize } = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => Math.min(prev + batchSize, total));
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, total]);

  const lastStep = cursor > 0 ? allSteps[cursor - 1] : null;
  const currentPos = lastStep ? lastStep.toPos : 0;
  const currentColor: WaypointColor = lastStep ? lastStep.toColor : "r";
  const currentColorMeta = COLOR_META[currentColor];

  // Jump distribution (+1..+6), visited positions, used source indices, and remaining pool for Part 2
  const { distCounts, maxDistCount, visitedSet, remainingPool, usedSourceIndices } =
    useMemo(() => {
      const counts = [0, 0, 0, 0, 0, 0];
      const visited = new Set<number>([0]);
      const usedSources = new Set<number>();
      const pool: Record<WaypointColor, number> = {
        r: 0,
        o: 0,
        y: 0,
        g: 0,
        b: 0,
        v: 0,
      };

      for (const color of rawProgram) {
        pool[color] += 1;
      }

      for (let i = 0; i < cursor; i++) {
        const s = allSteps[i];
        counts[s.dist - 1] += 1;
        visited.add(s.toPos);
        usedSources.add(s.sourceIndex);
        pool[s.toColor] = Math.max(0, pool[s.toColor] - 1);
      }

      const maxCount = Math.max(1, ...counts);
      return {
        distCounts: counts,
        maxDistCount: maxCount,
        visitedSet: visited,
        remainingPool: pool,
        usedSourceIndices: usedSources,
      };
    }, [rawProgram, allSteps, cursor]);

  // Visible slice of original program for Part 2 reordering view
  const originalReorderWindow = useMemo(() => {
    if (!isGreedy) return { start: 0, items: [] as { index: number; color: WaypointColor; isUsed: boolean; isJustPicked: boolean }[] };
    const maxVisible = 16;
    const totalLen = rawProgram.length;
    if (totalLen <= maxVisible) {
      return {
        start: 0,
        items: rawProgram.map((color, index) => ({
          index,
          color,
          isUsed: usedSourceIndices.has(index),
          isJustPicked: lastStep?.sourceIndex === index,
        })),
      };
    }

    const focusIdx = lastStep ? lastStep.sourceIndex : 0;
    const start = Math.max(
      0,
      Math.min(focusIdx - Math.floor(maxVisible / 2), totalLen - maxVisible),
    );
    const end = Math.min(totalLen, start + maxVisible);
    const items = [];
    for (let index = start; index < end; index++) {
      items.push({
        index,
        color: rawProgram[index],
        isUsed: usedSourceIndices.has(index),
        isJustPicked: lastStep?.sourceIndex === index,
      });
    }
    return { start, items };
  }, [isGreedy, rawProgram, usedSourceIndices, lastStep]);

  // Visible slice of newly built reordered program (grows live up to cursor)
  const builtReorderedWindow = useMemo(() => {
    if (!isGreedy) return { start: 0, items: [] as StepRecord[], emptySlots: 0 };
    const maxVisible = 16;
    const builtCount = cursor;
    const start = Math.max(0, builtCount - maxVisible);
    const items = allSteps.slice(start, builtCount);
    const remainingSlots = total - builtCount;
    const emptySlots = Math.min(remainingSlots, Math.max(0, maxVisible - items.length));
    return { start, items, emptySlots };
  }, [isGreedy, allSteps, cursor, total]);

  // Priority candidates for next greedy pick (Part 2)
  const greedyCandidates = useMemo(() => {
    if (!isGreedy) return [];
    const ordered = getPriorityCandidates(currentColor);
    const nextWinner = ordered.find((c) => remainingPool[c.color] > 0)?.color ?? null;
    return ordered.map((c) => ({
      ...c,
      meta: COLOR_META[c.color],
      remaining: remainingPool[c.color],
      isNextWinner: !isFinished && c.color === nextWinner,
      wasJustPicked: lastStep?.toColor === c.color,
    }));
  }, [isGreedy, currentColor, remainingPool, isFinished, lastStep]);

  // Sliding track window (15 visible tiles + buffer on both sides for smooth scrolling)
  const windowStart = useMemo(() => {
    if (!lastStep) return 0;
    return Math.max(0, lastStep.toPos - 8);
  }, [lastStep]);

  const prevWindowStart = useMemo(() => {
    if (!lastStep) return 0;
    return Math.max(0, lastStep.fromPos - 8);
  }, [lastStep]);

  const windowShift = windowStart - prevWindowStart;

  const trackTiles = useMemo(() => {
    const startPos = Math.max(0, windowStart - 6);
    const endPos = windowStart + TRACK_WINDOW_SIZE + 5;
    const tiles = [];
    for (let pos = startPos; pos < endPos; pos++) {
      const color = WAYPOINT_ORDER[pos % 6];
      tiles.push({
        offset: pos - windowStart,
        pos,
        color,
        meta: COLOR_META[color],
        isVisited: visitedSet.has(pos),
        isCurrent: pos === currentPos,
        isFrom: lastStep ? pos === lastStep.fromPos : false,
        isSkippedInLastJump: lastStep
          ? pos > lastStep.fromPos && pos < lastStep.toPos
          : false,
      });
    }
    return tiles;
  }, [windowStart, visitedSet, currentPos, lastStep]);

  // Program tape window: 5 past, 1 active, 6 upcoming
  const pastInstructions = useMemo(() => {
    const start = Math.max(0, cursor - 6);
    const end = Math.max(0, cursor - 1);
    return executedProgram.slice(start, end).map((color, idx) => ({
      index: start + idx,
      color,
    }));
  }, [executedProgram, cursor]);

  const upcomingInstructions = useMemo(() => {
    const end = Math.min(total, cursor + 6);
    return executedProgram.slice(cursor, end).map((color, idx) => ({
      index: cursor + idx,
      color,
    }));
  }, [executedProgram, cursor, total]);

  // Recent jump history (newest first, up to 5)
  const recentSteps = useMemo(() => {
    const start = Math.max(0, cursor - 5);
    return allSteps.slice(start, cursor).reverse();
  }, [allSteps, cursor]);

  const fullCycles = Math.floor(currentPos / 6);
  const cycleRemainder = currentPos % 6;
  const avgJump = cursor > 0 ? currentPos / cursor : 0;

  function handleSelectDataset(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setCursor(0);
    setIsPlaying(false);
    setSpeed(nextKey === "input" ? "turbo" : "1x");
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStep() {
    if (isFinished) return;
    setIsPlaying(false);
    setCursor((prev) => Math.min(prev + 1, total));
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(total);
  }

  // Geometry constants for SVG linear track (viewBox 0 0 900 182)
  const trackLeftPad = 36;
  const tileSpacing = 59;
  const tileWidth = 46;
  const tileHeight = 46;
  const tileY = 104;

  const getTileCenterX = (offset: number) =>
    trackLeftPad + offset * tileSpacing + tileWidth / 2;

  const currentTileOffset = currentPos - windowStart;
  const robotX = getTileCenterX(currentTileOffset);

  const jumpArc = useMemo(() => {
    if (!lastStep) return null;
    const fromOffset = lastStep.fromPos - windowStart;
    const toOffset = lastStep.toPos - windowStart;
    const x1 = getTileCenterX(fromOffset);
    const x2 = getTileCenterX(toOffset);
    const midX = (x1 + x2) / 2;
    const arcHeight = 26 + lastStep.dist * 7;
    const controlY = tileY - arcHeight;
    const peakY = tileY - arcHeight * 0.52;
    return {
      x1,
      x2,
      midX,
      controlY,
      peakY,
      path: `M ${x1} ${tileY - 2} Q ${midX} ${controlY} ${x2} ${tileY - 6}`,
      color: COLOR_META[lastStep.toColor].hex,
      dist: lastStep.dist,
    };
  }, [lastStep, windowStart]);

  const hopDurationMs = useMemo(() => {
    if (!isActivePlaying) return 380;
    switch (speed) {
      case "1x":
        return 420;
      case "4x":
        return 150;
      case "25x":
        return 85;
      case "turbo":
        return 65;
    }
  }, [isActivePlaying, speed]);

  const robotHopStyle = useMemo<CSSProperties | undefined>(() => {
    if (!jumpArc) return undefined;
    return {
      "--hop-dx": `${jumpArc.x1 - jumpArc.x2}px`,
      "--hop-lift": `${-(18 + jumpArc.dist * 6)}px`,
      "--hop-dur": `${hopDurationMs}ms`,
    } as CSSProperties;
  }, [jumpArc, hopDurationMs]);

  const trackSlideStyle = useMemo<CSSProperties | undefined>(() => {
    if (!lastStep || windowShift === 0) return undefined;
    return {
      "--track-shift": `${windowShift * tileSpacing}px`,
      "--hop-dur": `${hopDurationMs}ms`,
    } as CSSProperties;
  }, [lastStep, windowShift, hopDurationMs]);

  const gainOverPart1 =
    isGreedy && isFinished && part1TotalDist !== null
      ? currentPos - part1TotalDist
      : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {/* Barra de controles */}
      <div className="flex flex-col gap-4 border-b border-border/80 bg-surface-elevated/45 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Selector Ejemplo vs Sintético */}
          <div
            role="group"
            aria-label="Seleccionar conjunto de datos"
            className="inline-flex rounded-xl border border-border bg-background/70 p-1"
          >
            <button
              type="button"
              aria-pressed={datasetKey === "example"}
              onClick={() => handleSelectDataset("example")}
              disabled={exampleProgram.length === 0}
              className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "example"
                  ? "bg-surface-elevated text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Ejemplo ({exampleProgram.length})
            </button>
            <button
              type="button"
              aria-pressed={datasetKey === "input"}
              onClick={() => handleSelectDataset("input")}
              disabled={realProgram.length === 0}
              className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "input"
                  ? "bg-surface-elevated text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sintético ({NUMBER_FORMATTER.format(realProgram.length)})
            </button>
          </div>

          {/* Controles de reproducción */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-code px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true">
                {isActivePlaying ? "⏸" : isFinished ? "↻" : "▶"}
              </span>
              <span>
                {isActivePlaying ? "Pausar" : isFinished ? "Repetir" : "Iniciar"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleStep}
              disabled={isFinished}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-surface px-3 py-1.5 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-code/60 hover:text-code focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
            >
              +1 paso
            </button>

            <button
              type="button"
              onClick={handleJumpEnd}
              disabled={isFinished}
              className="inline-flex min-h-9 items-center rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-star/60 hover:text-star focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
            >
              Final
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0}
              className="inline-flex min-h-9 items-center rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reiniciar
            </button>
          </div>
        </div>

        {/* Velocidad + Progreso */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 font-mono text-xs">
              <label htmlFor={`${baseId}-progress`} className="text-slate-300">
                Instrucciones:{" "}
                <span className="font-semibold text-foreground">
                  {NUMBER_FORMATTER.format(cursor)}
                </span>{" "}
                / {NUMBER_FORMATTER.format(total)}
              </label>
              <span className="text-slate-400">
                Distancia:{" "}
                <span className="font-semibold text-code">
                  {NUMBER_FORMATTER.format(currentPos)}
                </span>
              </span>
            </div>
            <progress
              id={`${baseId}-progress`}
              value={cursor}
              max={Math.max(1, total)}
              className="aoc-progress h-2 w-full"
            />
          </div>

          <div
            role="group"
            aria-label="Velocidad de simulación"
            className="inline-flex shrink-0 items-center gap-1 self-start rounded-xl border border-border bg-background/70 p-1 sm:self-auto"
          >
            <span className="px-2 font-mono text-[11px] text-slate-400">
              Vel.
            </span>
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={speed === key}
                onClick={() => setSpeed(key)}
                className={`min-h-7 rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  speed === key
                    ? "bg-code/20 text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIGS[key].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cuerpo de la visualización */}
      <div className="flex flex-col gap-6 p-4 sm:p-6">
        {/* ZONA 1: Programa / Selector voraz + Pista lineal de balizas */}
        <div className="rounded-2xl border border-border/80 bg-[#121a15] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isActivePlaying
                    ? "bg-code shadow-[0_0_8px_#34d399]"
                    : isFinished
                      ? "bg-star shadow-[0_0_8px_#fbbf24]"
                      : "bg-slate-500"
                }`}
              />
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                {isGreedy
                  ? "1. Selector voraz de instrucciones y pista de balizas"
                  : "1. Programa del robot y pista de balizas (roygbv…)"}
              </h3>
            </div>
            <p className="font-mono text-xs text-slate-400">
              {lastStep ? (
                <>
                  Paso #{lastStep.stepIndex}:{" "}
                  <span
                    className="font-semibold"
                    style={{ color: COLOR_META[lastStep.fromColor].textHex }}
                  >
                    {lastStep.fromColor}
                  </span>{" "}
                  →{" "}
                  <span
                    className="font-semibold"
                    style={{ color: COLOR_META[lastStep.toColor].textHex }}
                  >
                    {lastStep.toColor}
                  </span>{" "}
                  <span className="text-star">(+{lastStep.dist})</span> · baliza
                  #{NUMBER_FORMATTER.format(lastStep.toPos)}
                </>
              ) : (
                "Inicio en baliza #0 (r) · Pulsa Iniciar o +1 paso"
              )}
            </p>
          </div>

          {/* Parte 2: Banco de colores ordenados por prioridad voraz (+6 -> +1) */}
          {isGreedy ? (
            <div className="mb-3 rounded-xl border border-border/70 bg-background/70 p-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="text-slate-300">
                  Prioridad desde{" "}
                  <span
                    className="font-bold"
                    style={{ color: currentColorMeta.textHex }}
                  >
                    {currentColorMeta.name} ({currentColorMeta.label})
                  </span>{" "}
                  (mayor distancia disponible primero):
                </span>
                <span className="text-slate-500">
                  Restantes: {NUMBER_FORMATTER.format(total - cursor)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {greedyCandidates.map((cand) => {
                  const isEmptyPool = cand.remaining === 0;
                  return (
                    <div
                      key={`${currentColor}-${cand.color}`}
                      className={`relative flex flex-col items-center rounded-xl border px-2 py-2 font-mono transition-colors ${
                        cand.isNextWinner
                          ? "border-star/80 bg-star/12 shadow-[0_0_12px_rgba(251,191,36,0.16)]"
                          : isEmptyPool
                            ? "border-border/40 bg-surface/30 opacity-40"
                            : "border-border/70 bg-surface/75"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between text-[10px]">
                        <span
                          className={`font-bold ${
                            cand.isNextWinner ? "text-star" : "text-slate-400"
                          }`}
                        >
                          +{cand.dist}
                        </span>
                        <span className="text-slate-400">
                          ×{NUMBER_FORMATTER.format(cand.remaining)}
                        </span>
                      </div>

                      <span
                        className="mt-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border text-sm font-bold"
                        style={{
                          borderColor: cand.meta.hex,
                          backgroundColor: isEmptyPool
                            ? "transparent"
                            : cand.meta.softBg,
                          color: cand.meta.textHex,
                        }}
                      >
                        {cand.meta.label}
                      </span>

                      <span
                        className={`mt-1 text-[9px] font-semibold uppercase tracking-wider ${
                          cand.isNextWinner
                            ? "text-star"
                            : isEmptyPool
                              ? "text-slate-600"
                              : "text-slate-500"
                        }`}
                      >
                        {cand.isNextWinner
                          ? "★ Siguiente"
                          : isEmptyPool
                            ? "Agotada"
                            : cand.meta.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Parte 2: Reordenación en vivo (Original -> Reordenado) | Parte 1: Cinta fija */}
          {isGreedy ? (
            <div className="mb-4 rounded-xl border border-border/70 bg-background/70 p-3">
              {/* Fila 1: Programa original */}
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-slate-400">
                    Programa original{" "}
                    {rawProgram.length > 16 ? (
                      <span className="text-slate-500">
                        (pos. #{originalReorderWindow.start + 1}–#
                        {originalReorderWindow.start +
                          originalReorderWindow.items.length}{" "}
                        de {NUMBER_FORMATTER.format(rawProgram.length)})
                      </span>
                    ) : null}
                  </span>
                  <span className="text-slate-500">
                    {lastStep ? (
                      <>
                        Extraída pos.{" "}
                        <span className="font-semibold text-star">
                          #{lastStep.sourceIndex + 1}
                        </span>{" "}
                        → nueva pos.{" "}
                        <span className="font-semibold text-code">
                          #{lastStep.stepIndex}
                        </span>
                      </>
                    ) : (
                      "Se extraen letras para maximizar cada salto"
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {originalReorderWindow.start > 0 ? (
                    <span className="font-mono text-xs text-slate-600">…</span>
                  ) : null}
                  {originalReorderWindow.items.map((item) => {
                    const m = COLOR_META[item.color];
                    return (
                      <div
                        key={`orig-${item.index}`}
                        className={`relative flex h-9 w-8 flex-col items-center justify-center rounded-lg border font-mono transition-all ${
                          item.isJustPicked
                            ? "scale-105 border-star bg-star/20 shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                            : item.isUsed
                              ? "border-dashed border-border/50 bg-surface/30 opacity-30"
                              : "border-border/80 bg-surface/90"
                        }`}
                        style={
                          !item.isUsed && !item.isJustPicked
                            ? { borderColor: `${m.hex}88` }
                            : undefined
                        }
                      >
                        <span className="text-[8px] leading-none text-slate-500">
                          {item.index + 1}
                        </span>
                        <span
                          className={`text-xs font-bold leading-tight ${
                            item.isUsed && !item.isJustPicked
                              ? "line-through"
                              : ""
                          }`}
                          style={{ color: m.textHex }}
                        >
                          {m.label}
                        </span>
                      </div>
                    );
                  })}
                  {originalReorderWindow.start +
                    originalReorderWindow.items.length <
                  rawProgram.length ? (
                    <span className="font-mono text-xs text-slate-600">…</span>
                  ) : null}
                </div>
              </div>

              {/* Conector de transformación */}
              <div className="my-2.5 flex items-center gap-2 font-mono text-[10px] text-slate-500">
                <div className="h-px flex-1 bg-border/60" />
                <span className="rounded-full border border-border/70 bg-surface px-2 py-0.5 text-slate-300">
                  ↓ Programa reordenado ({NUMBER_FORMATTER.format(cursor)} /{" "}
                  {NUMBER_FORMATTER.format(total)})
                </span>
                <div className="h-px flex-1 bg-border/60" />
              </div>

              {/* Fila 2: Programa reordenado construyéndose en vivo */}
              <div className="flex flex-wrap items-center gap-1.5">
                {builtReorderedWindow.start > 0 ? (
                  <span className="font-mono text-xs text-slate-600">…</span>
                ) : null}
                {builtReorderedWindow.items.map((step) => {
                  const m = COLOR_META[step.toColor];
                  const isNewest = lastStep?.stepIndex === step.stepIndex;
                  return (
                    <div
                      key={`reord-${step.stepIndex}`}
                      className={`flex h-9 w-8 flex-col items-center justify-center rounded-lg border font-mono ${
                        isNewest ? "tape-slide border-2 shadow-md" : "border"
                      }`}
                      style={
                        {
                          borderColor: isNewest ? m.hex : `${m.hex}99`,
                          backgroundColor: m.softBg,
                          "--hop-dur": `${Math.min(hopDurationMs, 260)}ms`,
                        } as CSSProperties
                      }
                    >
                      <span
                        className="text-xs font-bold leading-none"
                        style={{ color: m.textHex }}
                      >
                        {m.label}
                      </span>
                      <span className="mt-0.5 text-[8px] font-semibold leading-none text-star">
                        +{step.dist}
                      </span>
                    </div>
                  );
                })}
                {Array.from({ length: builtReorderedWindow.emptySlots }).map(
                  (_, idx) => (
                    <div
                      key={`empty-${idx}`}
                      aria-hidden="true"
                      className="flex h-9 w-8 items-center justify-center rounded-lg border border-dashed border-border/50 bg-surface/20 font-mono text-[10px] text-slate-600"
                    >
                      ·
                    </div>
                  ),
                )}
                {builtReorderedWindow.start +
                  builtReorderedWindow.items.length +
                  builtReorderedWindow.emptySlots <
                total ? (
                  <span className="font-mono text-xs text-slate-600">…</span>
                ) : null}
              </div>

              {/* Superficie móvil de la cinta */}
              <div
                aria-hidden="true"
                className={`conveyor-belt mt-2.5 h-2 w-full rounded-full border border-border/70 ${
                  isActivePlaying ? "conveyor-belt-moving" : ""
                }`}
              />
            </div>
          ) : (
            <div className="mb-4 overflow-hidden rounded-xl border border-border/70 bg-background/70 px-3 pt-2.5 pb-2">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                {/* Ejecutadas */}
                <div
                  key={`past-tape-${lastStep?.stepIndex ?? 0}`}
                  className={`flex items-center justify-end gap-1.5 overflow-hidden ${
                    lastStep ? "tape-slide" : ""
                  }`}
                  style={
                    {
                      "--hop-dur": `${Math.min(hopDurationMs, 260)}ms`,
                    } as CSSProperties
                  }
                >
                  {pastInstructions.length === 0 ? (
                    <span className="font-mono text-[11px] text-slate-600">
                      Ejecutadas ←
                    </span>
                  ) : (
                    pastInstructions.map((item) => {
                      const m = COLOR_META[item.color];
                      return (
                        <span
                          key={`past-${item.index}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold opacity-55"
                          style={{
                            borderColor: `${m.hex}66`,
                            backgroundColor: m.softBg,
                            color: m.textHex,
                          }}
                        >
                          {m.label}
                        </span>
                      );
                    })
                  )}
                </div>

                {/* Instrucción actual */}
                <div className="flex items-center justify-center">
                  {lastStep ? (
                    <div
                      key={`active-inst-${lastStep.stepIndex}`}
                      className="tape-slide flex items-center gap-2 rounded-xl border-2 px-3 py-1 font-mono shadow-md"
                      style={
                        {
                          borderColor: COLOR_META[lastStep.toColor].hex,
                          backgroundColor: COLOR_META[lastStep.toColor].softBg,
                          color: COLOR_META[lastStep.toColor].textHex,
                          "--hop-dur": `${Math.min(hopDurationMs, 260)}ms`,
                        } as CSSProperties
                      }
                    >
                      <span className="text-[10px] opacity-80">
                        #{lastStep.stepIndex}
                      </span>
                      <span className="text-sm font-bold">
                        {COLOR_META[lastStep.toColor].label}
                      </span>
                      <span className="rounded bg-background/60 px-1.5 py-0.5 text-[10px] font-semibold text-star">
                        +{lastStep.dist}
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-code/40 bg-code/5 px-3 py-1.5 font-mono text-[11px] text-slate-400">
                      LISTO
                    </div>
                  )}
                </div>

                {/* Próximas */}
                <div
                  key={`next-tape-${lastStep?.stepIndex ?? 0}`}
                  className={`flex items-center justify-start gap-1.5 overflow-hidden ${
                    lastStep ? "tape-slide" : ""
                  }`}
                  style={
                    {
                      "--hop-dur": `${Math.min(hopDurationMs, 260)}ms`,
                    } as CSSProperties
                  }
                >
                  {upcomingInstructions.length === 0 ? (
                    <span className="font-mono text-[11px] text-star">
                      ✓ Programa completado
                    </span>
                  ) : (
                    upcomingInstructions.map((item) => {
                      const m = COLOR_META[item.color];
                      return (
                        <span
                          key={`next-${item.index}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold"
                          style={{
                            borderColor: `${m.hex}88`,
                            backgroundColor: "#131c31",
                            color: m.textHex,
                          }}
                        >
                          {m.label}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Superficie móvil de la cinta de instrucciones */}
              <div
                aria-hidden="true"
                className={`conveyor-belt mt-2 h-2 w-full rounded-full border border-border/70 ${
                  isActivePlaying ? "conveyor-belt-moving" : ""
                }`}
              />
            </div>
          )}

          {/* Pista lineal de balizas + arco de salto + robot */}
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-background/80 p-2">
            <svg
              viewBox="0 0 900 182"
              role="img"
              aria-label={`Pista de balizas de colores. El robot está en la posición ${currentPos} (${currentColorMeta.name}).`}
              className="h-auto min-w-[660px] w-full"
            >
              <defs>
                <clipPath id={`${baseId}-track-clip`}>
                  <rect x="16" y="0" width="868" height="182" />
                </clipPath>
                <marker
                  id={`${baseId}-arrowhead`}
                  markerWidth="8"
                  markerHeight="8"
                  refX="6"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M0,1 L7,4 L0,7 Z"
                    fill={jumpArc ? jumpArc.color : "#34d399"}
                  />
                </marker>
              </defs>

              {/* Surco / terreno agrícola de fondo */}
              <rect
                x="16"
                y={tileY + tileHeight - 4}
                width="868"
                height="10"
                rx="5"
                fill="#161f19"
                stroke="#3d5444"
                strokeWidth="1"
              />

              {/* Mundo deslizante de la pista (balizas, ciclos, arco y robot) */}
              <g clipPath={`url(#${baseId}-track-clip)`}>
                <g
                  key={`track-world-${lastStep?.stepIndex ?? 0}`}
                  className={
                    lastStep && windowShift !== 0 ? "track-slide" : undefined
                  }
                  style={trackSlideStyle}
                >
                  {/* Separadores de ciclo cada 6 balizas (antes de cada 'r') */}
                  {trackTiles.map((tile) => {
                    if (tile.pos % 6 !== 0) return null;
                    const dividerX =
                      trackLeftPad + tile.offset * tileSpacing - 6.5;
                    const cycleNum = Math.floor(tile.pos / 6) + 1;
                    return (
                      <g key={`cycle-${tile.pos}`}>
                        {tile.pos > 0 ? (
                          <line
                            x1={dividerX}
                            y1={tileY - 10}
                            x2={dividerX}
                            y2={tileY + tileHeight + 22}
                            stroke="#3d5444"
                            strokeWidth="1"
                            strokeDasharray="3 3"
                          />
                        ) : null}
                        <text
                          x={dividerX + 8}
                          y={174}
                          fill="#475569"
                          fontSize="9"
                          fontFamily="var(--font-geist-mono), monospace"
                        >
                          Ciclo {cycleNum}
                        </text>
                      </g>
                    );
                  })}

                  {/* Arco del último salto */}
                  {jumpArc && lastStep ? (
                    <g key={`arc-${lastStep.stepIndex}`}>
                      <path
                        d={jumpArc.path}
                        fill="none"
                        stroke={jumpArc.color}
                        strokeWidth="2.5"
                        markerEnd={`url(#${baseId}-arrowhead)`}
                        opacity="0.95"
                        className="jump-arc-draw"
                        style={
                          {
                            "--hop-dur": `${hopDurationMs}ms`,
                          } as CSSProperties
                        }
                      />
                      {/* Etiqueta +d en el vértice del arco */}
                      <rect
                        x={jumpArc.midX - 18}
                        y={jumpArc.peakY - 12}
                        width="36"
                        height="20"
                        rx="10"
                        fill="#0f1511"
                        stroke={jumpArc.color}
                        strokeWidth="1.5"
                      />
                      <text
                        x={jumpArc.midX}
                        y={jumpArc.peakY + 2}
                        textAnchor="middle"
                        fill="#fbbf24"
                        fontSize="11"
                        fontWeight="700"
                        fontFamily="var(--font-geist-mono), monospace"
                      >
                        +{jumpArc.dist}
                      </text>
                    </g>
                  ) : null}

                  {/* Balizas de la ventana */}
                  {trackTiles.map((tile) => {
                    const x = trackLeftPad + tile.offset * tileSpacing;
                    const cx = x + tileWidth / 2;
                    const opacity = tile.isSkippedInLastJump
                      ? 0.35
                      : tile.isCurrent || tile.isVisited
                        ? 1
                        : 0.72;

                    return (
                      <g key={`tile-${tile.pos}`} opacity={opacity}>
                        {/* Halo de posición actual */}
                        {tile.isCurrent ? (
                          <rect
                            x={x - 3}
                            y={tileY - 3}
                            width={tileWidth + 6}
                            height={tileHeight + 6}
                            rx="12"
                            fill="none"
                            stroke={tile.meta.hex}
                            strokeWidth="2"
                            opacity="0.55"
                          />
                        ) : null}

                        {/* Baldosa */}
                        <rect
                          x={x}
                          y={tileY}
                          width={tileWidth}
                          height={tileHeight}
                          rx="9"
                          fill={tile.isCurrent ? tile.meta.softBg : "#161f19"}
                          stroke={tile.meta.hex}
                          strokeWidth={tile.isCurrent ? "2.25" : "1.25"}
                          strokeDasharray={
                            tile.isSkippedInLastJump ? "3 3" : undefined
                          }
                        />

                        {/* Letra del color */}
                        <text
                          x={cx}
                          y={tileY + 27}
                          textAnchor="middle"
                          fill={tile.meta.textHex}
                          fontSize="16"
                          fontWeight="700"
                          fontFamily="var(--font-geist-mono), monospace"
                        >
                          {tile.meta.label}
                        </text>

                        {/* Punto de regado si fue visitada */}
                        {tile.isVisited ? (
                          <circle
                            cx={cx}
                            cy={tileY + tileHeight - 7}
                            r="2.8"
                            fill={tile.isCurrent ? "#fbbf24" : "#34d399"}
                          />
                        ) : null}

                        {/* Índice absoluto */}
                        <text
                          x={cx}
                          y={tileY + tileHeight + 16}
                          textAnchor="middle"
                          fill={tile.isCurrent ? "#e5ecf4" : "#64748b"}
                          fontSize="10"
                          fontWeight={tile.isCurrent ? "700" : "400"}
                          fontFamily="var(--font-geist-mono), monospace"
                        >
                          #{tile.pos}
                        </text>
                      </g>
                    );
                  })}

                  {/* Robot agrícola sobre la baldosa actual */}
                  <g transform={`translate(${robotX}, ${tileY - 46})`}>
                    <g
                      key={`robot-step-${lastStep?.stepIndex ?? 0}`}
                      className={lastStep ? "robot-hop" : undefined}
                      style={robotHopStyle}
                    >
                      <g className="robot-idle">
                        {/* Antena */}
                        <line
                          x1="0"
                          y1="-2"
                          x2="0"
                          y2="7"
                          stroke="#94a3b8"
                          strokeWidth="2"
                        />
                        <circle
                          cx="0"
                          cy="-4"
                          r="3.2"
                          fill={isFinished ? "#fbbf24" : "#34d399"}
                        />
                        {/* Cuerpo del robot */}
                        <rect
                          x="-17"
                          y="7"
                          width="34"
                          height="24"
                          rx="6"
                          fill="#202d25"
                          stroke="#34d399"
                          strokeWidth="1.75"
                        />
                        {/* Visor iluminado del color actual */}
                        <rect
                          x="-11"
                          y="13"
                          width="22"
                          height="9"
                          rx="3"
                          fill={currentColorMeta.hex}
                          opacity="0.9"
                        />
                        {/* Ojos */}
                        <circle cx="-5" cy="17.5" r="1.8" fill="#0f1511" />
                        <circle cx="5" cy="17.5" r="1.8" fill="#0f1511" />
                        {/* Ruedas */}
                        <circle
                          cx="-10"
                          cy="34"
                          r="4"
                          fill="#0f1511"
                          stroke="#fbbf24"
                          strokeWidth="1.75"
                        />
                        <circle
                          cx="10"
                          cy="34"
                          r="4"
                          fill="#0f1511"
                          stroke="#fbbf24"
                          strokeWidth="1.75"
                        />
                        {/* Puntero inferior hacia la baldosa */}
                        <polygon points="-4,39 4,39 0,44" fill="#fbbf24" />
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            </svg>
          </div>
        </div>

        {/* ZONA 2: Distribución de saltos (+1 a +6) e historial */}
        <div className="rounded-2xl border border-border/80 bg-[#121a15] p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              2. Distribución de saltos (+1 a +6) e historial
            </h3>
            <span className="font-mono text-xs text-slate-400">
              {NUMBER_FORMATTER.format(cursor)} saltos registrados
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.25fr_1fr]">
            {/* Barras de frecuencia por longitud de salto */}
            <ol className="space-y-2">
              {distCounts.map((count, idx) => {
                const dist = idx + 1;
                const isLastDist = lastStep?.dist === dist;
                const widthPct =
                  count > 0 ? Math.max(8, (count / maxDistCount) * 100) : 0;
                const subtotal = count * dist;

                return (
                  <li
                    key={dist}
                    className={`grid grid-cols-[3rem_1fr_7.5rem] items-center gap-2.5 rounded-xl border px-3 py-1.5 transition-colors ${
                      isLastDist
                        ? "border-star/60 bg-star/10"
                        : "border-border/60 bg-surface/60"
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-bold ${
                        isLastDist ? "text-star" : "text-slate-300"
                      }`}
                    >
                      +{dist}
                    </span>

                    <div className="relative h-5 overflow-hidden rounded-lg bg-background/80 ring-1 ring-border/50">
                      {widthPct > 0 ? (
                        <div
                          className={`h-full rounded-lg transition-[width] duration-200 ease-out ${
                            isLastDist
                              ? "bg-gradient-to-r from-amber-500/80 to-star"
                              : "bg-gradient-to-r from-emerald-600/60 to-code/80"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      ) : null}
                    </div>

                    <span className="text-right font-mono text-xs text-slate-300">
                      <span className="font-semibold text-foreground">
                        {NUMBER_FORMATTER.format(count)}×
                      </span>{" "}
                      <span className="text-slate-500">
                        ({NUMBER_FORMATTER.format(subtotal)})
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>

            {/* Historial de últimos saltos */}
            <div className="flex flex-col rounded-xl border border-border/70 bg-background/60 p-3">
              <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>Últimos saltos</span>
                <span>pos. acumulada</span>
              </div>
              {recentSteps.length === 0 ? (
                <p className="my-auto py-4 text-center font-mono text-xs text-slate-500">
                  Aún no se ha ejecutado ninguna instrucción.
                </p>
              ) : (
                <ul className="space-y-1.5 font-mono text-xs">
                  {recentSteps.map((s, idx) => (
                    <li
                      key={s.stepIndex}
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                        idx === 0
                          ? "bg-surface-elevated/80 text-foreground"
                          : "text-slate-400"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-500">
                          #{s.stepIndex}
                        </span>
                        <span
                          className="font-bold"
                          style={{ color: COLOR_META[s.fromColor].textHex }}
                        >
                          {s.fromColor}
                        </span>
                        <span className="text-slate-600">→</span>
                        <span
                          className="font-bold"
                          style={{ color: COLOR_META[s.toColor].textHex }}
                        >
                          {s.toColor}
                        </span>
                        <span className="rounded bg-star/15 px-1.5 py-0.5 text-[11px] font-semibold text-star">
                          +{s.dist}
                        </span>
                      </div>
                      <span className="text-slate-300">
                        {NUMBER_FORMATTER.format(s.totalDist)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* ZONA 3: Odómetro del robot y resultado final */}
        <div
          className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
            isFinished
              ? "border-star/50 bg-gradient-to-b from-star/10 to-[#121a15]"
              : "border-border/80 bg-[#121a15]"
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              {isGreedy
                ? "3. Odómetro optimizado y resultado"
                : "3. Odómetro del robot y resultado"}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {gainOverPart1 !== null ? (
                <span className="rounded-full border border-code/40 bg-code/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-code">
                  +{NUMBER_FORMATTER.format(gainOverPart1)} vs Parte 1
                </span>
              ) : null}
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  isFinished
                    ? "border border-star/40 bg-star/15 text-star"
                    : "border border-border bg-surface text-slate-400"
                }`}
              >
                {isFinished
                  ? "★ Recorrido completado"
                  : "Recorriendo la granja..."}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border/70 bg-background/75 p-3.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                Distancia total
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-bold ${
                  isFinished ? "text-code" : "text-foreground"
                }`}
              >
                {NUMBER_FORMATTER.format(currentPos)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                balizas recorridas
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-background/75 p-3.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                Vueltas completas (×6)
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-star">
                {NUMBER_FORMATTER.format(fullCycles)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                +{cycleRemainder} sobre ciclo ({currentColorMeta.name})
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-background/75 p-3.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                Salto medio
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-foreground">
                {cursor > 0 ? avgJump.toFixed(2) : "—"}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                pasos por instrucción
              </div>
            </div>
          </div>

          {/* Fórmula de suma ponderada */}
          <div className="mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border border-border/80 bg-background/80 px-4 py-3.5 sm:flex-row">
            <div className="font-mono text-xs text-slate-400">
              {isFinished
                ? isGreedy
                  ? "Suma total con el programa reordenado:"
                  : "Suma total de saltos del programa:"
                : "Suma provisional de saltos:"}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5 font-mono text-xs sm:text-sm">
              {distCounts.map((count, idx) => {
                const dist = idx + 1;
                return (
                  <span
                    key={dist}
                    className="inline-flex items-center gap-1 text-slate-400"
                  >
                    {idx > 0 ? <span className="text-slate-600">+</span> : null}
                    <span className="rounded bg-surface-elevated px-1.5 py-0.5 text-slate-200">
                      {count}×{dist}
                    </span>
                  </span>
                );
              })}
              <span className="text-slate-500">=</span>
              <span
                className={`rounded-lg px-2.5 py-1 text-base font-bold sm:text-lg ${
                  isFinished
                    ? "bg-code/20 text-code ring-1 ring-code/50"
                    : "bg-surface-elevated text-foreground"
                }`}
              >
                {NUMBER_FORMATTER.format(currentPos)}
              </span>
            </div>
          </div>

          {/* Anuncio accesible solo al finalizar */}
          <p role="status" className="sr-only">
            {isFinished
              ? `Recorrido completado. Tras ejecutar ${total} instrucciones ${
                  isGreedy ? "reordenadas" : ""
                }, el robot recorrió una distancia total de ${currentPos} balizas.`
              : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
