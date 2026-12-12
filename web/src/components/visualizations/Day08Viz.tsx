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

interface Day08VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
type LoopSubStep = "slice" | "reverse" | "extend";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

interface IterationRecord {
  n: number; // 1-based step number (n = 1, 2, ...)
  srcStart: number; // 0-based inclusive: n - 1
  srcEnd: number; // 0-based exclusive: (n - 1) + n
  dstStart: number; // 0-based inclusive: lenBefore
  dstEnd: number; // 0-based exclusive: lenAfter
  lenBefore: number;
  lenAfter: number;
  toCopy: string[];
  reversed: string[];
}

interface SimulationData {
  seed: string[];
  pwStart: number; // 1-based from puzzle input
  pwLen: number;
  threshold: number; // pwStart + pwLen (exact while condition: len <= threshold)
  iterations: IterationRecord[];
  finalChars: string[];
  charStepOrigin: number[]; // 0 = seed, k >= 1 = added in step k
  password: string;
  pwIdxStart: number; // 0-based inclusive: pwStart - 1
  pwIdxEnd: number; // 0-based exclusive: pwStart - 1 + pwLen
  phase1Steps: number; // iterations.length * 3
  totalSteps: number; // phase1Steps + 1 (extract step)
}

interface Snapshot {
  phase: "idle" | "loop" | "extract";
  iterationIndex: number; // 0-based into iterations[], or -1 if idle
  subStep: LoopSubStep | null;
  currentIter: IterationRecord | null;
  completedIterations: number;
  currentLen: number;
  currentN: number; // value of Python variable `n`
  whileConditionTrue: boolean;
  highlightSrcStart: number | null;
  highlightSrcEnd: number | null;
  highlightDstStart: number | null;
  highlightDstEnd: number | null;
  highlightPw: boolean;
}

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 650, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 185, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 55, batchSize: 3 },
  turbo: { label: "Turbo", intervalMs: 22, batchSize: 9 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

// Distinct, high-contrast colors per lowercase letter on dark surface
const LETTER_PALETTE: Record<
  string,
  { bg: string; border: string; text: string; hex: string }
> = {
  a: {
    bg: "bg-sky-500/20",
    border: "border-sky-400/50",
    text: "text-sky-200",
    hex: "#38bdf8",
  },
  b: {
    bg: "bg-emerald-500/20",
    border: "border-emerald-400/50",
    text: "text-emerald-200",
    hex: "#34d399",
  },
  c: {
    bg: "bg-amber-500/20",
    border: "border-amber-400/50",
    text: "text-amber-200",
    hex: "#fbbf24",
  },
  d: {
    bg: "bg-violet-500/20",
    border: "border-violet-400/50",
    text: "text-violet-200",
    hex: "#a78bfa",
  },
  e: {
    bg: "bg-rose-500/20",
    border: "border-rose-400/50",
    text: "text-rose-200",
    hex: "#fb7185",
  },
  f: {
    bg: "bg-cyan-500/20",
    border: "border-cyan-400/50",
    text: "text-cyan-200",
    hex: "#22d3ee",
  },
  h: {
    bg: "bg-fuchsia-500/20",
    border: "border-fuchsia-400/50",
    text: "text-fuchsia-200",
    hex: "#e879f9",
  },
  j: {
    bg: "bg-lime-500/20",
    border: "border-lime-400/50",
    text: "text-lime-200",
    hex: "#a3e635",
  },
  m: {
    bg: "bg-orange-500/20",
    border: "border-orange-400/50",
    text: "text-orange-200",
    hex: "#fb923c",
  },
  n: {
    bg: "bg-sky-500/20",
    border: "border-sky-400/50",
    text: "text-sky-200",
    hex: "#38bdf8",
  },
  r: {
    bg: "bg-rose-500/20",
    border: "border-rose-400/50",
    text: "text-rose-200",
    hex: "#fb7185",
  },
  s: {
    bg: "bg-emerald-500/20",
    border: "border-emerald-400/50",
    text: "text-emerald-200",
    hex: "#34d399",
  },
};

const FALLBACK_COLORS = [
  {
    bg: "bg-sky-500/20",
    border: "border-sky-400/50",
    text: "text-sky-200",
    hex: "#38bdf8",
  },
  {
    bg: "bg-emerald-500/20",
    border: "border-emerald-400/50",
    text: "text-emerald-200",
    hex: "#34d399",
  },
  {
    bg: "bg-amber-500/20",
    border: "border-amber-400/50",
    text: "text-amber-200",
    hex: "#fbbf24",
  },
  {
    bg: "bg-violet-500/20",
    border: "border-violet-400/50",
    text: "text-violet-200",
    hex: "#a78bfa",
  },
  {
    bg: "bg-rose-500/20",
    border: "border-rose-400/50",
    text: "text-rose-200",
    hex: "#fb7185",
  },
  {
    bg: "bg-cyan-500/20",
    border: "border-cyan-400/50",
    text: "text-cyan-200",
    hex: "#22d3ee",
  },
];

function getLetterStyle(ch: string) {
  const lower = ch.toLowerCase();
  if (LETTER_PALETTE[lower]) return LETTER_PALETTE[lower];
  const code = lower.charCodeAt(0) || 0;
  return FALLBACK_COLORS[code % FALLBACK_COLORS.length];
}

function parseAndSimulate(raw: string | null): SimulationData | null {
  if (!raw) return null;
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 3) return null;

  const seedStr = lines[0].split(": ")[1]?.trim() ?? "";
  const pwStart = Number.parseInt(lines[1].split(": ")[1]?.trim() ?? "", 10);
  const pwLen = Number.parseInt(lines[2].split(": ")[1]?.trim() ?? "", 10);

  if (!seedStr || !Number.isFinite(pwStart) || !Number.isFinite(pwLen)) {
    return null;
  }

  const seed = Array.from(seedStr);
  const exSeed = [...seed];
  const charStepOrigin: number[] = seed.map(() => 0);
  const threshold = pwStart + pwLen;
  const iterations: IterationRecord[] = [];

  let n = 1;
  // Exact mirror of 2026/day08/solution.py:
  // while len(ex_seed) <= (pw_start + pw_len):
  while (exSeed.length <= threshold && n <= 500) {
    const srcStart = n - 1;
    const srcEnd = srcStart + n;
    const toCopy = exSeed.slice(srcStart, srcEnd);
    const reversed = [...toCopy].reverse();
    const lenBefore = exSeed.length;
    exSeed.push(...reversed);
    for (let i = 0; i < reversed.length; i++) {
      charStepOrigin.push(n);
    }
    const lenAfter = exSeed.length;

    iterations.push({
      n,
      srcStart,
      srcEnd,
      dstStart: lenBefore,
      dstEnd: lenAfter,
      lenBefore,
      lenAfter,
      toCopy,
      reversed,
    });
    n += 1;
  }

  const pwIdxStart = pwStart - 1;
  const pwIdxEnd = pwIdxStart + pwLen;
  const password = exSeed.slice(pwIdxStart, pwIdxEnd).join("");
  const phase1Steps = iterations.length * 3;
  const totalSteps = phase1Steps + 1;

  return {
    seed,
    pwStart,
    pwLen,
    threshold,
    iterations,
    finalChars: exSeed,
    charStepOrigin,
    password,
    pwIdxStart,
    pwIdxEnd,
    phase1Steps,
    totalSteps,
  };
}

