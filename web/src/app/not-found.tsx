import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Página no encontrada",
  description:
    "La ruta solicitada no existe en el visualizador de Advent of Code 2026.",
  robots: {
    index: false,
    follow: true,
  },
};

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6 sm:py-24 lg:px-8">
      <div className="w-full border-4 border-ink bg-card shadow-[10px_10px_0_var(--color-xmas-red)]">
        <div className="flex items-center justify-between border-b-4 border-ink bg-xmas-red px-5 py-2.5 text-white">
          <span className="font-mono text-xs font-black uppercase tracking-widest">
            Error 404 · Taller del Polo Norte
          </span>
          <span className="border-2 border-ink bg-xmas-gold px-2.5 py-0.5 font-mono text-xs font-black uppercase text-ink">
            Ruta perdida
          </span>
        </div>

        <div className="flex flex-col items-center gap-5 p-8 sm:p-12">
          <p
            aria-hidden="true"
            className="font-heading text-7xl leading-none text-xmas-red drop-shadow-[4px_4px_0_var(--color-ink)] sm:text-8xl"
          >
            404
          </p>

          <h1 className="balance-heading font-heading text-3xl uppercase tracking-tight text-ink sm:text-4xl">
            Este reto no está en el trineo
          </h1>

          <p className="pretty-copy max-w-lg text-sm font-medium leading-relaxed text-ink-muted sm:text-base">
            La página que buscas no existe o el número de día está fuera del
            calendario de Advent of Code 2026 (Días 01 a 12).
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              href="/2026"
              className="brutalist-lift inline-flex min-h-12 items-center justify-center gap-2 border-4 border-ink bg-xmas-pine px-6 py-3 font-heading text-xl uppercase tracking-wider text-white shadow-[5px_5px_0_var(--color-ink)] hover:-translate-x-1 hover:-translate-y-1 hover:bg-xmas-pine-dark hover:shadow-[8px_8px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-red"
            >
              <span aria-hidden="true">←</span>
              <span>Volver a los 12 retos</span>
            </Link>

            <Link
              href="/2026/1"
              className="brutalist-lift inline-flex min-h-12 items-center justify-center gap-2 border-4 border-ink bg-xmas-gold px-6 py-3 font-heading text-xl uppercase tracking-wider text-ink shadow-[5px_5px_0_var(--color-ink)] hover:-translate-x-1 hover:-translate-y-1 hover:bg-paper hover:shadow-[8px_8px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-red"
            >
              <span>Ir al Día 01</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
