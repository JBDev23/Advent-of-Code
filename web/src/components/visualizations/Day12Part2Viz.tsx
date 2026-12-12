"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";

type SupplyIconKind =
  | "thunder"
  | "petrichor"
  | "particles"
  | "quantum"
  | "math"
  | "time";

interface SupplyStation {
  id: number;
  iconKind: SupplyIconKind;
  wagonCode: string;
  supply: string;
  elvesWork: string;
  daysLabel: string;
  color: string;
  accentBg: string;
  ornaments: Array<{ cx: number; cy: number }>;
  giftX: number;
  giftColor: string;
}

function SupplyIcon({
  kind,
  className = "h-3.5 w-3.5",
}: {
  kind: SupplyIconKind;
  className?: string;
}) {
  switch (kind) {
    case "thunder":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M9.5 1.5L3.5 9h4.2L6.5 14.5 12.5 7H8.3l1.2-5.5z" />
        </svg>
      );
    case "petrichor":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M8 2C8 2 3.5 7.2 3.5 10.2a4.5 4.5 0 009 0C12.5 7.2 8 2 8 2z" />
          <path d="M6.2 10.8a2 2 0 001.8 1.5" />
        </svg>
      );
    case "particles":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          className={className}
          aria-hidden="true"
        >
          <ellipse cx="8" cy="8" rx="6.2" ry="2.6" transform="rotate(35 8 8)" />
          <ellipse cx="8" cy="8" rx="6.2" ry="2.6" transform="rotate(-35 8 8)" />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "quantum":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4" />
          <circle cx="5.7" cy="5.7" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="10.3" cy="5.7" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="5.7" cy="10.3" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="10.3" cy="10.3" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    case "math":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M2.5 4h11" />
          <path d="M5.5 4v7.5c0 .7-.4 1.3-1 1.5" />
          <path d="M10.5 4v6.8c0 1.2.6 2 1.7 2" />
        </svg>
      );
    case "time":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <polygon points="8,1.5 13,8 8,14.5 3,8" />
          <path d="M8 1.5v13" strokeOpacity="0.45" />
          <path d="M3 8h10" strokeOpacity="0.45" />
        </svg>
      );
  }
}

const SUPPLY_STATIONS: readonly SupplyStation[] = [
  {
    id: 1,
    iconKind: "thunder",
    wagonCode: "TH",
    supply: "Trueno",
    elvesWork: "Baterías musicales y libros meteorológicos",
    daysLabel: "Día 02 · Fulminating Farmland",
    color: "#facc15",
    accentBg: "rgba(250, 204, 21, 0.16)",
    ornaments: [
      { cx: 538, cy: 145 },
      { cx: 590, cy: 196 },
    ],
    giftX: 486,
    giftColor: "#eab308",
  },
  {
    id: 2,
    iconKind: "petrichor",
    wagonCode: "PT",
    supply: "Petricor",
    elvesWork: "Velas artesanales y jabones aromáticos",
    daysLabel: "Día 03 · Foggy Forest",
    color: "#38bdf8",
    accentBg: "rgba(56, 189, 248, 0.16)",
    ornaments: [
      { cx: 576, cy: 152 },
      { cx: 518, cy: 220 },
    ],
    giftX: 514,
    giftColor: "#0ea5e9",
  },
  {
    id: 3,
    iconKind: "particles",
    wagonCode: "ν",
    supply: "Neutrinos, humo mágico y polvo de hadas",
    elvesWork: "Kits de ciencia, ordenadores y varitas mágicas",
    daysLabel: "Días 04–06 · Pier, Factory & Airfield",
    color: "#c084fc",
    accentBg: "rgba(192, 132, 252, 0.16)",
    ornaments: [
      { cx: 554, cy: 178 },
      { cx: 616, cy: 244 },
    ],
    giftX: 546,
    giftColor: "#a855f7",
  },
  {
    id: 4,
    iconKind: "quantum",
    wagonCode: "Q",
    supply: "Incertidumbre cuántica",
    elvesWork: "Dados para juegos de mesa y rol",
    daysLabel: "Días 07–08 · Lava Flows & Word Pass",
    color: "#fb7185",
    accentBg: "rgba(251, 113, 133, 0.16)",
    ornaments: [
      { cx: 526, cy: 196 },
      { cx: 572, cy: 258 },
    ],
    giftX: 580,
    giftColor: "#f43f5e",
  },
  {
    id: 5,
    iconKind: "math",
    wagonCode: "π",
    supply: "Parábolas y π",
    elvesWork: "Proyectos geniales de matemáticas y arte",
    daysLabel: "Días 09 y 11 · Parlor & Warehouse",
    color: "#34d399",
    accentBg: "rgba(52, 211, 153, 0.16)",
    ornaments: [
      { cx: 598, cy: 222 },
      { cx: 504, cy: 266 },
    ],
    giftX: 608,
    giftColor: "#10b981",
  },
  {
    id: 6,
    iconKind: "time",
    wagonCode: "TC",
    supply: "Cristales del tiempo",
    elvesWork: "Sensores, relojes y unidades de memoria",
    daysLabel: "Día 10 · Icy Expanse",
    color: "#22d3ee",
    accentBg: "rgba(34, 211, 238, 0.16)",
    ornaments: [
      { cx: 552, cy: 230 },
      { cx: 626, cy: 274 },
    ],
    giftX: 636,
    giftColor: "#06b6d4",
  },
];

