"use client";

import type { ReactNode } from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ChallengePartTabs } from "@/components/ChallengePartTabs";
import type { ChallengeDetail, PartKey } from "@/lib/challenges";

interface ChallengePageShellProps {
  challenge: ChallengeDetail;
  chrome: ReactNode;
  structuredData: ReactNode;
}

function parseRequestedPart(partParam: string | null): PartKey {
  return partParam === "2" ? "part2" : "part1";
}

function ChallengePageShellInner({
  challenge,
  chrome,
  structuredData,
}: ChallengePageShellProps) {
  const searchParams = useSearchParams();
  const isClean = searchParams.get("clean") === "1";
  const requestedPart = parseRequestedPart(searchParams.get("part"));

  if (isClean) {
    return (
      <main
        aria-label={`Visualización · ${challenge.title}`}
        className="flex min-h-screen w-full items-center justify-center bg-paper p-6 sm:p-8"
      >
        <h1 className="sr-only">{challenge.title}</h1>
        <div className="w-full max-w-6xl">
          <ChallengePartTabs
            key={requestedPart}
            challenge={challenge}
            initialPart={requestedPart}
            clean
          />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {structuredData}
      {chrome}
      <ChallengePartTabs
        key={requestedPart}
        challenge={challenge}
        initialPart={requestedPart}
      />
    </main>
  );
}

export function ChallengePageShell({
  challenge,
  chrome,
  structuredData,
}: ChallengePageShellProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          {structuredData}
          {chrome}
          <ChallengePartTabs challenge={challenge} initialPart="part1" />
        </main>
      }
    >
      <ChallengePageShellInner
        challenge={challenge}
        chrome={chrome}
        structuredData={structuredData}
      />
    </Suspense>
  );
}
