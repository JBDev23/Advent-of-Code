"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

interface Day04Part2VizProps {
  datasets: ChallengeDatasets;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";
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
  rgb: [number, number, number];
  softBg: string;
  textHex: string;
  borderHex: string;
}

interface Part2Attempt {
  L: number;
  valid: boolean;
  failColumn: number | null; // i where len(letras) > 1
  conflictColors: BarcodeColor[]; // the first two conflicting colors found
  checkedColumns: number; // how many columns i were evaluated before break/success
}

interface ColumnInspect {
  i: number;
  L: number;
  positions: number[];
  chars: string[];
  letras: BarcodeColor[];
  status: "ok" | "default" | "conflict";
  resolvedColor: BarcodeColor | null;
  firstConflictPos: number | null;
}

interface ParsedGiantBarcode {
  lineCount: number;
  previewLines: string[];
  chars: string[];
  wildcardCount: number;
  attempts: Part2Attempt[];
  winningL: number;
  winningIns: BarcodeColor[];
  winningDefaultMask: boolean[];
  defaultCount: number;
  colorCounts: Record<BarcodeColor, number>;
  maxFailI: number;
  totalColumnChecks: number;
}

const COLOR_ORDER: readonly BarcodeColor[] = ["r", "o", "y", "g", "b", "v"];

const COLOR_META: Record<BarcodeColor, ColorMeta> = {
  r: {
    code: "r",
    label: "R",
    name: "Rojo",
    hex: "#f43f5e",
    rgb: [244, 63, 94],
    softBg: "rgba(244, 63, 94, 0.18)",
    textHex: "#fda4af",
    borderHex: "rgba(244, 63, 94, 0.55)",
  },
  o: {
    code: "o",
    label: "O",
    name: "Naranja",
    hex: "#f97316",
    rgb: [249, 115, 22],
    softBg: "rgba(249, 115, 22, 0.18)",
    textHex: "#fdba74",
    borderHex: "rgba(249, 115, 22, 0.55)",
  },
  y: {
    code: "y",
    label: "Y",
    name: "Amarillo",
    hex: "#eab308",
    rgb: [234, 179, 8],
    softBg: "rgba(234, 179, 8, 0.18)",
    textHex: "#fde047",
    borderHex: "rgba(234, 179, 8, 0.55)",
  },
  g: {
    code: "g",
    label: "G",
    name: "Verde",
    hex: "#22c55e",
    rgb: [34, 197, 94],
    softBg: "rgba(34, 197, 94, 0.18)",
    textHex: "#86efac",
    borderHex: "rgba(34, 197, 94, 0.55)",
  },
  b: {
    code: "b",
    label: "B",
    name: "Azul",
    hex: "#3b82f6",
    rgb: [59, 130, 246],
    softBg: "rgba(59, 130, 246, 0.18)",
    textHex: "#93c5fd",
    borderHex: "rgba(59, 130, 246, 0.55)",
  },
  v: {
    code: "v",
    label: "V",
    name: "Violeta",
    hex: "#a855f7",
    rgb: [168, 85, 247],
    softBg: "rgba(168, 85, 247, 0.18)",
    textHex: "#d8b4fe",
    borderHex: "rgba(168, 85, 247, 0.55)",
  },
};

const EXAMPLE_SPEEDS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 650, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 220, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 75, batchSize: 1 },
  turbo: { label: "Turbo", intervalMs: 32, batchSize: 2 },
};

const INPUT_SPEEDS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 320, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 85, batchSize: 4 },
  "25x": { label: "25×", intervalMs: 30, batchSize: 24 },
  turbo: { label: "Turbo", intervalMs: 20, batchSize: 75 },
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");
const CANVAS_W = 760;
const CANVAS_H = 236;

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
 * Exact mirror of 2026/day04/solution.py -> part2(data)
 */