const COMPLETED_DAYS: readonly { day: number; name: string }[] = [
  { day: 1, name: "Dusty Shed" },
  { day: 2, name: "Fulminating Farmland" },
  { day: 3, name: "Foggy Forest" },
  { day: 4, name: "Perilous Pier" },
  { day: 5, name: "Rhythmic Factory" },
  { day: 6, name: "Obscured Airfield" },
  { day: 7, name: "Lava Flows" },
  { day: 8, name: "Word Pass" },
  { day: 9, name: "Peaceful Parlor" },
  { day: 10, name: "Icy Expanse" },
  { day: 11, name: "Sprawling Warehouse" },
  { day: 12, name: "Unfathomable Workshop" },
];

// Deterministic coordinates for 24 stars (4 unlocked per supply station)
const SKY_STARS: readonly {
  x: number;
  y: number;
  r: number;
  delay: string;
  dur: string;
}[] = Array.from({ length: 24 }, (_, idx) => {
  const x = 36 + ((idx * 107 + 29) % 812);
  const y = 24 + ((idx * 53 + 17) % 138);
  const r = idx % 3 === 0 ? 2.8 : idx % 2 === 0 ? 2.1 : 1.6;
  const delay = `${((idx * 0.37) % 2.8).toFixed(2)}s`;
  const dur = `${(2.0 + ((idx * 0.29) % 1.8)).toFixed(2)}s`;
  return { x, y, r, delay, dur };
});

// Deterministic snowflakes (hydration-safe)
const SNOWFLAKES: readonly {
  x: number;
  r: number;
  dur: string;
  delay: string;
  drift: string;
  opacity: string;
}[] = Array.from({ length: 34 }, (_, idx) => {
  const x = 14 + ((idx * 79 + 19) % 852);
  const r = 1.2 + (idx % 3) * 0.8;
  const dur = `${(6.5 + (idx % 6) * 1.15).toFixed(2)}s`;
  const delay = `-${((idx * 0.83) % 8.5).toFixed(2)}s`;
  const drift = `${idx % 2 === 0 ? 16 : -14}px`;
  const opacity = (0.35 + (idx % 4) * 0.14).toFixed(2);
  return { x, r, dur, delay, drift, opacity };
});

// Celebratory firework spark clusters
const FIREWORK_CLUSTERS: readonly {
  cx: number;
  cy: number;
  color: string;
  delay: string;
}[] = [
  { cx: 185, cy: 84, color: "#fbbf24", delay: "0s" },
  { cx: 365, cy: 64, color: "#34d399", delay: "0.55s" },
  { cx: 740, cy: 78, color: "#38bdf8", delay: "0.95s" },
  { cx: 682, cy: 132, color: "#fb7185", delay: "0.3s" },
];

const SPARK_VECTORS: readonly { dx: number; dy: number }[] = Array.from(
  { length: 8 },
  (_, idx) => {
    const angle = (idx * Math.PI) / 4;
    return {
      dx: Math.round(Math.cos(angle) * 26),
      dy: Math.round(Math.sin(angle) * 26),
    };
  },
);