function getSnapshot(sim: SimulationData, cursor: number): Snapshot {
  if (cursor <= 0) {
    return {
      phase: "idle",
      iterationIndex: -1,
      subStep: null,
      currentIter: null,
      completedIterations: 0,
      currentLen: sim.seed.length,
      currentN: 1,
      whileConditionTrue: sim.seed.length <= sim.threshold,
      highlightSrcStart: null,
      highlightSrcEnd: null,
      highlightDstStart: null,
      highlightDstEnd: null,
      highlightPw: false,
    };
  }

  if (cursor > sim.phase1Steps) {
    const lastIter = sim.iterations[sim.iterations.length - 1] ?? null;
    return {
      phase: "extract",
      iterationIndex: sim.iterations.length - 1,
      subStep: null,
      currentIter: lastIter,
      completedIterations: sim.iterations.length,
      currentLen: sim.finalChars.length,
      currentN: sim.iterations.length + 1,
      whileConditionTrue: false,
      highlightSrcStart: null,
      highlightSrcEnd: null,
      highlightDstStart: null,
      highlightDstEnd: null,
      highlightPw: true,
    };
  }

  const zeroBased = cursor - 1;
  const iterationIndex = Math.floor(zeroBased / 3);
  const subIdx = zeroBased % 3;
  const subStep: LoopSubStep =
    subIdx === 0 ? "slice" : subIdx === 1 ? "reverse" : "extend";
  const iter = sim.iterations[iterationIndex];

  const isExtended = subStep === "extend";
  const currentLen = isExtended ? iter.lenAfter : iter.lenBefore;
  const completedIterations = isExtended ? iterationIndex + 1 : iterationIndex;
  const currentN = isExtended ? iter.n + 1 : iter.n;

  return {
    phase: "loop",
    iterationIndex,
    subStep,
    currentIter: iter,
    completedIterations,
    currentLen,
    currentN,
    whileConditionTrue: currentLen <= sim.threshold,
    highlightSrcStart: iter.srcStart,
    highlightSrcEnd: iter.srcEnd,
    highlightDstStart: isExtended ? iter.dstStart : null,
    highlightDstEnd: isExtended ? iter.dstEnd : null,
    highlightPw: false,
  };
}

/**
 * Compact overview canvas for large strings (e.g. real input with 1,548 chars)
 */
function TapeOverviewCanvas({
  sim,
  snapshot,
  inspectIndex,
  onSelectIndex,
}: {
  sim: SimulationData;
  snapshot: Snapshot;
  inspectIndex: number | null;
  onSelectIndex: (idx: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const totalCapacity = sim.finalChars.length;
  // Arrange cells in a clean grid (e.g., 64 columns)
  const cols = 64;
  const rows = Math.ceil(totalCapacity / cols);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width));
    const cellSize = Math.max(5, Math.floor((width - 16) / cols));
    const padX = Math.floor((width - cellSize * cols) / 2);
    const padY = 10;
    const height = padY * 2 + rows * cellSize;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const gap = cellSize >= 8 ? 1.5 : 1;
    const inner = Math.max(2, cellSize - gap);

    for (let i = 0; i < totalCapacity; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = padX + c * cellSize;
      const y = padY + r * cellSize;

      const isGenerated = i < snapshot.currentLen;
      const isSrc =
        snapshot.highlightSrcStart !== null &&
        snapshot.highlightSrcEnd !== null &&
        i >= snapshot.highlightSrcStart &&
        i < snapshot.highlightSrcEnd;
      const isDst =
        snapshot.highlightDstStart !== null &&
        snapshot.highlightDstEnd !== null &&
        i >= snapshot.highlightDstStart &&
        i < snapshot.highlightDstEnd;
      const isPw = i >= sim.pwIdxStart && i < sim.pwIdxEnd;
      const isThreshold = i === sim.threshold - 1;
      const isInspected = inspectIndex === i;

      if (!isGenerated) {
        if (isPw) {
          ctx.fillStyle = "rgba(251, 191, 36, 0.14)";
        } else {
          ctx.fillStyle = "rgba(34, 48, 76, 0.35)";
        }
        ctx.fillRect(x, y, inner, inner);
        if (isPw) {
          ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
          ctx.lineWidth = 0.75;
          ctx.strokeRect(x + 0.35, y + 0.35, inner - 0.7, inner - 0.7);
        }
        continue;
      }

      const style = getLetterStyle(sim.finalChars[i]);
      if (snapshot.highlightPw && isPw) {
        ctx.fillStyle = "#fbbf24";
      } else if (isDst) {
        ctx.fillStyle = "#34d399";
      } else if (isSrc) {
        ctx.fillStyle = "#38bdf8";
      } else {
        ctx.fillStyle = style.hex;
        ctx.globalAlpha = snapshot.highlightPw ? 0.28 : 0.65;
      }

      ctx.fillRect(x, y, inner, inner);
      ctx.globalAlpha = 1;

      if (isPw && !snapshot.highlightPw) {
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x + 0.5, y + 0.5, inner - 1, inner - 1);
      }

      if (isThreshold) {
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, inner, inner);
      }

      if (isInspected) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.strokeRect(x - 0.5, y - 0.5, inner + 1, inner + 1);
      }
    }
  }, [sim, snapshot, inspectIndex, cols, rows, totalCapacity]);

  function handleClick(e: MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width));
    const cellSize = Math.max(5, Math.floor((width - 16) / cols));
    const padX = Math.floor((width - cellSize * cols) / 2);
    const padY = 10;

    const clickX = e.clientX - rect.left - padX;
    const clickY = e.clientY - rect.top - padY;
    const c = Math.floor(clickX / cellSize);
    const r = Math.floor(clickY / cellSize);

    if (c < 0 || c >= cols || r < 0 || r >= rows) return;
    const idx = r * cols + c;
    if (idx >= 0 && idx < totalCapacity) {
      onSelectIndex(idx);
    }
  }

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      role="img"
      aria-label={`Mapa completo de la cadena ex_seed de ${totalCapacity} posiciones. Actualmente generadas ${snapshot.currentLen} letras.`}
      className="block w-full cursor-pointer rounded-xl border border-border/80 bg-[#0c120e]"
    />
  );
}

