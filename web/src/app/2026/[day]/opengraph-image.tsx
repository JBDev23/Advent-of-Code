import { ImageResponse } from "next/og";
import { getAllChallenges2026, getChallengeMeta } from "@/lib/challenges";
import { OG_FONTS } from "@/lib/og-fonts";

export const alt = "Reto de Advent of Code 2026 — Visualizador · JBDev23";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export function generateStaticParams() {
  return getAllChallenges2026().map((challenge) => ({
    day: challenge.slug,
  }));
}

function getDayPalette(day: number) {
  if (day === 12) {
    return {
      bg: "#121212",
      barBg: "#f4b400",
      barText: "#121212",
      badgeBg: "#c81e25",
      badgeText: "#ffffff",
      cardBg: "#faf5eb",
      shadowColor: "#f4b400",
      accentText: "#c81e25",
    };
  }
  const slot = day % 3;
  if (slot === 1) {
    return {
      bg: "#c81e25",
      barBg: "#121212",
      barText: "#faf5eb",
      badgeBg: "#f4b400",
      badgeText: "#121212",
      cardBg: "#faf5eb",
      shadowColor: "#121212",
      accentText: "#c81e25",
    };
  }
  if (slot === 2) {
    return {
      bg: "#146b3a",
      barBg: "#121212",
      barText: "#faf5eb",
      badgeBg: "#f4b400",
      badgeText: "#121212",
      cardBg: "#faf5eb",
      shadowColor: "#121212",
      accentText: "#146b3a",
    };
  }
  return {
    bg: "#f4b400",
    barBg: "#121212",
    barText: "#faf5eb",
    badgeBg: "#c81e25",
    badgeText: "#ffffff",
    cardBg: "#faf5eb",
    shadowColor: "#121212",
    accentText: "#c81e25",
  };
}

function parseChallengeName(title: string): string {
  const parts = title.split("—");
  if (parts.length > 1) {
    return parts.slice(1).join("—").trim();
  }
  return title;
}

function StarIcon({
  size = 22,
  color = "#f4b400",
}: {
  size?: number;
  color?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      xmlns="http://www.w3.org/2000/svg"
    >
      <polygon points="12,1.5 15.1,8.1 22.3,9.1 17.1,14.1 18.4,21.2 12,17.8 5.6,21.2 6.9,14.1 1.7,9.1 8.9,8.1" />
    </svg>
  );
}

export default async function DayOpenGraphImage({
  params,
}: {
  params: Promise<{ day: string }>;
}) {
  const { day } = await params;
  const challenge = getChallengeMeta(day);
  const dayNum = challenge?.day ?? 1;
  const dayLabel = String(dayNum).padStart(2, "0");
  const challengeName = challenge
    ? parseChallengeName(challenge.title)
    : `Día ${dayLabel}`;
  const description =
    challenge?.shortDescription ??
    "Visualización interactiva paso a paso y solución en Python.";
  const palette = getDayPalette(dayNum);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: palette.bg,
          padding: "48px",
          fontFamily: "Space Grotesk",
          fontWeight: 700,
          color: "#121212",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              backgroundColor: palette.barBg,
              color: palette.barText,
              border: "5px solid #121212",
              padding: "10px 22px",
              boxShadow: `6px 6px 0 ${palette.shadowColor}`,
              fontSize: "24px",
              fontWeight: 900,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            <StarIcon size={22} color={palette.barText} />
            <span>ADVENT OF CODE 2026</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: palette.badgeBg,
              color: palette.badgeText,
              border: "5px solid #121212",
              padding: "10px 24px",
              boxShadow: `6px 6px 0 ${palette.shadowColor}`,
              fontSize: "26px",
              fontWeight: 900,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            <span>DÍA {dayLabel}</span>
            <StarIcon size={22} color={palette.badgeText} />
            <StarIcon size={22} color={palette.badgeText} />
          </div>
        </div>

        {/* Center card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: palette.cardBg,
            border: "6px solid #121212",
            boxShadow: `14px 14px 0 ${palette.shadowColor}`,
            padding: "42px 46px",
            gap: "20px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "24px",
              fontWeight: 900,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: palette.accentText,
            }}
          >
            RETO #{dayLabel} · PARTE 1 &amp; PARTE 2
          </div>

          <div
            style={{
              display: "flex",
              fontFamily: "Anton",
              fontSize: "82px",
              fontWeight: 400,
              lineHeight: 1.02,
              letterSpacing: "0.01em",
              textTransform: "uppercase",
              color: "#121212",
            }}
          >
            {challengeName}
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "28px",
              fontWeight: 700,
              lineHeight: 1.35,
              color: "#3d3a35",
            }}
          >
            {description}
          </div>
        </div>

        {/* Footer strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "14px" }}>
            <div
              style={{
                display: "flex",
                backgroundColor: "#faf5eb",
                color: "#121212",
                border: "4px solid #121212",
                padding: "8px 18px",
                boxShadow: "4px 4px 0 #121212",
                fontSize: "20px",
                fontWeight: 900,
                textTransform: "uppercase",
              }}
            >
              VISUALIZACIÓN INTERACTIVA
            </div>
            <div
              style={{
                display: "flex",
                backgroundColor: "#146b3a",
                color: "#ffffff",
                border: "4px solid #121212",
                padding: "8px 18px",
                boxShadow: "4px 4px 0 #121212",
                fontSize: "20px",
                fontWeight: 900,
                textTransform: "uppercase",
              }}
            >
              SOLUCIÓN PYTHON
            </div>
          </div>

          <div
            style={{
              display: "flex",
              backgroundColor: "#121212",
              color: "#faf5eb",
              border: "4px solid #faf5eb",
              padding: "8px 20px",
              fontSize: "22px",
              fontWeight: 900,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            JBDEV23
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: OG_FONTS },
  );
}