function parseGiantBarcode(raw: string | null): ParsedGiantBarcode {
  const emptyCounts: Record<BarcodeColor, number> = {
    r: 0,
    o: 0,
    y: 0,
    g: 0,
    b: 0,
    v: 0,
  };

  if (!raw) {
    return {
      lineCount: 0,
      previewLines: [],
      chars: [],
      wildcardCount: 0,
      attempts: [],
      winningL: 0,
      winningIns: [],
      winningDefaultMask: [],
      defaultCount: 0,
      colorCounts: emptyCounts,
      maxFailI: 0,
      totalColumnChecks: 0,
    };
  }

  const rawLines = raw
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const joined = rawLines.join("");
  const chars = Array.from(joined);
  let wildcardCount = 0;
  for (const ch of chars) {
    if (ch === "?") wildcardCount++;
  }

  const attempts: Part2Attempt[] = [];
  let winningL = chars.length;
  let winningIns: BarcodeColor[] = [];
  let winningDefaultMask: boolean[] = [];
  let maxFailI = 0;
  let totalColumnChecks = 0;

  for (let L = 1; L <= chars.length; L++) {
    const ins: BarcodeColor[] = [];
    const defaultMask: boolean[] = [];
    let failColumn: number | null = null;
    let conflictColors: BarcodeColor[] = [];
    let checkedColumns = 0;

    for (let i = 0; i < L; i++) {
      checkedColumns++;
      totalColumnChecks++;

      let first: BarcodeColor | null = null;
      let second: BarcodeColor | null = null;
      let j = i;
      while (j < chars.length) {
        const ch = chars[j];
        if (ch !== "?" && isBarcodeColor(ch)) {
          if (first === null) {
            first = ch;
          } else if (ch !== first) {
            second = ch;
            break;
          }
        }
        j += L;
      }

      if (second !== null && first !== null) {
        failColumn = i;
        conflictColors = [first, second];
        if (i > maxFailI) maxFailI = i;
        break;
      } else if (first !== null) {
        ins.push(first);
        defaultMask.push(false);
      } else {
        ins.push("r");
        defaultMask.push(true);
      }
    }

    const valid = ins.length === L;
    attempts.push({
      L,
      valid,
      failColumn,
      conflictColors,
      checkedColumns,
    });

    if (valid) {
      winningL = L;
      winningIns = ins;
      winningDefaultMask = defaultMask;
      break;
    }
  }

  const colorCounts: Record<BarcodeColor, number> = {
    r: 0,
    o: 0,
    y: 0,
    g: 0,
    b: 0,
    v: 0,
  };
  let defaultCount = 0;
  winningIns.forEach((c, idx) => {
    colorCounts[c]++;
    if (winningDefaultMask[idx]) defaultCount++;
  });

  return {
    lineCount: rawLines.length,
    previewLines: rawLines.slice(0, 6),
    chars,
    wildcardCount,
    attempts,
    winningL,
    winningIns,
    winningDefaultMask,
    defaultCount,
    colorCounts,
    maxFailI,
    totalColumnChecks,
  };
}

function inspectColumn(chars: string[], L: number, i: number): ColumnInspect {
  const positions: number[] = [];
  const colChars: string[] = [];
  const letrasSet = new Set<BarcodeColor>();
  let first: BarcodeColor | null = null;
  let firstConflictPos: number | null = null;

  let j = i;
  while (j < chars.length) {
    positions.push(j);
    const ch = chars[j];
    colChars.push(ch);
    if (ch !== "?" && isBarcodeColor(ch)) {
      letrasSet.add(ch);
      if (first === null) {
        first = ch;
      } else if (ch !== first && firstConflictPos === null) {
        firstConflictPos = j;
      }
    }
    j += L;
  }

  const letras = Array.from(letrasSet);
  if (letras.length > 1) {
    return {
      i,
      L,
      positions,
      chars: colChars,
      letras,
      status: "conflict",
      resolvedColor: null,
      firstConflictPos,
    };
  }
  if (letras.length === 1) {
    return {
      i,
      L,
      positions,
      chars: colChars,
      letras,
      status: "ok",
      resolvedColor: letras[0],
      firstConflictPos: null,
    };
  }
  return {
    i,
    L,
    positions,
    chars: colChars,
    letras: [],
    status: "default",
    resolvedColor: "r",
    firstConflictPos: null,
  };
}

