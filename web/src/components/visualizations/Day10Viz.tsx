"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day10VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "mini" | "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface Coord {
  r: number;
  c: number;
}

interface RobotPlan {
  id: number; // 0-based within region
  start: Coord;
  shelter: Coord;
  dist: number;
  instructions: string; // e.g. "DDDDRRRR"
  path: Coord[]; // length = dist + 1, path[0] = start, path[dist] = shelter
  bfsStartStep: number; // global step index
  bfsEndStep: number; // inclusive global step index
  moveStartStep: number; // global step index
  moveEndStep: number; // inclusive global step index
}

interface RegionPlan {
  index: number; // 0-based
  rows: number;
  cols: number;
  grid: string[]; // row strings
  robots: RobotPlan[];
  shelters: Coord[];
  regionDist: number;
  startStep: number; // global step index
  endStep: number; // inclusive global step index
  productAfterRegion: number;
}

type StepKind =
  | {
      type: "bfs";
      regionIndex: number;
      robotIndex: number;
      current: Coord;
      dist: number;
      visitedDistances: Map<number, number>; // key = r * cols + c -> dist
      frontierKeys: number[]; // keys currently in deque
      foundShelter: boolean;
    }
  | {
      type: "move";
      regionIndex: number;
      robotIndex: number;
      moveIndex: number; // 1..dist
      pos: Coord;
      dirChar: string;
      arrived: boolean;
    };

interface SimulationData {
  regions: RegionPlan[];
  steps: StepKind[];
  finalProduct: number;
}

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

const SPEED_CONFIG: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1x", intervalMs: 140, batchSize: 1 },
  "4x": { label: "4x", intervalMs: 65, batchSize: 2 },
  "25x": { label: "25x", intervalMs: 30, batchSize: 8 },
  turbo: { label: "Turbo", intervalMs: 16, batchSize: 32 },
};

const MINI_PRESET = [
  "###########",
  "#@..#..@..#",
  "#.#.#.###.#",
  "#...#.....#",
  "###.#.###.#",
  "#..S#...S.#",
  "###########",
].join("\n");

const FALLBACK_EXAMPLE = [
  "###################",
  "#@#...#@....#@....#",
  "#.#.#.#.###.#.#####",
  "#...#.#.#.#.#.#...#",
  "#.#####.#.#.#.#.#.#",
  "#....S#...#S#...#S#",
  "###################",
  "",
  "#########################",
  "#@..#.#@....#@..#.#@....#",
  "#.###.#.#####.#.#.#####.#",
  "#.....#.#...#.#.#.#.#...#",
  "#####.#.#.###.###.#.#.###",
  "#....S#....S#....S#....S#",
  "#########################",
  "",
  "#########################",
  "#@..#...#@....#.#@......#",
  "#.#.#.#.#.#####.#.#.#####",
  "#.#...#.#.#.....#.#.....#",
  "#.#######.#.###.#.#####.#",
  "#...#...#.#...#.#.#...#.#",
  "#.#.#.###.###.#.#.###.#.#",
  "#.#....S#.....#S#...#..S#",
  "#########################",
].join("\n");

const DIRS: readonly { dr: number; dc: number; char: string }[] = [
  { dr: -1, dc: 0, char: "U" },
  { dr: 1, dc: 0, char: "D" },
  { dr: 0, dc: -1, char: "L" },
  { dr: 0, dc: 1, char: "R" },
];