/**
 * SVG Inversion Mirror: shows to_copy -> to_copy.reverse() with crossing ribbons
 */
function InversionMirrorSvg({
  iter,
  subStep,
}: {
  iter: IterationRecord;
  subStep: LoopSubStep;
}) {
  const items = iter.toCopy;
  const count = items.length;
  const MAX_VISIBLE = 12;
  const isTruncated = count > MAX_VISIBLE;

  type DisplaySlot =
    | { kind: "char"; ch: string; origIdx: number; slotIdx: number }
    | { kind: "ellipsis"; slotIdx: number };

  const topSlots: DisplaySlot[] = [];
  const bottomSlots: DisplaySlot[] = [];

  if (!isTruncated) {
    for (let i = 0; i < count; i++) {
      topSlots.push({
        kind: "char",
        ch: items[i],
        origIdx: iter.srcStart + i,
        slotIdx: i,
      });
      bottomSlots.push({
        kind: "char",
        ch: iter.reversed[i],
        origIdx: iter.srcEnd - 1 - i,
        slotIdx: i,
      });
    }
  } else {
    const half = 5;
    for (let i = 0; i < half; i++) {
      topSlots.push({
        kind: "char",
        ch: items[i],
        origIdx: iter.srcStart + i,
        slotIdx: i,
      });
      bottomSlots.push({
        kind: "char",
        ch: iter.reversed[i],
        origIdx: iter.srcEnd - 1 - i,
        slotIdx: i,
      });
    }
    topSlots.push({ kind: "ellipsis", slotIdx: half });
    bottomSlots.push({ kind: "ellipsis", slotIdx: half });
    for (let i = 0; i < half; i++) {
      const realIdxTop = count - half + i;
      const realIdxBot = count - half + i;
      topSlots.push({
        kind: "char",
        ch: items[realIdxTop],
        origIdx: iter.srcStart + realIdxTop,
        slotIdx: half + 1 + i,
      });
      bottomSlots.push({
        kind: "char",
        ch: iter.reversed[realIdxBot],
        origIdx: iter.srcEnd - 1 - realIdxBot,
        slotIdx: half + 1 + i,
      });
    }
  }

  const slotCount = topSlots.length;
  // Constant viewBox so the SVG height never jumps as n grows
  const viewW = 456;
  const viewH = 152;
  const boxW = 28;
  const boxH = 28;
  const stepX = 34;
  const totalRowW = slotCount * stepX - 6;
  const startX = (viewW - totalRowW) / 2;
  const topY = 20;
  const bottomY = 104;

  const slotCenterX = (idx: number) => startX + idx * stepX + boxW / 2;
  const showReverse = subStep === "reverse" || subStep === "extend";
  const isExtended = subStep === "extend";

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="h-full w-full select-none"
      role="img"
      aria-label={`Espejo de inversión del paso ${iter.n}: ${count} letras`}
    >
      {/* Crossing ribbons */}
      {showReverse
        ? topSlots.map((slot, i) => {
            if (slot.kind !== "char") return null;
            const targetIdx = slotCount - 1 - i;
            const x1 = slotCenterX(i);
            const y1 = topY + boxH;
            const x2 = slotCenterX(targetIdx);
            const y2 = bottomY;
            const midY = (y1 + y2) / 2;
            const strokeColor = isExtended ? "#34d399" : "#38bdf8";
            return (
              <path
                key={`arc-${i}`}
                d={`M ${x1} ${y1} C ${x1} ${midY + 6}, ${x2} ${midY - 6}, ${x2} ${y2}`}
                fill="none"
                stroke={strokeColor}
                strokeWidth={1.6}
                strokeOpacity={0.55}
              />
            );
          })
        : null}

      {/* Top row: to_copy (source) */}
      <text
        x={12}
        y={12}
        fill="#7dd3fc"
        fontSize={9.5}
        fontFamily="var(--font-geist-mono), monospace"
      >
        to_copy = ex_seed[{iter.srcStart}:{iter.srcEnd}] ({count} letras)
      </text>
      {topSlots.map((slot, i) => {
        const x = startX + i * 34;
        if (slot.kind === "ellipsis") {
          return (
            <text
              key={`top-ell-${i}`}
              x={x + boxW / 2}
              y={topY + 19}
              textAnchor="middle"
              fill="#64748b"
              fontSize={13}
              fontFamily="var(--font-geist-mono), monospace"
            >
              …
            </text>
          );
        }
        return (
          <g key={`top-${i}`}>
            <rect
              x={x}
              y={topY}
              width={boxW}
              height={boxH}
              rx={6}
              fill="rgba(56, 189, 248, 0.16)"
              stroke="#38bdf8"
              strokeWidth={1.25}
            />
            <text
              x={x + boxW / 2}
              y={topY + 18}
              textAnchor="middle"
              fill="#e0f2fe"
              fontSize={13}
              fontWeight={700}
              fontFamily="var(--font-geist-mono), monospace"
            >
              {slot.ch}
            </text>
          </g>
        );
      })}

      {/* Center badge */}
      <g>
        <rect
          x={viewW / 2 - 58}
          y={62}
          width={116}
          height={22}
          rx={11}
          fill={showReverse ? "rgba(17, 25, 43, 0.95)" : "rgba(17, 25, 43, 0.7)"}
          stroke={
            isExtended
              ? "#34d399"
              : showReverse
                ? "#38bdf8"
                : "rgba(100, 116, 139, 0.45)"
          }
          strokeWidth={1}
        />
        <text
          x={viewW / 2}
          y={76}
          textAnchor="middle"
          fill={isExtended ? "#6ee7b7" : showReverse ? "#7dd3fc" : "#94a3b8"}
          fontSize={10}
          fontWeight={600}
          fontFamily="var(--font-geist-mono), monospace"
        >
          {isExtended
            ? "extend() ✓"
            : showReverse
              ? "⇄ .reverse()"
              : "esperando…"}
        </text>
      </g>

      {/* Bottom row: reversed */}
      {bottomSlots.map((slot, i) => {
        const x = startX + i * 34;
        if (slot.kind === "ellipsis") {
          return (
            <text
              key={`bot-ell-${i}`}
              x={x + boxW / 2}
              y={bottomY + 19}
              textAnchor="middle"
              fill="#64748b"
              fontSize={13}
              fontFamily="var(--font-geist-mono), monospace"
            >
              …
            </text>
          );
        }
        return (
          <g key={`bot-${i}`} opacity={showReverse ? 1 : 0.25}>
            <rect
              x={x}
              y={bottomY}
              width={boxW}
              height={boxH}
              rx={6}
              fill={
                isExtended
                  ? "rgba(52, 211, 153, 0.22)"
                  : "rgba(56, 189, 248, 0.12)"
              }
              stroke={isExtended ? "#34d399" : "#38bdf8"}
              strokeWidth={1.25}
            />
            <text
              x={x + boxW / 2}
              y={bottomY + 18}
              textAnchor="middle"
              fill={isExtended ? "#d1fae5" : "#e0f2fe"}
              fontSize={13}
              fontWeight={700}
              fontFamily="var(--font-geist-mono), monospace"
            >
              {showReverse ? slot.ch : "?"}
            </text>
          </g>
        );
      })}
      <text
        x={12}
        y={146}
        fill={isExtended ? "#6ee7b7" : "#94a3b8"}
        fontSize={9.5}
        fontFamily="var(--font-geist-mono), monospace"
      >
        {isExtended
          ? `añadido en ex_seed[${iter.dstStart}:${iter.dstEnd}]`
          : showReverse
            ? `listo para ex_seed.extend(to_copy) → len = ${iter.lenAfter}`
            : `paso ${iter.n}: pendiente de invertir`}
      </text>
    </svg>
  );
}

