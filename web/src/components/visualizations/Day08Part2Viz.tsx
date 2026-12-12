"use client";

import { useEffect, useId, useMemo, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day08Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface HopRecord {
  hopNumber: number; // 1-based
  iBefore: bigint;
  k: bigint;
  n: bigint;
  j: bigint;
  triPrev: bigint; // ((n - 1) * n) // 2
  triCurr: bigint; // (n * (n + 1)) // 2
  srcStart: bigint; // n - 1
  srcEnd: bigint; // 2*n - 2 (inclusive)
  iAfter: bigint; // (2*n - 2) - j
  bsIterations: number;
}

interface LetterTrace {
  letterIndex: number; // 0-based i
  initialI: bigint; // (pw_start - 1) + i
  hops: HopRecord[];
  finalSeedIndex: number;
  resolvedChar: string;
  startStep: number; // 1-based timeline step where this letter begins
  resolveStep: number; // 1-based timeline step where seed[I] is appended
}

type TimelineEvent =
  | {
      kind: "hop";
      letterIndex: number;
      hopIndex: number; // 0-based into letter.hops
      letter: LetterTrace;
      hop: HopRecord;
    }
  | {
      kind: "resolve";
      letterIndex: number;
      letter: LetterTrace;
    };

interface SimulationData {
  seed: string[];
  rawPwStart: bigint;
  pwStart: bigint; // rawPwStart + 100_000_000_000_000n
  pwLen: number;
  letters: LetterTrace[];
  events: TimelineEvent[];
  password: string;
  totalSteps: number;
  maxLog10: number;
}

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const THOUSAND = BigInt(1000);
const OFFSET_PART2 = BigInt("100000000000000");

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 700, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 220, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 65, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 24, batchSize: 5 },
};

const LETTER_PALETTE: Record<
  string,
  { bg: string; border: string; text: string }
> = {
  a: { bg: "bg-sky-500/20", border: "border-sky-400/50", text: "text-sky-200" },
  b: {
    bg: "bg-emerald-500/20",
    border: "border-emerald-400/50",
    text: "text-emerald-200",
  },
  c: {
    bg: "bg-amber-500/20",
    border: "border-amber-400/50",
    text: "text-amber-200",
  },
  d: {
    bg: "bg-violet-500/20",
    border: "border-violet-400/50",
    text: "text-violet-200",
  },
  e: {
    bg: "bg-rose-500/20",
    border: "border-rose-400/50",
    text: "text-rose-200",
  },
  f: {
    bg: "bg-cyan-500/20",
    border: "border-cyan-400/50",
    text: "text-cyan-200",
  },
  h: {
    bg: "bg-fuchsia-500/20",
    border: "border-fuchsia-400/50",
    text: "text-fuchsia-200",
  },
  j: {
    bg: "bg-lime-500/20",
    border: "border-lime-400/50",
    text: "text-lime-200",
  },
  m: {
    bg: "bg-orange-500/20",
    border: "border-orange-400/50",
    text: "text-orange-200",
  },
  n: { bg: "bg-sky-500/20", border: "border-sky-400/50", text: "text-sky-200" },
  r: {
    bg: "bg-rose-500/20",
    border: "border-rose-400/50",
    text: "text-rose-200",
  },
  s: {
    bg: "bg-emerald-500/20",
    border: "border-emerald-400/50",
    text: "text-emerald-200",
  },
};

function getLetterStyle(ch: string) {
  return (
    LETTER_PALETTE[ch.toLowerCase()] ?? {
      bg: "bg-sky-500/20",
      border: "border-sky-400/50",
      text: "text-sky-200",
    }
  );
}

function formatBigInt(val: bigint): string {
  const s = val.toString();
  const isNeg = s.startsWith("-");
  const digits = isNeg ? s.slice(1) : s;
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return isNeg ? `-${formatted}` : formatted;
}

function bigIntLog10(val: bigint): number {
  if (val <= ZERO) return 0;
  const s = val.toString();
  if (s.length <= 15) {
    return Math.log10(Number(val));
  }
  const head = Number(s.slice(0, 12)) / 1e11;
  return s.length - 1 + Math.log10(head);
}