function buildSimulation(raw: string): SimulationData {
  const regionBlocks = raw
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((block) =>
      block
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter((line) => line.length > 0),
    )
    .filter((lines) => lines.length > 0);

  const regions: RegionPlan[] = [];
  const steps: StepKind[] = [];
  let runningProduct = 1;

  for (let regIdx = 0; regIdx < regionBlocks.length; regIdx++) {
    const grid = regionBlocks[regIdx];
    const rows = grid.length;
    const cols = grid[0]?.length ?? 0;

    const robotStarts: Coord[] = [];
    const shelters: Coord[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = grid[r][c];
        if (ch === "@") {
          robotStarts.push({ r, c });
        } else if (ch === "S") {
          shelters.push({ r, c });
        }
      }
    }

    const regionStartStep = steps.length;
    const robotPlans: RobotPlan[] = [];
    let regionDist = 0;

    for (let robIdx = 0; robIdx < robotStarts.length; robIdx++) {
      const start = robotStarts[robIdx];
      const bfsStartStep = steps.length;

      // Real BFS matching solution.py
      const queue: { r: number; c: number; dist: number }[] = [
        { r: start.r, c: start.c, dist: 0 },
      ];
      let head = 0;
      const visitedDistances = new Map<number, number>();
      const parent = new Map<number, { prevKey: number; dirChar: string }>();
      const startKey = start.r * cols + start.c;
      visitedDistances.set(startKey, 0);

      let foundCoord: Coord = start;
      let foundDist = 0;

      while (head < queue.length) {
        const { r, c, dist } = queue[head++];
        const isShelter = grid[r][c] === "S";

        if (!isShelter) {
          for (const { dr, dc, char } of DIRS) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc] !== "#") {
              const nKey = nr * cols + nc;
              if (!visitedDistances.has(nKey)) {
                visitedDistances.set(nKey, dist + 1);
                parent.set(nKey, { prevKey: r * cols + c, dirChar: char });
                queue.push({ r: nr, c: nc, dist: dist + 1 });
              }
            }
          }
        }

        const frontierKeys: number[] = [];
        for (let k = head; k < queue.length; k++) {
          frontierKeys.push(queue[k].r * cols + queue[k].c);
        }

        steps.push({
          type: "bfs",
          regionIndex: regIdx,
          robotIndex: robIdx,
          current: { r, c },
          dist,
          visitedDistances: new Map(visitedDistances),
          frontierKeys,
          foundShelter: isShelter,
        });

        if (isShelter) {
          foundCoord = { r, c };
          foundDist = dist;
          break;
        }
      }

      const bfsEndStep = steps.length - 1;

      // Reconstruct optimal path from start to foundCoord
      const pathReversed: Coord[] = [];
      const dirsReversed: string[] = [];
      let currKey = foundCoord.r * cols + foundCoord.c;
      while (currKey !== startKey) {
        const r = Math.floor(currKey / cols);
        const c = currKey % cols;
        pathReversed.push({ r, c });
        const p = parent.get(currKey);
        if (!p) break;
        dirsReversed.push(p.dirChar);
        currKey = p.prevKey;
      }
      pathReversed.push(start);

      const path = pathReversed.reverse();
      const instructions = dirsReversed.reverse().join("");

      const moveStartStep = steps.length;
      for (let m = 1; m < path.length; m++) {
        steps.push({
          type: "move",
          regionIndex: regIdx,
          robotIndex: robIdx,
          moveIndex: m,
          pos: path[m],
          dirChar: instructions[m - 1] ?? "",
          arrived: m === path.length - 1,
        });
      }
      const moveEndStep = Math.max(moveStartStep, steps.length - 1);

      regionDist += foundDist;

      robotPlans.push({
        id: robIdx,
        start,
        shelter: foundCoord,
        dist: foundDist,
        instructions,
        path,
        bfsStartStep,
        bfsEndStep,
        moveStartStep,
        moveEndStep,
      });
    }

    runningProduct *= regionDist;
    const regionEndStep = Math.max(regionStartStep, steps.length - 1);

    regions.push({
      index: regIdx,
      rows,
      cols,
      grid,
      robots: robotPlans,
      shelters,
      regionDist,
      startStep: regionStartStep,
      endStep: regionEndStep,
      productAfterRegion: runningProduct,
    });
  }

  return {
    regions,
    steps,
    finalProduct: regions.length > 0 ? runningProduct : 0,
  };
}

