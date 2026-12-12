export function FestiveDivider() {
  return (
    <div
      aria-hidden="true"
      className="relative flex w-full items-center justify-center py-8 sm:py-10"
    >
      <div className="h-1 w-full bg-ink" />
      <div className="absolute flex items-center justify-center drop-shadow-[5px_5px_0_var(--color-ink)]">
        <svg
          viewBox="0 0 100 100"
          className="h-12 w-12 animate-aoc-spin sm:h-14 sm:w-14"
        >
          {/* 8-point festive neo-brutalist star/snowflake badge */}
          <polygon
            points="50,4 63,24 86,14 76,37 96,50 76,63 86,86 63,76 50,96 37,76 14,86 24,63 4,50 24,37 14,14 37,24"
            fill="var(--xmas-red)"
            stroke="var(--ink)"
            strokeWidth="6"
            strokeLinejoin="miter"
          />
          <circle
            cx="50"
            cy="50"
            r="16"
            fill="var(--xmas-gold)"
            stroke="var(--ink)"
            strokeWidth="5"
          />
        </svg>
      </div>
    </div>
  );
}