function parseAndSimulatePart2(raw: string | null): SimulationData | null {
  if (!raw) return null;
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return null;

  const seedStr = lines[0].split(": ")[1]?.trim() ?? "";
  const rawStartStr = lines[1].split(": ")[1]?.trim() ?? "";
  const pwLen = Number.parseInt(lines[2].split(": ")[1]?.trim() ?? "", 10);

  if (!seedStr || !rawStartStr || !Number.isFinite(pwLen) || pwLen <= 0) {
    return null;
  }

  let rawPwStart: bigint;
  try {
    rawPwStart = BigInt(rawStartStr);
  } catch {
    return null;
  }

  const seed = Array.from(seedStr);
  const seedLen = BigInt(seed.length);
  const pwStart = rawPwStart + OFFSET_PART2;

  const letters: LetterTrace[] = [];
  const events: TimelineEvent[] = [];

  for (let i = 0; i < pwLen; i++) {
    const initialI = pwStart - ONE + BigInt(i);
    let I = initialI;
    const hops: HopRecord[] = [];
    const startStep = events.length + 1;

    // Exact mirror of 2026/day08/solution.py part2() using BigInt
    while (I >= seedLen) {
      const k = I - seedLen;
      let low = ONE;
      let high = k + ONE;
      let bsIterations = 0;

      while (low < high) {
        const mid = (low + high) / TWO;
        const total = (mid * (mid + ONE)) / TWO;
        bsIterations += 1;
        if (total > k) {
          high = mid;
        } else {
          low = mid + ONE;
        }
      }

      const n = low;
      const triPrev = ((n - ONE) * n) / TWO;
      const triCurr = (n * (n + ONE)) / TWO;
      const j = k - triPrev;
      const iAfter = TWO * n - TWO - j;

      hops.push({
        hopNumber: hops.length + 1,
        iBefore: I,
        k,
        n,
        j,
        triPrev,
        triCurr,
        srcStart: n - ONE,
        srcEnd: TWO * n - TWO,
        iAfter,
        bsIterations,
      });

      I = iAfter;
    }

    const finalSeedIndex = Number(I);
    const resolvedChar = seed[finalSeedIndex] ?? "?";
    const resolveStep = startStep + hops.length;

    const letterTrace: LetterTrace = {
      letterIndex: i,
      initialI,
      hops,
      finalSeedIndex,
      resolvedChar,
      startStep,
      resolveStep,
    };

    letters.push(letterTrace);

    hops.forEach((hop, hopIdx) => {
      events.push({
        kind: "hop",
        letterIndex: i,
        hopIndex: hopIdx,
        letter: letterTrace,
        hop,
      });
    });

    events.push({
      kind: "resolve",
      letterIndex: i,
      letter: letterTrace,
    });
  }

  const password = letters.map((l) => l.resolvedChar).join("");
  const maxLog10 = Math.max(
    1,
    bigIntLog10(letters[letters.length - 1]?.initialI ?? ONE),
  );

  return {
    seed,
    rawPwStart,
    pwStart,
    pwLen,
    letters,
    events,
    password,
    totalSteps: events.length,
    maxLog10,
  };
}

/**
 * Mirror diagram for the active backward hop:
 * shows j inside block n [0 .. n-1] reflecting onto I_next = (2n - 2) - j inside source [n-1 .. 2n-2]
 */
