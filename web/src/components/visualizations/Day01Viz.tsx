"use client";

import { useEffect, useId, useMemo, useState } from "react";
import type { ChallengeDatasets } from "@/lib/challenges";

export type Day01VizMode = "most" | "least";

interface Day01VizProps {
  datasets: ChallengeDatasets;
  mode: Day01VizMode;
}

type DatasetKey = "example" | "input";
type SpeedKey = "1x" | "4x" | "25x" | "turbo";

interface SpeedConfig {
  label: string;
  intervalMs: number;
  batchSize: number;
}

const SPEED_CONFIGS: Record<SpeedKey, SpeedConfig> = {
  "1x": { label: "1×", intervalMs: 550, batchSize: 1 },
  "4x": { label: "4×", intervalMs: 140, batchSize: 1 },
  "25x": { label: "25×", intervalMs: 36, batchSize: 2 },
  turbo: { label: "Turbo", intervalMs: 24, batchSize: 18 },
};

const CARGO_SLOTS: Record<
  Day01VizMode,
  readonly { rank: number; name: string; short: string }[]
> = {
  most: [
    { rank: 1, name: "Gizmos", short: "Vagón 1" },
    { rank: 2, name: "Contraptions", short: "Vagón 2" },
    { rank: 3, name: "Apparatuses", short: "Vagón 3" },
  ],
  least: [
    { rank: 1, name: "Thingamabobs", short: "Vagón 4" },
    { rank: 2, name: "Thingamajigs", short: "Vagón 5" },
    { rank: 3, name: "Screws", short: "Vagón 6" },
  ],
};

const NUMBER_FORMATTER = new Intl.NumberFormat("es-ES");

