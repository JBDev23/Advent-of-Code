import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChallengePageShell } from "@/components/ChallengePageShell";
import {
  getAllChallenges2026,
  getChallengeDetail,
  getChallengeMeta,
} from "@/lib/challenges";
import {
  getAbsoluteUrl,
  SITE_AUTHOR_NAME,
  SITE_AUTHOR_URL,
  SITE_LAST_MODIFIED,
  SITE_LOCALE,
  SITE_NAME,
} from "@/lib/site";

export function generateStaticParams() {
  return getAllChallenges2026().map((challenge) => ({
    day: challenge.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ day: string }>;
}): Promise<Metadata> {
  const { day } = await params;
  const challenge = getChallengeMeta(day);

  if (!challenge) {
    return {
      title: "Reto no encontrado",
      robots: { index: false, follow: true },
    };
  }

  const canonicalPath = `/2026/${challenge.slug}`;
  const description = `${challenge.shortDescription} Incluye enunciado en español, visualización interactiva paso a paso y solución en Python.`;

  return {
    title: challenge.title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "article",
      locale: SITE_LOCALE,
      url: canonicalPath,
      siteName: SITE_NAME,
      title: `${challenge.title} — Advent of Code 2026`,
      description,
      authors: [SITE_AUTHOR_NAME],
    },
    twitter: {
      card: "summary_large_image",
      title: `${challenge.title} — Advent of Code 2026`,
      description,
    },
  };
}

function getHeaderAccent(day: number, isEmpty: boolean) {
  if (isEmpty) {
    return {
      card: "border-4 border-dashed border-ink bg-paper-alt text-ink shadow-[6px_6px_0_var(--color-ink)]",
      bar: "border-b-4 border-ink bg-paper text-ink-muted",
      badge: "border-2 border-ink bg-paper-alt text-ink-muted",
      desc: "text-ink-muted",
      watermark: "text-ink/10",
    };
  }
  if (day === 12) {
    return {
      card: "border-4 border-ink bg-ink text-paper shadow-[8px_8px_0_var(--color-xmas-gold)]",
      bar: "border-b-4 border-ink bg-xmas-gold text-ink",
      badge: "border-2 border-ink bg-xmas-red text-white",
      desc: "text-paper/85",
      watermark: "text-xmas-gold/15",
    };
  }
  const slot = day % 3;
  if (slot === 1) {
    return {
      card: "border-4 border-ink bg-card text-ink shadow-[8px_8px_0_var(--color-xmas-red)]",
      bar: "border-b-4 border-ink bg-xmas-red text-white",
      badge: "border-2 border-ink bg-xmas-gold text-ink",
      desc: "text-ink-muted",
      watermark: "text-xmas-red/12",
    };
  }
  if (slot === 2) {
    return {
      card: "border-4 border-ink bg-card text-ink shadow-[8px_8px_0_var(--color-xmas-pine)]",
      bar: "border-b-4 border-ink bg-xmas-pine text-white",
      badge: "border-2 border-ink bg-xmas-gold text-ink",
      desc: "text-ink-muted",
      watermark: "text-xmas-pine/12",
    };
  }
  return {
    card: "border-4 border-ink bg-card text-ink shadow-[8px_8px_0_var(--color-ink)]",
    bar: "border-b-4 border-ink bg-xmas-gold text-ink",
    badge: "border-2 border-ink bg-xmas-pine text-white",
    desc: "text-ink-muted",
    watermark: "text-ink/10",
  };
}

function ChallengeDetailSkeleton() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-8 flex items-center justify-between gap-4">
        <div className="h-10 w-56 animate-pulse border-3 border-ink bg-paper-alt shadow-[4px_4px_0_var(--color-ink)]" />
        <div className="flex gap-2">
          <div className="h-10 w-24 animate-pulse border-3 border-ink bg-paper-alt" />
          <div className="h-10 w-24 animate-pulse border-3 border-ink bg-paper-alt" />
        </div>
      </div>

      <div className="mb-8 border-4 border-ink bg-card shadow-[8px_8px_0_var(--color-ink)]">
        <div className="h-10 animate-pulse border-b-4 border-ink bg-xmas-red/30" />
        <div className="space-y-3 p-6">
          <div className="h-10 w-3/4 animate-pulse bg-paper-alt" />
          <div className="h-5 w-1/2 animate-pulse bg-paper-alt" />
        </div>
      </div>

      <div className="flex flex-col gap-8">
        <div className="h-32 animate-pulse border-4 border-ink bg-card shadow-[6px_6px_0_var(--color-ink)]" />
        <div className="h-80 animate-pulse border-4 border-ink bg-ink shadow-[8px_8px_0_var(--color-xmas-pine)]" />
        <div className="h-28 animate-pulse border-4 border-ink bg-card shadow-[6px_6px_0_var(--color-xmas-gold)]" />
      </div>
    </main>
  );
}