export function Day10Viz({ datasets }: Day10VizProps) {
  const baseId = useId();
  const hasInput = Boolean(datasets.input && datasets.input.trim().length > 0);
  const inputRegionCount = useMemo(() => {
    if (!datasets.input || !datasets.input.trim()) return 0;
    return datasets.input
      .trim()
      .split(/\r?\n\s*\r?\n/)
      .filter((r) => r.trim().length > 0).length;
  }, [datasets.input]);
  const exampleRaw =
    datasets.example && datasets.example.trim().length > 0
      ? datasets.example
      : FALLBACK_EXAMPLE;

  const [datasetKey, setDatasetKey] = useState<DatasetKey>("example");
  const [speedKey, setSpeedKey] = useState<SpeedKey>("4x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [hoveredCell, setHoveredCell] = useState<Coord | null>(null);
  const timerRef = useRef<number | null>(null);

  const rawData = useMemo(() => {
    if (datasetKey === "mini") return MINI_PRESET;
    if (datasetKey === "input" && hasInput && datasets.input) {
      return datasets.input;
    }
    return exampleRaw;
  }, [datasetKey, hasInput, datasets.input, exampleRaw]);

  const sim = useMemo(() => buildSimulation(rawData), [rawData]);
  const totalSteps = sim.steps.length;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;

  // Reset playback when dataset changes
  function handleSelectDataset(nextKey: DatasetKey) {
    setIsPlaying(false);
    setCursor(0);
    setHoveredCell(null);
    setDatasetKey(nextKey);
  }

  useEffect(() => {
    if (!isPlaying) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const cfg = SPEED_CONFIG[speedKey];
    timerRef.current = window.setInterval(() => {
      setCursor((prev) => {
        const curStep = prev > 0 ? sim.steps[prev - 1] : null;
        const nextStep = sim.steps[prev] ?? null;
        const inMove = curStep?.type === "move" || nextStep?.type === "move";
        const stepDelta =
          inMove && speedKey !== "turbo" ? 1 : cfg.batchSize;
        const next = prev + stepDelta;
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
  }, [isPlaying, speedKey, totalSteps, sim.steps]);

  // Derive current state from cursor (0 = initial state before step 0, totalSteps = finished)
  const activeStepIndex = cursor > 0 ? Math.min(cursor - 1, totalSteps - 1) : -1;
  const activeStep = activeStepIndex >= 0 ? sim.steps[activeStepIndex] : null;

  const activeRegionIndex = activeStep
    ? activeStep.regionIndex
    : 0;
  const activeRegion = sim.regions[activeRegionIndex] ?? sim.regions[0];

  const activeRobotIndex = activeStep ? activeStep.robotIndex : 0;
  const activeRobot = activeRegion?.robots[activeRobotIndex] ?? null;

  // Compute live product & region dist up to cursor
  let completedProduct = 1;
  let hasCompletedAnyRegion = false;
  for (const reg of sim.regions) {
    if (cursor > reg.endStep) {
      completedProduct *= reg.regionDist;
      hasCompletedAnyRegion = true;
    }
  }

  let currentRegionDist = 0;
  let shelteredCountInRegion = 0;
  if (activeRegion) {
    for (const rob of activeRegion.robots) {
      if (cursor > rob.moveEndStep) {
        currentRegionDist += rob.dist;
        shelteredCountInRegion++;
      }
    }
  }

  // Transport handlers
  function handleTogglePlay() {
    if (totalSteps === 0) return;
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStepForward() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(totalSteps, prev + 1));
  }

  function handleJumpNextRobot() {
    if (!activeRegion || totalSteps === 0) return;
    setIsPlaying(false);
    if (cursor === 0) {
      setCursor(1);
      return;
    }
    const nextRob = activeRegion.robots[activeRobotIndex + 1];
    if (nextRob) {
      setCursor(nextRob.bfsStartStep + 1);
      return;
    }
    const nextReg = sim.regions[activeRegionIndex + 1];
    if (nextReg) {
      setCursor(nextReg.startStep + 1);
      return;
    }
    setCursor(totalSteps);
  }

  function handleJumpNextRegion() {
    setIsPlaying(false);
    const nextReg = sim.regions[activeRegionIndex + 1];
    if (nextReg) {
      setCursor(nextReg.startStep + 1);
    } else {
      setCursor(totalSteps);
    }
  }

  function handleJumpToRegion(regionIdx: number) {
    setIsPlaying(false);
    const target = sim.regions[regionIdx];
    if (!target) return;
    setCursor(target.startStep + 1);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
  }

  // Compute rendering data for activeRegion
  const rows = activeRegion?.rows ?? 0;
  const cols = activeRegion?.cols ?? 0;
  const cellSize = cols > 60 ? 12 : cols > 30 ? 18 : 26;
  const svgWidth = Math.max(1, cols * cellSize);
  const svgHeight = Math.max(1, rows * cellSize);

  const frontierSet = useMemo(() => {
    if (activeStep?.type === "bfs") {
      return new Set(activeStep.frontierKeys);
    }
    return new Set<number>();
  }, [activeStep]);

  const maxBfsDistInView = useMemo(() => {
    if (activeStep?.type !== "bfs") return 1;
    let m = 1;
    for (const d of activeStep.visitedDistances.values()) {
      if (d > m) m = d;
    }
    return m;
  }, [activeStep]);

  // Shelters that already have a finished robot in the active region
  const protectedShelters = useMemo(() => {
    const set = new Set<number>();
    if (!activeRegion) return set;
    for (const rob of activeRegion.robots) {
      if (cursor > rob.moveEndStep) {
        set.add(rob.shelter.r * cols + rob.shelter.c);
      }
    }
    return set;
  }, [activeRegion, cols, cursor]);

  const hoveredInfo = useMemo(() => {
    if (!hoveredCell || !activeRegion) return null;
    const ch = activeRegion.grid[hoveredCell.r]?.[hoveredCell.c] ?? ".";
    const key = hoveredCell.r * cols + hoveredCell.c;
    const bfsDist =
      activeStep?.type === "bfs" ? activeStep.visitedDistances.get(key) : undefined;
    const inFrontier = frontierSet.has(key);
    return { ...hoveredCell, ch, bfsDist, inFrontier };
  }, [hoveredCell, activeRegion, cols, activeStep, frontierSet]);

  return (
    <div className="flex flex-col gap-5">
      {/* Barra superior: Selector de dataset + Controles de reproducción */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Selector de entrada */}
          <div
            role="group"
            aria-label="Seleccionar conjunto de datos"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <button
              type="button"
              onClick={() => handleSelectDataset("mini")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                datasetKey === "mini"
                  ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
              }`}
            >
              Mini (1 reg.)
            </button>
            <button
              type="button"
              onClick={() => handleSelectDataset("example")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                datasetKey === "example"
                  ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
              }`}
            >
              Ejemplo (3 reg.)
            </button>
            {hasInput ? (
              <button
                type="button"
                onClick={() => handleSelectDataset("input")}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  datasetKey === "input"
                    ? "bg-code/15 font-semibold text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
                }`}
              >
                Sintético ({inputRegionCount} reg.)
              </button>
            ) : null}
          </div>

          {/* Velocidad */}
          <div
            role="group"
            aria-label="Velocidad de simulación"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <span className="px-2 text-[11px] text-slate-400">Vel:</span>
            {(Object.keys(SPEED_CONFIG) as SpeedKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSpeedKey(k)}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  speedKey === k
                    ? "bg-star/15 font-semibold text-star ring-1 ring-star/40"
                    : "text-slate-400 hover:bg-surface/70 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIG[k].label}
              </button>
            ))}
          </div>
        </div>

        {/* Fila 2: Transporte */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={totalSteps === 0}
              className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-code px-3.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-code/90 disabled:opacity-40"
            >
              <span>{isPlaying ? "Pausar" : isFinished ? "Repetir" : "Iniciar"}</span>
            </button>
            <button
              type="button"
              onClick={handleStepForward}
              disabled={isFinished}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code disabled:cursor-not-allowed disabled:opacity-40"
            >
              +1 paso
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/70" />
            <button
              type="button"
              onClick={handleJumpNextRobot}
              disabled={isFinished}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sig. robot
            </button>
            <button
              type="button"
              onClick={handleJumpNextRegion}
              disabled={isFinished}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-star disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sig. región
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
            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0}
              className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-surface-elevated hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reiniciar
            </button>
          </div>

          {/* Pills de regiones */}
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            {sim.regions.map((reg) => {
              const isCurrent = reg.index === activeRegionIndex && !isFinished;
              const isDone = cursor > reg.endStep;
              return (
                <button
                  key={reg.index}
                  type="button"
                  onClick={() => handleJumpToRegion(reg.index)}
                  className={`rounded-lg border px-2.5 py-1 transition-colors ${
                    isCurrent
                      ? "border-sky-400/60 bg-sky-400/15 font-semibold text-sky-200"
                      : isDone
                        ? "border-code/40 bg-code/10 text-code"
                        : "border-border bg-background/60 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                  }`}
                >
                  R{reg.index + 1}
                  {isDone ? ` · ${reg.regionDist}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              Paso global:{" "}
              <span className="font-semibold text-foreground">
                {NUMBER_FORMATTER.format(cursor)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(totalSteps)}
            </label>
            <span className="text-slate-400">
              Región {activeRegion ? activeRegion.index + 1 : 0}/{sim.regions.length} ·{" "}
              {rows}×{cols}
            </span>
          </div>
          <input
            id={`${baseId}-progress`}
            type="range"
            min={0}
            max={Math.max(1, totalSteps)}
            value={cursor}
            onChange={(e) => {
              setIsPlaying(false);
              setCursor(Number(e.target.value));
            }}
            className="h-1.5 w-full cursor-pointer accent-code"
          />
        </div>
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            total_dist (Producto)
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                isFinished ? "text-star" : "text-foreground"
              }`}
            >
              {isFinished
                ? NUMBER_FORMATTER.format(sim.finalProduct)
                : hasCompletedAnyRegion
                  ? NUMBER_FORMATTER.format(completedProduct)
                  : "1"}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {isFinished
              ? "Producto final de las regiones completadas."
              : "Inicializado en 1; se multiplica al cerrar cada región."}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Región {activeRegion ? activeRegion.index + 1 : "—"} · region_dist
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-code">
              {NUMBER_FORMATTER.format(currentRegionDist)}
            </span>
            {activeRegion ? (
              <span className="font-mono text-xs tabular-nums text-slate-400">
                ({shelteredCountInRegion}/{activeRegion.robots.length} robots a salvo)
              </span>
            ) : null}
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            Suma de los pasos mínimos de los robots de esta región.
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Fase actual · Robot #{activeRobotIndex + 1}
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            {!activeStep ? (
              <span className="font-mono text-lg font-semibold text-slate-400">
                Listo para iniciar
              </span>
            ) : activeStep.type === "bfs" ? (
              <span className="font-mono text-lg font-bold tabular-nums text-sky-300">
                BFS · dist = {activeStep.dist}
              </span>
            ) : (
              <span className="font-mono text-lg font-bold tabular-nums text-star">
                Moviendo ({activeStep.dirChar}) · {activeStep.moveIndex}/
                {activeRobot?.dist ?? 0}
              </span>
            )}
          </div>
          <p className="mt-1 min-h-8 truncate text-xs text-slate-400">
            {!activeStep
              ? "Pulsa Iniciar o +1 paso para lanzar el primer BFS."
              : activeStep.type === "bfs"
                ? activeStep.foundShelter
                  ? `¡Refugio S encontrado en (${activeStep.current.r}, ${activeStep.current.c})!`
                  : `cola: ${activeStep.frontierKeys.length} · visitados: ${activeStep.visitedDistances.size}`
                : activeStep.arrived
                  ? `Robot #${activeRobotIndex + 1} a salvo en S (+${activeRobot?.dist ?? 0} inst.)`
                  : `Desplazando @ hacia S (${activeRobot?.instructions ?? ""})`}
          </p>
        </div>
      </div>

      {/* Mapa a ancho completo (evita que regiones anchas como 7x73 se aplasten) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-foreground">
              Lago helado · Región {activeRegion ? activeRegion.index + 1 : 1}{" "}
              <span className="font-mono text-xs font-normal text-slate-400">
                ({rows}×{cols})
              </span>
            </h3>
            <p className="truncate text-xs text-slate-400">
              {activeStep?.type === "bfs"
                ? "Fase 1 (BFS): expandiendo cola desde @ hasta encontrar el refugio S más cercano."
                : activeStep?.type === "move"
                  ? "Fase 2 (Desplazamiento): enviando instrucciones U/D/L/R al robot hasta S."
                  : "Pulsa Iniciar para ejecutar el BFS y el desplazamiento de cada robot."}
            </p>
          </div>
          <span className="inline-flex h-7 shrink-0 items-center rounded-lg border border-border bg-background/80 px-2.5 font-mono text-[11px] tabular-nums text-slate-300">
            {hoveredInfo ? (
              <>
                ({hoveredInfo.r}, {hoveredInfo.c}) · {hoveredInfo.ch}
                {hoveredInfo.bfsDist !== undefined
                  ? ` · dist=${hoveredInfo.bfsDist}`
                  : hoveredInfo.inFrontier
                    ? " · en cola"
                    : ""}
              </>
            ) : (
              <span className="text-slate-500">Inspecciona una celda</span>
            )}
          </span>
        </div>

        {/* Leyenda */}
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-slate-700 ring-1 ring-slate-500/40" />
            # Cristal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-sky-500/35 ring-1 ring-sky-400/50" />
            visitados
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-cyan-300/70 ring-1 ring-cyan-200" />
            cola (deque)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full bg-amber-400" />
            @ Robot
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-emerald-500/80" />
            S Refugio
          </span>
        </div>

        {/* Contenedor de altura fija para evitar saltos al cambiar de región */}
        <div className="flex h-[320px] items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-3 sm:h-[400px]">
          {activeRegion ? (
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              preserveAspectRatio="xMidYMid meet"
              className="block max-h-full w-full"
              role="img"
              aria-label={`Mapa de la región ${activeRegion.index + 1}`}
              onMouseLeave={() => setHoveredCell(null)}
            >
                {activeRegion.grid.map((rowStr, r) =>
                  rowStr.split("").map((ch, c) => {
                    const key = r * cols + c;
                    const x = c * cellSize;
                    const y = r * cellSize;

                    const isWall = ch === "#";
                    const isShelter = ch === "S";
                    const isProtected = protectedShelters.has(key);

                    const bfsDist =
                      activeStep?.type === "bfs"
                        ? activeStep.visitedDistances.get(key)
                        : undefined;
                    const isFrontier = frontierSet.has(key);
                    const isCurrentBfs =
                      activeStep?.type === "bfs" &&
                      activeStep.current.r === r &&
                      activeStep.current.c === c;

                    // Fill color
                    let fill = "#0f172a"; // path '.'
                    if (isWall) {
                      fill = "#1e293b";
                    } else if (isProtected) {
                      fill = "rgba(16, 185, 129, 0.35)";
                    } else if (isShelter) {
                      fill = "rgba(16, 185, 129, 0.16)";
                    } else if (isCurrentBfs) {
                      fill = "rgba(56, 189, 248, 0.75)";
                    } else if (isFrontier) {
                      fill = "rgba(34, 211, 238, 0.45)";
                    } else if (bfsDist !== undefined) {
                      const ratio = Math.min(1, bfsDist / Math.max(1, maxBfsDistInView));
                      const alpha = 0.32 - ratio * 0.18;
                      fill = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
                    }

                    return (
                      <g
                        key={key}
                        onMouseEnter={() => setHoveredCell({ r, c })}
                      >
                        <rect
                          x={x + 0.5}
                          y={y + 0.5}
                          width={Math.max(1, cellSize - 1)}
                          height={Math.max(1, cellSize - 1)}
                          rx={cellSize >= 18 ? 3 : 1.5}
                          fill={fill}
                          stroke={
                            isCurrentBfs
                              ? "#facc15"
                              : isWall
                                ? "#334155"
                                : "rgba(51, 65, 85, 0.35)"
                          }
                          strokeWidth={isCurrentBfs ? 1.5 : 0.6}
                        />
                        {isShelter && cellSize >= 12 ? (
                          <text
                            x={x + cellSize / 2}
                            y={y + cellSize / 2 + cellSize * 0.14}
                            textAnchor="middle"
                            fontSize={cellSize * 0.52}
                            fontFamily="monospace"
                            fontWeight="bold"
                            fill={isProtected ? "#6ee7b7" : "#34d399"}
                            pointerEvents="none"
                          >
                            S
                          </text>
                        ) : null}
                      </g>
                    );
                  }),
                )}

                {/* Ruta óptima del robot activo (cuando BFS encuentra S o durante Move) */}
                {activeRobot &&
                activeStep &&
                (activeStep.type === "move" ||
                  (activeStep.type === "bfs" && activeStep.foundShelter)) ? (
                  <polyline
                    fill="none"
                    stroke="#facc15"
                    strokeWidth={Math.max(2, cellSize * 0.16)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={activeStep.type === "bfs" ? "3 3" : undefined}
                    opacity={0.9}
                    points={activeRobot.path
                      .map(
                        (p) =>
                          `${p.c * cellSize + cellSize / 2},${p.r * cellSize + cellSize / 2}`,
                      )
                      .join(" ")}
                  />
                ) : null}

                {/* Robots */}
                {activeRegion.robots.map((rob) => {
                  const isFinishedRob = cursor > rob.moveEndStep;
                  const isActiveRob =
                    !isFinished && rob.id === activeRobotIndex;

                  let pos = rob.start;
                  if (isFinishedRob) {
                    pos = rob.shelter;
                  } else if (isActiveRob && activeStep?.type === "move") {
                    pos = activeStep.pos;
                  }

                  const cx = pos.c * cellSize + cellSize / 2;
                  const cy = pos.r * cellSize + cellSize / 2;
                  const radius = Math.max(3, cellSize * 0.34);

                  const glideMs =
                    speedKey === "1x"
                      ? 125
                      : speedKey === "4x"
                        ? 60
                        : speedKey === "25x"
                          ? 26
                          : 0;
                  const canGlide =
                    glideMs > 0 &&
                    (activeStep?.type === "move" ||
                      cursor === rob.moveEndStep + 1);

                  return (
                    <g
                      key={`${activeRegion.index}-${rob.id}`}
                      pointerEvents="none"
                      style={{
                        transform: `translate(${cx}px, ${cy}px)`,
                        transition: canGlide
                          ? `transform ${glideMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
                          : "none",
                      }}
                    >
                      {isActiveRob ? (
                        <circle
                          cx={0}
                          cy={0}
                          r={radius * 1.45}
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth={1.5}
                          opacity={0.65}
                        />
                      ) : null}
                      <circle
                        cx={0}
                        cy={0}
                        r={radius}
                        fill={
                          isFinishedRob
                            ? "#10b981"
                            : isActiveRob
                              ? "#fbbf24"
                              : "#94a3b8"
                        }
                        stroke="#0f172a"
                        strokeWidth={1.2}
                      />
                      {cellSize >= 16 ? (
                        <text
                          x={0}
                          y={cellSize * 0.12}
                          textAnchor="middle"
                          fontSize={cellSize * 0.38}
                          fontFamily="monospace"
                          fontWeight="bold"
                          fill="#0f172a"
                        >
                          {rob.id + 1}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            ) : null}
          </div>
        </div>

      {/* Paneles inferiores: Robots + Producto entre regiones */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Lista de robots en la región activa */}
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              Robots en Región {activeRegion ? activeRegion.index + 1 : 1}
            </h3>
            <span className="font-mono text-xs text-slate-400">
              {activeRegion?.robots.length ?? 0} robots
            </span>
          </div>

          <div className="flex h-64 flex-col gap-2 overflow-y-auto pr-1">
            {activeRegion?.robots.map((rob) => {
              const isDone = cursor > rob.moveEndStep;
              const isCurrent = !isFinished && rob.id === activeRobotIndex;
              const isMoving =
                isCurrent && activeStep?.type === "move";

              return (
                <button
                  key={rob.id}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setCursor(rob.bfsStartStep + 1);
                  }}
                  className={`flex min-h-[54px] shrink-0 flex-col justify-center gap-1 rounded-xl border p-2.5 text-left transition-colors ${
                    isCurrent
                      ? "border-amber-400/50 bg-amber-400/10"
                      : isDone
                        ? "border-code/30 bg-code/5"
                        : "border-border/70 bg-background/40 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="font-semibold text-foreground">
                      Robot #{rob.id + 1}{" "}
                      <span className="font-normal text-slate-400">
                        ({rob.start.r}, {rob.start.c})
                      </span>
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        isDone
                          ? "bg-emerald-500/20 text-emerald-300"
                          : isMoving
                            ? "bg-amber-400/20 text-amber-300"
                            : isCurrent
                              ? "bg-sky-400/20 text-sky-300"
                              : "bg-surface-elevated text-slate-400"
                      }`}
                    >
                      {isDone
                        ? `A salvo (+${rob.dist})`
                        : isMoving
                          ? `Moviendo ${activeStep.moveIndex}/${rob.dist}`
                          : isCurrent
                            ? "BFS activo"
                            : "En espera"}
                    </span>
                  </div>

                  <p className="truncate font-mono text-[11px] text-slate-400">
                    {isDone || isMoving ? (
                      <>
                        Ruta → S({rob.shelter.r},{rob.shelter.c}):{" "}
                        <span className="text-star">{rob.instructions}</span>
                      </>
                    ) : (
                      <span className="text-slate-600">Ruta → pendiente de BFS</span>
                    )}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desglose del producto entre regiones */}
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">
              Producto entre regiones
            </h3>
            <div className="flex flex-col gap-2 font-mono text-xs">
              {sim.regions.map((reg) => {
                const isDone = cursor > reg.endStep;
                const isCurrent = !isFinished && reg.index === activeRegionIndex;
                return (
                  <div
                    key={reg.index}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                      isCurrent
                        ? "border-sky-400/40 bg-sky-400/10 text-foreground"
                        : isDone
                          ? "border-border/70 bg-background/50 text-slate-200"
                          : "border-border/40 bg-background/20 text-slate-500"
                    }`}
                  >
                    <span>
                      Región {reg.index + 1} ({reg.rows}×{reg.cols}, {reg.robots.length} rob.)
                    </span>
                    <span className={isDone ? "font-semibold text-code" : ""}>
                      {isDone ? `region_dist = ${reg.regionDist}` : "pendiente"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl border border-star/30 bg-star/10 px-3 py-2.5 font-mono text-sm">
            <span className="text-slate-300">total_dist</span>
            <span className="font-bold tabular-nums text-star">
              {isFinished
                ? NUMBER_FORMATTER.format(sim.finalProduct)
                : NUMBER_FORMATTER.format(completedProduct)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