export function Day12Part2Viz() {
  const [deliveredCount, setDeliveredCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [selectedStation, setSelectedStation] = useState<number | null>(null);
  const [magicBurstKey, setMagicBurstKey] = useState(0);

  const isComplete = deliveredCount >= SUPPLY_STATIONS.length;
  const unlockedStars = deliveredCount * 4;
  const activeStationIndex =
    selectedStation !== null
      ? selectedStation
      : deliveredCount > 0
        ? Math.min(deliveredCount - 1, SUPPLY_STATIONS.length - 1)
        : 0;
  const highlightedStation = SUPPLY_STATIONS[activeStationIndex];

  useEffect(() => {
    if (!isPlaying || isComplete) return;
    const timer = window.setInterval(() => {
      setDeliveredCount((prev) => {
        if (prev + 1 >= SUPPLY_STATIONS.length) {
          setIsPlaying(false);
          return SUPPLY_STATIONS.length;
        }
        return prev + 1;
      });
    }, 950);
    return () => window.clearInterval(timer);
  }, [isPlaying, isComplete]);

  function handleTogglePlay() {
    if (isComplete) {
      setSelectedStation(null);
      setDeliveredCount(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }

  function handleTriggerMagic() {
    setDeliveredCount(SUPPLY_STATIONS.length);
    setIsPlaying(false);
    setSelectedStation(null);
    setMagicBurstKey((k) => k + 1);
  }

  // Train slides smoothly into the receiving bay as supplies are delivered
  const trainShiftX = -150 + (deliveredCount / SUPPLY_STATIONS.length) * 150;

  return (
    <div className="flex flex-col gap-6">
      {/* Barra superior de control navideño */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-star/30 bg-surface p-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-star/40 bg-star/15 text-lg text-star"
          >
            ★
          </span>
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-star">
              Epílogo · Departamento de Recepción
            </p>
            <p className="text-sm font-semibold text-foreground">
              Entrega de suministros y celebración de Navidad ·{" "}
              <span className="font-mono tabular-nums text-star">
                {unlockedStars} / 24 ★
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="min-w-[6.75rem] rounded-lg bg-star px-3.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90"
          >
            {isPlaying ? "Pausar" : isComplete ? "Repetir final" : "Reanudar"}
          </button>
          <button
            type="button"
            onClick={handleTriggerMagic}
            className="inline-flex items-center gap-1.5 rounded-lg border border-code/40 bg-code/15 px-3.5 py-1.5 font-mono text-xs font-medium text-code transition-colors hover:bg-code/25"
          >
            <svg
              viewBox="0 0 16 16"
              fill="currentColor"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M8 1l1.7 4.8L14.5 7.5l-4.8 1.7L8 14l-1.7-4.8L1.5 7.5l4.8-1.7L8 1z" />
            </svg>
            <span>Magia navideña</span>
          </button>
        </div>
      </div>

      {/* Escenario SVG navideño con altura fija (sin saltos de interfaz) */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-[#060c1b] shadow-xl shadow-black/30">
        <div className="h-[320px] w-full sm:h-[390px]">
          <svg
            viewBox="0 0 880 390"
            preserveAspectRatio="xMidYMid slice"
            className="block h-full w-full"
            role="img"
            aria-label="Animación navideña del taller de Santa recibiendo el tren con todos los suministros de Advent of Code 2026"
          >
            <defs>
              <linearGradient id="aoc26-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#050a18" />
                <stop offset="60%" stopColor="#0c1730" />
                <stop offset="100%" stopColor="#142647" />
              </linearGradient>
              <linearGradient id="aoc26-aurora" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0" />
                <stop offset="30%" stopColor="#34d399" stopOpacity="0.45" />
                <stop offset="65%" stopColor="#38bdf8" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
              </linearGradient>
              <radialGradient id="aoc26-star-halo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fde047" stopOpacity="0.9" />
                <stop offset="45%" stopColor="#fbbf24" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="aoc26-snow-ground" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#dce8f8" />
                <stop offset="100%" stopColor="#9fb7d6" />
              </linearGradient>
              <linearGradient id="aoc26-headlight" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fef08a" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#fef08a" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Cielo nocturno */}
            <rect x="0" y="0" width="880" height="390" fill="url(#aoc26-sky)" />

            {/* Aurora boreal */}
            <path
              className="aoc-aurora-wave"
              d="M -40 120 Q 190 45 430 98 T 920 68 L 920 155 Q 660 190 430 142 T -40 175 Z"
              fill="url(#aoc26-aurora)"
            />

            {/* 24 estrellas de Advent of Code 2026 */}
            <g>
              {SKY_STARS.map((star, idx) => {
                const isLit = idx < unlockedStars;
                return (
                  <circle
                    key={idx}
                    cx={star.x}
                    cy={star.y}
                    r={isLit ? star.r : 1.2}
                    fill={isLit ? "#fbbf24" : "#475569"}
                    className={isLit ? "aoc-star-twinkle" : undefined}
                    style={
                      {
                        "--twinkle-delay": star.delay,
                        "--twinkle-dur": star.dur,
                      } as CSSProperties
                    }
                  />
                );
              })}
            </g>

            {/* Fuegos artificiales / chispas navideñas al completar */}
            {isComplete ? (
              <g key={`burst-${magicBurstKey}`}>
                {FIREWORK_CLUSTERS.map((cluster, cIdx) => (
                  <g
                    key={cIdx}
                    transform={`translate(${cluster.cx}, ${cluster.cy})`}
                  >
                    {SPARK_VECTORS.map((vec, vIdx) => (
                      <circle
                        key={vIdx}
                        cx="0"
                        cy="0"
                        r="2.6"
                        fill={cluster.color}
                        className="aoc-firework-spark"
                        style={
                          {
                            "--spark-dx": `${vec.dx}px`,
                            "--spark-dy": `${vec.dy}px`,
                            "--spark-delay": cluster.delay,
                          } as CSSProperties
                        }
                      />
                    ))}
                  </g>
                ))}
              </g>
            ) : null}

            {/* Colinas nevadas de fondo */}
            <path
              d="M 0 325 Q 200 268 420 304 T 880 288 L 880 390 L 0 390 Z"
              fill="#1b2d4e"
            />
            <path
              d="M 0 340 Q 260 306 540 326 T 880 318 L 880 390 L 0 390 Z"
              fill="url(#aoc26-snow-ground)"
            />

            {/* Silueta del Taller de Santa (Recepción a la derecha) */}
            <g transform="translate(650, 174)">
              {/* Cuerpo del taller */}
              <rect
                x="14"
                y="46"
                width="178"
                height="112"
                rx="4"
                fill="#1e293b"
                stroke="#334155"
                strokeWidth="2"
              />
              {/* Tejado nevado */}
              <polygon
                points="0,52 103,0 206,52"
                fill="#7f1d1d"
                stroke="#fca5a5"
                strokeWidth="1.5"
              />
              <path
                d="M 2 52 Q 35 62 66 50 Q 103 64 140 50 Q 174 62 204 52 L 103 2 Z"
                fill="#e2e8f0"
                opacity="0.92"
              />
              {/* Chimenea con humo */}
              <rect x="148" y="8" width="22" height="32" fill="#475569" />
              <circle
                cx="159"
                cy="2"
                r="7"
                fill="#cbd5e1"
                className="aoc-steam-puff"
                style={{ "--steam-delay": "0s" } as CSSProperties}
              />
              <circle
                cx="162"
                cy="-4"
                r="6"
                fill="#e2e8f0"
                className="aoc-steam-puff"
                style={{ "--steam-delay": "1.1s" } as CSSProperties}
              />
              {/* Ventanas iluminadas del taller */}
              {[36, 90, 144].map((wx, idx) => (
                <g key={wx} transform={`translate(${wx}, 70)`}>
                  <rect
                    x="0"
                    y="0"
                    width="28"
                    height="32"
                    rx="3"
                    fill={deliveredCount > idx * 2 ? "#fde047" : "#334155"}
                    opacity={deliveredCount > idx * 2 ? 0.92 : 0.65}
                  />
                  <line
                    x1="14"
                    y1="0"
                    x2="14"
                    y2="32"
                    stroke="#1e293b"
                    strokeWidth="2"
                  />
                  <line
                    x1="0"
                    y1="16"
                    x2="28"
                    y2="16"
                    stroke="#1e293b"
                    strokeWidth="2"
                  />
                </g>
              ))}
              {/* Puerta de recepción */}
              <rect
                x="78"
                y="114"
                width="50"
                height="44"
                rx="6"
                fill={isComplete ? "#fbbf24" : "#0f172a"}
                opacity={isComplete ? 0.35 : 0.85}
                stroke="#fbbf24"
                strokeWidth="1.5"
              />
              <text
                x="103"
                y="141"
                textAnchor="middle"
                fontSize="10"
                fontFamily="monospace"
                fontWeight="bold"
                fill="#fde047"
              >
                RECEPCIÓN
              </text>
            </g>

            {/* Árbol de Navidad central */}
            <g>
              {/* Halo de la estrella superior */}
              {isComplete ? (
                <circle
                  cx="562"
                  cy="96"
                  r="48"
                  fill="url(#aoc26-star-halo)"
                  className="aoc-topper-pulse"
                />
              ) : null}

              {/* Tronco */}
              <rect
                x="548"
                y="286"
                width="28"
                height="42"
                rx="3"
                fill="#78350f"
              />

              {/* Niveles de pino */}
              <polygon
                points="562,108 498,186 626,186"
                fill="#065f46"
                stroke="#10b981"
                strokeWidth="1.2"
              />
              <polygon
                points="562,146 476,236 648,236"
                fill="#047857"
                stroke="#10b981"
                strokeWidth="1.2"
              />
              <polygon
                points="562,192 454,292 670,292"
                fill="#064e3b"
                stroke="#10b981"
                strokeWidth="1.2"
              />

              {/* Guirnaldas luminosas */}
              <path
                d="M 518 168 Q 562 184 606 168"
                fill="none"
                stroke={deliveredCount >= 2 ? "#fde047" : "#1e293b"}
                strokeWidth="2.5"
                strokeDasharray="6 6"
              />
              <path
                d="M 492 218 Q 562 240 632 218"
                fill="none"
                stroke={deliveredCount >= 4 ? "#38bdf8" : "#1e293b"}
                strokeWidth="2.5"
                strokeDasharray="6 6"
              />
              <path
                d="M 472 272 Q 562 296 652 272"
                fill="none"
                stroke={deliveredCount >= 6 ? "#fb7185" : "#1e293b"}
                strokeWidth="2.5"
                strokeDasharray="6 6"
              />

              {/* Adornos vinculados a cada suministro */}
              {SUPPLY_STATIONS.map((station, idx) => {
                const isLit = idx < deliveredCount;
                const isHighlighted = selectedStation === idx;
                return station.ornaments.map((orn, oIdx) => (
                  <g key={`${station.id}-${oIdx}`}>
                    {isLit && isHighlighted ? (
                      <circle
                        cx={orn.cx}
                        cy={orn.cy}
                        r="11"
                        fill={station.color}
                        opacity="0.28"
                      />
                    ) : null}
                    <circle
                      cx={orn.cx}
                      cy={orn.cy}
                      r={isHighlighted ? 6.5 : 5.2}
                      fill={isLit ? station.color : "#334155"}
                      stroke={isLit ? "#fefce8" : "#475569"}
                      strokeWidth="1.2"
                      className={isLit ? "aoc-star-twinkle" : undefined}
                      style={
                        {
                          "--twinkle-delay": `${(idx * 0.35 + oIdx * 0.6).toFixed(2)}s`,
                          "--twinkle-dur": "2.4s",
                        } as CSSProperties
                      }
                    />
                  </g>
                ));
              })}

              {/* Regalos bajo el árbol */}
              {SUPPLY_STATIONS.map((station, idx) => {
                const isDelivered = idx < deliveredCount;
                return (
                  <g
                    key={`gift-${station.id}`}
                    opacity={isDelivered ? 1 : 0.2}
                    transform={`translate(${station.giftX}, 306)`}
                  >
                    <rect
                      x="0"
                      y="0"
                      width="22"
                      height="20"
                      rx="3"
                      fill={station.giftColor}
                    />
                    <rect x="9" y="0" width="4" height="20" fill="#fef08a" />
                    <rect x="0" y="8" width="22" height="4" fill="#fef08a" />
                  </g>
                );
              })}

              {/* Estrella superior del árbol */}
              <polygon
                points="562,76 567,90 582,90 570,99 574,113 562,104 550,113 554,99 542,90 557,90"
                fill={isComplete ? "#fbbf24" : "#475569"}
                stroke={isComplete ? "#fef08a" : "#64748b"}
                strokeWidth="1.4"
                className={isComplete ? "aoc-topper-pulse" : undefined}
              />
            </g>

            {/* Vías del tren */}
            <line
              x1="0"
              y1="344"
              x2="465"
              y2="344"
              stroke="#475569"
              strokeWidth="4"
            />
            <line
              x1="0"
              y1="348"
              x2="465"
              y2="348"
              stroke="#1e293b"
              strokeWidth="3"
              strokeDasharray="10 8"
            />

            {/* Tren de suministros entrando en la estación */}
            <g
              style={{
                transform: `translateX(${trainShiftX}px)`,
                transition: "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {/* Haz de luz de la locomotora */}
              <polygon
                points="426,310 515,288 515,340 426,326"
                fill="url(#aoc26-headlight)"
              />

              {/* 6 vagones de suministros */}
              {SUPPLY_STATIONS.map((station, idx) => {
                const wagonX = 32 + idx * 52;
                const isDelivered = idx < deliveredCount;
                return (
                  <g key={`wagon-${station.id}`} transform={`translate(${wagonX}, 306)`}>
                    {/* Enganche */}
                    <line
                      x1="44"
                      y1="26"
                      x2="52"
                      y2="26"
                      stroke="#94a3b8"
                      strokeWidth="2.5"
                    />
                    {/* Vagón */}
                    <rect
                      x="0"
                      y="6"
                      width="44"
                      height="26"
                      rx="4"
                      fill="#1e293b"
                      stroke={isDelivered ? station.color : "#475569"}
                      strokeWidth="1.8"
                    />
                    {/* Carga luminosa */}
                    <rect
                      x="6"
                      y="0"
                      width="32"
                      height="10"
                      rx="3"
                      fill={station.color}
                      opacity={isDelivered ? 0.95 : 0.4}
                    />
                    <text
                      x="22"
                      y="23"
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="monospace"
                      fontWeight="bold"
                      fill={isDelivered ? station.color : "#94a3b8"}
                    >
                      {station.wagonCode}
                    </text>
                    {/* Ruedas */}
                    <circle cx="11" cy="34" r="5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
                    <circle cx="33" cy="34" r="5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
                  </g>
                );
              })}

              {/* Locomotora navideña */}
              <g transform="translate(344, 286)">
                {/* Chimenea + vapor */}
                <rect x="58" y="4" width="12" height="22" rx="2" fill="#334155" />
                <circle
                  cx="64"
                  cy="0"
                  r="6"
                  fill="#e2e8f0"
                  className="aoc-steam-puff"
                  style={{ "--steam-delay": "0s" } as CSSProperties}
                />
                <circle
                  cx="60"
                  cy="-6"
                  r="5"
                  fill="#cbd5e1"
                  className="aoc-steam-puff"
                  style={{ "--steam-delay": "0.9s" } as CSSProperties}
                />
                {/* Cabina y caldera */}
                <rect
                  x="0"
                  y="14"
                  width="32"
                  height="38"
                  rx="4"
                  fill="#b91c1c"
                  stroke="#fca5a5"
                  strokeWidth="1.4"
                />
                <rect x="7" y="21" width="18" height="14" rx="2" fill="#fde047" />
                <rect
                  x="30"
                  y="24"
                  width="50"
                  height="28"
                  rx="5"
                  fill="#991b1b"
                  stroke="#fbbf24"
                  strokeWidth="1.4"
                />
                {/* Quitanieves frontal */}
                <polygon points="80,40 94,54 80,54" fill="#fbbf24" />
                {/* Foco */}
                <circle cx="81" cy="33" r="3.5" fill="#fef08a" />
                {/* Ruedas */}
                <circle cx="16" cy="54" r="7" fill="#0f172a" stroke="#fbbf24" strokeWidth="2" />
                <circle cx="44" cy="54" r="6" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.8" />
                <circle cx="68" cy="54" r="6" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.8" />
              </g>
            </g>

            {/* Arco mágico de entrega hacia el árbol */}
            {deliveredCount > 0 ? (
              <path
                d="M 420 296 Q 485 182 562 198"
                fill="none"
                stroke={highlightedStation.color}
                strokeWidth="2.5"
                strokeDasharray="6 6"
                opacity={isComplete ? 0.45 : 0.85}
              />
            ) : null}

            {/* Copos de nieve cayendo */}
            <g pointerEvents="none">
              {SNOWFLAKES.map((flake, idx) => (
                <circle
                  key={idx}
                  cx={flake.x}
                  cy="0"
                  r={flake.r}
                  fill="#f8fafc"
                  className="aoc-snow-flake"
                  style={
                    {
                      "--snow-dur": flake.dur,
                      "--snow-delay": flake.delay,
                      "--snow-drift": flake.drift,
                      "--snow-opacity": flake.opacity,
                    } as CSSProperties
                  }
                />
              ))}
            </g>

            {/* Cartel superior festivo dentro del lienzo */}
            <g transform="translate(24, 22)">
              <rect
                x="0"
                y="0"
                width="342"
                height="62"
                rx="12"
                fill="#0f1511"
                fillOpacity="0.78"
                stroke={isComplete ? "#fbbf24" : "#3d5444"}
                strokeWidth="1.4"
              />
              <text
                x="16"
                y="26"
                fontSize="13"
                fontFamily="monospace"
                fontWeight="bold"
                fill={isComplete ? "#fbbf24" : "#34d399"}
              >
                {isComplete
                  ? "★ ¡FELIZ NAVIDAD · 24/24 ESTRELLAS! ★"
                  : `Entregando suministros (${deliveredCount}/6)...`}
              </text>
              <text
                x="16"
                y="46"
                fontSize="11"
                fontFamily="monospace"
                fill="#cbd5e1"
              >
                {isComplete
                  ? "Los elfos tienen todo listo para Nochebuena."
                  : `[${highlightedStation.wagonCode}] ${highlightedStation.supply}`}
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* Estaciones de suministros de los elfos */}
      <div className="rounded-2xl border border-border bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Suministros entregados en el taller
          </h3>
          <span className="font-mono text-xs text-slate-400">
            Pulsa una estación para resaltar sus adornos en el árbol
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SUPPLY_STATIONS.map((station, idx) => {
            const isDelivered = idx < deliveredCount;
            const isSelected = selectedStation === idx;
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => {
                  setSelectedStation(isSelected ? null : idx);
                  if (!isDelivered) {
                    setDeliveredCount(idx + 1);
                  }
                }}
                className={`flex flex-col gap-1 rounded-xl border p-3.5 text-left transition-all ${
                  isSelected
                    ? "border-star/70 bg-surface-elevated ring-1 ring-star/40"
                    : isDelivered
                      ? "border-border bg-background/70 hover:border-slate-500"
                      : "border-border/50 bg-background/30 opacity-60 hover:opacity-90"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-mono text-xs font-semibold text-foreground">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                      style={{
                        backgroundColor: station.accentBg,
                        color: station.color,
                      }}
                    >
                      <SupplyIcon kind={station.iconKind} />
                    </span>
                    <span>{station.supply}</span>
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap font-mono text-[11px] ${
                      isDelivered ? "text-code" : "text-slate-500"
                    }`}
                  >
                    {isDelivered ? "✓ Listo" : "En tren"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  {station.elvesWork}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                  {station.daysLabel}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Guirnalda de los 12 días completados */}
      <div className="rounded-2xl border border-border bg-surface p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Resumen del calendario · 12 días, 24 estrellas
          </h3>
          <span className="font-mono text-xs text-star">★★★★★★★★★★★★</span>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {COMPLETED_DAYS.map((item) => (
            <Link
              key={item.day}
              href={`/2026/${item.day}`}
              title={`Día ${String(item.day).padStart(2, "0")} — ${item.name}`}
              className="group flex flex-col items-center justify-center rounded-xl border border-border/80 bg-background/60 px-2 py-2.5 text-center transition-colors hover:border-star/50 hover:bg-surface-elevated"
            >
              <span className="font-mono text-xs font-semibold text-foreground group-hover:text-code">
                Día {String(item.day).padStart(2, "0")}
              </span>
              <span className="mt-0.5 text-xs text-star" aria-label="2 estrellas">
                ★★
              </span>
              <span className="mt-0.5 w-full truncate text-[10px] text-slate-400">
                {item.name}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* CTA principal para volver al inicio */}
      <div className="flex flex-col items-center justify-between gap-5 rounded-2xl border border-code/35 bg-gradient-to-br from-surface via-surface-elevated to-surface p-6 text-center sm:flex-row sm:text-left">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-star">
            ★ Misión cumplida · Advent of Code 2026
          </p>
          <h3 className="mt-1 text-xl font-bold tracking-tight text-foreground">
            ¡Has completado todos los retos de 2026!
          </h3>
          <p className="mt-1 max-w-xl text-sm text-slate-300">
            Puedes volver al inicio para repasar cualquier visualización interactiva,
            inspeccionar los algoritmos en Python o admirar tu calendario oficial.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-center gap-3">
          <Link
            href="/2026"
            className="inline-flex items-center gap-2 rounded-xl bg-code px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-code"
          >
            <span aria-hidden="true">←</span>
            <span>Volver al inicio</span>
          </Link>
          <a
            href="https://adventofcode.com/2026"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-star/40 bg-star/10 px-4 py-2.5 text-sm font-medium text-star transition-colors hover:bg-star/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-star"
          >
            <span>Calendario oficial AoC</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      {/* Atribuciones a los autores del reto */}
      <section
        aria-label="Atribuciones y créditos de Advent of Code"
        className="rounded-2xl border border-border bg-surface/80 p-5"
      >
        <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-slate-400">
          Atribuciones y créditos del reto
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-4 text-sm leading-relaxed text-slate-300 md:grid-cols-2">
          <div className="rounded-xl border border-border/70 bg-background/50 p-4">
            <p className="font-semibold text-foreground">
              Advent of Code 2026 · Eric Wastl
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Todos los enunciados, la historia navideña, los huevos de pascua y el
              diseño original de los puzzles de{" "}
              <a
                href="https://adventofcode.com/2026"
                target="_blank"
                rel="noopener noreferrer"
                className="text-code underline decoration-code/40 underline-offset-2 hover:text-star"
              >
                Advent of Code
              </a>{" "}
              son obra de <strong className="text-slate-200">Eric Wastl</strong>.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 font-mono text-xs">
              <a
                href="https://was.tl/"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-slate-300 transition-colors hover:border-code/60 hover:text-code"
              >
                was.tl ↗
              </a>
              <a
                href="https://bsky.app/profile/was.tl"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-slate-300 transition-colors hover:border-code/60 hover:text-code"
              >
                Bluesky ↗
              </a>
              <a
                href="https://hachyderm.io/@ericwastl"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-slate-300 transition-colors hover:border-code/60 hover:text-code"
              >
                Mastodon ↗
              </a>
              <a
                href="https://adventofcode.com/2026/support"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-star/40 bg-star/10 px-2.5 py-1 text-star transition-colors hover:bg-star/20"
              >
                Apoyar AoC++ ★ ↗
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-background/50 p-4">
            <p className="font-semibold text-foreground">
              Equipo de beta testers y comunidad
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Gracias también a los beta testers, colaboradores, moderadores y a toda
              la comunidad que prueba los retos y comparte soluciones cada diciembre.
              Esta web es un visualizador interactivo independiente creado para explorar
              las soluciones en Python paso a paso.
            </p>
            <p className="mt-2.5 font-mono text-[11px] text-slate-500">
              Créditos completos oficiales disponibles en{" "}
              <a
                href="https://adventofcode.com/2026/about"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-300 underline decoration-slate-600 underline-offset-2 hover:text-code"
              >
                adventofcode.com/2026/about ↗
              </a>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
