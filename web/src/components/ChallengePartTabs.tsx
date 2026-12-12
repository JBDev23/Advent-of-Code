"use client";

import { useId, useState } from "react";
import { CodeViewer } from "@/components/CodeViewer";
import { StatementRenderer } from "@/components/StatementRenderer";
import { Day01Viz } from "@/components/visualizations/Day01Viz";
import { Day02Viz } from "@/components/visualizations/Day02Viz";
import { Day03Viz } from "@/components/visualizations/Day03Viz";
import { Day04Viz } from "@/components/visualizations/Day04Viz";
import { Day05Part2Viz } from "@/components/visualizations/Day05Part2Viz";
import { Day05Viz } from "@/components/visualizations/Day05Viz";
import { Day06Part2Viz } from "@/components/visualizations/Day06Part2Viz";
import { Day06Viz } from "@/components/visualizations/Day06Viz";
import { Day07Part2Viz } from "@/components/visualizations/Day07Part2Viz";
import { Day07Viz } from "@/components/visualizations/Day07Viz";
import { Day08Part2Viz } from "@/components/visualizations/Day08Part2Viz";
import { Day08Viz } from "@/components/visualizations/Day08Viz";
import { Day09Part2Viz } from "@/components/visualizations/Day09Part2Viz";
import { Day09Viz } from "@/components/visualizations/Day09Viz";
import { Day10Part2Viz } from "@/components/visualizations/Day10Part2Viz";
import { Day10Viz } from "@/components/visualizations/Day10Viz";
import { Day11Part2Viz } from "@/components/visualizations/Day11Part2Viz";
import { Day11Viz } from "@/components/visualizations/Day11Viz";
import { Day12Part2Viz } from "@/components/visualizations/Day12Part2Viz";
import { Day12Viz } from "@/components/visualizations/Day12Viz";
import type { ChallengeDetail, PartKey } from "@/lib/challenges";

interface ChallengePartTabsProps {
  challenge: ChallengeDetail;
}

const PART_TABS: { key: PartKey; label: string; stars: string }[] = [
  { key: "part1", label: "Parte 1", stars: "★" },
  { key: "part2", label: "Parte 2", stars: "★★" },
];