function ColorChip({
  color,
  size = "sm",
  isDefault = false,
}: {
  color: BarcodeColor;
  size?: "xs" | "sm";
  isDefault?: boolean;
}) {
  const meta = COLOR_META[color];
  const sizeClass =
    size === "xs"
      ? "h-5 min-w-5 px-1 text-[10px]"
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

export function Day04Part2Viz({ datasets }: Day04Part2VizProps) {
  const baseId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>(
    datasets.example ? "example" : "input",
  );
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inspectedL, setInspectedL] = useState<number | null>(null);
  const [inspectedCol, setInspectedCol] = useState<number | null>(null);

  const activeRaw = datasetKey === "example" ? datasets.example : datasets.input;
  const parsed = useMemo(() => parseGiantBarcode(activeRaw), [activeRaw]);
  const inputCharCount = useMemo(
    () => (datasets.input ? datasets.input.replace(/\s+/g, "").length : 0),
    [datasets.input],
  );

  const totalSteps = parsed.attempts.length;
  const isFinished = totalSteps > 0 && cursor >= totalSteps;
  const isActivePlaying = isPlaying && !isFinished;
  const isSmall = parsed.chars.length <= 200;

  useEffect(() => {
    if (!isActivePlaying) return;

    const cfg = isSmall ? EXAMPLE_SPEEDS[speed] : INPUT_SPEEDS[speed];
    const timer = window.setInterval(() => {
      setCursor((prev) => Math.min(prev + cfg.batchSize, totalSteps));
    }, cfg.intervalMs);

    return () => window.clearInterval(timer);
  }, [isActivePlaying, isSmall, speed, totalSteps]);

  const isInspecting = inspectedL !== null;

  const activeAttempt: Part2Attempt | null = useMemo(() => {
    if (parsed.attempts.length === 0) return null;
    if (inspectedL !== null) {
      return parsed.attempts[inspectedL - 1] ?? parsed.attempts[0];
    }
    if (cursor === 0) return parsed.attempts[0];
    return (
      parsed.attempts[Math.min(cursor - 1, parsed.attempts.length - 1)] ?? null
    );
  }, [parsed.attempts, inspectedL, cursor]);

  const activeL = activeAttempt?.L ?? 1;
  const activeColIndex = useMemo(() => {
    if (!activeAttempt) return 0;
    if (inspectedCol !== null && inspectedCol < activeAttempt.L) {
      return inspectedCol;
    }
    if (activeAttempt.failColumn !== null) return activeAttempt.failColumn;
    return 0;
  }, [activeAttempt, inspectedCol]);

  const columnDetail = useMemo(() => {
    if (parsed.chars.length === 0 || !activeAttempt) return null;
    return inspectColumn(parsed.chars, activeAttempt.L, activeColIndex);
  }, [parsed.chars, activeAttempt, activeColIndex]);

  // Early-break distribution across tested attempts so far
  const breakDistribution = useMemo(() => {
    const upto = Math.min(cursor, parsed.attempts.length);
    const counts = new Map<number, number>();
    const maxBucket = Math.max(3, parsed.maxFailI);
    for (let i = 0; i <= maxBucket; i++) counts.set(i, 0);

    let failedCount = 0;
    let totalChecksSoFar = 0;
    for (let idx = 0; idx < upto; idx++) {
      const a = parsed.attempts[idx];
      totalChecksSoFar += a.checkedColumns;
      if (a.failColumn !== null) {
        failedCount++;
        counts.set(a.failColumn, (counts.get(a.failColumn) ?? 0) + 1);
      }
    }

    let peak = 1;
    for (const v of counts.values()) {
      if (v > peak) peak = v;
    }
    return { counts, peak, failedCount, totalChecksSoFar, maxBucket };
  }, [cursor, parsed.attempts, parsed.maxFailI]);

  // Recent attempts list (latest 80 attempts so DOM stays lightweight)
  const visibleAttempts = useMemo(() => {
    const upto = Math.min(cursor, parsed.attempts.length);
    const slice = parsed.attempts.slice(0, upto);
    const maxRows = 80;
    const trimmed = slice.length > maxRows;
    const items = trimmed ? slice.slice(-maxRows).reverse() : [...slice].reverse();
    return { items, totalTested: upto, trimmed };
  }, [cursor, parsed.attempts]);

  // Draw folded barcode matrix on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || parsed.chars.length === 0 || !activeAttempt) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(CANVAS_W * dpr);
    canvas.height = Math.round(CANVAS_H * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = "#0f1511";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const chars = parsed.chars;
    const N = chars.length;
    const L = activeAttempt.L;
    const rows = Math.ceil(N / L);

    const padX = 14;
    const padY = 12;
    const availW = CANVAS_W - padX * 2;
    const availH = CANVAS_H - padY * 2;

    if (L <= 48 && rows <= 72) {
      // Crisp tile grid mode (ideal for example.txt & small L)
      const cellW = Math.min(42, Math.max(4, availW / L));
      const cellH = Math.min(38, Math.max(2.5, availH / rows));
      const totalW = cellW * L;
      const totalH = cellH * rows;
      const startX = (CANVAS_W - totalW) / 2;
      const startY = (CANVAS_H - totalH) / 2;
      const gap = cellW >= 12 && cellH >= 10 ? 2 : 0.5;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < L; c++) {
          const j = r * L + c;
          const x = startX + c * cellW;
          const y = startY + r * cellH;
          const w = Math.max(1, cellW - gap);
          const h = Math.max(1, cellH - gap);

          if (j >= N) {
            ctx.fillStyle = "rgba(30, 41, 59, 0.28)";
            ctx.fillRect(x, y, w, h);
            continue;
          }

          const ch = chars[j];
          if (isBarcodeColor(ch)) {
            const meta = COLOR_META[ch];
            ctx.fillStyle = meta.hex;
            ctx.globalAlpha = 0.85;
            ctx.fillRect(x, y, w, h);
            ctx.globalAlpha = 1;

            if (w >= 16 && h >= 15) {
              ctx.fillStyle = "#0f1511";
              ctx.font = "700 11px ui-monospace, SFMono-Regular, monospace";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(meta.label, x + w / 2, y + h / 2 + 0.5);
            }
          } else {
            ctx.fillStyle = "rgba(51, 65, 85, 0.35)";
            ctx.fillRect(x, y, w, h);
            if (w >= 16 && h >= 15) {
              ctx.fillStyle = "#64748b";
              ctx.font = "600 10px ui-monospace, SFMono-Regular, monospace";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText("?", x + w / 2, y + h / 2 + 0.5);
            }
          }
        }
      }

      // Highlight inspected / failing column i
      const colX = startX + activeColIndex * cellW;
      ctx.strokeStyle =
        activeAttempt.valid || inspectedCol !== null
          ? "#38bdf8"
          : "#fb7185";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        colX - 1,
        startY - 2,
        Math.max(3, cellW - gap + 2),
        totalH + 4,
      );
    } else {
      // High-density raster mode (for 20,000-char giant barcode)
      const drawW = Math.floor(availW);
      const drawH = Math.floor(availH);
      const startX = padX;
      const startY = padY;

      const rowH = drawH / rows;
      const isConflict = !activeAttempt.valid && inspectedCol === null;

      // Render sampled pixel grid directly onto offscreen ImageData for instant 60fps
      const imgCanvas = document.createElement("canvas");
      imgCanvas.width = drawW;
      imgCanvas.height = drawH;
      const imgCtx = imgCanvas.getContext("2d");

      if (imgCtx) {
        const imgData = imgCtx.createImageData(drawW, drawH);
        const data = imgData.data;

        for (let py = 0; py < drawH; py++) {
          const r = Math.min(rows - 1, Math.floor((py / drawH) * rows));
          const rowStart = r * L;
          const isRowBorder =
            rowH >= 6 && Math.floor(((py + 1) / drawH) * rows) !== r;

          for (let px = 0; px < drawW; px++) {
            const c = Math.min(L - 1, Math.floor((px / drawW) * L));
            const j = rowStart + c;
            const offset = (py * drawW + px) * 4;

            if (isRowBorder) {
              data[offset] = 9;
              data[offset + 1] = 14;
              data[offset + 2] = 26;
              data[offset + 3] = 255;
              continue;
            }

            if (j >= N) {
              data[offset] = 15;
              data[offset + 1] = 23;
              data[offset + 2] = 42;
              data[offset + 3] = 255;
              continue;
            }

            const ch = chars[j];
            if (isBarcodeColor(ch)) {
              const [cr, cg, cb] = COLOR_META[ch].rgb;
              data[offset] = cr;
              data[offset + 1] = cg;
              data[offset + 2] = cb;
              data[offset + 3] = 230;
            } else {
              // Wildcard '?' shown as subtle dark slate
              data[offset] = 23;
              data[offset + 1] = 34;
              data[offset + 2] = 58;
              data[offset + 3] = 255;
            }
          }
        }

        imgCtx.putImageData(imgData, 0, 0);
        ctx.drawImage(imgCanvas, startX, startY, drawW, drawH);
      }

      // Highlight vertical laser beam for active column i
      const beamX = startX + (activeColIndex / Math.max(1, L)) * drawW;
      ctx.fillStyle = isConflict
        ? "rgba(251, 113, 133, 0.32)"
        : "rgba(56, 189, 248, 0.3)";
      ctx.fillRect(Math.max(startX, beamX - 2), startY - 3, 5, drawH + 6);
      ctx.strokeStyle = isConflict ? "#fb7185" : "#38bdf8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(beamX, startY - 4);
      ctx.lineTo(beamX, startY + drawH + 4);
      ctx.stroke();
    }

    ctx.restore();
  }, [parsed.chars, activeAttempt, activeColIndex, inspectedCol]);

  function handleCanvasClick(event: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas || !activeAttempt) return;

    const rect = canvas.getBoundingClientRect();
    const relX = ((event.clientX - rect.left) / rect.width) * CANVAS_W;
    const L = activeAttempt.L;
    const rows = Math.ceil(parsed.chars.length / L);
    const padX = 14;
    const availW = CANVAS_W - padX * 2;

    let col = 0;
    if (L <= 48 && rows <= 72) {
      const cellW = Math.min(42, Math.max(4, availW / L));
      const totalW = cellW * L;
      const startX = (CANVAS_W - totalW) / 2;
      col = Math.floor((relX - startX) / cellW);
    } else {
      col = Math.floor(((relX - padX) / availW) * L);
    }

    const clamped = Math.max(0, Math.min(L - 1, col));
    setIsPlaying(false);
    setInspectedCol(clamped);
  }

  function handleDatasetChange(nextKey: DatasetKey) {
    setDatasetKey(nextKey);
    setIsPlaying(false);
    setCursor(0);
    setInspectedL(null);
    setInspectedCol(null);
  }

  function handleTogglePlay() {
    setInspectedL(null);
    setInspectedCol(null);
    if (isFinished) {
      setCursor(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleStepForward() {
    setIsPlaying(false);
    setInspectedL(null);
    setInspectedCol(null);
    setCursor((prev) => Math.min(prev + 1, totalSteps));
  }

  function handleReset() {
    setIsPlaying(false);
    setCursor(0);
    setInspectedL(null);
    setInspectedCol(null);
  }

  function handleJumpEnd() {
    setIsPlaying(false);
    setInspectedL(null);
    setInspectedCol(null);
    setCursor(totalSteps);
  }

  const isSolvedInView = Boolean(
    activeAttempt?.valid && (isInspecting || isFinished),
  );
  const foldRowCount = activeAttempt
    ? Math.ceil(parsed.chars.length / activeAttempt.L)
    : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Barra de controles */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        {/* Fila 1: Dataset y fusión de líneas */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Conjunto de datos"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1 font-mono text-xs"
          >
            {(
              [
                {
                  key: "example" as const,
                  label: "example.txt (70 chars → L=16)",
                  disabled: !datasets.example,
                },
                {
                  key: "input" as const,
                  label: `Sintético (${NUMBER_FORMATTER.format(inputCharCount)} chars)`,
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
            <code className="text-slate-300">&quot;&quot;.join(data.split())</code>:{" "}
            {NUMBER_FORMATTER.format(parsed.lineCount)} líneas →{" "}
            <span className="font-semibold text-code">
              {NUMBER_FORMATTER.format(parsed.chars.length)}
            </span>{" "}
            barras continuas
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
              +1 periodo L
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={cursor === 0 && !isInspecting && inspectedCol === null}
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
                  {EXAMPLE_SPEEDS[key].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fila 3: Barra de progreso */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <label htmlFor={`${baseId}-progress`} className="text-slate-400">
              Periodos L probados:{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {NUMBER_FORMATTER.format(cursor)}
              </span>{" "}
              / {NUMBER_FORMATTER.format(totalSteps)}
            </label>
            <span className="text-slate-400 tabular-nums">
              Comprobaciones de columna:{" "}
              <span className="font-semibold text-sky-300">
                {NUMBER_FORMATTER.format(breakDistribution.totalChecksSoFar)}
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
            Periodo L evaluado
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                isSolvedInView
                  ? "text-star"
                  : cursor === 0 && !isInspecting
                    ? "text-slate-400"
                    : "text-rose-400"
              }`}
            >
              L = {NUMBER_FORMATTER.format(activeL)}
            </span>
            {isSolvedInView ? (
              <span className="rounded-full border border-code/40 bg-code/15 px-2 py-0.5 font-mono text-[11px] text-code">
                Mínimo ✓
              </span>
            ) : cursor > 0 || isInspecting ? (
              <span className="font-mono text-xs text-rose-300/90">
                break en i={activeAttempt?.failColumn}
              </span>
            ) : (
              <span className="font-mono text-xs text-slate-500">listo</span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Plegado en{" "}
            <span className="font-mono text-slate-200">
              {NUMBER_FORMATTER.format(activeL)} col ×{" "}
              {NUMBER_FORMATTER.format(foldRowCount)} filas
            </span>
            .
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Código gigante concatenado
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
              {NUMBER_FORMATTER.format(parsed.chars.length)}
            </span>
            <span className="font-mono text-xs text-slate-400">barras</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {NUMBER_FORMATTER.format(parsed.chars.length - parsed.wildcardCount)}{" "}
            colores conocidos ·{" "}
            {NUMBER_FORMATTER.format(parsed.wildcardCount)} comodines{" "}
            <code className="text-slate-300">?</code>.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Solución (len(ins))
          </p>
          <div className="mt-1 flex min-h-8 items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                isFinished ? "text-star" : "text-slate-500"
              }`}
            >
              {isFinished
                ? NUMBER_FORMATTER.format(parsed.winningL)
                : "Buscando…"}
            </span>
            {isFinished ? (
              <span className="font-mono text-xs text-amber-300/90">
                ({parsed.defaultCount} default &apos;r&apos;)
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {isFinished
              ? "Todas las columnas alinean en un único color."
              : "Cuando L alcance el periodo real, el mapa se alineará en rayas verticales."}
          </p>
        </div>
      </div>

      {/* Escenario principal: Mapa de plegado Canvas + Inspector de columna (izq) | Intentos & Cortes tempranos (der) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(19rem,1fr)]">
        {/* Panel izquierdo */}
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Mapa de plegado 2D ·{" "}
                <span className={isSolvedInView ? "text-code" : "text-sky-300"}>
                  ancho L = {NUMBER_FORMATTER.format(activeL)}
                </span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {isSolvedInView
                  ? "¡Alineado! Cada columna vertical tiene un único color. Pulsa en el mapa para inspeccionar cualquier columna i."
                  : "Mientras L no sea válido se ve ruido vertical; pulsa cualquier columna para inspeccionarla."}
              </p>
            </div>

            {isInspecting ? (
              <button
                type="button"
                onClick={() => {
                  setInspectedL(null);
                  setInspectedCol(null);
                }}
                className="rounded-lg border border-sky-400/40 bg-sky-400/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-400/20"
              >
                ← Volver a la reproducción
              </button>
            ) : null}
          </div>

          {/* Canvas de plegado con altura fija */}
          <div className="overflow-hidden rounded-xl border border-border/80 bg-background">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              role="img"
              aria-label={`Mapa de plegado del código gigante con periodo L igual a ${activeL}`}
              className="block h-[14.75rem] w-full cursor-crosshair"
            />
          </div>

          {/* Inspector de columna i (altura estable) */}
          {columnDetail ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-background/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-200">
                    Columna{" "}
                    <span className="text-sky-300">i = {columnDetail.i}</span>
                  </span>
                  <span className="text-[11px] text-slate-400">
                    ({NUMBER_FORMATTER.format(columnDetail.positions.length)}{" "}
                    posiciones · salto +{NUMBER_FORMATTER.format(activeL)})
                  </span>
                </div>

                {activeL > 1 ? (
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`${baseId}-col-slider`}
                      className="text-[11px] text-slate-400"
                    >
                      i:
                    </label>
                    <input
                      id={`${baseId}-col-slider`}
                      type="range"
                      min={0}
                      max={activeL - 1}
                      value={activeColIndex}
                      onChange={(e) => {
                        setIsPlaying(false);
                        setInspectedCol(Number(e.target.value));
                      }}
                      className="w-28 accent-sky-400"
                    />
                  </div>
                ) : null}
              </div>

              {/* Muestra de posiciones j = i, i+L, i+2L... */}
              <div className="flex min-h-[3.25rem] flex-nowrap items-center gap-1.5 overflow-x-auto px-0.5 py-1 [scrollbar-color:#3d5444_transparent] [scrollbar-width:thin]">
                {columnDetail.positions.slice(0, 18).map((pos, idx) => {
                  const ch = columnDetail.chars[idx];
                  const meta = isBarcodeColor(ch) ? COLOR_META[ch] : null;
                  const isConflictCell =
                    columnDetail.status === "conflict" &&
                    pos === columnDetail.firstConflictPos;

                  return (
                    <div
                      key={pos}
                      style={
                        meta
                          ? {
                              backgroundColor: meta.softBg,
                              borderColor: isConflictCell
                                ? "#fb7185"
                                : meta.borderHex,
                              color: meta.textHex,
                            }
                          : undefined
                      }
                      className={`flex h-10 min-w-[2.6rem] shrink-0 flex-col items-center justify-center rounded-md border px-1.5 font-mono ${
                        !meta
                          ? "border-dashed border-slate-700 bg-slate-900/70 text-slate-500"
                          : ""
                      } ${
                        isConflictCell
                          ? "ring-2 ring-rose-400/80 ring-offset-1 ring-offset-background"
                          : ""
                      }`}
                    >
                      <span className="text-xs font-bold uppercase">{ch}</span>
                      <span className="text-[9px] text-slate-400 tabular-nums">
                        j={pos}
                      </span>
                    </div>
                  );
                })}
                {columnDetail.positions.length > 18 ? (
                  <span className="shrink-0 px-2 font-mono text-[11px] text-slate-500">
                    +{NUMBER_FORMATTER.format(columnDetail.positions.length - 18)}{" "}
                    más…
                  </span>
                ) : null}
              </div>

              {/* Traza Python de la columna */}
              <div className="flex min-h-[2.2rem] flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface/80 px-3 py-1.5 font-mono text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                  <span>
                    <span className="text-slate-500">L=</span>
                    <span className="font-semibold text-foreground">
                      {activeL}
                    </span>
                  </span>
                  <span>
                    <span className="text-slate-500">i=</span>
                    <span className="font-semibold text-sky-300">
                      {columnDetail.i}
                    </span>
                  </span>
                  <span>
                    <span className="text-slate-500">letras=</span>
                    <span className="font-semibold text-foreground">
                      {`{${columnDetail.letras.map((c) => `'${c}'`).join(", ")}}`}
                    </span>
                  </span>
                </div>

                {columnDetail.status === "conflict" ? (
                  <span className="font-semibold text-rose-300">
                    len(letras) &gt; 1 → break
                  </span>
                ) : columnDetail.status === "default" ? (
                  <span className="text-amber-300">
                    letras vacío → ins[{columnDetail.i}] = &apos;r&apos;
                    (default)
                  </span>
                ) : (
                  <span className="font-semibold text-code">
                    ins[{columnDetail.i}] = &apos;{columnDetail.resolvedColor}
                    &apos; ✓
                  </span>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* Panel derecho: Registro de intentos L + Corte temprano */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Intentos de periodo L
              </h3>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {NUMBER_FORMATTER.format(visibleAttempts.totalTested)} /{" "}
                {NUMBER_FORMATTER.format(totalSteps)}
              </span>
            </div>

            <div className="h-[17rem] overflow-y-auto pr-0.5 [scrollbar-color:#3d5444_transparent] [scrollbar-width:thin]">
              {visibleAttempts.items.length === 0 ? (
                <p className="flex h-full items-center justify-center rounded-xl border border-dashed border-border/80 bg-background/40 px-4 text-center font-mono text-xs text-slate-500">
                  Pulsa Iniciar o +1 periodo L para ir descartando periodos
                  incompatibles hasta encontrar el mínimo.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {visibleAttempts.items.map((attempt) => {
                    const isCurrent = activeAttempt?.L === attempt.L;
                    return (
                      <button
                        key={attempt.L}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setInspectedL(attempt.L);
                          setInspectedCol(attempt.failColumn ?? 0);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left font-mono text-xs transition-colors ${
                          isCurrent
                            ? attempt.valid
                              ? "border-code/60 bg-code/10 text-foreground"
                              : "border-rose-500/60 bg-rose-500/10 text-rose-200"
                            : attempt.valid
                              ? "border-code/35 bg-code/5 text-code hover:border-code/60"
                              : "border-border/70 bg-background/40 text-slate-400 hover:border-slate-600"
                        }`}
                      >
                        <span className="shrink-0 whitespace-nowrap font-bold tabular-nums">
                          L = {NUMBER_FORMATTER.format(attempt.L)}
                        </span>
                        {attempt.valid ? (
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-code/20 px-2 py-0.5 text-[10px] font-semibold text-code">
                            len(ins) == {NUMBER_FORMATTER.format(attempt.L)} ✓
                          </span>
                        ) : (
                          <span className="shrink-0 whitespace-nowrap text-[11px] text-rose-300/90">
                            break i={attempt.failColumn} (
                            {attempt.conflictColors.join("≠")})
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {visibleAttempts.trimmed ? (
                    <p className="py-1 text-center font-mono text-[10px] text-slate-500">
                      Mostrando los últimos 80 de{" "}
                      {NUMBER_FORMATTER.format(visibleAttempts.totalTested)}{" "}
                      intentos.
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* Distribución de corte temprano */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                ¿En qué columna rompe el break?
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                por qué es tan rápido
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              {Array.from(
                { length: breakDistribution.maxBucket + 1 },
                (_, i) => {
                  const count = breakDistribution.counts.get(i) ?? 0;
                  const pct =
                    breakDistribution.failedCount > 0
                      ? (count / breakDistribution.peak) * 100
                      : 0;
                  const share =
                    breakDistribution.failedCount > 0
                      ? Math.round(
                          (count / breakDistribution.failedCount) * 100,
                        )
                      : 0;

                  return (
                    <div
                      key={`break-${i}`}
                      className="grid grid-cols-[3rem_1fr_5rem] items-center gap-2 font-mono text-[11px]"
                    >
                      <span className="text-slate-300 tabular-nums">
                        i = {i}
                      </span>
                      <div className="h-2.5 overflow-hidden rounded-full bg-background/80">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-rose-500/80 to-amber-400/80 transition-all duration-150"
                        />
                      </div>
                      <span className="text-right text-slate-400 tabular-nums">
                        {NUMBER_FORMATTER.format(count)}{" "}
                        <span className="text-slate-600">({share}%)</span>
                      </span>
                    </div>
                  );
                },
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Panel inferior: Patrón ganador ins[0..L-1] (siempre montado con altura estable) */}
      <div
        className={`min-h-[8rem] rounded-2xl border p-4 transition-colors ${
          isFinished
            ? "border-code/40 bg-surface"
            : "border-dashed border-border bg-surface/60"
        }`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              Instrucciones de la impresora (
              <code className="text-code">ins</code>)
            </h3>
            <p className="text-xs text-slate-400">
              {isFinished
                ? `Secuencia mínima de ${NUMBER_FORMATTER.format(parsed.winningL)} colores que reproduce las ${NUMBER_FORMATTER.format(parsed.chars.length)} barras al repetirse.`
                : "Se revelará cuando el algoritmo alcance el primer periodo L sin conflictos."}
            </p>
          </div>

          {isFinished ? (
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              {COLOR_ORDER.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background/60 px-2 py-0.5 text-slate-300 tabular-nums"
                >
                  <ColorChip color={c} size="xs" />
                  <span>{NUMBER_FORMATTER.format(parsed.colorCounts[c])}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {isFinished ? (
          parsed.winningL <= 64 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {parsed.winningIns.map((color, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setInspectedL(parsed.winningL);
                    setInspectedCol(idx);
                  }}
                  className={`flex flex-col items-center gap-0.5 rounded-lg p-0.5 transition-transform hover:scale-105 ${
                    activeL === parsed.winningL && activeColIndex === idx
                      ? "ring-2 ring-sky-400/70"
                      : ""
                  }`}
                >
                  <ColorChip
                    color={color}
                    size="sm"
                    isDefault={parsed.winningDefaultMask[idx]}
                  />
                  <span className="font-mono text-[9px] text-slate-500 tabular-nums">
                    {idx}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-1 [scrollbar-color:#3d5444_transparent] [scrollbar-width:thin]">
                {parsed.winningIns.slice(0, 60).map((color, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setInspectedL(parsed.winningL);
                      setInspectedCol(idx);
                    }}
                    className="shrink-0"
                  >
                    <ColorChip
                      color={color}
                      size="xs"
                      isDefault={parsed.winningDefaultMask[idx]}
                    />
                  </button>
                ))}
                <span className="shrink-0 px-2 font-mono text-xs text-slate-400">
                  … +{NUMBER_FORMATTER.format(parsed.winningL - 60)}{" "}
                  instrucciones más (pulsa el mapa superior para inspeccionar
                  cualquier columna 0..{NUMBER_FORMATTER.format(parsed.winningL - 1)}
                  )
                </span>
              </div>
            </div>
          )
        ) : (
          <div className="flex h-12 items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/40 font-mono text-xs text-slate-500">
            Esperando a completar la búsqueda de L…
          </div>
        )}
      </div>
    </div>
  );
}
