import Link from "next/link";
import type { Metadata } from "next";
import { FestiveDivider } from "@/components/FestiveDivider";
import { FestiveMarquee } from "@/components/FestiveMarquee";
import { getAllChallenges2026 } from "@/lib/challenges";
import {
  getAbsoluteUrl,
  SITE_AUTHOR_NAME,
  SITE_AUTHOR_URL,
  SITE_DESCRIPTION,
  SITE_LOCALE,
  SITE_NAME,
} from "@/lib/site";

export const metadata: Metadata = {
  title: "Retos 2026 — Visualizaciones Interactivas",
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/2026",
  },
  openGraph: {
    type: "website",
    locale: SITE_LOCALE,
    url: "/2026",
    siteName: SITE_NAME,
    title: "Advent of Code 2026 — 12 Retos con Visualizaciones Interactivas",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Advent of Code 2026 — Visualizador interactivo y soluciones en Python por JBDev23",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Advent of Code 2026 — 12 Retos con Visualizaciones Interactivas",
    description: SITE_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

function parseChallengeName(title: string): string {
  const parts = title.split("—");
  if (parts.length > 1) {
    return parts.slice(1).join("—").trim();
  }
  return title;
}

interface CardTheme {
  cardClass: string;
  topBarClass: string;
  statusBadgeClass: string;
  titleClass: string;
  descClass: string;
  tagClass: string;
  footerClass: string;
  pathClass: string;
  ctaClass: string;
  badgeText: string;
}

function getCardTheme(day: number, isEmpty: boolean): CardTheme {
  if (isEmpty) {
    return {
      cardClass:
        "border-4 border-dashed border-ink/70 bg-paper-alt text-ink-muted shadow-[5px_5px_0_rgb(18_18_18_/_0.35)] hover:-translate-x-0.5 hover:-translate-y-0.5",
      topBarClass: "border-b-4 border-ink/70 bg-paper text-ink-muted",
      statusBadgeClass: "border-2 border-ink/60 bg-paper-alt text-ink-muted",
      titleClass: "text-ink-muted group-hover:text-ink",
      descClass: "text-ink-muted",
      tagClass: "border-2 border-ink/40 bg-paper text-ink-muted",
      footerClass: "border-t-4 border-ink/50 bg-paper/70",
      pathClass: "text-ink-muted",
      ctaClass:
        "border-2 border-ink/70 bg-paper text-ink group-hover:bg-ink group-hover:text-paper",
      badgeText: "○ Vacío",
    };
  }

  // Day 12: Special Collector Grand Finale card (dark ink + gold)
  if (day === 12) {
    return {
      cardClass:
        "border-4 border-ink bg-ink text-paper shadow-[8px_8px_0_var(--color-xmas-gold)] hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[11px_11px_0_var(--color-xmas-red)]",
      topBarClass: "border-b-4 border-ink bg-xmas-gold text-ink",
      statusBadgeClass: "border-2 border-ink bg-xmas-red text-white",
      titleClass: "text-paper group-hover:text-xmas-gold",
      descClass: "text-paper/85",
      tagClass: "border-2 border-paper/40 bg-paper/10 text-xmas-gold",
      footerClass: "border-t-4 border-paper/20 bg-paper/5",
      pathClass: "text-paper/75",
      ctaClass:
        "border-2 border-paper bg-xmas-red text-white group-hover:bg-xmas-gold group-hover:text-ink group-hover:border-ink",
      badgeText: "★★ Gran Final",
    };
  }

  const slot = day % 3;
  if (slot === 1) {
    // Christmas Red accent
    return {
      cardClass:
        "border-4 border-ink bg-card text-ink shadow-[7px_7px_0_var(--color-xmas-red)] hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[10px_10px_0_var(--color-ink)]",
      topBarClass: "border-b-4 border-ink bg-xmas-red text-white",
      statusBadgeClass: "border-2 border-ink bg-xmas-gold text-ink",
      titleClass: "text-ink group-hover:text-xmas-red",
      descClass: "text-ink-muted",
      tagClass: "border-2 border-ink bg-xmas-red-soft text-ink",
      footerClass: "border-t-4 border-ink bg-paper",
      pathClass: "text-ink-muted",
      ctaClass:
        "border-2 border-ink bg-ink text-paper group-hover:bg-xmas-red group-hover:text-white",
      badgeText: "★★ Disponible",
    };
  }

  if (slot === 2) {
    // Pine Green accent
    return {
      cardClass:
        "border-4 border-ink bg-card text-ink shadow-[7px_7px_0_var(--color-xmas-pine)] hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[10px_10px_0_var(--color-ink)]",
      topBarClass: "border-b-4 border-ink bg-xmas-pine text-white",
      statusBadgeClass: "border-2 border-ink bg-xmas-gold text-ink",
      titleClass: "text-ink group-hover:text-xmas-pine",
      descClass: "text-ink-muted",
      tagClass: "border-2 border-ink bg-xmas-pine-soft text-ink",
      footerClass: "border-t-4 border-ink bg-paper",
      pathClass: "text-ink-muted",
      ctaClass:
        "border-2 border-ink bg-ink text-paper group-hover:bg-xmas-pine group-hover:text-white",
      badgeText: "★★ Disponible",
    };
  }

  // Star Gold accent
  return {
    cardClass:
      "border-4 border-ink bg-card text-ink shadow-[7px_7px_0_var(--color-ink)] hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[10px_10px_0_var(--color-xmas-red)]",
    topBarClass: "border-b-4 border-ink bg-xmas-gold text-ink",
    statusBadgeClass: "border-2 border-ink bg-xmas-pine text-white",
    titleClass: "text-ink group-hover:text-xmas-red",
    descClass: "text-ink-muted",
    tagClass: "border-2 border-ink bg-xmas-gold-soft text-ink",
    footerClass: "border-t-4 border-ink bg-paper",
    pathClass: "text-ink-muted",
    ctaClass:
      "border-2 border-ink bg-ink text-paper group-hover:bg-xmas-gold group-hover:text-ink",
    badgeText: "★★ Disponible",
  };
}

export default function Year2026Page() {
  const challenges = getAllChallenges2026();
  const availableCount = challenges.filter(
    (c) => c.status === "available",
  ).length;
  const totalStars = availableCount * 2;
  const maxStars = challenges.length * 2;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${getAbsoluteUrl("/")}#website`,
        url: getAbsoluteUrl("/2026"),
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "es",
        author: {
          "@type": "Person",
          name: SITE_AUTHOR_NAME,
          url: SITE_AUTHOR_URL,
        },
      },
      {
        "@type": "CollectionPage",
        "@id": `${getAbsoluteUrl("/2026")}#webpage`,
        url: getAbsoluteUrl("/2026"),
        name: "Advent of Code 2026 — 12 Retos con Visualizaciones Interactivas",
        description: SITE_DESCRIPTION,
        inLanguage: "es",
        isPartOf: { "@id": `${getAbsoluteUrl("/")}#website` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: challenges.length,
          itemListElement: challenges.map((challenge, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: challenge.title,
            description: challenge.shortDescription,
            url: getAbsoluteUrl(`/2026/${challenge.slug}`),
          })),
        },
      },
    ],
  };

  return (
    <main className="flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      {/* =====================================================================
          HERO BANNER · Christmas Red Neo-Brutalist Poster
         ===================================================================== */}
      <section className="relative overflow-hidden border-b-4 border-ink bg-xmas-red text-white">
        {/* Subtle diagonal fabric weave texture */}
        <div
          aria-hidden="true"
          className="brutalist-weave pointer-events-none absolute inset-0 text-paper opacity-[0.14]"
        />

        {/* Decorative geometric festive SVGs (Pine tree & 8-point Snowflake) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 140"
          className="animate-aoc-float pointer-events-none absolute -top-6 -left-6 hidden h-44 w-44 text-ink opacity-15 lg:block"
        >
          <polygon points="60,8 96,54 78,54 106,96 84,96 112,126 8,126 36,96 14,96 42,54 24,54" fill="currentColor" />
          <rect x="48" y="126" width="24" height="14" fill="currentColor" />
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 120 120"
          className="animate-aoc-float-delayed pointer-events-none absolute right-6 -bottom-8 hidden h-48 w-48 text-xmas-gold opacity-20 lg:block"
        >
          <polygon
            points="60,4 74,32 106,18 92,48 118,60 92,72 106,102 74,88 60,116 46,88 14,102 28,72 2,60 28,48 14,18 46,32"
            fill="currentColor"
          />
        </svg>

        <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Copy & CTAs */}
            <div className="flex flex-col items-start gap-6 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex -rotate-1 items-center gap-2 border-3 border-ink bg-xmas-gold px-3 py-1.5 font-mono text-[11px] font-black uppercase tracking-wider text-ink shadow-[4px_4px_0_var(--color-ink)] sm:px-3.5 sm:text-sm sm:tracking-widest">
                  <span aria-hidden="true">★</span>
                  <span>Calendario de Adviento · Edición 2026</span>
                </span>

                <a
                  href="https://www.jbdev23.com/es"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="brutalist-lift inline-flex rotate-1 items-center gap-1.5 border-3 border-ink bg-ink px-3 py-1.5 font-mono text-[11px] font-black uppercase tracking-wider text-paper shadow-[4px_4px_0_var(--color-xmas-gold)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-paper hover:text-ink focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-xmas-gold sm:px-3.5 sm:text-sm"
                >
                  <span>Por JBDev23</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </div>

              <h1 className="balance-heading hero-display-title font-heading uppercase tracking-tight text-white drop-shadow-[5px_5px_0_var(--color-ink)]">
                Advent of Code{" "}
                <span className="text-xmas-gold">2026</span>
              </h1>

              <p className="pretty-copy max-w-2xl border-4 border-ink bg-paper p-4 text-sm font-bold leading-relaxed text-ink shadow-[6px_6px_0_var(--color-ink)] sm:p-5 sm:text-base">
                Explora los 12 retos navideños de forma visual. Entra en cada
                tarjeta para leer el enunciado, controlar la visualización paso
                a paso del algoritmo e inspeccionar la solución en Python.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <a
                  href="#retos"
                  className="brutalist-lift inline-flex min-h-12 items-center justify-center gap-2.5 border-4 border-ink bg-xmas-pine px-6 py-3 font-heading text-xl uppercase tracking-wider text-white shadow-[6px_6px_0_var(--color-ink)] hover:-translate-x-1 hover:-translate-y-1 hover:bg-xmas-pine-dark hover:shadow-[9px_9px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-gold sm:text-2xl"
                >
                  <span>Explorar retos</span>
                  <span aria-hidden="true">↓</span>
                </a>

                <Link
                  href="/2026/1"
                  className="brutalist-lift inline-flex min-h-12 items-center justify-center gap-2.5 border-4 border-ink bg-xmas-gold px-6 py-3 font-heading text-xl uppercase tracking-wider text-ink shadow-[6px_6px_0_var(--color-ink)] hover:-translate-x-1 hover:-translate-y-1 hover:bg-paper hover:shadow-[9px_9px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-paper sm:text-2xl"
                >
                  <span>Empezar Día 01</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>

            {/* Right Festive Ticket / Quick Advent Calendar Panel */}
            <aside
              aria-label="Resumen de progreso y acceso rápido por días"
              className="lg:col-span-5"
            >
              <div className="border-4 border-ink bg-paper text-ink shadow-[10px_10px_0_var(--color-ink)]">
                {/* Ticket top bar */}
                <div className="flex items-center justify-between gap-2 border-b-4 border-ink bg-xmas-pine px-4 py-2.5 text-white">
                  <span className="font-heading text-sm uppercase tracking-widest sm:text-base">
                    Control del Taller · 2026
                  </span>
                  <span className="border-2 border-ink bg-xmas-gold px-2 py-0.5 font-mono text-xs font-black text-ink">
                    {totalStars}/{maxStars} ★
                  </span>
                </div>

                {/* Stats */}
                <div className="flex flex-col gap-5 p-5">
                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="border-3 border-ink bg-xmas-red-soft p-3.5 shadow-[4px_4px_0_var(--color-ink)]">
                      <span className="block font-mono text-[11px] font-black uppercase tracking-wider text-ink-muted">
                        Retos activos
                      </span>
                      <span className="mt-1 block font-heading text-3xl leading-none text-xmas-red sm:text-4xl">
                        {availableCount} / {challenges.length}
                      </span>
                    </div>

                    <div className="border-3 border-ink bg-xmas-gold-soft p-3.5 shadow-[4px_4px_0_var(--color-ink)]">
                      <span className="block font-mono text-[11px] font-black uppercase tracking-wider text-ink-muted">
                        Estrellas
                      </span>
                      <span className="mt-1 block font-heading text-3xl leading-none text-ink sm:text-4xl">
                        {totalStars}{" "}
                        <span aria-hidden="true" className="text-xmas-red">
                          ★
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Quick 12-day Advent Grid */}
                  <div>
                    <p className="mb-2.5 font-mono text-xs font-black uppercase tracking-wider text-ink-muted">
                      Acceso directo · Calendario 01–12
                    </p>
                    <ul
                      role="list"
                      className="grid grid-cols-4 gap-2 sm:grid-cols-6"
                    >
                      {challenges.map((challenge) => {
                        const label = String(challenge.day).padStart(2, "0");
                        const isAvail = challenge.status === "available";
                        const hoverBg =
                          challenge.day === 12
                            ? "bg-ink text-xmas-gold hover:bg-xmas-gold hover:text-ink"
                            : challenge.day % 3 === 1
                              ? "bg-card text-ink hover:bg-xmas-red hover:text-white"
                              : challenge.day % 3 === 2
                                ? "bg-card text-ink hover:bg-xmas-pine hover:text-white"
                                : "bg-card text-ink hover:bg-xmas-gold hover:text-ink";

                        return (
                          <li key={challenge.day}>
                            <Link
                              href={`/2026/${challenge.slug}`}
                              aria-label={`Ir al ${challenge.title}`}
                              className={`brutalist-lift flex min-h-11 flex-col items-center justify-center border-2 border-ink p-1.5 font-mono text-xs font-black shadow-[2px_2px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red ${
                                isAvail
                                  ? hoverBg
                                  : "border-dashed bg-paper-alt text-ink-muted"
                              }`}
                            >
                              <span>{label}</span>
                              <span
                                aria-hidden="true"
                                className={`text-[10px] leading-none ${
                                  challenge.day === 12
                                    ? "text-current"
                                    : "text-xmas-red"
                                }`}
                              >
                                {isAvail ? "★★" : "○"}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Scrolling Festive Marquee */}
      <FestiveMarquee />

      {/* =====================================================================
          CHALLENGES GRID SECTION
         ===================================================================== */}
      <section
        id="retos"
        aria-labelledby="retos-heading"
        className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="mb-10 flex flex-col gap-5 border-b-4 border-ink pb-7 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col items-start gap-3">
            <span className="inline-block -rotate-1 border-3 border-ink bg-xmas-pine px-3.5 py-1 font-mono text-xs font-black uppercase tracking-widest text-white shadow-[4px_4px_0_var(--color-ink)]">
              12 Días · 24 Visualizaciones
            </span>
            <h2
              id="retos-heading"
              className="balance-heading section-display-title font-heading uppercase tracking-tight text-ink"
            >
              Los Retos de{" "}
              <span className="text-xmas-red drop-shadow-[3px_3px_0_var(--color-ink)]">
                Navidad 2026
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs font-black uppercase">
            <span className="inline-flex items-center gap-1.5 border-2 border-ink bg-xmas-red px-2.5 py-1 text-white shadow-[3px_3px_0_var(--color-ink)]">
              <span aria-hidden="true">■</span>
              <span>Parte 1 &amp; 2</span>
            </span>
            <span className="inline-flex items-center gap-1.5 border-2 border-ink bg-xmas-pine px-2.5 py-1 text-white shadow-[3px_3px_0_var(--color-ink)]">
              <span aria-hidden="true">▶</span>
              <span>Interactivo</span>
            </span>
            <span className="inline-flex items-center gap-1.5 border-2 border-ink bg-xmas-gold px-2.5 py-1 text-ink shadow-[3px_3px_0_var(--color-ink)]">
              <span aria-hidden="true">★</span>
              <span>Python</span>
            </span>
          </div>
        </div>

        <ul
          role="list"
          className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3"
        >
          {challenges.map((challenge) => {
            const dayLabel = String(challenge.day).padStart(2, "0");
            const isEmpty = challenge.status === "empty";
            const challengeName = parseChallengeName(challenge.title);
            const theme = getCardTheme(challenge.day, isEmpty);

            return (
              <li key={challenge.day} className="flex">
                <article className="flex w-full">
                  <Link
                    href={`/2026/${challenge.slug}`}
                    className={`brutalist-lift group flex w-full flex-col justify-between focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-xmas-red ${theme.cardClass}`}
                  >
                    {/* Colored Top Tag Bar */}
                    <div
                      className={`flex items-center justify-between gap-2 px-4 py-2.5 ${theme.topBarClass}`}
                    >
                      <span className="font-mono text-xs font-black uppercase tracking-widest">
                        Día {dayLabel}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[11px] font-black uppercase tracking-wider ${theme.statusBadgeClass}`}
                      >
                        {theme.badgeText}
                      </span>
                    </div>

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col gap-3 p-5 sm:p-6">
                      <h3
                        className={`balance-heading font-heading text-2xl leading-tight uppercase tracking-tight transition-colors sm:text-3xl ${theme.titleClass}`}
                      >
                        <span className="sr-only">Día {dayLabel} — </span>
                        {challengeName}
                      </h3>

                      <p
                        className={`pretty-copy text-sm font-medium leading-relaxed ${theme.descClass}`}
                      >
                        {challenge.shortDescription}
                      </p>

                      {!isEmpty ? (
                        <div className="mt-auto flex flex-wrap gap-2 pt-3">
                          <span
                            className={`px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${theme.tagClass}`}
                          >
                            2 Partes
                          </span>
                          <span
                            className={`px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${theme.tagClass}`}
                          >
                            Visualización
                          </span>
                          <span
                            className={`px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${theme.tagClass}`}
                          >
                            Python
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {/* Card Footer Bar */}
                    <div
                      className={`flex items-center justify-between gap-3 px-5 py-3.5 ${theme.footerClass}`}
                    >
                      <span
                        className={`min-w-0 truncate font-mono text-xs font-bold ${theme.pathClass}`}
                      >
                        {isEmpty
                          ? "Sin solución todavía"
                          : `2026/${challenge.folder}/solution.py`}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 px-3 py-1 font-mono text-xs font-black uppercase tracking-wider transition-colors ${theme.ctaClass}`}
                      >
                        <span>Abrir</span>
                        <span
                          aria-hidden="true"
                          className="transition-transform duration-150 group-hover:translate-x-0.5"
                        >
                          →
                        </span>
                      </span>
                    </div>
                  </Link>
                </article>
              </li>
            );
          })}
        </ul>

        <FestiveDivider />

        {/* Bottom Christmas Finale Callout */}
        <div className="border-4 border-ink bg-xmas-pine p-6 text-white shadow-[8px_8px_0_var(--color-ink)] sm:p-8">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="flex flex-col gap-2">
              <span className="inline-flex w-fit items-center gap-1.5 border-2 border-ink bg-xmas-gold px-2.5 py-0.5 font-mono text-xs font-black uppercase tracking-widest text-ink">
                <span aria-hidden="true">★</span>
                <span>Epílogo Navideño · 24 Estrellas</span>
              </span>
              <h3 className="balance-heading font-heading text-3xl uppercase tracking-tight text-white sm:text-4xl">
                ¿Has visto ya el cierre del Día 12?
              </h3>
              <p className="pretty-copy max-w-2xl text-sm font-medium text-white/90 sm:text-base">
                Visita el último reto para ver la compresión fractal del taller
                en la Parte 1 y el tren navideño entregando todos los
                suministros en la Parte 2.
              </p>
            </div>

            <Link
              href="/2026/12"
              className="brutalist-lift inline-flex min-h-12 shrink-0 items-center justify-center gap-2 border-4 border-ink bg-xmas-gold px-6 py-3 font-heading text-xl uppercase tracking-wider text-ink shadow-[5px_5px_0_var(--color-ink)] hover:-translate-x-1 hover:-translate-y-1 hover:bg-paper hover:shadow-[8px_8px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-paper"
            >
              <span>Ir al Día 12</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