export function ChallengePartTabs({ challenge }: ChallengePartTabsProps) {
  const [activePart, setActivePart] = useState<PartKey>("part1");
  const baseId = useId();

  const dayLabel = String(challenge.day).padStart(2, "0");
  const isEmpty = challenge.status === "empty";
  const currentPart = challenge.parts[activePart];
  const currentLabel = activePart === "part1" ? "Parte 1" : "Parte 2";

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const nextIndex = (index + 1) % PART_TABS.length;
      const nextPart = PART_TABS[nextIndex].key;
      setActivePart(nextPart);
      document.getElementById(`${baseId}-tab-${nextPart}`)?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      setActivePart("part1");
      document.getElementById(`${baseId}-tab-part1`)?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      setActivePart("part2");
      document.getElementById(`${baseId}-tab-part2`)?.focus();
    }
  }

  return (
    <div>
      {/* Selector Parte 1 / Parte 2 */}
      <div
        role="tablist"
        aria-label={`Partes del Día ${dayLabel}`}
        className="mb-9 inline-flex w-full gap-2 border-4 border-ink bg-card p-1.5 shadow-[6px_6px_0_var(--color-ink)] sm:w-auto"
      >
        {PART_TABS.map((tab, index) => {
          const isSelected = activePart === tab.key;
          const activeClasses =
            tab.key === "part1"
              ? "border-3 border-ink bg-xmas-red text-white shadow-[3px_3px_0_var(--color-ink)]"
              : "border-3 border-ink bg-xmas-pine text-white shadow-[3px_3px_0_var(--color-ink)]";

          return (
            <button
              key={tab.key}
              id={`${baseId}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.key}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActivePart(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2.5 px-6 py-2 font-heading text-lg uppercase tracking-wider transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red sm:flex-initial ${
                isSelected
                  ? activeClasses
                  : "border-3 border-transparent bg-paper text-ink hover:border-ink hover:bg-xmas-gold-soft"
              }`}
            >
              <span
                aria-hidden="true"
                className={
                  isSelected
                    ? "text-xmas-gold"
                    : tab.key === "part1"
                      ? "text-xmas-red"
                      : "text-xmas-pine"
                }
              >
                {tab.stars}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Contenido de la parte activa */}
      <div
        id={`${baseId}-panel-${activePart}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activePart}`}
        className="flex flex-col gap-10"
      >
        {/* 01 · Enunciado */}
        <section aria-labelledby={`${baseId}-statement-heading`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="inline-flex min-h-8 min-w-8 items-center justify-center border-3 border-ink bg-xmas-red px-2 font-mono text-xs font-black text-white shadow-[3px_3px_0_var(--color-ink)]"
              >
                01
              </span>
              <h2
                id={`${baseId}-statement-heading`}
                className="font-heading text-2xl uppercase tracking-tight text-ink sm:text-3xl"
              >
                Resumen · {currentLabel}
              </h2>
            </div>

            {!isEmpty ? (
              <a
                href={`https://adventofcode.com/2026/day/${challenge.day}`}
                target="_blank"
                rel="noopener noreferrer"
                className="brutalist-lift inline-flex min-h-9 items-center gap-1.5 border-2 border-ink bg-paper px-3 py-1.5 font-mono text-xs font-black uppercase tracking-wider text-ink shadow-[3px_3px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-xmas-gold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-xmas-red"
              >
                <span>Enunciado oficial en AoC</span>
                <span aria-hidden="true">↗</span>
              </a>
            ) : null}
          </div>

          <div className="overflow-hidden border-4 border-ink bg-card shadow-[7px_7px_0_var(--color-ink)]">
            {currentPart.statement ? (
              <details open className="code-disclosure">
                <summary className="border-b-4 border-ink bg-xmas-gold-soft px-5 py-3.5 font-mono text-xs font-black uppercase tracking-wider text-ink transition-colors hover:bg-xmas-gold focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-xmas-red">
                  <span>Mostrar / ocultar resumen del problema</span>
                </summary>
                <div className="p-5 sm:p-6">
                  <StatementRenderer text={currentPart.statement} />
                </div>
              </details>
            ) : (
              <div className="p-5 text-sm font-medium leading-relaxed text-ink-muted sm:p-6">
                Este reto aún está vacío. Cuando añadas la solución del Día{" "}
                {dayLabel}, podrás incluir aquí el resumen de la {currentLabel}.
              </div>
            )}
          </div>
        </section>

        {/* 02 · Visualización (Dark Monitor Frame preserving finished animations) */}
        <section aria-labelledby={`${baseId}-visualization-heading`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="inline-flex min-h-8 min-w-8 items-center justify-center border-3 border-ink bg-xmas-pine px-2 font-mono text-xs font-black text-white shadow-[3px_3px_0_var(--color-ink)]"
              >
                02
              </span>
              <h2
                id={`${baseId}-visualization-heading`}
                className="font-heading text-2xl uppercase tracking-tight text-ink sm:text-3xl"
              >
                Visualización · {currentLabel}
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 border-2 border-ink px-3 py-1 font-mono text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_var(--color-ink)] ${
                currentPart.hasVisualization
                  ? "bg-xmas-pine text-white"
                  : "bg-paper-alt text-ink-muted"
              }`}
            >
              <span aria-hidden="true">
                {currentPart.hasVisualization ? "▶" : "○"}
              </span>
              <span>
                {currentPart.hasVisualization ? "Interactiva" : "Pendiente"}
              </span>
            </span>
          </div>

          <div
            className={`border-4 border-ink bg-[#0f1511] ${
              activePart === "part1"
                ? "shadow-[8px_8px_0_var(--color-xmas-red)]"
                : "shadow-[8px_8px_0_var(--color-xmas-pine)]"
            }`}
          >
            {/* Neo-Brutalist Holiday Terminal Bezel */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-3 border-ink bg-ink px-4 py-2.5 text-paper">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 border-2 border-paper bg-xmas-red"
                />
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 border-2 border-paper bg-xmas-gold"
                />
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 border-2 border-paper bg-xmas-pine"
                />
                <span className="ml-1 font-mono text-xs font-black uppercase tracking-widest text-paper">
                  Consola Visual · Día {dayLabel} · {currentLabel}
                </span>
              </div>

              <span
                className={`border-2 px-2 py-0.5 font-mono text-[11px] font-black uppercase tracking-wider ${
                  activePart === "part1"
                    ? "border-paper bg-xmas-red text-white"
                    : "border-ink bg-xmas-gold text-ink"
                }`}
              >
                {activePart === "part1" ? "★ Parte 1 · Live" : "★★ Parte 2 · Live"}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="candy-cane-stripe h-1.5 w-full border-b-2 border-ink"
            />

            {/* Scoped Dark Stage preserving all 21 finished visualizations */}
            <div className="viz-console p-2.5 sm:p-4">
              {challenge.day === 1 ? (
                <Day01Viz
                  key={activePart}
                  datasets={challenge.datasets}
                  mode={activePart === "part1" ? "most" : "least"}
                />
              ) : challenge.day === 2 ? (
                <Day02Viz
                  key={activePart}
                  datasets={challenge.datasets}
                  mode={activePart === "part1" ? "sequence" : "greedy"}
                />
              ) : challenge.day === 3 ? (
                <Day03Viz
                  key={activePart}
                  datasets={challenge.datasets}
                  mode={activePart === "part1" ? "aligned" : "rotated"}
                />
              ) : challenge.day === 4 ? (
                <Day04Viz
                  key={activePart}
                  datasets={challenge.datasets}
                  mode={activePart === "part1" ? "per-barcode" : "giant-barcode"}
                />
              ) : challenge.day === 5 ? (
                activePart === "part1" ? (
                  <Day05Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day05Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 6 ? (
                activePart === "part1" ? (
                  <Day06Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day06Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 7 ? (
                activePart === "part1" ? (
                  <Day07Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day07Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 8 ? (
                activePart === "part1" ? (
                  <Day08Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day08Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 9 ? (
                activePart === "part1" ? (
                  <Day09Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day09Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 10 ? (
                activePart === "part1" ? (
                  <Day10Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day10Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 11 ? (
                activePart === "part1" ? (
                  <Day11Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day11Part2Viz
                    key={activePart}
                    datasets={challenge.datasets}
                  />
                )
              ) : challenge.day === 12 ? (
                activePart === "part1" ? (
                  <Day12Viz key={activePart} datasets={challenge.datasets} />
                ) : (
                  <Day12Part2Viz key={activePart} />
                )
              ) : (
                <div className="flex min-h-72 flex-col items-center justify-center border-2 border-dashed border-border bg-surface/50 p-8 text-center">
                  <p className="font-mono text-xs uppercase tracking-widest text-code">
                    Zona de visualización · Día {dayLabel} · {currentLabel}
                  </p>
                  <p className="mt-2 max-w-md text-sm text-slate-300">
                    {isEmpty
                      ? "Reto todavía vacío. Aquí se renderizará la visualización cuando esté implementado."
                      : `Aquí montaremos la animación paso a paso de la ${currentLabel} de este día.`}
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 03 · Código */}
        <section aria-labelledby={`${baseId}-code-heading`}>
          <div className="mb-4 flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex min-h-8 min-w-8 items-center justify-center border-3 border-ink bg-xmas-gold px-2 font-mono text-xs font-black text-ink shadow-[3px_3px_0_var(--color-ink)]"
            >
              03
            </span>
            <h2
              id={`${baseId}-code-heading`}
              className="font-heading text-2xl uppercase tracking-tight text-ink sm:text-3xl"
            >
              Código · {currentLabel}
            </h2>
          </div>

          {challenge.day === 12 && activePart === "part2" ? (
            <div className="border-4 border-ink bg-xmas-gold-soft p-5 text-sm leading-relaxed text-ink shadow-[7px_7px_0_var(--color-xmas-red)] sm:p-6">
              <p className="inline-flex items-center gap-1.5 border-2 border-ink bg-xmas-red px-2.5 py-0.5 font-mono text-xs font-black uppercase tracking-widest text-white">
                <span aria-hidden="true">★</span>
                <span>Sin código adicional requerido</span>
              </p>
              <p className="pretty-copy mt-3 max-w-3xl font-medium">
                Como es tradición en el último día de Advent of Code, la{" "}
                <strong className="font-bold text-ink">Parte 2</strong> se
                completa automáticamente al entregar todos los suministros y
                reunir las estrellas de los 12 días. Puedes consultar el
                algoritmo completo del taller fractal en la pestaña de{" "}
                <button
                  type="button"
                  onClick={() => setActivePart("part1")}
                  className="mr-1 cursor-pointer border-2 border-ink bg-card px-2 py-0.5 font-mono text-xs font-black uppercase text-xmas-red shadow-[2px_2px_0_var(--color-ink)] transition-colors hover:bg-xmas-red hover:text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red"
                >
                  Parte 1
                </button>
                .
              </p>
            </div>
          ) : (
            <CodeViewer
              key={activePart}
              partLabel={currentLabel}
              partCode={currentPart.codeBlock}
              fullCode={challenge.fullCode}
              codePath={challenge.codePath}
            />
          )}
        </section>
      </div>
    </div>
  );
}
