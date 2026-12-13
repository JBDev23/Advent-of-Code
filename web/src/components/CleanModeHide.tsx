"use client";

import type { ReactNode } from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

function CleanModeHideInner({ children }: { children: ReactNode }) {
  const searchParams = useSearchParams();

  if (searchParams.get("clean") === "1") {
    return null;
  }

  return <>{children}</>;
}

export function CleanModeHide({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={children}>
      <CleanModeHideInner>{children}</CleanModeHideInner>
    </Suspense>
  );
}