function BackwardMirrorSvg({ hop }: { hop: HopRecord }) {
  const viewW = 480;
  const viewH = 122;
  const barX = 24;
  const barW = viewW - 48;

  // Normalized position of j in [0 .. n-1]
  const fracInBlock =
    hop.n > ONE ? Number((hop.j * THOUSAND) / (hop.n - ONE)) / 1000 : 0.5;
  const fracInSource = 1 - fracInBlock;

  const topY = 22;
  const botY = 82;
  const barH = 18;

  const xTop = barX + 12 + fracInBlock * (barW - 24);
  const xBot = barX + 12 + fracInSource * (barW - 24);
  const midY = (topY + barH + botY) / 2;

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="h-full w-full select-none"
      role="img"
      aria-label={`Reflexión del salto ${hop.hopNumber}: desplazamiento j=${hop.j.toString()} en bloque n=${hop.n.toString()} mapea al índice ${hop.iAfter.toString()}`}
    >
      {/* Top bar: Block n */}
      <text
        x={barX}
        y={14}
        fill="#34d399"
        fontSize={10}
        fontFamily="var(--font-geist-mono), monospace"
      >
        Bloque n = {formatBigInt(hop.n)} (longitud {formatBigInt(hop.n)} · offset j ={" "}
        {formatBigInt(hop.j)})
      </text>
      <rect
        x={barX}
        y={topY}
        width={barW}
        height={barH}
        rx={6}
        fill="rgba(52, 211, 153, 0.12)"
        stroke="rgba(52, 211, 153, 0.45)"
        strokeWidth={1.2}
      />
      <text
        x={barX + 6}
        y={topY + 12}
        fill="#6ee7b7"
        fontSize={8.5}
        fontFamily="var(--font-geist-mono), monospace"
      >
        j=0
      </text>
      <text
        x={barX + barW - 6}
        y={topY + 12}
        textAnchor="end"
        fill="#6ee7b7"
        fontSize={8.5}
        fontFamily="var(--font-geist-mono), monospace"
      >
        j={formatBigInt(hop.n - ONE)}
      </text>

      {/* Crossing mirror curve */}
      <path
        d={`M ${xTop} ${topY + barH} C ${xTop} ${midY + 8}, ${xBot} ${midY - 8}, ${xBot} ${botY}`}
        fill="none"
        stroke="#fbbf24"
        strokeWidth={2}
        strokeDasharray="4 3"
      />
      <rect
        x={viewW / 2 - 72}
        y={midY - 10}
        width={144}
        height={20}
        rx={10}
        fill="#0f1511"
        stroke="rgba(251, 191, 36, 0.55)"
        strokeWidth={1}
      />
      <text
        x={viewW / 2}
        y={midY + 3.5}
        textAnchor="middle"
        fill="#fbbf24"
        fontSize={9.5}
        fontWeight={600}
        fontFamily="var(--font-geist-mono), monospace"
      >
        ⇄ invertir: (2n - 2) - j
      </text>

      {/* Top marker dot */}
      <circle
        cx={xTop}
        cy={topY + barH / 2}
        r={5}
        fill="#34d399"
        stroke="#0f1511"
        strokeWidth={1.5}
      />

      {/* Bottom bar: Source slice [n-1 .. 2n-2] */}
      <rect
        x={barX}
        y={botY}
        width={barW}
        height={barH}
        rx={6}
        fill="rgba(56, 189, 248, 0.14)"
        stroke="rgba(56, 189, 248, 0.5)"
        strokeWidth={1.2}
      />
      <text
        x={barX + 6}
        y={botY + 12}
        fill="#7dd3fc"
        fontSize={8.5}
        fontFamily="var(--font-geist-mono), monospace"
      >
        {formatBigInt(hop.srcStart)}
      </text>
      <text
        x={barX + barW - 6}
        y={botY + 12}
        textAnchor="end"
        fill="#7dd3fc"
        fontSize={8.5}
        fontFamily="var(--font-geist-mono), monospace"
      >
        {formatBigInt(hop.srcEnd)}
      </text>

      {/* Bottom marker dot */}
      <circle
        cx={xBot}
        cy={botY + barH / 2}
        r={5.5}
        fill="#fbbf24"
        stroke="#0f1511"
        strokeWidth={1.5}
      />

      <text
        x={barX}
        y={114}
        fill="#7dd3fc"
        fontSize={10}
        fontFamily="var(--font-geist-mono), monospace"
      >
        Origen [n-1 .. 2n-2] → nuevo I ={" "}
        <tspan fill="#fbbf24" fontWeight={700}>
          {formatBigInt(hop.iAfter)}
        </tspan>
      </text>
    </svg>
  );
}