function parseIds(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function Day01Viz({ datasets, mode }: Day01VizProps) {
  const baseId = useId();
  const isLeast = mode === "least";
  const cargoSlots = CARGO_SLOTS[mode];

  const exampleIds = useMemo(() => parseIds(datasets.example), [datasets.example]);
  const realIds = useMemo(() => parseIds(datasets.input), [datasets.input]);

  const [datasetKey, setDatasetKey] = useState<DatasetKey>(
    exampleIds.length > 0 ? "example" : "input",
  );
  const [speed, setSpeed] = useState<SpeedKey>("1x");
  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const items = datasetKey === "example" ? exampleIds : realIds;
  const total = items.length;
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

  // Compute frequency table up to current cursor
  const { sortedCounts, uniqueCount, globalMaxCount, top3, product } =
    useMemo(() => {
      const counts = new Map<string, number>();
      let maxFound = 1;

      for (let i = 0; i < cursor; i++) {
        const id = items[i];
        const nextCount = (counts.get(id) ?? 0) + 1;
        counts.set(id, nextCount);
        if (nextCount > maxFound) {
          maxFound = nextCount;
        }
      }

      const sorted = Array.from(counts.entries()).sort((a, b) => {
        if (a[1] !== b[1]) {
          return isLeast ? a[1] - b[1] : b[1] - a[1];
        }
        return Number(a[0]) - Number(b[0]);
      });

      const leaders = sorted.slice(0, 3);
      const prod =
        leaders.length === 3
          ? Number(leaders[0][0]) *
            Number(leaders[1][0]) *
            Number(leaders[2][0])
          : null;

      return {
        sortedCounts: sorted,
        uniqueCount: counts.size,
        globalMaxCount: maxFound,
        top3: leaders,
        product: prod,
      };
    }, [items, cursor, isLeast]);

  const lastScannedId = cursor > 0 ? items[cursor - 1] : null;
  const lastScannedRank = lastScannedId
    ? sortedCounts.findIndex(([id]) => id === lastScannedId) + 1
    : null;
  const lastScannedCount =
    lastScannedId && lastScannedRank && lastScannedRank > 0
      ? sortedCounts[lastScannedRank - 1][1]
      : null;

  const isLastInTop3 = lastScannedRank !== null && lastScannedRank <= 3;

  // Visible slice of ranking
  const maxRows = datasetKey === "example" ? 6 : 10;
  const visibleRanking = sortedCounts.slice(0, maxRows);

  // Conveyor belt window: 3 already-scanned on left, 1 active in center, 4 upcoming on right
  const scannedLeft = useMemo(() => {
    const start = Math.max(0, cursor - 4);
    const end = Math.max(0, cursor - 1);
    return items.slice(start, end).map((id, idx) => ({
      index: start + idx,
      id,
    }));
  }, [items, cursor]);

  const upcomingRight = useMemo(() => {
    const end = Math.min(total, cursor + 4);
    return items.slice(cursor, end).map((id, idx) => ({
      index: cursor + idx,
      id,
    }));
  }, [items, cursor, total]);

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

  return (
    <div className="overflow-clip rounded-2xl border border-border bg-surface [contain:layout_style]">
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
              disabled={exampleIds.length === 0}
              className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "example"
                  ? "bg-surface-elevated text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Ejemplo ({exampleIds.length})
            </button>
            <button
              type="button"
              aria-pressed={datasetKey === "input"}
              onClick={() => handleSelectDataset("input")}
              disabled={realIds.length === 0}
              className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code ${
                datasetKey === "input"
                  ? "bg-surface-elevated text-foreground ring-1 ring-code/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sintético ({NUMBER_FORMATTER.format(realIds.length)})
            </button>
          </div>

          {/* Controles de reproducción */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex min-h-9 min-w-[6.25rem] items-center justify-center gap-1.5 rounded-xl bg-code px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
            >
              <span aria-hidden="true" className="inline-block w-3 text-center">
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
              +1 caja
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
            <div className="flex items-center justify-between gap-2 font-mono text-xs tabular-nums">
              <label htmlFor={`${baseId}-progress`} className="text-slate-300">
                Cajas escaneadas:{" "}
                <span className="font-semibold text-foreground">
                  {NUMBER_FORMATTER.format(cursor)}
                </span>{" "}
                / {NUMBER_FORMATTER.format(total)}
              </label>
              <span className="whitespace-nowrap text-slate-400">
                {NUMBER_FORMATTER.format(uniqueCount)} IDs únicos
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
            aria-label="Velocidad de escaneo"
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
        {/* ZONA 1: Cinta transportadora + Escáner láser */}
        <div className="rounded-2xl border border-border/80 bg-[#121a15] p-4">
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isActivePlaying
                    ? "bg-code shadow-[0_0_8px_#34d399]"
                    : isFinished
                      ? "bg-star shadow-[0_0_8px_#fbbf24]"
                      : "bg-slate-500"
                }`}
              />
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                1. Cinta de carga y escáner de IDs
              </h3>
            </div>
            <p className="min-h-4 font-mono text-xs tabular-nums text-slate-400 sm:whitespace-nowrap">
              {lastScannedId ? (
                <>
                  Última lectura:{" "}
                  <span
                    className={`font-semibold ${
                      isLastInTop3 ? "text-star" : "text-code"
                    }`}
                  >
                    ID #{lastScannedId}
                  </span>{" "}
                  ({lastScannedCount}{" "}
                  {lastScannedCount === 1 ? "vez" : "veces"} · #{lastScannedRank})
                </>
              ) : (
                "En espera · pulsa Iniciar o +1 caja"
              )}
            </p>
          </div>

          {/* Pista de la cinta */}
          <div className="relative overflow-clip rounded-xl border border-border/70 bg-background/80 px-3 pt-10 pb-4">
            {/* Arco escáner central */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-24 -translate-x-1/2 border-x border-code/40 bg-code/5"
            >
              <div className="mx-auto mt-2 w-fit rounded bg-code/20 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-code">
                ESCÁNER
              </div>
              <div
                className={`mx-auto h-full w-0.5 bg-gradient-to-b from-code via-code/60 to-transparent ${
                  isActivePlaying ? "scanner-beam-active" : "opacity-50"
                }`}
              />
            </div>

            {/* Cajas sobre la cinta */}
            <div className="relative z-20 grid grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)] items-center gap-3">
              {/* Ya escaneadas (izquierda) */}
              <div className="flex h-16 items-center justify-end gap-2 overflow-clip">
                {scannedLeft.length === 0 ? (
                  <span className="whitespace-nowrap font-mono text-[11px] text-slate-600">
                    Escaneadas ←
                  </span>
                ) : (
                  scannedLeft.map((crate) => (
                    <div
                      key={`left-${crate.index}`}
                      className="flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-border/70 bg-surface/80 font-mono tabular-nums opacity-60"
                    >
                      <span className="whitespace-nowrap text-[9px] text-slate-500">
                        #{crate.index + 1}
                      </span>
                      <span className="whitespace-nowrap text-xs font-semibold text-slate-300">
                        {crate.id}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {/* Caja actual bajo el escáner */}
              <div className="flex h-16 w-24 items-center justify-center">
                {lastScannedId ? (
                  <div
                    className={`flex h-16 w-20 flex-col items-center justify-center rounded-xl border-2 px-1 font-mono tabular-nums shadow-lg transition-colors ${
                      isLastInTop3
                        ? "border-star bg-star/15 text-star shadow-star/15"
                        : "border-code bg-code/15 text-code shadow-code/15"
                    }`}
                  >
                    <span className="whitespace-nowrap text-[10px] opacity-80">
                      CAJA #{cursor}
                    </span>
                    <span className="whitespace-nowrap text-base font-bold leading-tight">
                      {lastScannedId}
                    </span>
                    <span className="whitespace-nowrap text-[10px] opacity-90">
                      ×{lastScannedCount}
                    </span>
                  </div>
                ) : (
                  <div className="flex h-16 w-20 flex-col items-center justify-center rounded-xl border border-dashed border-code/40 bg-code/5 font-mono text-[11px] text-slate-400">
                    <span>LISTO</span>
                  </div>
                )}
              </div>

              {/* Pendientes (derecha) */}
              <div className="flex h-16 items-center justify-start gap-2 overflow-clip">
                {upcomingRight.length === 0 ? (
                  <span className="whitespace-nowrap font-mono text-[11px] text-star">
                    ✓ Inventario completo
                  </span>
                ) : (
                  upcomingRight.map((crate) => (
                    <div
                      key={`right-${crate.index}`}
                      className="flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-amber-900/50 bg-[#202d25] font-mono tabular-nums shadow-sm"
                    >
                      <span className="whitespace-nowrap text-[9px] text-slate-500">
                        #{crate.index + 1}
                      </span>
                      <span className="whitespace-nowrap text-xs font-semibold text-slate-200">
                        {crate.id}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Superficie móvil de la cinta */}
            <div
              aria-hidden="true"
              className={`conveyor-belt mt-3 h-3 w-full rounded-full border border-border/80 ${
                isActivePlaying ? "conveyor-belt-moving" : ""
              }`}
            />
          </div>
        </div>

        {/* ZONA 2: Clasificador de frecuencias en vivo */}
        <div className="rounded-2xl border border-border/80 bg-[#121a15] p-4">
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              {isLeast
                ? "2. Clasificador de piezas escasas en vivo (menor → mayor)"
                : "2. Clasificador de frecuencias en vivo (mayor → menor)"}
            </h3>
            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-400">
              {datasetKey === "input" && uniqueCount > maxRows
                ? isLeast
                  ? `${maxRows} menos frecuentes de ${NUMBER_FORMATTER.format(uniqueCount)}`
                  : `Top ${maxRows} de ${NUMBER_FORMATTER.format(uniqueCount)} IDs`
                : `${NUMBER_FORMATTER.format(uniqueCount)} IDs contabilizados`}
            </span>
          </div>

          <div className="grid">
            <ol className="col-start-1 row-start-1 space-y-2">
              {Array.from({ length: maxRows }, (_, index) => {
                const entry = visibleRanking[index];
                const rank = index + 1;
                const isTop3 = rank <= 3;
                const cargoInfo = isTop3 ? cargoSlots[index] : null;

                if (!entry) {
                  return (
                    <li
                      key={`slot-${rank}`}
                      aria-hidden={visibleRanking.length === 0 ? true : undefined}
                      className={`grid h-11 grid-cols-[2.75rem_4.75rem_minmax(0,1fr)_5.75rem] items-center gap-2.5 rounded-xl border border-dashed px-3 transition-colors sm:grid-cols-[2.75rem_5.25rem_minmax(0,1fr)_7.5rem] ${
                        isTop3
                          ? "border-star/20 bg-star/[0.02]"
                          : "border-border/40 bg-surface/25"
                      }`}
                    >
                      <span
                        className={`whitespace-nowrap font-mono text-xs font-bold tabular-nums ${
                          isTop3 ? "text-star/40" : "text-slate-600"
                        }`}
                      >
                        {isTop3 ? `★ #${rank}` : `#${rank}`}
                      </span>
                      <span className="whitespace-nowrap font-mono text-sm text-slate-600">
                        —
                      </span>
                      <div className="h-6 rounded-lg bg-background/40 ring-1 ring-border/30" />
                      <span className="whitespace-nowrap text-right font-mono text-xs text-slate-600">
                        —
                      </span>
                    </li>
                  );
                }

                const [id, count] = entry;
                const isJustScanned = id === lastScannedId;
                const widthPct = Math.max(8, (count / globalMaxCount) * 100);

                return (
                  <li
                    key={`slot-${rank}`}
                    className={`grid h-11 grid-cols-[2.75rem_4.75rem_minmax(0,1fr)_5.75rem] items-center gap-2.5 rounded-xl border px-3 transition-colors sm:grid-cols-[2.75rem_5.25rem_minmax(0,1fr)_7.5rem] ${
                      isJustScanned
                        ? isTop3
                          ? "border-star/70 bg-star/12"
                          : "border-code/60 bg-code/10"
                        : isTop3
                          ? "border-star/30 bg-star/5"
                          : "border-border/60 bg-surface/60"
                    }`}
                  >
                    {/* Posición */}
                    <span
                      className={`whitespace-nowrap font-mono text-xs font-bold tabular-nums ${
                        isTop3 ? "text-star" : "text-slate-500"
                      }`}
                    >
                      {isTop3 ? `★ #${rank}` : `#${rank}`}
                    </span>

                    {/* ID */}
                    <span className="whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-foreground">
                      ID {id}
                    </span>

                    {/* Barra proporcional */}
                    <div className="relative h-6 overflow-clip rounded-lg bg-background/80 ring-1 ring-border/50">
                      <div
                        className={`h-full rounded-lg transition-[width] duration-200 ease-out ${
                          isTop3
                            ? "bg-gradient-to-r from-amber-500/80 to-star"
                            : "bg-gradient-to-r from-emerald-600/60 to-code/80"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                      {cargoInfo ? (
                        <span
                          className={`pointer-events-none absolute inset-y-0 flex items-center whitespace-nowrap font-mono text-[11px] font-semibold ${
                            widthPct >= 36
                              ? "left-2.5 text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.35)]"
                              : "text-star"
                          }`}
                          style={
                            widthPct < 36
                              ? { left: `calc(${widthPct}% + 0.5rem)` }
                              : undefined
                          }
                        >
                          {cargoInfo.name}
                        </span>
                      ) : null}
                    </div>

                    {/* Conteo */}
                    <span className="whitespace-nowrap text-right font-mono text-xs font-medium tabular-nums text-slate-300">
                      {count} {count === 1 ? "caja" : "cajas"}
                    </span>
                  </li>
                );
              })}
            </ol>

            {visibleRanking.length === 0 ? (
              <div className="col-start-1 row-start-1 flex items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/75 p-6 text-center text-sm text-slate-300 backdrop-blur-[1px]">
                <p className="max-w-lg">
                  {isLeast
                    ? "Aún no hay cajas escaneadas. Al iniciar, las barras se ordenarán de menor a mayor para destacar los 3 IDs menos frecuentes."
                    : "Aún no hay cajas escaneadas. Al iniciar, las barras se ordenarán automáticamente para destacar los 3 IDs más frecuentes."}
                </p>
              </div>
            ) : null}
          </div>
        </div>

        {/* ZONA 3: Tren de Navidad + Fórmula final */}
        <div
          className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
            isFinished
              ? "border-star/50 bg-gradient-to-b from-star/10 to-[#121a15]"
              : "border-border/80 bg-[#121a15]"
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              {isLeast
                ? "3. Últimos 3 vagones del Tren de Navidad y resultado"
                : "3. Carga del Tren de Navidad y resultado"}
            </h3>
            <span
              className={`min-w-[11.5rem] whitespace-nowrap rounded-full px-2.5 py-0.5 text-center font-mono text-[11px] font-semibold ${
                isFinished
                  ? "border border-star/40 bg-star/15 text-star"
                  : "border border-border bg-surface text-slate-400"
              }`}
            >
              {isFinished ? "★ Tren listo para salir" : "Cargando vagones..."}
            </span>
          </div>

          {/* Tren: 3 vagones + locomotora */}
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-[540px] items-end justify-center gap-2 px-2">
              {cargoSlots.map((slot, idx) => {
                const entry = top3[idx];
                return (
                  <div key={slot.rank} className="flex items-end">
                    <div
                      className={`relative flex w-36 shrink-0 flex-col items-center rounded-xl border-2 px-3 py-2.5 text-center transition-colors ${
                        entry
                          ? isFinished
                            ? "border-star bg-star/15 shadow-[0_0_18px_rgba(251,191,36,0.18)]"
                            : "border-star/45 bg-surface-elevated"
                          : "border-dashed border-border bg-surface/50"
                      }`}
                    >
                      <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        {slot.short}
                      </span>
                      <span className="whitespace-nowrap font-mono text-[11px] font-semibold text-slate-300">
                        {slot.name}
                      </span>
                      <span
                        className={`mt-1 whitespace-nowrap font-mono text-xl font-bold leading-none tabular-nums ${
                          entry ? "text-star" : "text-slate-600"
                        }`}
                      >
                        {entry ? entry[0] : "—"}
                      </span>
                      <span className="mt-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-slate-400">
                        {entry
                          ? `${entry[1]} ${entry[1] === 1 ? "caja" : "cajas"}`
                          : "Esperando"}
                      </span>

                      {/* Ruedas del vagón */}
                      <div
                        aria-hidden="true"
                        className="mt-2.5 flex w-full justify-between px-3"
                      >
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-slate-400 bg-background" />
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-slate-400 bg-background" />
                      </div>
                    </div>

                    {/* Enganche entre vagones */}
                    <div
                      aria-hidden="true"
                      className="mb-4 h-1 w-3 shrink-0 bg-slate-500"
                    />
                  </div>
                );
              })}

              {/* Locomotora navideña (SVG decorativo) */}
              <div className="flex flex-col items-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 120 82"
                  className="h-[88px] w-32 shrink-0"
                >
                  {/* Humo si terminó */}
                  {isFinished ? (
                    <g fill="#fbbf24" opacity="0.55">
                      <circle cx="88" cy="14" r="5" />
                      <circle cx="77" cy="9" r="7" />
                      <circle cx="64" cy="10" r="4.5" />
                    </g>
                  ) : null}
                  {/* Chimenea */}
                  <rect
                    x="82"
                    y="18"
                    width="12"
                    height="18"
                    rx="2"
                    fill="#fbbf24"
                  />
                  {/* Caldera */}
                  <rect
                    x="44"
                    y="32"
                    width="58"
                    height="28"
                    rx="6"
                    fill="#10b981"
                    stroke="#34d399"
                    strokeWidth="2"
                  />
                  {/* Cabina */}
                  <rect
                    x="10"
                    y="16"
                    width="38"
                    height="44"
                    rx="5"
                    fill="#0f766e"
                    stroke="#34d399"
                    strokeWidth="2"
                  />
                  {/* Techo cabina */}
                  <rect x="6" y="12" width="46" height="6" rx="3" fill="#fbbf24" />
                  {/* Ventana */}
                  <rect
                    x="18"
                    y="24"
                    width="22"
                    height="15"
                    rx="3"
                    fill="#fef3c7"
                    opacity={isFinished ? "1" : "0.65"}
                  />
                  {/* Estrella frontal */}
                  <circle cx="96" cy="46" r="4" fill="#fbbf24" />
                  {/* Parachoques / quitanieves */}
                  <polygon points="102,46 116,62 102,62" fill="#fbbf24" />
                  {/* Chasis */}
                  <rect x="8" y="58" width="98" height="7" rx="3" fill="#334155" />
                  {/* Ruedas */}
                  <circle
                    cx="26"
                    cy="70"
                    r="9"
                    fill="#0f1511"
                    stroke="#fbbf24"
                    strokeWidth="3"
                  />
                  <circle
                    cx="56"
                    cy="70"
                    r="8"
                    fill="#0f1511"
                    stroke="#94a3b8"
                    strokeWidth="3"
                  />
                  <circle
                    cx="86"
                    cy="70"
                    r="8"
                    fill="#0f1511"
                    stroke="#94a3b8"
                    strokeWidth="3"
                  />
                </svg>
              </div>
            </div>

            {/* Vías del tren */}
            <div
              aria-hidden="true"
              className="mx-auto mt-1 h-1.5 min-w-[540px] rounded-full bg-gradient-to-r from-transparent via-slate-600 to-transparent"
            />
          </div>

          {/* Fórmula final */}
          <div className="mt-4 flex min-h-16 flex-col items-center justify-between gap-3 rounded-xl border border-border/80 bg-background/80 px-4 py-3 sm:flex-row">
            <div className="font-mono text-xs text-slate-400">
              {isFinished
                ? isLeast
                  ? "Producto de los 3 IDs menos frecuentes:"
                  : "Producto de los 3 IDs más frecuentes:"
                : isLeast
                  ? "Producto provisional (3 menos frecuentes):"
                  : "Producto provisional del Top 3 actual:"}
            </div>
            <div className="flex min-h-9 flex-wrap items-center justify-center gap-2 font-mono text-sm tabular-nums sm:text-base">
              {top3.length === 3 && product !== null ? (
                <>
                  <span className="min-w-[3rem] whitespace-nowrap rounded-md bg-star/15 px-2 py-0.5 text-center font-semibold text-star">
                    {top3[0][0]}
                  </span>
                  <span className="text-slate-500">×</span>
                  <span className="min-w-[3rem] whitespace-nowrap rounded-md bg-star/15 px-2 py-0.5 text-center font-semibold text-star">
                    {top3[1][0]}
                  </span>
                  <span className="text-slate-500">×</span>
                  <span className="min-w-[3rem] whitespace-nowrap rounded-md bg-star/15 px-2 py-0.5 text-center font-semibold text-star">
                    {top3[2][0]}
                  </span>
                  <span className="text-slate-500">=</span>
                  <span
                    className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-base font-bold sm:text-lg ${
                      isFinished
                        ? "bg-code/20 text-code ring-1 ring-code/50"
                        : "bg-surface-elevated text-foreground"
                    }`}
                  >
                    {NUMBER_FORMATTER.format(product)}
                  </span>
                </>
              ) : (
                <span className="text-slate-500">
                  Esperando al menos 3 IDs distintos...
                </span>
              )}
            </div>
          </div>

          {/* Anuncio accesible solo al finalizar */}
          <p role="status" className="sr-only">
            {isFinished && product !== null && top3.length === 3
              ? `Escaneo completado. Los tres IDs ${
                  isLeast ? "menos" : "más"
                } frecuentes son ${top3[0][0]}, ${top3[1][0]} y ${
                  top3[2][0]
                }. El resultado multiplicado es ${product}.`
              : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
