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

interface Day05Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "statement" | "input";
type SpeedKey = "1x" | "2x" | "4x" | "turbo";
type ColorMode = "depth" | "binary";
type ButtonKind = "digit" | "mul" | "div" | "replace" | "oct" | "bksp";

interface SpeedConfig {
  label: string;
  intervalMs: number;
}

interface ParsedButton {
  raw: string;
  cmd: string;
  kind: ButtonKind;
  shortDesc: string;
}

interface ButtonExecResult {
  rawNext: number;
  nextValue: number;
  overflowed: boolean;
  codeExpr: string;
}

interface WaveRecord {
  waveIndex: number; // 1-based iteration of `while frontera:`
  frontierInCount: number; // |frontera| at start of this iteration
  discovered: number[]; // new numbers added to visitados & siguiente_frontera
  overflowCount: number; // times `nuevo > 9999` triggered
  duplicateCount: number; // times `nuevo in visitados`
  totalVisitedAfter: number;
  sumAfter: number;
  sampleOverflow: { from: number; button: string; rawNext: number } | null;
}

interface BfsSimulation {
  buttons: ParsedButton[];
  /** depth[n] = wave number when discovered (0 for start=0, 1..W for waves, -1 if unreachable) */
  depth: Int16Array;
  parent: Int16Array;
  parentBtnIdx: Int8Array;
  waves: WaveRecord[];
  maxDepth: number;
  totalVisited: number;
  totalUnreachable: number;
  finalSum: number;
  deepestNumber: number;
  firstUnreachable: number | null;
}

interface PathHop {
  from: number;
  button: string;
  to: number;
}

