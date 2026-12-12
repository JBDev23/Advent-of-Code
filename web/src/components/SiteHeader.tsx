import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 bg-ink text-paper border-b-4 border-xmas-gold">
      <a
        href="#main-content"
        className="skip-link fixed top-3 left-3 z-50 border-3 border-ink bg-xmas-gold px-4 py-2 font-mono text-xs font-black uppercase tracking-wider text-ink shadow-[4px_4px_0_var(--color-xmas-red)] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-paper"
      >
        Saltar al contenido principal
      </a>

      {/* Festive candy-cane top micro-stripe */}
      <div
        aria-hidden="true"
        className="candy-cane-stripe h-2 w-full border-b-2 border-ink"
      />

      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/2026"
          className="group inline-flex items-center gap-2.5 focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold"
        >
          <span
            aria-hidden="true"
            className="inline-flex min-h-9 min-w-9 items-center justify-center border-2 border-paper bg-xmas-gold px-2 font-heading text-lg leading-none text-ink shadow-[3px_3px_0_var(--color-xmas-red)] transition-transform duration-150 group-hover:-rotate-6"
          >
            ★
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-xl uppercase tracking-wide text-paper transition-colors group-hover:text-xmas-gold sm:text-2xl">
              Advent of Code
            </span>
            <span className="inline-block -rotate-2 border-2 border-paper bg-xmas-red px-2 py-0.5 font-mono text-xs font-black uppercase tracking-widest text-white shadow-[3px_3px_0_var(--color-xmas-gold)] transition-transform duration-150 group-hover:rotate-0">
              2026
            </span>
          </span>
        </Link>

        <nav
          aria-label="Navegación principal"
          className="flex items-center gap-3 sm:gap-4"
        >
          <ul className="flex flex-wrap items-center gap-3">
            <li>
              <Link
                href="/2026"
                className="group relative inline-block focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 translate-x-1 translate-y-1 border-2 border-paper bg-xmas-red transition-transform duration-150 group-hover:translate-x-1.5 group-hover:translate-y-1.5"
                />
                <span className="relative inline-flex min-h-9 items-center justify-center border-2 border-paper bg-paper px-3.5 py-1.5 font-mono text-xs font-black uppercase tracking-wider text-ink transition-colors group-hover:bg-xmas-gold sm:text-sm">
                  Retos 2026
                </span>
              </Link>
            </li>
            <li className="hidden sm:block">
              <a
                href="https://adventofcode.com/2026"
                target="_blank"
                rel="noopener noreferrer"
                className="group relative inline-block focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 translate-x-1 translate-y-1 border-2 border-paper bg-xmas-gold transition-transform duration-150 group-hover:translate-x-1.5 group-hover:translate-y-1.5"
                />
                <span className="relative inline-flex min-h-9 items-center justify-center gap-1.5 border-2 border-paper bg-xmas-pine px-3.5 py-1.5 font-mono text-xs font-black uppercase tracking-wider text-white transition-colors group-hover:bg-xmas-pine-dark sm:text-sm">
                  <span>AoC Oficial</span>
                  <span aria-hidden="true">↗</span>
                </span>
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
