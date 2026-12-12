import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t-[10px] border-xmas-red bg-ink text-paper shadow-[0_-4px_0_0_var(--color-xmas-gold)]">
      {/* Subtle oversized neo-brutalist watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 w-full -translate-x-1/2 -translate-y-1/2 select-none text-center opacity-[0.04]"
      >
        <span className="font-heading text-[10rem] leading-none uppercase sm:text-[16rem] lg:text-[22rem]">
          ★ AOC 2026 ★
        </span>
      </div>

      <div className="relative z-10 mx-auto flex max-w-7xl flex-col gap-12 px-4 pt-14 pb-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-end">
          {/* Brand block */}
          <div className="flex flex-col gap-4">
            <div className="inline-flex w-fit -rotate-1 items-center gap-2 border-2 border-paper bg-xmas-gold px-3 py-1 font-mono text-xs font-black uppercase tracking-widest text-ink shadow-[4px_4px_0_var(--color-xmas-red)]">
              <span aria-hidden="true">★</span>
              <span>Edición Navideña · 24 Estrellas</span>
            </div>

            <p className="font-heading text-5xl leading-none uppercase tracking-tight text-paper sm:text-6xl">
              Advent of Code{" "}
              <span className="text-xmas-red">2026</span>
            </p>

            <p className="pretty-copy max-w-xl border-l-4 border-xmas-pine pl-4 text-sm font-medium text-paper/85 sm:text-base">
              Visualizador interactivo paso a paso y soluciones en Python de los
              12 retos algorítmicos de Navidad. Código de los problemas y página
              web creados por{" "}
              <a
                href="https://www.jbdev23.com/es"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-black text-xmas-gold underline decoration-xmas-red decoration-2 underline-offset-4 transition-colors hover:text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-gold"
              >
                JBDev23
              </a>
              .
            </p>
          </div>

          {/* Stacked neo-brutalist action buttons */}
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://www.jbdev23.com/es"
              target="_blank"
              rel="noopener noreferrer"
              className="group relative inline-block focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 translate-x-1.5 translate-y-1.5 border-3 border-paper bg-xmas-red transition-transform duration-150 group-hover:translate-x-2.5 group-hover:translate-y-2.5"
              />
              <span className="relative inline-flex min-h-11 items-center justify-center gap-1.5 border-3 border-paper bg-paper px-5 py-2.5 font-heading text-lg uppercase tracking-wider text-ink transition-colors group-hover:bg-xmas-red group-hover:text-white">
                <span>
                  JBDev
                  <span className="text-xmas-red group-hover:text-xmas-gold">
                    23
                  </span>
                </span>
                <span aria-hidden="true">↗</span>
              </span>
            </a>

            <Link
              href="/2026"
              className="group relative inline-block focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 translate-x-1.5 translate-y-1.5 border-3 border-paper bg-xmas-pine transition-transform duration-150 group-hover:translate-x-2.5 group-hover:translate-y-2.5"
              />
              <span className="relative inline-flex min-h-11 items-center justify-center border-3 border-paper bg-xmas-gold px-5 py-2.5 font-heading text-lg uppercase tracking-wider text-ink transition-colors group-hover:bg-xmas-pine group-hover:text-white">
                Ver los 12 retos
              </span>
            </Link>

            <a
              href="https://adventofcode.com/2026"
              target="_blank"
              rel="noopener noreferrer"
              className="group relative inline-block focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 translate-x-1.5 translate-y-1.5 border-3 border-paper bg-xmas-gold transition-transform duration-150 group-hover:translate-x-2.5 group-hover:translate-y-2.5"
              />
              <span className="relative inline-flex min-h-11 items-center justify-center gap-1.5 border-3 border-paper bg-ink px-5 py-2.5 font-heading text-lg uppercase tracking-wider text-paper transition-colors group-hover:bg-xmas-gold group-hover:text-ink">
                <span>AdventOfCode.com</span>
                <span aria-hidden="true">↗</span>
              </span>
            </a>
          </div>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 border-t-4 border-paper/20 pt-6 font-mono text-xs font-bold uppercase tracking-wider text-paper/75 sm:flex-row sm:items-center">
          <div className="flex flex-col gap-1.5">
            <p>
              Advent of Code 2026 · Hecho por{" "}
              <a
                href="https://www.jbdev23.com/es"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xmas-gold underline decoration-xmas-red decoration-2 underline-offset-4 transition-colors hover:text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-gold"
              >
                JBDev23 ↗
              </a>
            </p>
            <p className="text-[11px] font-medium normal-case tracking-normal text-paper/65">
              Proyecto personal no oficial, sin afiliación con Advent of Code ni
              Eric Wastl. Datasets sintéticos propios · Sin cookies ni rastreo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/legal"
              className="text-paper/85 underline decoration-xmas-gold decoration-2 underline-offset-4 transition-colors hover:text-xmas-gold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-gold"
            >
              Aviso Legal
            </Link>
            <p className="inline-flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 bg-xmas-red" aria-hidden="true" />
              <span className="inline-block h-2.5 w-2.5 bg-xmas-pine" aria-hidden="true" />
              <span className="inline-block h-2.5 w-2.5 bg-xmas-gold" aria-hidden="true" />
              <span>12 Días · Python &amp; Animaciones Interactivas</span>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
