export const SITE_NAME = "Advent of Code 2026 · JBDev23";
export const SITE_SHORT_NAME = "AoC 2026";
export const SITE_DEFAULT_TITLE =
  "Advent of Code 2026 — Visualizador Interactivo · JBDev23";
export const SITE_DESCRIPTION =
  "Explora los 12 retos de Advent of Code 2026 con visualizaciones interactivas paso a paso, enunciados en español y soluciones comentadas en Python, por JBDev23.";
export const SITE_AUTHOR_NAME = "JBDev23";
export const SITE_AUTHOR_URL = "https://www.jbdev23.com/es";
export const SITE_LOCALE = "es_ES";
export const SITE_THEME_COLOR = "#c81e25";
export const SITE_BACKGROUND_COLOR = "#faf5eb";
export const SITE_LAST_MODIFIED = "2026-12-12";

export const SITE_KEYWORDS = [
  "Advent of Code 2026",
  "Advent of Code",
  "AoC 2026",
  "visualizaciones interactivas",
  "algoritmos",
  "estructuras de datos",
  "Python",
  "soluciones Advent of Code",
  "programación competitiva",
  "JBDev23",
];

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function getSiteUrl(): URL {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL;

  if (configured) {
    return new URL(normalizeUrl(configured));
  }

  return new URL("http://localhost:3000");
}

export function getAbsoluteUrl(pathname: string): string {
  const base = getSiteUrl().origin;
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${base}${normalizedPath}`;
}