/**
 * SVG Growth Chart: plots len(ex_seed) over n against the while threshold (pw_start + pw_len)
 */
function WhileGrowthChart({
  sim,
  snapshot,
  onJumpToIteration,
}: {
  sim: SimulationData;
  snapshot: Snapshot;
  onJumpToIteration: (iterIdx: number) => void;
}) {
  const viewW = 520;
  const viewH = 148;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 26;
  const plotW = viewW - padL - padR;
  const plotH = viewH - padT - padB;

  const maxN = Math.max(1, sim.iterations.length);
  const maxLen = Math.max(sim.finalChars.length, sim.threshold + 1);

  const toX = (n: number) => padL + (n / maxN) * plotW;
  const toY = (len: number) => padT + plotH - (len / maxLen) * plotH;

  const thresholdY = toY(sim.threshold);

  // Build points: n=0 (seed) .. n=iterations.length
  const allPoints = useMemo(() => {
    const pts = [{ n: 0, len: sim.seed.length }];
    for (const it of sim.iterations) {
      pts.push({ n: it.n, len: it.lenAfter });
    }
    return pts;
  }, [sim]);

  const activeStepCount = snapshot.completedIterations;
  const activePoints = allPoints.slice(0, activeStepCount + 1);

  const fullPath = allPoints
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${toX(p.n).toFixed(1)} ${toY(p.len).toFixed(1)}`)
    .join(" ");

  const activePath = activePoints
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${toX(p.n).toFixed(1)} ${toY(p.len).toFixed(1)}`)
    .join(" ");

  const areaPath =
    activePoints.length > 1
      ? `${activePath} L ${toX(activePoints[activePoints.length - 1].n).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const currentPt = activePoints[activePoints.length - 1] ?? allPoints[0];

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label={`Gráfico de crecimiento cuadrático de len(ex_seed) hasta superar ${sim.threshold}. Actual: ${currentPt.len} en n=${currentPt.n}.`}
    >
      {/* Horizontal grid lines */}
      {[0, 0.5, 1].map((frac) => {
        const val = Math.round(maxLen * frac);
        const y = toY(val);
        return (
          <g key={frac}>
            <line
              x1={padL}
              y1={y}
              x2={viewW - padR}
              y2={y}
              stroke="rgba(34, 48, 76, 0.65)"
              strokeWidth={1}
            />
            <text
              x={padL - 6}
              y={y + 3}
              textAnchor="end"
              fill="#64748b"
              fontSize={9}
              fontFamily="var(--font-geist-mono), monospace"
            >
              {NUMBER_FORMATTER.format(val)}
            </text>
          </g>
        );
      })}

      {/* Ghost full curve */}
      <path
        d={fullPath}
        fill="none"
        stroke="rgba(148, 163, 184, 0.2)"
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />

      {/* Threshold line: pw_start + pw_len */}
      <line
        x1={padL}
        y1={thresholdY}
        x2={viewW - padR}
        y2={thresholdY}
        stroke="#fbbf24"
        strokeWidth={1.3}
        strokeDasharray="5 4"
      />
      <text
        x={padL + 6}
        y={Math.max(padT + 10, thresholdY - 5)}
        fill="#fbbf24"
        fontSize={9.5}
        fontWeight={600}
        fontFamily="var(--font-geist-mono), monospace"
      >
        meta: pw_start + pw_len = {NUMBER_FORMATTER.format(sim.threshold)}
      </text>

      {/* Active area & curve */}
      {areaPath ? (
        <path d={areaPath} fill="rgba(52, 211, 153, 0.14)" />
      ) : null}
      {activePoints.length > 1 ? (
        <path
          d={activePath}
          fill="none"
          stroke="#34d399"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      ) : null}

      {/* Clickable step dots (for smaller step counts or sampled) */}
      {sim.iterations.map((it, idx) => {
        const showDot =
          sim.iterations.length <= 20 ||
          idx === sim.iterations.length - 1 ||
          (idx + 1) % 5 === 0 ||
          idx === snapshot.iterationIndex;
        if (!showDot) return null;
        const reached = idx < activeStepCount;
        const isCurrent = idx === snapshot.iterationIndex;
        return (
          <circle
            key={it.n}
            cx={toX(it.n)}
            cy={toY(it.lenAfter)}
            r={isCurrent ? 4.5 : 2.8}
            fill={
              isCurrent
                ? "#fbbf24"
                : reached
                  ? "#34d399"
                  : "rgba(100, 116, 139, 0.4)"
            }
            stroke={isCurrent ? "#0f1511" : "none"}
            strokeWidth={1.5}
            className="cursor-pointer"
            onClick={() => onJumpToIteration(idx)}
          >
            <title>{`Paso ${it.n}: len = ${it.lenAfter} (+${it.n})`}</title>
          </circle>
        );
      })}

      {/* Current position marker */}
      <circle
        cx={toX(currentPt.n)}
        cy={toY(currentPt.len)}
        r={5}
        fill={currentPt.len > sim.threshold ? "#fbbf24" : "#34d399"}
        stroke="#0f1511"
        strokeWidth={1.5}
      />

      {/* X axis labels */}
      <text
        x={padL}
        y={viewH - 7}
        fill="#64748b"
        fontSize={9}
        fontFamily="var(--font-geist-mono), monospace"
      >
        n=0 ({sim.seed.length})
      </text>
      <text
        x={viewW - padR}
        y={viewH - 7}
        textAnchor="end"
        fill="#94a3b8"
        fontSize={9}
        fontFamily="var(--font-geist-mono), monospace"
      >
        n={maxN} ({NUMBER_FORMATTER.format(sim.finalChars.length)})
      </text>
    </svg>
  );
}

export function Day08Viz({ datasets }: Day08VizProps) {
  const baseId = useId();
  const [datasetKey, setDatasetKey] = useState<DatasetKey>(() =>
    datasets.example ? "example" : "input",
  );
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [inspectIndex, setInspectIndex] = useState<number | null>(null);

  const rawData =
    datasetKey === "example"
      ? (datasets.example ?? datasets.input)
      : (datasets.input ?? datasets.example);

  const sim = useMemo(() => parseAndSimulate(rawData), [rawData]);
  const inputSummary = useMemo(() => {
    if (!datasets.input) return null;
    const parsed = parseAndSimulate(datasets.input);
    if (!parsed) return null;
    return {
      seed: parsed.seed.join(""),
      steps: parsed.iterations.length,
    };
  }, [datasets.input]);

  const totalSteps = sim?.totalSteps ?? 0;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;

  // Playback timer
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

  const snapshot = useMemo(
    () => (sim ? getSnapshot(sim, cursor) : null),
    [sim, cursor],
  );
  const isCompactMode = (sim?.finalChars.length ?? 0) > 120;

  // Compute zoomed window indices for compact mode (synthetic dataset)
  const zoomedWindow = useMemo(() => {
    if (!sim || !snapshot || !isCompactMode) return null;
    const WINDOW_SIZE = 28;
    let focusStart = 0;
    let label = "Semilla inicial ex_seed[0..]";

    if (inspectIndex !== null) {
      focusStart = Math.max(0, inspectIndex - Math.floor(WINDOW_SIZE / 2));
      label = `Inspeccionando índice ${inspectIndex} (pos. ${inspectIndex + 1})`;
    } else if (snapshot.phase === "extract") {
      focusStart = Math.max(0, sim.pwIdxStart - 6);
      label = `Ventana de contraseña ex_seed[${sim.pwIdxStart}:${sim.pwIdxEnd}]`;
    } else if (snapshot.currentIter) {
      if (snapshot.subStep === "extend") {
        focusStart = Math.max(0, snapshot.currentIter.dstEnd - WINDOW_SIZE);
        label = `Cola recién extendida ex_seed[${snapshot.currentIter.dstStart}:${snapshot.currentIter.dstEnd}]`;
      } else {
        focusStart = Math.max(0, snapshot.currentIter.srcStart - 4);
        label = `Ventana origen to_copy = ex_seed[${snapshot.currentIter.srcStart}:${snapshot.currentIter.srcEnd}]`;
      }
    }

    const maxStart = Math.max(0, sim.finalChars.length - WINDOW_SIZE);
    const start = Math.min(focusStart, maxStart);
    const end = Math.min(sim.finalChars.length, start + WINDOW_SIZE);
    return { start, end, label };
  }, [isCompactMode, inspectIndex, snapshot, sim]);

  if (!sim || !snapshot) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-slate-400">
        No se han podido cargar los datos del Día 08.
      </div>
    );
  }

  function handleDatasetChange(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setCursor(0);
    setIsPlaying(false);
    setInspectIndex(null);
  }

  function handlePlayPause() {
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
      setInspectIndex(null);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleStep() {
    setIsPlaying(false);
    setCursor((prev) => Math.min(totalSteps, prev + 1));
  }

  function handleNextIteration() {
    setIsPlaying(false);
    setCursor((prev) => {
      if (prev >= totalSteps) return totalSteps;
      if (prev >= sim!.phase1Steps) return totalSteps;
      // Jump to the end ("extend") of the current or next iteration
      const nextExtend = (Math.floor(prev / 3) + 1) * 3;
      return Math.min(sim!.phase1Steps, nextExtend);
    });
  }

  function handleJumpPhase1() {
    setIsPlaying(false);
    setCursor(1);
    setInspectIndex(null);
  }

  function handleJumpPhase2() {
    setIsPlaying(false);
    setCursor(totalSteps);
    setInspectIndex(null);
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
    setInspectIndex(null);
  }

  function handleJumpToIteration(iterIdx: number) {
    setIsPlaying(false);
    setCursor((iterIdx + 1) * 3);
  }

  // Inspected character details
  const inspectedCharInfo =
    inspectIndex !== null && inspectIndex < sim.finalChars.length
      ? {
          idx: inspectIndex,
          pos1: inspectIndex + 1,
          ch: sim.finalChars[inspectIndex],
          originStep: sim.charStepOrigin[inspectIndex],
          isGenerated: inspectIndex < snapshot.currentLen,
          isInPassword:
            inspectIndex >= sim.pwIdxStart && inspectIndex < sim.pwIdxEnd,
        }
      : null;

  // Determine active Python line in the trace box
  const activeCodeLine: number =
    snapshot.phase === "idle"
      ? 0
      : snapshot.phase === "extract"
        ? 5
        : snapshot.subStep === "slice"
          ? 2
          : snapshot.subStep === "reverse"
            ? 3
            : 4;

  const stepButtonLabel =
    snapshot.phase === "idle"
      ? "+1 (slice)"
      : snapshot.phase === "extract"
        ? "Completado"
        : snapshot.subStep === "slice"
          ? "+1 (reverse)"
          : snapshot.subStep === "reverse"
            ? "+1 (extend)"
            : cursor === sim.phase1Steps
              ? "+1 (extraer)"
              : "+1 (sig. slice)";

  return (
    <div className="flex flex-col gap-5">
      {/* Panel de controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        {/* Fila 1: Dataset y velocidad */}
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
                Ejemplo (abcde · 11 pasos)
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
                  ? ` (${inputSummary.seed} · ${inputSummary.steps} pasos)`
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

        {/* Fila 2: Reproducción + Fases del algoritmo */}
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
                className="inline-flex min-h-8 w-32 items-center justify-center rounded-lg px-2 py-1 font-mono text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-code focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                {stepButtonLabel}
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleNextIteration}
                disabled={isFinished}
                className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-elevated hover:text-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sig. paso n
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-border/70" />
              <button
                type="button"
                onClick={handleJumpPhase2}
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

          {/* Fases del algoritmo */}
          <div
            role="group"
            aria-label="Fases del algoritmo"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            <button
              type="button"
              onClick={handleJumpPhase1}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                snapshot.phase !== "extract"
                  ? "bg-code/15 text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                  snapshot.phase === "extract"
                    ? "bg-code/20 text-code"
                    : "bg-code text-slate-950"
                }`}
              >
                {snapshot.phase === "extract" ? "✓" : "1"}
              </span>
              <span>while (extender)</span>
              <span className="min-w-10 text-right tabular-nums text-[11px] text-slate-400">
                {snapshot.completedIterations}/{sim.iterations.length}
              </span>
            </button>

            <span aria-hidden="true" className="px-0.5 text-slate-600">
              →
            </span>

            <button
              type="button"
              onClick={handleJumpPhase2}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                snapshot.phase === "extract"
                  ? "bg-star/15 text-foreground ring-1 ring-star/40"
                  : "text-slate-400 hover:bg-surface/60 hover:text-slate-200"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                  snapshot.phase === "extract"
                    ? "bg-star text-slate-950"
                    : "bg-surface-elevated text-slate-400"
                }`}
              >
                {snapshot.phase === "extract" ? "✓" : "2"}
              </span>
              <span>Extraer password</span>
            </button>
          </div>
        </div>

        {/* Fila 3: Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              Progreso:{" "}
              <span className="font-semibold text-foreground">
                {NUMBER_FORMATTER.format(cursor)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(totalSteps)} subpasos
            </label>
            <span className="text-slate-400">
              Seed{" "}
              <span className="font-semibold text-foreground">
                {sim.seed.join("")}
              </span>{" "}
              · start{" "}
              <span className="font-semibold text-star">{sim.pwStart}</span> ·
              len <span className="font-semibold text-star">{sim.pwLen}</span>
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
            Iteración actual (n)
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-sky-300">
              {snapshot.phase === "idle"
                ? "n = 1"
                : snapshot.phase === "extract"
                  ? `n = ${sim.iterations.length + 1}`
                  : `n = ${snapshot.currentIter?.n}`}
            </span>
            <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {snapshot.phase === "idle"
                ? "inicio"
                : snapshot.phase === "extract"
                  ? "fin bucle"
                  : snapshot.subStep === "slice"
                    ? "1/3 slice"
                    : snapshot.subStep === "reverse"
                      ? "2/3 reverse"
                      : "3/3 extend"}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {snapshot.phase === "idle"
              ? "Pulsa Iniciar o +1 para copiar la primera letra."
              : snapshot.phase === "extract"
                ? `Tras ${sim.iterations.length} iteraciones se sale del while.`
                : `Copia ${snapshot.currentIter?.n} letra${snapshot.currentIter?.n === 1 ? "" : "s"} desde índice ${snapshot.currentIter?.srcStart} (pos. ${snapshot.currentIter?.n}).`}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Condición while: len(ex_seed) &lt;= {NUMBER_FORMATTER.format(sim.threshold)}
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                snapshot.whileConditionTrue ? "text-code" : "text-star"
              }`}
            >
              {NUMBER_FORMATTER.format(snapshot.currentLen)}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              / {NUMBER_FORMATTER.format(sim.threshold + 1)} mín.
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                snapshot.whileConditionTrue
                  ? "border-code/40 bg-code/10 text-code"
                  : "border-star/40 bg-star/15 text-star"
              }`}
            >
              {snapshot.whileConditionTrue ? "True" : "False"}
            </span>
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {snapshot.whileConditionTrue
              ? `Faltan al menos ${NUMBER_FORMATTER.format(sim.threshold + 1 - snapshot.currentLen)} caracteres para salir.`
              : `Meta superada (${NUMBER_FORMATTER.format(snapshot.currentLen)} > ${NUMBER_FORMATTER.format(sim.threshold)}).`}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Contraseña (pos. {sim.pwStart}..{sim.pwStart + sim.pwLen - 1})
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            {snapshot.phase === "extract" ? (
              <span className="font-mono text-xl font-bold tracking-wider text-star">
                {sim.password}
              </span>
            ) : (
              <span className="font-mono text-xl font-bold tracking-widest text-slate-500">
                {"•".repeat(Math.min(sim.pwLen, 16))}
              </span>
            )}
          </div>
          <p className="mt-1 min-h-8 text-xs text-slate-400">
            {snapshot.phase === "extract"
              ? `Extraída con ex_seed[${sim.pwIdxStart}:${sim.pwIdxEnd}] (${sim.pwLen} letras).`
              : "Se extrae al finalizar el bucle while."}
          </p>
        </div>
      </div>

      {/* Escena principal: Cinta + Gráfico a la izquierda | Espejo de inversión + Traza a la derecha */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Columna izquierda */}
        <div className="flex flex-col gap-4">
          {/* Cinta de expansión ex_seed */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Cinta de expansión ·{" "}
                  <code className="font-mono text-code">ex_seed</code>
                </h3>
                <p className="text-xs text-slate-400">
                  {isCompactMode
                    ? `Mapa completo de ${NUMBER_FORMATTER.format(sim.finalChars.length)} posiciones (haz clic en cualquier celda para inspeccionarla).`
                    : "Cada ficha muestra su posición (1-indexada), ^ origen a copiar y v bloque recién añadido."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />^ origen
                </span>
                <span className="inline-flex items-center gap-1 text-code">
                  <span className="h-2 w-2 rounded-full bg-code" />v añadido
                </span>
                <span className="inline-flex items-center gap-1 text-star">
                  <span className="h-2 w-2 rounded-full bg-star" />
                  password
                </span>
              </div>
            </div>

            {!isCompactMode ? (
              /* Vista completa con fichas grandes para el ejemplo (71 chars) */
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-border/80 bg-[#0c120e] p-3">
                {sim.finalChars.map((ch, idx) => {
                  const isGenerated = idx < snapshot.currentLen;
                  const isSrc =
                    snapshot.highlightSrcStart !== null &&
                    snapshot.highlightSrcEnd !== null &&
                    idx >= snapshot.highlightSrcStart &&
                    idx < snapshot.highlightSrcEnd;
                  const isDst =
                    snapshot.highlightDstStart !== null &&
                    snapshot.highlightDstEnd !== null &&
                    idx >= snapshot.highlightDstStart &&
                    idx < snapshot.highlightDstEnd;
                  const isPw = idx >= sim.pwIdxStart && idx < sim.pwIdxEnd;
                  const isInspected = inspectIndex === idx;
                  const style = getLetterStyle(ch);

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setInspectIndex((prev) => (prev === idx ? null : idx))
                      }
                      className={`group relative flex w-8 flex-col items-center rounded-lg border py-1 font-mono transition-all focus-visible:outline-2 focus-visible:outline-code ${
                        !isGenerated
                          ? isPw
                            ? "border-dashed border-star/40 bg-star/5 text-slate-600"
                            : "border-border/40 bg-background/30 text-slate-700"
                          : snapshot.highlightPw && isPw
                            ? "border-star bg-star/25 text-star shadow-sm ring-1 ring-star/60"
                            : isDst
                              ? "border-code bg-code/20 text-emerald-100 ring-1 ring-code/50"
                              : isSrc
                                ? "border-sky-400 bg-sky-400/20 text-sky-100 ring-1 ring-sky-400/50"
                                : `${style.border} ${style.bg} ${style.text} ${snapshot.highlightPw ? "opacity-40" : ""}`
                      } ${isInspected ? "ring-2 ring-white" : ""}`}
                    >
                      <span className="h-3 text-[9px] leading-none font-bold">
                        {snapshot.highlightPw && isPw
                          ? "★"
                          : isSrc
                            ? "^"
                            : isDst
                              ? "v"
                              : ""}
                      </span>
                      <span className="text-xs font-bold leading-tight">
                        {isGenerated ? ch : "·"}
                      </span>
                      <span className="text-[8px] leading-none opacity-60">
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Vista dual para dataset grande: mapa compacto Canvas + ventana lupa */
              <div className="flex flex-col gap-3">
                <TapeOverviewCanvas
                  sim={sim}
                  snapshot={snapshot}
                  inspectIndex={inspectIndex}
                  onSelectIndex={(idx) => setInspectIndex(idx)}
                />

                {zoomedWindow ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-[#0c120e] p-3">
                    <div className="flex min-h-6 items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-semibold text-slate-300">
                        Lupa de cinta · {zoomedWindow.label}
                      </span>
                      {inspectIndex !== null ? (
                        <button
                          type="button"
                          onClick={() => setInspectIndex(null)}
                          className="shrink-0 rounded-md border border-star/40 bg-star/10 px-2 py-0.5 font-mono text-[10px] text-star hover:bg-star/20"
                        >
                          Seguimiento en vivo
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {Array.from(
                        { length: zoomedWindow.end - zoomedWindow.start },
                        (_, offset) => {
                          const idx = zoomedWindow.start + offset;
                          const ch = sim.finalChars[idx];
                          const isGenerated = idx < snapshot.currentLen;
                          const isSrc =
                            snapshot.highlightSrcStart !== null &&
                            snapshot.highlightSrcEnd !== null &&
                            idx >= snapshot.highlightSrcStart &&
                            idx < snapshot.highlightSrcEnd;
                          const isDst =
                            snapshot.highlightDstStart !== null &&
                            snapshot.highlightDstEnd !== null &&
                            idx >= snapshot.highlightDstStart &&
                            idx < snapshot.highlightDstEnd;
                          const isPw =
                            idx >= sim.pwIdxStart && idx < sim.pwIdxEnd;
                          const isInspected = inspectIndex === idx;
                          const style = getLetterStyle(ch);

                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setInspectIndex(idx)}
                              className={`flex w-9 flex-col items-center rounded-lg border py-1 font-mono transition-colors ${
                                !isGenerated
                                  ? isPw
                                    ? "border-dashed border-star/40 bg-star/5 text-slate-600"
                                    : "border-border/40 bg-background/30 text-slate-700"
                                  : snapshot.highlightPw && isPw
                                    ? "border-star bg-star/25 text-star ring-1 ring-star/50"
                                    : isDst
                                      ? "border-code bg-code/20 text-emerald-100"
                                      : isSrc
                                        ? "border-sky-400 bg-sky-400/20 text-sky-100"
                                        : `${style.border} ${style.bg} ${style.text}`
                              } ${isInspected ? "ring-2 ring-white" : ""}`}
                            >
                              <span className="h-2.5 text-[9px] leading-none font-bold">
                                {snapshot.highlightPw && isPw
                                  ? "★"
                                  : isSrc
                                    ? "^"
                                    : isDst
                                      ? "v"
                                      : ""}
                              </span>
                              <span className="text-xs font-bold leading-tight">
                                {isGenerated ? ch : "·"}
                              </span>
                              <span className="text-[8px] leading-none opacity-65">
                                {idx + 1}
                              </span>
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Barra fija de inspección de celda seleccionada */}
            <div className="flex min-h-9 items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface-elevated/60 px-3 py-1.5 font-mono text-xs">
              {inspectedCharInfo ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-background px-2 py-0.5 font-bold text-foreground">
                      &apos;{inspectedCharInfo.ch}&apos;
                    </span>
                    <span className="text-slate-300">
                      índice{" "}
                      <strong className="text-foreground">
                        {inspectedCharInfo.idx}
                      </strong>{" "}
                      (pos. {inspectedCharInfo.pos1})
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-sky-300">
                      {inspectedCharInfo.originStep === 0
                        ? "Origen: semilla inicial"
                        : `Creada en paso n = ${inspectedCharInfo.originStep}`}
                    </span>
                    {inspectedCharInfo.isInPassword ? (
                      <span className="rounded-full border border-star/40 bg-star/15 px-2 py-0.5 text-[10px] font-semibold text-star">
                        Parte de la contraseña
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectIndex(null)}
                    className="shrink-0 text-[11px] text-slate-400 hover:text-foreground"
                  >
                    Cerrar ✕
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Haz clic en cualquier celda de la cinta para inspeccionar su
                  índice y en qué paso se generó.
                </span>
              )}
            </div>
          </div>

          {/* Gráfico de condición del bucle while */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Crecimiento de{" "}
                  <code className="font-mono text-code">len(ex_seed)</code> vs
                  meta del <code className="font-mono text-star">while</code>
                </h3>
                <p className="text-xs text-slate-400">
                  Cada paso suma <span className="font-mono">+n</span> letras:
                  crecimiento cuadrático{" "}
                  <span className="font-mono text-slate-300">
                    {sim.seed.length} + n(n+1)/2
                  </span>
                  . Haz clic en cualquier punto para saltar a ese paso.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-border/80 bg-[#0c120e] p-2">
              <WhileGrowthChart
                sim={sim}
                snapshot={snapshot}
                onJumpToIteration={handleJumpToIteration}
              />
            </div>
          </div>
        </div>

        {/* Columna derecha */}
        <div className="flex flex-col gap-4">
          {/* Espejo de inversión / Extractor de contraseña */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex min-h-10 items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-foreground">
                  {snapshot.phase === "extract"
                    ? "Extracción final de contraseña"
                    : snapshot.currentIter
                      ? `Espejo de inversión · Paso n = ${snapshot.currentIter.n}`
                      : "Espejo de inversión"}
                </h3>
                <p className="truncate text-xs text-slate-400">
                  {snapshot.phase === "extract"
                    ? `Recorta ex_seed[${sim.pwIdxStart}:${sim.pwIdxEnd}] y une con "".join(...)`
                    : snapshot.currentIter
                      ? `to_copy = ex_seed[${snapshot.currentIter.srcStart}:${snapshot.currentIter.srcEnd}] → reverse() → extend()`
                      : "Visualiza en vivo cada línea del bucle while."}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-opacity ${
                  snapshot.phase === "extract"
                    ? "border-star/45 bg-star/15 text-star opacity-100"
                    : "border-transparent bg-transparent text-transparent opacity-0"
                }`}
                aria-hidden={snapshot.phase !== "extract"}
              >
                ★ Lista
              </span>
            </div>

            <div className="flex h-[186px] items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-[#0c120e] p-3">
              {snapshot.phase === "extract" ? (
                <div className="flex w-full flex-col items-center justify-center gap-2.5">
                  <p className="font-mono text-xs text-slate-400">
                    ex_seed[{sim.pwIdxStart} : {sim.pwIdxEnd}] →{" "}
                    <span className="text-star">{sim.pwLen} caracteres</span>
                  </p>
                  <div className="flex flex-wrap justify-center gap-1">
                    {Array.from(sim.password).map((ch, idx) => (
                      <div
                        key={idx}
                        className="flex w-7 flex-col items-center rounded-md border border-star/60 bg-star/15 py-1 font-mono shadow-sm"
                      >
                        <span className="text-xs font-bold text-star">
                          {ch}
                        </span>
                        <span className="text-[8px] text-amber-200/70">
                          {sim.pwStart + idx}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg border border-star/30 bg-star/10 px-3 py-1 font-mono text-xs text-star">
                    &quot;&quot;.join(paswword) ={" "}
                    <strong>&quot;{sim.password}&quot;</strong>
                  </div>
                </div>
              ) : snapshot.currentIter && snapshot.subStep ? (
                <InversionMirrorSvg
                  iter={snapshot.currentIter}
                  subStep={snapshot.subStep}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-center font-mono text-xs text-slate-400">
                  <span>ex_seed = {JSON.stringify(sim.seed)}</span>
                  <span className="text-[11px] text-slate-500">
                    n = 1 · len(ex_seed) = {sim.seed.length} &lt;={" "}
                    {sim.threshold}
                  </span>
                </div>
              )}
            </div>

            {/* Traza sincronizada con el código real de solution.py */}
            <div className="rounded-xl border border-border/80 bg-[#0c120e] p-3 font-mono text-[11px] leading-relaxed">
              <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-500">
                <span>Traza de part1() · solution.py</span>
                <span>en vivo</span>
              </div>
              {[
                {
                  id: 0,
                  code: `ex_seed = list("${sim.seed.join("")}"); n = 1`,
                  accent: "text-slate-300",
                },
                {
                  id: 1,
                  code: `while len(ex_seed) <= ${sim.threshold}:`,
                  accent: "text-amber-300",
                },
                {
                  id: 2,
                  code: `    to_copy = ex_seed[n - 1 : (n - 1) + n]`,
                  accent: "text-sky-300",
                },
                {
                  id: 3,
                  code: `    to_copy.reverse()`,
                  accent: "text-sky-200",
                },
                {
                  id: 4,
                  code: `    ex_seed.extend(to_copy); n += 1`,
                  accent: "text-code",
                },
                {
                  id: 5,
                  code: `return "".join(ex_seed[${sim.pwIdxStart} : ${sim.pwIdxEnd}])`,
                  accent: "text-star",
                },
              ].map((line) => {
                const isActive = activeCodeLine === line.id;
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

          {/* Historial de pasos (clicable) */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold text-foreground">
                Historial de iteraciones ({snapshot.completedIterations} /{" "}
                {sim.iterations.length})
              </h3>
              <span className="font-mono text-[11px] text-slate-400">
                clic para saltar
              </span>
            </div>

            <div className="h-60 overflow-y-auto pr-1">
              {snapshot.completedIterations === 0 && !snapshot.currentIter ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 px-3 text-center font-mono text-xs text-slate-500">
                  Aún no se ha ejecutado ningún paso del bucle.
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {sim.iterations
                    .slice(
                      0,
                      Math.max(
                        snapshot.completedIterations,
                        snapshot.iterationIndex + 1,
                      ),
                    )
                    .reverse()
                    .map((it) => {
                      const isCurrent = snapshot.iterationIndex === it.n - 1;
                      const preview =
                        it.reversed.length > 10
                          ? `${it.reversed.slice(0, 5).join("")}…${it.reversed.slice(-4).join("")}`
                          : it.reversed.join("");
                      return (
                        <button
                          key={it.n}
                          type="button"
                          onClick={() => handleJumpToIteration(it.n - 1)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors ${
                            isCurrent
                              ? "border-code/50 bg-code/10 text-foreground"
                              : "border-border/60 bg-background/50 text-slate-300 hover:bg-surface-elevated"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-11 font-semibold tabular-nums text-sky-300">
                              n={it.n}
                            </span>
                            <span className="tabular-nums text-slate-400">
                              [{it.srcStart}:{it.srcEnd}]
                            </span>
                            <span className="text-code">+{preview}</span>
                          </div>
                          <span className="tabular-nums text-slate-400">
                            len {NUMBER_FORMATTER.format(it.lenAfter)}
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