const STATEMENT_EXAMPLE_RAW = "[9] [*9] [/2] [1->9] [oct] [bksp]";
const MAX_DISPLAY_VALUE = 9999;

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 850 },
  "2x": { label: "2×", intervalMs: 420 },
  "4x": { label: "4×", intervalMs: 200 },
  turbo: { label: "Turbo", intervalMs: 85 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

const KIND_STYLES: Record<
  ButtonKind,
  {
    keyBg: string;
    keyBorder: string;
    keyText: string;
    activeRing: string;
  }
> = {
  digit: {
    keyBg: "bg-emerald-500/12 hover:bg-emerald-500/20",
    keyBorder: "border-emerald-500/40",
    keyText: "text-emerald-300",
    activeRing: "ring-2 ring-emerald-400 bg-emerald-500/30",
  },
  mul: {
    keyBg: "bg-sky-500/12 hover:bg-sky-500/20",
    keyBorder: "border-sky-500/40",
    keyText: "text-sky-300",
    activeRing: "ring-2 ring-sky-400 bg-sky-500/30",
  },
  div: {
    keyBg: "bg-indigo-500/12 hover:bg-indigo-500/20",
    keyBorder: "border-indigo-500/40",
    keyText: "text-indigo-300",
    activeRing: "ring-2 ring-indigo-400 bg-indigo-500/30",
  },
  replace: {
    keyBg: "bg-amber-500/12 hover:bg-amber-500/20",
    keyBorder: "border-amber-500/40",
    keyText: "text-amber-300",
    activeRing: "ring-2 ring-amber-400 bg-amber-500/30",
  },
  oct: {
    keyBg: "bg-violet-500/12 hover:bg-violet-500/20",
    keyBorder: "border-violet-500/40",
    keyText: "text-violet-300",
    activeRing: "ring-2 ring-violet-400 bg-violet-500/30",
  },
  bksp: {
    keyBg: "bg-rose-500/12 hover:bg-rose-500/20",
    keyBorder: "border-rose-500/40",
    keyText: "text-rose-300",
    activeRing: "ring-2 ring-rose-400 bg-rose-500/30",
  },
};

function parseButton(raw: string): ParsedButton {
  const cmd = raw.slice(1, -1);
  if (cmd === "oct") return { raw, cmd, kind: "oct", shortDesc: "Base 8" };
  if (cmd === "bksp") return { raw, cmd, kind: "bksp", shortDesc: "÷ 10" };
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
 * Exact mirror of 2026/day05/solution.py -> ejecutar_boton + 4-digit clamp
 */
function executeButtonClamped(
  valorActual: number,
  button: ParsedButton,
): ButtonExecResult {
  const { cmd } = button;
  let rawNext = valorActual;
  let expr = `${valorActual}`;

  if (cmd === "oct") {
    rawNext = Number.parseInt(valorActual.toString(8), 10);
    expr = `int(f"{${valorActual}:o}") = ${rawNext}`;
  } else if (cmd === "bksp") {
    rawNext = Math.floor(valorActual / 10);
    expr = `${valorActual} // 10 = ${rawNext}`;
  } else if (cmd.startsWith("*")) {
    const factor = Number.parseInt(cmd.slice(1), 10);
    rawNext = valorActual * factor;
    expr = `${valorActual} * ${factor} = ${rawNext}`;
  } else if (cmd.startsWith("/")) {
    const divisor = Number.parseInt(cmd.slice(1), 10);
    rawNext = Math.floor(valorActual / divisor);
    expr = `${valorActual} // ${divisor} = ${rawNext}`;
  } else if (cmd.includes("->")) {
    const [a, b] = cmd.split("->");
    rawNext = Number.parseInt(String(valorActual).split(a).join(b), 10);
    expr = `int("${valorActual}".replace("${a}", "${b}")) = ${rawNext}`;
  } else if (/^\d+$/.test(cmd)) {
    if (valorActual === 0) {
      rawNext = Number.parseInt(cmd, 10);
      expr = `0 -> int("${cmd}") = ${rawNext}`;
    } else {
      rawNext = Number.parseInt(`${valorActual}${cmd}`, 10);
      expr = `int(f"{${valorActual}}${cmd}") = ${rawNext}`;
    }
  }

  const overflowed = rawNext > MAX_DISPLAY_VALUE;
  const nextValue = overflowed ? valorActual : rawNext;

  return {
    rawNext,
    nextValue,
    overflowed,
    codeExpr: overflowed
      ? `${expr} > 9999 → ignorado (${valorActual})`
      : expr,
  };
}

/**
 * Exact mirror of 2026/day05/solution.py -> part2(data)
 */
function buildBfsSimulation(raw: string): BfsSimulation {
  const buttons = raw
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(parseButton);

  const depth = new Int16Array(10000).fill(-1);
  const parent = new Int16Array(10000).fill(-1);
  const parentBtnIdx = new Int8Array(10000).fill(-1);

  depth[0] = 0;
  let frontier: number[] = [0];
  let totalVisited = 1;
  let runningSum = 0;
  const waves: WaveRecord[] = [];
  let waveIndex = 0;
  let deepestNumber = 0;

  while (frontier.length > 0) {
    waveIndex++;
    const nextFrontier: number[] = [];
    let overflowCount = 0;
    let duplicateCount = 0;
    let sampleOverflow: { from: number; button: string; rawNext: number } | null =
      null;

    for (let i = 0; i < frontier.length; i++) {
      const numero = frontier[i];
      for (let bIdx = 0; bIdx < buttons.length; bIdx++) {
        const btn = buttons[bIdx];
        const res = executeButtonClamped(numero, btn);
        if (res.overflowed) {
          overflowCount++;
          if (!sampleOverflow && numero > 0) {
            sampleOverflow = {
              from: numero,
              button: btn.raw,
              rawNext: res.rawNext,
            };
          }
        }
        const nuevo = res.nextValue;
        if (depth[nuevo] === -1) {
          depth[nuevo] = waveIndex;
          parent[nuevo] = numero;
          parentBtnIdx[nuevo] = bIdx;
          nextFrontier.push(nuevo);
          totalVisited++;
          runningSum += nuevo;
          deepestNumber = nuevo;
        } else {
          duplicateCount++;
        }
      }
    }

    waves.push({
      waveIndex,
      frontierInCount: frontier.length,
      discovered: nextFrontier,
      overflowCount,
      duplicateCount,
      totalVisitedAfter: totalVisited,
      sumAfter: runningSum,
      sampleOverflow,
    });

    frontier = nextFrontier;
  }

  let firstUnreachable: number | null = null;
  for (let n = 0; n <= MAX_DISPLAY_VALUE; n++) {
    if (depth[n] === -1) {
      firstUnreachable = n;
      break;
    }
  }

  const maxDepth = waves.length > 0 ? Math.max(1, waves.length - 1) : 1;

  return {
    buttons,
    depth,
    parent,
    parentBtnIdx,
    waves,
    maxDepth,
    totalVisited,
    totalUnreachable: 10000 - totalVisited,
    finalSum: runningSum,
    deepestNumber,
    firstUnreachable,
  };
}

function reconstructPath(sim: BfsSimulation, target: number): PathHop[] {
  if (target < 0 || target > MAX_DISPLAY_VALUE || sim.depth[target] <= 0) {
    return [];
  }
  const hops: PathHop[] = [];
  let curr = target;
  let guard = 0;
  while (curr !== 0 && sim.parent[curr] !== -1 && guard < 100) {
    const prev = sim.parent[curr];
    const btnIdx = sim.parentBtnIdx[curr];
    hops.push({
      from: prev,
      button: sim.buttons[btnIdx]?.raw ?? "?",
      to: curr,
    });
    curr = prev;
    guard++;
  }
  hops.reverse();
  return hops;
}

/**
 * Maps BFS wave depth (0..maxDepth) to an RGB tuple for crisp canvas rendering.
 * 0 -> bright white/emerald, low -> emerald/teal, mid -> sky/blue, deep -> indigo/violet/fuchsia
 */
function depthToRgb(d: number, maxDepth: number): [number, number, number] {
  if (d === 0) return [255, 255, 255];
  const t = Math.min(1, Math.max(0, (d - 1) / Math.max(1, maxDepth - 1)));
  // Multi-stop gradient: emerald (#10b981) -> cyan (#06b6d4) -> blue (#3b82f6) -> violet (#8b5cf6) -> pink (#ec4899)
  const stops: [number, number, number][] = [
    [16, 185, 129],
    [6, 182, 212],
    [59, 130, 246],
    [139, 92, 246],
    [236, 72, 153],
  ];
  const scaled = t * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

export function Day05Part2Viz({ datasets }: Day05Part2VizProps) {
  const baseId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
  const [waveCursor, setWaveCursor] = useState(0); // 0..sim.waves.length
  const [isPlaying, setIsPlaying] = useState(false);
  const [colorMode, setColorMode] = useState<ColorMode>("depth");

  // Canvas hover & inspected number
  const [hoveredNum, setHoveredNum] = useState<number | null>(null);
  const [selectedNum, setSelectedNum] = useState<number | null>(null);
  const [lookupInput, setLookupInput] = useState("");

  const activeRaw =
    datasetKey === "input" && realInputRaw ? realInputRaw : STATEMENT_EXAMPLE_RAW;

  const sim = useMemo(() => buildBfsSimulation(activeRaw), [activeRaw]);
  const totalWaves = sim.waves.length;
  const isFinished = totalWaves > 0 && waveCursor >= totalWaves;
  const isActivePlaying = isPlaying && !isFinished;

  useEffect(() => {
    if (!isActivePlaying) return;
    const { intervalMs } = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setWaveCursor((prev) => {
        const next = Math.min(prev + 1, totalWaves);
        if (next >= totalWaves) {
          setIsPlaying(false);
        }
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, totalWaves]);

  const activeWave: WaveRecord | null =
    waveCursor > 0 ? (sim.waves[waveCursor - 1] ?? null) : null;

  const currentVisitedCount = activeWave ? activeWave.totalVisitedAfter : 1;
  const currentSum = activeWave ? activeWave.sumAfter : 0;
  const currentFrontierSize = activeWave ? activeWave.discovered.length : 1;

  const cumulativeOverflows = useMemo(() => {
    let total = 0;
    for (let i = 0; i < waveCursor; i++) {
      total += sim.waves[i].overflowCount;
    }
    return total;
  }, [sim.waves, waveCursor]);

  const peakWaveDiscovered = useMemo(() => {
    let peak = 1;
    for (const w of sim.waves) {
      if (w.discovered.length > peak) peak = w.discovered.length;
    }
    return peak;
  }, [sim.waves]);

  const selectedPath = useMemo(() => {
    if (selectedNum === null) return [];
    return reconstructPath(sim, selectedNum);
  }, [sim, selectedNum]);

  // Render the 100×100 universe canvas (0000..9999)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const CELL = 4; // 100 * 4 = 400px logical resolution
    const SIZE = 100 * CELL;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== SIZE * dpr || canvas.height !== SIZE * dpr) {
      canvas.width = SIZE * dpr;
      canvas.height = SIZE * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = "#0c120e";
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Draw all 10,000 cells
    for (let n = 0; n < 10000; n++) {
      const d = sim.depth[n];
      const row = Math.floor(n / 100);
      const col = n % 100;
      const x = col * CELL;
      const y = row * CELL;

      if (d === -1) {
        // Unreachable
        if (isFinished && colorMode === "binary") {
          ctx.fillStyle = "rgba(244, 63, 94, 0.22)";
          ctx.fillRect(x, y, CELL - 0.5, CELL - 0.5);
        } else {
          ctx.fillStyle = "#0d1527";
          ctx.fillRect(x, y, CELL - 0.5, CELL - 0.5);
        }
        continue;
      }

      if (d > waveCursor) {
        // Not discovered yet at current waveCursor
        ctx.fillStyle = "#0d1527";
        ctx.fillRect(x, y, CELL - 0.5, CELL - 0.5);
        continue;
      }

      // Highlight active frontier wave in bright amber/gold
      if (d === waveCursor && !isFinished) {
        ctx.fillStyle = "#fbbf24";
        ctx.fillRect(x, y, CELL, CELL);
      } else if (colorMode === "binary") {
        ctx.fillStyle = d === 0 ? "#ffffff" : "#10b981";
        ctx.fillRect(x, y, CELL - 0.5, CELL - 0.5);
      } else {
        const [r, g, b] = depthToRgb(d, sim.maxDepth);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(x, y, CELL - 0.5, CELL - 0.5);
      }
    }

    // Subtle 10×10 macro grid lines (every 1000 on Y, every 10 on X)
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    for (let k = 10; k < 100; k += 10) {
      const pos = k * CELL + 0.5;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, SIZE);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(SIZE, pos);
      ctx.stroke();
    }

    // Draw selected number path overlay
    if (selectedNum !== null && selectedPath.length > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const startX = (0 % 100) * CELL + CELL / 2;
      const startY = Math.floor(0 / 100) * CELL + CELL / 2;
      ctx.moveTo(startX, startY);
      for (const hop of selectedPath) {
        const hx = (hop.to % 100) * CELL + CELL / 2;
        const hy = Math.floor(hop.to / 100) * CELL + CELL / 2;
        ctx.lineTo(hx, hy);
      }
      ctx.stroke();

      // Dots along the path
      for (const hop of selectedPath) {
        const hx = (hop.to % 100) * CELL + CELL / 2;
        const hy = Math.floor(hop.to / 100) * CELL + CELL / 2;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = "#fde68a";
        ctx.fill();
      }
      ctx.restore();
    }

    // Highlight selected or hovered reticle
    const focusNum = selectedNum ?? hoveredNum;
    if (focusNum !== null) {
      const fx = (focusNum % 100) * CELL + CELL / 2;
      const fy = Math.floor(focusNum / 100) * CELL + CELL / 2;
      ctx.save();
      ctx.strokeStyle = selectedNum !== null ? "#fbbf24" : "#e2e8f0";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(fx, fy, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [sim, waveCursor, isFinished, colorMode, selectedNum, selectedPath, hoveredNum]);

  function getCellFromMouse(event: MouseEvent<HTMLCanvasElement>): number | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const col = Math.floor(((event.clientX - rect.left) / rect.width) * 100);
    const row = Math.floor(((event.clientY - rect.top) / rect.height) * 100);
    if (col < 0 || col > 99 || row < 0 || row > 99) return null;
    return row * 100 + col;
  }

  function handleCanvasMove(event: MouseEvent<HTMLCanvasElement>) {
    setHoveredNum(getCellFromMouse(event));
  }

  function handleCanvasClick(event: MouseEvent<HTMLCanvasElement>) {
    const num = getCellFromMouse(event);
    if (num === null) return;
    setIsPlaying(false);
    setSelectedNum(num);
    setLookupInput(String(num));
    const d = sim.depth[num];
    if (d > waveCursor) {
      setWaveCursor(d);
    }
  }

  function handleDatasetChange(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setIsPlaying(false);
    setWaveCursor(0);
    setSelectedNum(null);
    setHoveredNum(null);
    setLookupInput("");
  }

  function handleTogglePlay() {
    if (isFinished) {
      setWaveCursor(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStepWave() {
    setIsPlaying(false);
    setWaveCursor((prev) => Math.min(prev + 1, totalWaves));
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setWaveCursor(totalWaves);
  }

  function handleReset() {
    setIsPlaying(false);
    setSelectedNum(null);
    setWaveCursor(0);
  }

  function handleLookupSelect(val: number) {
    const clamped = Math.max(0, Math.min(MAX_DISPLAY_VALUE, val));
    setIsPlaying(false);
    setSelectedNum(clamped);
    setLookupInput(String(clamped));
    const d = sim.depth[clamped];
    if (d > waveCursor) {
      setWaveCursor(d);
    } else if (d === -1 && !isFinished) {
      setWaveCursor(totalWaves);
    }
  }

  const inspectedInfo = selectedNum ?? hoveredNum;
  const inspectedDepth = inspectedInfo !== null ? sim.depth[inspectedInfo] : -1;

  return (
    <div className="flex flex-col gap-5">
      {/* Barra de controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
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
                    : "Reproducir BFS"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleStepWave}
              disabled={isFinished}
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Oleada +1
            </button>

            <button
              type="button"
              onClick={handleJumpEnd}
              disabled={isFinished}
              className="rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Final
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={waveCursor === 0 && selectedNum === null}
              className="rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-xs text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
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
                  className={`rounded-lg px-2.5 py-1 transition-colors ${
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

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
            <span>
              {isFinished
                ? `BFS terminado · frontera vacía tras ${totalWaves} oleadas`
                : waveCursor === 0
                  ? "Inicio · visitados = {0}, frontera = {0}"
                  : `Oleada ${waveCursor}/${totalWaves} · expandiendo ${NUMBER_FORMATTER.format(activeWave?.frontierInCount ?? 0)} estados`}
            </span>
            <span>
              {NUMBER_FORMATTER.format(currentVisitedCount)} / 10.000 estados (
              {((currentVisitedCount / 10000) * 100).toFixed(1)}%)
            </span>
          </div>
          <progress
            id={`${baseId}-progress`}
            className="aoc-progress h-2 w-full"
            max={totalWaves || 1}
            value={waveCursor}
            aria-label="Progreso del BFS de 4 dígitos"
          />
        </div>
      </div>

      {/* Escenario principal: Mapa 100×100 (izq) + Microondas 4 dígitos & Traza (der) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Mapa 100×100 del universo 0000..9999 */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
                Espacio de estados · 100 × 100 (0000 – 9999)
              </p>
              <h3 className="text-sm font-semibold text-foreground">
                Onda BFS sobre los 10.000 números de 4 dígitos
              </h3>
            </div>

            <div
              role="group"
              aria-label="Modo de color del mapa"
              className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-[11px]"
            >
              <button
                type="button"
                onClick={() => setColorMode("depth")}
                aria-pressed={colorMode === "depth"}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  colorMode === "depth"
                    ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Por oleada
              </button>
              <button
                type="button"
                onClick={() => setColorMode("binary")}
                aria-pressed={colorMode === "binary"}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  colorMode === "binary"
                    ? "bg-surface-elevated font-semibold text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Alcanzables
              </button>
            </div>
          </div>

          {/* Canvas 100×100 */}
          <div className="relative mx-auto w-full max-w-[460px]">
            <div className="mb-1 flex justify-between px-1 font-mono text-[10px] text-slate-500">
              <span>col 00 (xx00)</span>
              <span>col 50 (xx50)</span>
              <span>col 99 (xx99)</span>
            </div>
            <div className="overflow-hidden rounded-xl border border-border bg-[#0c120e] shadow-inner">
              <canvas
                ref={canvasRef}
                onMouseMove={handleCanvasMove}
                onMouseLeave={() => setHoveredNum(null)}
                onClick={handleCanvasClick}
                className="block aspect-square w-full cursor-crosshair"
                aria-label="Mapa 100 por 100 de los números del 0 al 9999"
              />
            </div>
            <div className="mt-1 flex justify-between px-1 font-mono text-[10px] text-slate-500">
              <span>fila 00 → 0000..0099</span>
              <span>fila 99 → 9900..9999</span>
            </div>
          </div>

          {/* Barra de inspección rápida del canvas */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/60 px-3.5 py-2.5 font-mono text-xs">
            {inspectedInfo !== null ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-foreground">
                  {String(inspectedInfo).padStart(4, "0")}
                </span>
                {inspectedDepth === -1 ? (
                  <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300">
                    Inalcanzable
                  </span>
                ) : (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                    {inspectedDepth} pulsacion{inspectedDepth === 1 ? "" : "es"}{" "}
                    mín.
                  </span>
                )}
                {selectedNum !== null ? (
                  <button
                    type="button"
                    onClick={() => setSelectedNum(null)}
                    className="text-[11px] text-slate-400 hover:text-foreground"
                  >
                    Limpiar selección ✕
                  </button>
                ) : null}
              </div>
            ) : (
              <span className="text-slate-400">
                Pasa el ratón o haz clic en cualquier casilla para ver su ruta mínima.
              </span>
            )}

            {/* Leyenda de gradiente */}
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              {colorMode === "depth" ? (
                <>
                  <span>Paso 1</span>
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-20 rounded-full"
                    style={{
                      background:
                        "linear-gradient(90deg, #10b981, #06b6d4, #3b82f6, #8b5cf6, #ec4899)",
                    }}
                  />
                  <span>Paso {sim.maxDepth}</span>
                  <span className="ml-1 inline-flex items-center gap-1 text-star">
                    <span className="h-2 w-2 rounded-full bg-star" />
                    Frontera
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <span className="h-2 w-2 rounded-sm bg-emerald-500" />
                    Alcanzable ({NUMBER_FORMATTER.format(sim.totalVisited)})
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <span className="h-2 w-2 rounded-sm bg-rose-500/50" />
                    Inalcanzable ({NUMBER_FORMATTER.format(sim.totalUnreachable)})
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Panel Derecho: Microondas 4 dígitos + Traza part2() + KPIs */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 lg:col-span-5">
          {/* Microondas 4-dígitos */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
                  Fancy Microwave · Límite 4 dígitos
                </p>
                <h3 className="text-sm font-semibold text-foreground">
                  {selectedNum !== null
                    ? `Ruta óptima hacia ${selectedNum}`
                    : "Estado de la oleada activa"}
                </h3>
              </div>
            </div>

            {/* Pantalla LED 4 dígitos */}
            <div className="flex h-[140px] flex-col justify-between overflow-hidden rounded-xl border-2 border-slate-700/80 bg-[#0c120e] p-4 shadow-[inset_0_2px_14px_rgba(0,0,0,0.85)]">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-emerald-500/70">
                <span>4-DIGIT SAFETY DISPLAY</span>
                <span>MAX 9999</span>
              </div>

              {selectedNum !== null ? (
                <div className="mt-2.5 flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono text-4xl font-bold tracking-widest ${
                        sim.depth[selectedNum] === -1
                          ? "text-rose-400"
                          : "text-star drop-shadow-[0_0_12px_rgba(251,191,36,0.4)]"
                      }`}
                    >
                      {String(selectedNum).padStart(4, "0")}
                    </span>
                    <span className="font-mono text-xs text-slate-300">
                      {sim.depth[selectedNum] === -1
                        ? "Sin ruta"
                        : `${selectedPath.length} pasos`}
                    </span>
                  </div>
                  {sim.depth[selectedNum] === -1 ? (
                    <p className="font-mono text-[11px] text-rose-300/90">
                      Ninguna secuencia de botones desde 0 alcanza este valor sin
                      superar 9999.
                    </p>
                  ) : selectedPath.length === 0 ? (
                    <p className="font-mono text-[11px] text-emerald-300">
                      Valor inicial en pantalla (0 pulsaciones).
                    </p>
                  ) : (
                    <div className="flex max-h-20 flex-wrap items-center gap-1 overflow-y-auto font-mono text-[11px]">
                      <span className="text-slate-400">0</span>
                      {selectedPath.map((hop, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1">
                          <span className="text-slate-600">→</span>
                          <span className="rounded bg-surface-elevated px-1 py-0.5 text-star">
                            {hop.button}
                          </span>
                          <span className="text-emerald-300">{hop.to}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2.5 flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-3xl font-bold tracking-wider text-emerald-300">
                      {activeWave && activeWave.discovered.length > 0
                        ? `+${NUMBER_FORMATTER.format(activeWave.discovered.length)}`
                        : isFinished
                          ? "DONE"
                          : "0000"}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      {activeWave
                        ? `Oleada ${activeWave.waveIndex}`
                        : "Listo"}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-400">
                    {activeWave?.sampleOverflow
                      ? `Ej. bloqueo: ${activeWave.sampleOverflow.from} ${activeWave.sampleOverflow.button} = ${NUMBER_FORMATTER.format(activeWave.sampleOverflow.rawNext)} > 9999`
                      : isFinished
                        ? `Total alcanzables: ${NUMBER_FORMATTER.format(sim.totalVisited)} · Suma: ${NUMBER_FORMATTER.format(sim.finalSum)}`
                        : "Pulsa Reproducir BFS o haz clic en el mapa 100×100."}
                  </p>
                </div>
              )}
            </div>

            {/* Botones del microondas */}
            <div className="grid grid-cols-3 gap-1.5">
              {sim.buttons.map((btn) => {
                const style = KIND_STYLES[btn.kind];
                const isUsedInPath = selectedPath.some(
                  (hop) => hop.button === btn.raw,
                );
                return (
                  <div
                    key={btn.raw}
                    className={`rounded-lg border px-2 py-1.5 text-center font-mono text-xs font-semibold transition-colors ${
                      isUsedInPath
                        ? `${style.activeRing} border-transparent text-foreground`
                        : `${style.keyBg} ${style.keyBorder} ${style.keyText}`
                    }`}
                  >
                    {btn.raw}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Traza de part2() en solution.py */}
          <div className="rounded-xl border border-border/80 bg-background/70 p-3 font-mono text-[11px] leading-relaxed">
            <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
              <span>Traza de part2() · solution.py</span>
              <span>{activeWave ? `oleada ${activeWave.waveIndex}` : "inicio"}</span>
            </div>
            <div
              className={`rounded px-1.5 py-0.5 ${
                !isFinished && waveCursor > 0
                  ? "bg-surface-elevated/80 text-slate-200"
                  : "text-slate-500"
              }`}
            >
              <span className="text-slate-500">59 </span>
              while frontera:{" "}
              <span className="text-sky-300">
                # |frontera| = {NUMBER_FORMATTER.format(currentFrontierSize)}
              </span>
            </div>
            <div
              className={`rounded px-1.5 py-0.5 ${
                activeWave && activeWave.overflowCount > 0
                  ? "bg-rose-500/12 text-rose-200"
                  : "text-slate-500"
              }`}
            >
              <span className="text-slate-500">66 </span>
              {"  "}if nuevo &gt; 9999: nuevo = numero{" "}
              {activeWave ? (
                <span className="text-rose-300">
                  # {NUMBER_FORMATTER.format(activeWave.overflowCount)} bloqueos
                </span>
              ) : null}
            </div>
            <div
              className={`rounded px-1.5 py-0.5 ${
                activeWave && activeWave.discovered.length > 0
                  ? "bg-emerald-500/12 text-emerald-200"
                  : "text-slate-500"
              }`}
            >
              <span className="text-slate-500">69 </span>
              {"  "}if nuevo not in visitados: add(){" "}
              {activeWave ? (
                <span className="text-emerald-300">
                  # +{NUMBER_FORMATTER.format(activeWave.discovered.length)} nuevos
                </span>
              ) : null}
            </div>
            <div
              className={`rounded px-1.5 py-0.5 ${
                isFinished
                  ? "bg-star/15 font-semibold text-star ring-1 ring-star/40"
                  : "text-slate-500"
              }`}
            >
              <span className="text-slate-500">75 </span>
              return sum(visitados){" "}
              {isFinished ? (
                <span># = {NUMBER_FORMATTER.format(sim.finalSum)}</span>
              ) : null}
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-border/80 bg-background/50 p-2.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Visitados
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-code">
                {NUMBER_FORMATTER.format(currentVisitedCount)}
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-2.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Bloqueos &gt;9999
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-rose-300">
                {NUMBER_FORMATTER.format(cumulativeOverflows)}
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-star/35 bg-star/8 p-2.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-star/80">
                {isFinished ? "Respuesta Parte 2 · sum(visitados)" : "Suma acumulada"}
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold text-star">
                {NUMBER_FORMATTER.format(currentSum)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Zona inferior: Histograma de oleadas BFS + Buscador rápido de rutas */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Curva de expansión por oleadas */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
                Crecimiento de frontera · {totalWaves} iteraciones
              </p>
              <h3 className="text-sm font-semibold text-foreground">
                Nuevos estados descubiertos por oleada BFS
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Clic en una barra para saltar a esa oleada
            </span>
          </div>

          <div className="flex h-36 items-end gap-1.5 rounded-xl border border-border/80 bg-background/50 px-3 pb-2 pt-4">
            {sim.waves.map((w) => {
              const heightPct =
                w.discovered.length === 0
                  ? 3
                  : Math.max(8, (w.discovered.length / peakWaveDiscovered) * 100);
              const isReached = w.waveIndex <= waveCursor;
              const isCurrent = w.waveIndex === waveCursor;
              const [r, g, b] = depthToRgb(w.waveIndex, sim.maxDepth);

              return (
                <button
                  key={w.waveIndex}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setWaveCursor(w.waveIndex);
                  }}
                  title={`Oleada ${w.waveIndex}: +${NUMBER_FORMATTER.format(w.discovered.length)} nuevos (${NUMBER_FORMATTER.format(w.overflowCount)} bloqueos >9999)`}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-code"
                >
                  <span
                    className={`font-mono text-[9px] transition-opacity ${
                      isCurrent
                        ? "font-bold text-star opacity-100"
                        : "text-slate-400 opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    {w.discovered.length}
                  </span>
                  <div
                    className={`w-full rounded-t-md transition-all ${
                      isCurrent ? "ring-2 ring-star" : ""
                    }`}
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: isCurrent
                        ? "#fbbf24"
                        : isReached
                          ? `rgb(${r}, ${g}, ${b})`
                          : "rgba(51, 65, 85, 0.45)",
                    }}
                  />
                  <span
                    className={`font-mono text-[10px] ${
                      isCurrent ? "font-bold text-star" : "text-slate-500"
                    }`}
                  >
                    {w.waveIndex}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Buscador rápido de cualquier número 0..9999 */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-5 lg:col-span-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-code">
              Inspector de rutas mínimas
            </p>
            <h3 className="text-sm font-semibold text-foreground">
              Buscar cualquier número (0–9999)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Comprueba si es alcanzable y visualiza su secuencia mínima de botones
              sobre el mapa.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number.parseInt(lookupInput, 10);
              if (Number.isInteger(parsed)) {
                handleLookupSelect(parsed);
              }
            }}
            className="flex gap-2"
          >
            <input
              type="number"
              min={0}
              max={9999}
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Ej. 4096"
              aria-label="Número a inspeccionar entre 0 y 9999"
              className="w-full rounded-xl border border-border bg-background/70 px-3 py-2 font-mono text-xs text-foreground placeholder:text-slate-500 focus:border-code focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-surface-elevated px-3.5 py-2 font-mono text-xs font-semibold text-foreground ring-1 ring-border transition-colors hover:ring-code/50"
            >
              Ver
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleLookupSelect(sim.deepestNumber)}
              className="rounded-lg border border-border bg-background/60 px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-code/50 hover:text-foreground"
            >
              Más lejano ({sim.deepestNumber})
            </button>
            <button
              type="button"
              onClick={() => handleLookupSelect(9999)}
              className="rounded-lg border border-border bg-background/60 px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-code/50 hover:text-foreground"
            >
              9999
            </button>
            {sim.firstUnreachable !== null ? (
              <button
                type="button"
                onClick={() => handleLookupSelect(sim.firstUnreachable!)}
                className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 font-mono text-[11px] text-rose-300 hover:bg-rose-500/20"
              >
                1.º inalcanzable ({sim.firstUnreachable})
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
