import { ImageResponse } from "next/og";
import { OG_FONTS } from "@/lib/og-fonts";

export const alt =
  "Advent of Code 2026 — Visualizador interactivo y soluciones en Python por JBDev23";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

function StarIcon({
  size = 24,
  color = "#121212",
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

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#c81e25",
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
              backgroundColor: "#f4b400",
              border: "5px solid #121212",
              padding: "10px 22px",
              boxShadow: "6px 6px 0 #121212",
              fontSize: "24px",
              fontWeight: 900,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            <StarIcon size={24} color="#121212" />
            <span>CALENDARIO DE ADVIENTO · EDICIÓN 2026</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "#121212",
              color: "#faf5eb",
              border: "5px solid #faf5eb",
              padding: "10px 22px",
              boxShadow: "6px 6px 0 #f4b400",
              fontSize: "24px",
              fontWeight: 900,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            POR JBDEV23
          </div>
        </div>

        {/* Center poster card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#faf5eb",
            border: "6px solid #121212",
            boxShadow: "14px 14px 0 #121212",
            padding: "40px 44px",
            gap: "20px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: "20px",
              fontFamily: "Anton",
              fontSize: "92px",
              fontWeight: 400,
              lineHeight: 1,
              letterSpacing: "0.01em",
              textTransform: "uppercase",
            }}
          >
            <span style={{ color: "#121212" }}>ADVENT OF CODE</span>
            <span style={{ color: "#c81e25" }}>2026</span>
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "30px",
              fontWeight: 700,
              lineHeight: 1.35,
              color: "#3d3a35",
            }}
          >
            Visualizaciones interactivas paso a paso, enunciados en español y
            soluciones en Python de los 12 retos navideños.
          </div>
        </div>

        {/* Bottom strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "16px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  backgroundColor: "#146b3a",
                  color: "#ffffff",
                  border: "4px solid #121212",
                  padding: "10px 20px",
                  boxShadow: "5px 5px 0 #121212",
                  fontSize: "22px",
                  fontWeight: 900,
                  textTransform: "uppercase",
                }}
              >
                <span>12 DÍAS · 24 ESTRELLAS</span>
                <StarIcon size={20} color="#f4b400" />
              </div>
            <div
              style={{
                display: "flex",
                backgroundColor: "#f4b400",
                color: "#121212",
                border: "4px solid #121212",
                padding: "10px 20px",
                boxShadow: "5px 5px 0 #121212",
                fontSize: "22px",
                fontWeight: 900,
                textTransform: "uppercase",
              }}
            >
              PYTHON + ANIMACIONES
            </div>
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "24px",
              fontWeight: 800,
              color: "#faf5eb",
              letterSpacing: "0.04em",
            }}
          >
            jbdev23.com
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: OG_FONTS },
  );
}
