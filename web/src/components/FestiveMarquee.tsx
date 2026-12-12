const MARQUEE_ITEMS = [
  "ADVENT OF CODE 2026",
  "HECHO POR JBDEV23",
  "12 RETOS DE NAVIDAD",
  "24 ESTRELLAS COMPLETADAS",
  "VISUALIZACIONES INTERACTIVAS",
  "CÓDIGO EN PYTHON",
  "BFS · DIJKSTRA · A* · BACKTRACKING",
];

export function FestiveMarquee() {
  const repeated = [...MARQUEE_ITEMS, ...MARQUEE_ITEMS];

  return (
    <div
      aria-hidden="true"
      className="w-full overflow-hidden border-b-4 border-ink bg-xmas-gold py-2.5 text-ink select-none"
    >
      <div className="animate-aoc-marquee items-center">
        {[0, 1].map((dupIndex) => (
          <div
            key={dupIndex}
            className="flex shrink-0 items-center gap-6 pr-6 font-heading text-lg uppercase tracking-wider sm:text-2xl"
          >
            {repeated.map((item, idx) => (
              <span key={`${dupIndex}-${idx}`} className="inline-flex items-center gap-6">
                <span>{item}</span>
                <span className="inline-flex h-6 w-6 items-center justify-center border-2 border-ink bg-xmas-red font-mono text-xs font-black text-white">
                  ★
                </span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