export function Day08Part2Viz({ datasets }: Day08Part2VizProps) {
  const baseId = useId();
  const [datasetKey, setDatasetKey] = useState<DatasetKey>(() =>
    datasets.example ? "example" : "input",
  );
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const rawData =
    datasetKey === "example"
      ? (datasets.example ?? datasets.input)
      : (datasets.input ?? datasets.example);

  const sim = useMemo(() => parseAndSimulatePart2(rawData), [rawData]);
  const inputSummary = useMemo(() => {
    if (!datasets.input) return null;
    const lines = datasets.input
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 3) return null;
    const seed = lines[0].split(": ")[1]?.trim() ?? "";
    const pwLen = Number.parseInt(lines[2].split(": ")[1]?.trim() ?? "", 10);
    if (!seed || !Number.isFinite(pwLen)) return null;
    return { seed, pwLen };
  }, [datasets.input]);

  const totalSteps = sim?.totalSteps ?? 0;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;

  useEffect(() => {
    if (!isActivePlaying || !sim) return;
    const cfg = SPEED_CONFIGS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        const next = Math.min(sim.totalSteps, prev + cfg.batchSize);
        if (next >= sim.totalSteps) {
          setIsPlaying(false);
        }
        return next;
      });
    }, cfg.intervalMs);
    return () => window.clearInterval(timer);
  }, [isActivePlaying, speed, sim]);

  if (!sim) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-slate-400">
        No se han podido cargar los datos de la Parte 2 del Día 08.
      </div>
    );
  }

  const activeEvent: TimelineEvent | null =
    cursor > 0 ? (sim.events[cursor - 1] ?? null) : null;

  const activeLetter: LetterTrace | null = activeEvent
    ? activeEvent.letter
    : null;

  const resolvedLettersCount = sim.letters.filter(
    (l) => cursor >= l.resolveStep,
  ).length;

  const activeHopCount = activeEvent
    ? activeEvent.kind === "hop"
      ? activeEvent.hopIndex + 1
      : activeEvent.letter.hops.length
    : 0;

  const activeHop: HopRecord | null =
    activeEvent?.kind === "hop"
      ? activeEvent.hop
      : activeEvent?.kind === "resolve"
        ? (activeEvent.letter.hops[activeEvent.letter.hops.length - 1] ?? null)
        : null;

  const currentI: bigint | null =
    activeEvent === null
      ? null
      : activeEvent.kind === "hop"
        ? activeEvent.hop.iAfter
        : BigInt(activeEvent.letter.finalSeedIndex);

  const activeCodeLine: number =
    activeEvent === null
      ? 0
      : activeEvent.kind === "hop"
        ? 3
        : 5;

  function handleDatasetChange(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setCursor(0);
    setIsPlaying(false);
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(totalSteps, prev + 1));
  }

  function handleNextLetter() {
    setIsPlaying(false);
    setCursor((prev) => {
      if (prev >= totalSteps) return totalSteps;
      const nextUnresolved = sim!.letters.find((l) => l.resolveStep > prev);
      return nextUnresolved ? nextUnresolved.resolveStep : totalSteps;
    });
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setCursor(totalSteps);
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
  }

  function handleSelectLetter(letter: LetterTrace) {
    setIsPlaying(false);
    setCursor(letter.resolveStep);
  }

  function handleSelectHop(letter: LetterTrace, hopIdx: number) {
    setIsPlaying(false);
    setCursor(letter.startStep + hopIdx);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Panel de controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        {/* Fila 1: Dataset + velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Seleccionar entrada"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1"
          >
            {datasets.example ? (
              <button
                type="button"
                aria-pressed={datasetKey === "example"}
                onClick={() => handleDatasetChange("example")}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === "example"
                    ? "bg-surface-elevated text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Ejemplo (abcde · 8 letras)
              </button>
            ) : null}
            {datasets.input ? (
              <button
                type="button"
                aria-pressed={datasetKey === "input"}
                onClick={() => handleDatasetChange("input")}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  datasetKey === "input"
                    ? "bg-surface-elevated text-foreground ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Sintético
                {inputSummary
                  ? ` (${inputSummary.seed} · ${inputSummary.pwLen} letras)`
                  : ""}
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Velocidad de animación"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            {(Object.keys(SPEED_CONFIGS) as SpeedKey[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={speed === key}
                onClick={() => setSpeed(key)}
                className={`rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                  speed === key
                    ? "bg-surface-elevated font-semibold text-code ring-1 ring-code/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {SPEED_CONFIGS[key].label}
              </button>
            ))}
          </div>
        </div>

        {/* Fila 2: Botones de reproducción + slots de contraseña clicables */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex min-h-9 min-w-24 items-center justify-center gap-1.5 rounded-xl bg-code px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true">
                {isActivePlaying ? "⏸" : isFinished ? "↻" : "▶"}
              </span>
              <span>
                {isActivePlaying
                  ? "Pausar"
                  : isFinished
                    ? "Repetir"
                    : "Iniciar"}
              </span>
            </button>

            <div className="inline-flex items-center rounded-xl border border-border/80 bg-background/60 p-0.5">
              <button
                type="button"
                onClick={handleStep}
                disabled={isFinished}
                className="inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg px-3 py-1 font-mono text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                +1 salto
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleNextLetter}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-star focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. letra
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleJumpEnd}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-surface-elevated hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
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

          {/* Slots interactivos de password[] */}
          <div
            role="group"
            aria-label="Letras de la contraseña"
            className="flex flex-wrap items-center gap-1"
          >
            {sim.letters.map((letter) => {
              const isResolved = cursor >= letter.resolveStep;
              const isCurrent = activeLetter?.letterIndex === letter.letterIndex;
              return (
                <button
                  key={letter.letterIndex}
                  type="button"
                  onClick={() => handleSelectLetter(letter)}
                  title={`Letra i=${letter.letterIndex}: ${letter.hops.length} saltos → '${letter.resolvedChar}'`}
                  className={`flex h-8 w-7 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-all focus-visible:outline-2 focus-visible:outline-code ${
                    isCurrent
                      ? isResolved
                        ? "border-star bg-star/25 text-star ring-1 ring-star/60"
                        : "border-sky-400 bg-sky-400/20 text-sky-200 ring-1 ring-sky-400/50"
                      : isResolved
                        ? "border-star/40 bg-star/10 text-star hover:bg-star/20"
                        : "border-border/70 bg-background/60 text-slate-500 hover:border-slate-500 hover:text-slate-300"
                  }`}
                >
                  {isResolved ? letter.resolvedChar : "•"}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fila 3: Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs tabular-nums">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              Progreso:{" "}
              <span className="font-semibold text-foreground">{cursor}</span> /{" "}
              {totalSteps} eventos ({resolvedLettersCount}/{sim.pwLen} letras)
            </label>
            <span className="text-slate-400">
              pw_start ={" "}
              <span className="font-semibold text-star">
                {formatBigInt(sim.pwStart)}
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
            Letra en curso (i)
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-sky-300">
              {activeLetter ? `i = ${activeLetter.letterIndex}` : "—"}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                activeLetter
                  ? "border-border bg-surface-elevated text-slate-300"
                  : "border-transparent bg-transparent text-transparent"
              }`}
              aria-hidden={!activeLetter}
            >
              {activeLetter
                ? activeEvent?.kind === "resolve"
                  ? `seed[${activeLetter.finalSeedIndex}] = '${activeLetter.resolvedChar}'`
                  : `salto ${activeHopCount}/${activeLetter.hops.length}`
                : "salto 0/0"}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {activeLetter
              ? `De I₀ = ${formatBigInt(activeLetter.initialI)} a la semilla en solo ${activeLetter.hops.length} saltos.`
              : "Pulsa Iniciar o +1 salto para rastrear hacia atrás."}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Índice actual I (while I &gt;= {sim.seed.length})
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span
              className={`truncate font-mono text-xl font-bold tabular-nums ${
                currentI !== null && currentI < BigInt(sim.seed.length)
                  ? "text-star"
                  : "text-code"
              }`}
            >
              {currentI !== null ? formatBigInt(currentI) : "—"}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {currentI === null
              ? `Cada salto reduce I a ~√(2·I): de 10¹⁴ a < ${sim.seed.length}.`
              : currentI < BigInt(sim.seed.length)
                ? `¡En rango de semilla! 0 <= ${currentI.toString()} < ${sim.seed.length}.`
                : `Todavía >= ${sim.seed.length}: sigue buscando bloque n con búsqueda binaria.`}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Contraseña (&quot;&quot;.join(password))
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span className="truncate font-mono text-xl font-bold tracking-wider text-star">
              {sim.letters
                .map((l) => (cursor >= l.resolveStep ? l.resolvedChar : "•"))
                .join("")}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {isFinished
              ? `Completada: ${sim.pwLen} letras resueltas sin construir la cadena.`
              : `${resolvedLettersCount} de ${sim.pwLen} letras decodificadas.`}
          </p>
        </div>
      </div>

      {/* Escena principal */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Columna izquierda: Cascada de colapso logarítmico + Espejo del salto */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex min-h-10 items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-foreground">
                  Cascada de rebobinado ·{" "}
                  <code className="font-mono text-code">
                    10¹⁴ → seed[I]
                  </code>
                </h3>
                <p className="text-xs text-slate-400">
                  Escala logarítmica: cada salto reduce{" "}
                  <span className="font-mono text-slate-300">I</span> al orden
                  de <span className="font-mono text-slate-300">√(2·I)</span>{" "}
                  hasta caer dentro de la semilla inicial.
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  activeLetter
                    ? "border-sky-400/35 bg-sky-400/10 text-sky-300"
                    : "border-border/60 bg-background/50 text-slate-500"
                }`}
              >
                {activeLetter ? `Letra i = ${activeLetter.letterIndex}` : "En espera"}
              </span>
            </div>

            <div className="flex h-[515px] flex-col justify-between rounded-xl border border-border/80 bg-[#0c120e] p-3">
              {!activeLetter ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center font-mono text-xs text-slate-400">
                  <span>
                    I₀ = {formatBigInt(sim.pwStart - ONE)} (imposible de construir
                    en memoria)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Pulsa Iniciar, +1 salto o haz clic en cualquier ficha • de
                    arriba para ver su cascada.
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 overflow-y-auto pr-0.5">
                  {/* Fila inicial I_0 */}
                  <div className="flex flex-col gap-1 rounded-lg border border-border/70 bg-surface/60 px-3 py-1.5 font-mono text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">
                        Inicio{" "}
                        <strong className="text-foreground">I₀</strong>
                      </span>
                      <span className="font-bold tabular-nums text-foreground">
                        {formatBigInt(activeLetter.initialI)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-background">
                      <div
                        className="h-full rounded-full bg-sky-400"
                        style={{
                          width: `${Math.max(4, (bigIntLog10(activeLetter.initialI) / sim.maxLog10) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Saltos */}
                  {activeLetter.hops.map((hop, idx) => {
                    const isReached = idx < activeHopCount;
                    const isCurrentHop =
                      activeEvent?.kind === "hop" &&
                      activeEvent.hopIndex === idx;
                    const pct = Math.max(
                      3,
                      (bigIntLog10(hop.iAfter) / sim.maxLog10) * 100,
                    );
                    const landedInSeed = hop.iAfter < BigInt(sim.seed.length);

                    return (
                      <button
                        key={hop.hopNumber}
                        type="button"
                        onClick={() => handleSelectHop(activeLetter, idx)}
                        className={`flex flex-col gap-1 rounded-lg border px-3 py-1.5 text-left font-mono text-xs transition-all ${
                          isCurrentHop
                            ? "border-code/60 bg-code/10 ring-1 ring-code/40"
                            : isReached
                              ? landedInSeed
                                ? "border-star/45 bg-star/10"
                                : "border-border/70 bg-surface/50 hover:bg-surface-elevated/60"
                              : "border-border/40 bg-background/40 opacity-35 hover:opacity-65"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 rounded bg-surface-elevated px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                              Salto {hop.hopNumber}
                            </span>
                            <span className="truncate text-[11px] tabular-nums text-slate-400">
                              n=<strong className="text-code">{formatBigInt(hop.n)}</strong>{" "}
                              · j={formatBigInt(hop.j)}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 font-bold tabular-nums ${
                              landedInSeed ? "text-star" : "text-foreground"
                            }`}
                          >
                            → {formatBigInt(hop.iAfter)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-background">
                          <div
                            className={`h-full rounded-full transition-all ${
                              landedInSeed
                                ? "bg-star"
                                : isCurrentHop
                                  ? "bg-code"
                                  : "bg-emerald-500/75"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Semilla destino (siempre fija en la base) */}
              <div className="mt-2 flex flex-col gap-2 rounded-xl border border-border/70 bg-surface/70 p-2.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-slate-400">
                    Semilla inicial{" "}
                    <code className="text-foreground">seed[0..{sim.seed.length - 1}]</code>
                  </span>
                  {activeLetter && activeEvent?.kind === "resolve" ? (
                    <span className="font-semibold text-star">
                      ✓ seed[{activeLetter.finalSeedIndex}] = &apos;
                      {activeLetter.resolvedChar}&apos;
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      esperando I &lt; {sim.seed.length}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {sim.seed.map((ch, idx) => {
                    const isHit =
                      activeLetter !== null &&
                      activeEvent?.kind === "resolve" &&
                      activeLetter.finalSeedIndex === idx;
                    const style = getLetterStyle(ch);
                    return (
                      <div
                        key={idx}
                        className={`flex w-10 flex-col items-center rounded-lg border py-1 font-mono transition-all ${
                          isHit
                            ? "border-star bg-star/25 text-star shadow-sm ring-2 ring-star/60"
                            : `${style.border} ${style.bg} ${style.text} ${
                                activeEvent?.kind === "resolve"
                                  ? "opacity-40"
                                  : ""
                              }`
                        }`}
                      >
                        <span className="text-sm font-bold">{ch}</span>
                        <span className="text-[9px] opacity-70">[{idx}]</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Espejo inverso del salto activo */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Reflexión inversa del salto{" "}
                {activeHop ? `#${activeHop.hopNumber}` : ""}
              </h3>
              <p className="text-xs text-slate-400">
                Como el bloque <span className="font-mono">n</span> se copió{" "}
                <strong>invertido</strong> desde{" "}
                <span className="font-mono">[n-1 .. 2n-2]</span>, el offset{" "}
                <span className="font-mono">j</span> se refleja en{" "}
                <span className="font-mono text-star">(2n - 2) - j</span>.
              </p>
            </div>
            <div className="flex h-[152px] items-center justify-center rounded-xl border border-border/80 bg-[#0c120e] p-2">
              {activeHop ? (
                <BackwardMirrorSvg hop={activeHop} />
              ) : (
                <div className="text-center font-mono text-xs text-slate-500">
                  Avanza al primer salto para ver la reflexión del bloque n.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Columna derecha: Búsqueda binaria + Traza de part2() + Tabla de letras */}
        <div className="flex flex-col gap-4">
          {/* Inspector de búsqueda binaria y cálculo del salto */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Cálculo del salto (búsqueda binaria)
                </h3>
                <p className="text-xs text-slate-400">
                  Encuentra el menor <span className="font-mono">n</span> tal
                  que <span className="font-mono">n(n+1)/2 &gt; k</span>.
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  activeHop
                    ? "border-code/40 bg-code/10 text-code"
                    : "border-border/60 bg-background/50 text-slate-500"
                }`}
              >
                {activeHop ? `${activeHop.bsIterations} iter. binarias` : "0 iter. binarias"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-xl border border-border/80 bg-[#0c120e] p-3 font-mono text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5">
                <span className="text-slate-400">I antes</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {activeHop ? formatBigInt(activeHop.iBefore) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5">
                <span className="text-slate-400">
                  k = I - {sim.seed.length}
                </span>
                <span className="font-semibold tabular-nums text-sky-300">
                  {activeHop ? formatBigInt(activeHop.k) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5">
                <span className="text-slate-400">n = low (bloque)</span>
                <span className="font-semibold tabular-nums text-code">
                  {activeHop ? formatBigInt(activeHop.n) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5">
                <span className="text-slate-400">
                  j = k - (n-1)·n//2
                </span>
                <span className="font-semibold tabular-nums text-emerald-300">
                  {activeHop ? formatBigInt(activeHop.j) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-slate-400">
                  I = (2·n - 2) - j
                </span>
                <span className="font-bold tabular-nums text-star">
                  {activeHop ? formatBigInt(activeHop.iAfter) : "—"}
                </span>
              </div>
            </div>

            {/* Traza sincronizada con solution.py part2() */}
            <div className="rounded-xl border border-border/80 bg-[#0c120e] p-3 font-mono text-[11px] leading-relaxed">
              <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-500">
                <span>Traza de part2() · solution.py</span>
                <span>en vivo</span>
              </div>
              {[
                {
                  id: 0,
                  code: `pw_start = ${sim.rawPwStart.toString()} + 100000000000000`,
                  accent: "text-slate-300",
                },
                {
                  id: 1,
                  code: `for i in range(${sim.pwLen}): I = (pw_start - 1) + i`,
                  accent: "text-sky-300",
                },
                {
                  id: 2,
                  code: `    while I >= len(seed):  # k = I - ${sim.seed.length}`,
                  accent: "text-amber-300",
                },
                {
                  id: 3,
                  code: `        # binaria → n = low; j = k - (n-1)*n//2`,
                  accent: "text-code",
                },
                {
                  id: 4,
                  code: `        I = (2*n - 2) - j`,
                  accent: "text-code",
                },
                {
                  id: 5,
                  code: `    password.append(seed[I])`,
                  accent: "text-star",
                },
              ].map((line) => {
                const isActive =
                  activeCodeLine === line.id ||
                  (activeCodeLine === 3 && line.id === 4);
                return (
                  <div
                    key={line.id}
                    className={`flex items-center gap-2 rounded-md px-2 py-0.5 transition-colors ${
                      isActive
                        ? "bg-surface-elevated font-semibold ring-1 ring-code/40"
                        : "opacity-55"
                    }`}
                  >
                    <span className="w-3 text-code">
                      {isActive ? "▸" : ""}
                    </span>
                    <code className={isActive ? line.accent : "text-slate-300"}>
                      {line.code}
                    </code>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabla resumen de letras */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold text-foreground">
                Letras decodificadas ({resolvedLettersCount} / {sim.pwLen})
              </h3>
              <span className="font-mono text-[11px] text-slate-400">
                clic para inspeccionar
              </span>
            </div>
            <div className="flex h-60 flex-col gap-1 overflow-y-auto pr-1">
              {sim.letters.map((letter) => {
                const isResolved = cursor >= letter.resolveStep;
                const isCurrent =
                  activeLetter?.letterIndex === letter.letterIndex;
                return (
                  <button
                    key={letter.letterIndex}
                    type="button"
                    onClick={() => handleSelectLetter(letter)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors ${
                      isCurrent
                        ? "border-star/50 bg-star/10 text-foreground"
                        : isResolved
                          ? "border-border/60 bg-background/50 text-slate-300 hover:bg-surface-elevated"
                          : "border-border/40 bg-background/30 text-slate-500 hover:bg-surface-elevated/40"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-8 font-semibold text-sky-300">
                        i={letter.letterIndex}
                      </span>
                      <span className="text-slate-400">
                        {letter.hops.length} saltos
                      </span>
                      <span className="text-slate-500">→</span>
                      <span className="text-slate-300">
                        seed[{letter.finalSeedIndex}]
                      </span>
                    </div>
                    <span
                      className={`font-bold ${
                        isResolved ? "text-star" : "text-slate-600"
                      }`}
                    >
                      {isResolved ? `'${letter.resolvedChar}'` : "•"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