async function ChallengeDetailContent({
  params,
}: {
  params: Promise<{ day: string }>;
}) {
  const { day } = await params;
  const challenge = await getChallengeDetail(day);

  if (!challenge) {
    notFound();
  }

  const dayLabel = String(challenge.day).padStart(2, "0");
  const isEmpty = challenge.status === "empty";
  const prevDay = challenge.day > 1 ? challenge.day - 1 : null;
  const nextDay = challenge.day < 12 ? challenge.day + 1 : null;
  const accent = getHeaderAccent(challenge.day, isEmpty);

  const challengeUrl = getAbsoluteUrl(`/2026/${challenge.slug}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: `${challenge.title} — Advent of Code 2026`,
        description: challenge.shortDescription,
        url: challengeUrl,
        inLanguage: "es",
        dateModified: SITE_LAST_MODIFIED,
        programmingLanguage: "Python",
        author: {
          "@type": "Person",
          name: SITE_AUTHOR_NAME,
          url: SITE_AUTHOR_URL,
        },
        isPartOf: {
          "@type": "WebSite",
          name: SITE_NAME,
          url: getAbsoluteUrl("/2026"),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Retos 2026",
            item: getAbsoluteUrl("/2026"),
          },
          {
            "@type": "ListItem",
            position: 2,
            name: challenge.title,
            item: challengeUrl,
          },
        ],
      },
    ],
  };

  const structuredData = (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
      }}
    />
  );

  const chrome = (
    <>
      <nav
        aria-label="Navegación entre retos"
        className="mb-8 flex flex-wrap items-center justify-between gap-4 text-sm"
      >
        <Link
          href="/2026"
          className="brutalist-lift inline-flex min-h-10 items-center gap-2 border-3 border-ink bg-card px-4 py-2 font-mono text-xs font-black uppercase tracking-wider text-ink shadow-[4px_4px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-xmas-gold hover:shadow-[6px_6px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-xmas-red"
        >
          <span aria-hidden="true">←</span>
          <span>Volver a los retos 2026</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs font-black uppercase">
          {prevDay ? (
            <Link
              href={`/2026/${prevDay}`}
              className="brutalist-lift inline-flex min-h-10 items-center gap-1.5 border-3 border-ink bg-card px-3.5 py-2 text-ink shadow-[4px_4px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-xmas-pine hover:text-white hover:shadow-[6px_6px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-xmas-red"
            >
              <span aria-hidden="true">←</span>
              <span>Día {String(prevDay).padStart(2, "0")}</span>
            </Link>
          ) : null}
          {nextDay ? (
            <Link
              href={`/2026/${nextDay}`}
              className="brutalist-lift inline-flex min-h-10 items-center gap-1.5 border-3 border-ink bg-card px-3.5 py-2 text-ink shadow-[4px_4px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-xmas-red hover:text-white hover:shadow-[6px_6px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-xmas-red"
            >
              <span>Día {String(nextDay).padStart(2, "0")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          ) : null}
        </div>
      </nav>

      {/* Hero Header Card */}
      <header className={`relative mb-9 overflow-hidden ${accent.card}`}>
        {/* Top Tag Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 ${accent.bar}`}
        >
          <span className="font-mono text-xs font-black uppercase tracking-widest">
            Advent of Code 2026 · Día {dayLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 font-mono text-xs font-black uppercase tracking-wider ${accent.badge}`}
          >
            <span aria-hidden="true">{isEmpty ? "○" : "★★"}</span>
            <span>
              {isEmpty
                ? "Vacío de momento"
                : challenge.day === 12
                  ? "Gran Final"
                  : "Disponible"}
            </span>
          </span>
        </div>

        {/* Title & Description */}
        <div className="relative p-5 sm:p-7">
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-1/2 right-4 hidden -translate-y-1/2 select-none font-heading text-8xl leading-none sm:block md:text-9xl ${accent.watermark}`}
          >
            #{dayLabel}
          </span>

          <h1 className="balance-heading day-display-title relative z-10 font-heading uppercase tracking-tight">
            {challenge.title}
          </h1>
          <p
            className={`pretty-copy relative z-10 mt-3 max-w-3xl text-sm font-medium leading-relaxed sm:text-base ${accent.desc}`}
          >
            {challenge.shortDescription}
          </p>
        </div>
      </header>
    </>
  );

  return (
    <ChallengePageShell
      challenge={challenge}
      structuredData={structuredData}
      chrome={chrome}
    />
  );
}

export default function ChallengeDetailPage({
  params,
}: {
  params: Promise<{ day: string }>;
}) {
  return (
    <Suspense fallback={<ChallengeDetailSkeleton />}>
      <ChallengeDetailContent params={params} />
    </Suspense>
  );
}
