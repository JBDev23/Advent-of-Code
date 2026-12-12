import Link from "next/link";
import type { Metadata } from "next";
import { SITE_LOCALE, SITE_NAME } from "@/lib/site";

const LEGAL_DESCRIPTION =
  "Información legal, aviso de no afiliación con Advent of Code, propiedad intelectual y política de cero cookies de este proyecto personal de JBDev23.";

export const metadata: Metadata = {
  title: "Aviso Legal y Créditos",
  description: LEGAL_DESCRIPTION,
  alternates: {
    canonical: "/legal",
  },
  openGraph: {
    type: "website",
    locale: SITE_LOCALE,
    url: "/legal",
    siteName: SITE_NAME,
    title: "Aviso Legal y Créditos — Advent of Code 2026",
    description: LEGAL_DESCRIPTION,
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Advent of Code 2026 — Visualizador interactivo por JBDev23",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Aviso Legal y Créditos — Advent of Code 2026",
    description: LEGAL_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

export default function LegalPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <nav aria-label="Navegación" className="mb-8">
        <Link
          href="/2026"
          className="brutalist-lift inline-flex min-h-10 items-center gap-2 border-3 border-ink bg-card px-4 py-2 font-mono text-xs font-black uppercase tracking-wider text-ink shadow-[4px_4px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-xmas-gold hover:shadow-[6px_6px_0_var(--color-ink)] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-xmas-red"
        >
          <span aria-hidden="true">←</span>
          <span>Volver a los retos 2026</span>
        </Link>
      </nav>

      {/* Hero Header Card */}
      <header className="relative mb-10 overflow-hidden border-4 border-ink bg-card text-ink shadow-[8px_8px_0_var(--color-xmas-red)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-ink bg-xmas-red px-5 py-2.5 text-white">
          <span className="font-mono text-xs font-black uppercase tracking-widest">
            Información Legal · Transparencia
          </span>
          <span className="inline-flex items-center gap-1.5 border-2 border-ink bg-xmas-gold px-2.5 py-0.5 font-mono text-xs font-black uppercase tracking-wider text-ink">
            <span aria-hidden="true">★</span>
            <span>0 Cookies</span>
          </span>
        </div>

        <div className="p-5 sm:p-7">
          <h1 className="balance-heading day-display-title font-heading uppercase tracking-tight text-ink">
            Aviso Legal y Créditos
          </h1>
          <p className="pretty-copy mt-3 max-w-2xl text-sm font-medium leading-relaxed text-ink-muted sm:text-base">
            Información sobre la titularidad de este sitio, su relación con
            Advent of Code, la propiedad intelectual y el respeto a tu
            privacidad.
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-7">
        {/* 1. Titularidad */}
        <section
          aria-labelledby="legal-titularidad"
          className="border-4 border-ink bg-card shadow-[6px_6px_0_var(--color-ink)]"
        >
          <div className="border-b-4 border-ink bg-xmas-pine px-5 py-2.5 text-white">
            <h2
              id="legal-titularidad"
              className="font-heading text-xl uppercase tracking-wide sm:text-2xl"
            >
              1. Titularidad y finalidad del sitio
            </h2>
          </div>
          <div className="pretty-copy space-y-3 p-5 text-sm font-medium leading-relaxed text-ink sm:p-6 sm:text-base">
            <p>
              Este sitio web es un proyecto personal, educativo y sin ánimo de
              lucro creado y mantenido por{" "}
              <a
                href="https://www.jbdev23.com/es"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-black text-xmas-red underline decoration-2 underline-offset-4 transition-colors hover:text-xmas-pine focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red"
              >
                JBDev23 ↗
              </a>
              .
            </p>
            <p>
              Su único propósito es compartir visualizaciones interactivas y
              soluciones en Python para ilustrar algoritmos y estructuras de
              datos aplicados a los retos navideños de programación.
            </p>
          </div>
        </section>

        {/* 2. No afiliación con Advent of Code */}
        <section
          aria-labelledby="legal-aoc"
          className="border-4 border-ink bg-card shadow-[6px_6px_0_var(--color-xmas-red)]"
        >
          <div className="border-b-4 border-ink bg-xmas-gold px-5 py-2.5 text-ink">
            <h2
              id="legal-aoc"
              className="font-heading text-xl uppercase tracking-wide sm:text-2xl"
            >
              2. Aviso de no afiliación con Advent of Code
            </h2>
          </div>
          <div className="pretty-copy space-y-3 p-5 text-sm font-medium leading-relaxed text-ink sm:p-6 sm:text-base">
            <p>
              Esta página es un proyecto independiente y{" "}
              <strong>
                no está afiliada, patrocinada ni respaldada por Advent of Code
                ni por Eric Wastl
              </strong>
              .
            </p>
            <p>
              <strong>Advent of Code</strong> es una marca registrada de{" "}
              <a
                href="https://was.tl/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-black text-xmas-red underline decoration-2 underline-offset-4 transition-colors hover:text-xmas-pine focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red"
              >
                Eric Wastl ↗
              </a>{" "}
              (
              <a
                href="https://adventofcode.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-black text-xmas-red underline decoration-2 underline-offset-4 transition-colors hover:text-xmas-pine focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red"
              >
                adventofcode.com ↗
              </a>
              ). Los enunciados mostrados en esta web son resúmenes propios
              redactados en español con fines didácticos y no reproducen
              literalmente los textos originales. Cada reto enlaza directamente
              a su página oficial.
            </p>
            <p>
              En cumplimiento de las{" "}
              <a
                href="https://adventofcode.com/about#faq_copying"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-black text-xmas-red underline decoration-2 underline-offset-4 transition-colors hover:text-xmas-pine focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red"
              >
                normas de uso de Advent of Code ↗
              </a>
              , este sitio y su repositorio{" "}
              <strong>
                no incluyen, sirven ni redistribuyen archivos de entrada
                personales (inputs de usuario)
              </strong>{" "}
              de Advent of Code. Todos los conjuntos de datos grandes empleados
              en las visualizaciones interactivas son{" "}
              <strong>datasets sintéticos propios</strong> generados de forma
              determinista para este proyecto, sin relación con ningún input
              personal oficial.
            </p>
          </div>
        </section>

        {/* 3. Privacidad y Cookies */}
        <section
          aria-labelledby="legal-privacidad"
          className="border-4 border-ink bg-card shadow-[6px_6px_0_var(--color-xmas-pine)]"
        >
          <div className="border-b-4 border-ink bg-xmas-pine px-5 py-2.5 text-white">
            <h2
              id="legal-privacidad"
              className="font-heading text-xl uppercase tracking-wide sm:text-2xl"
            >
              3. Privacidad y política de cookies
            </h2>
          </div>
          <div className="pretty-copy space-y-3 p-5 text-sm font-medium leading-relaxed text-ink sm:p-6 sm:text-base">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Cero cookies:</strong> Esta web no instala cookies
                propias ni de terceros, ni utiliza almacenamiento local con
                fines de seguimiento o publicidad.
              </li>
              <li>
                <strong>Sin analítica ni rastreadores:</strong> No se cargan
                scripts de analítica externa, píxeles ni redes publicitarias.
              </li>
              <li>
                <strong>Sin recogida de datos personales:</strong> No existen
                formularios, registros de usuario, comentarios ni suscripciones.
              </li>
              <li>
                <strong>Tipografías locales:</strong> Las fuentes empleadas se
                autoalojan junto a la aplicación, sin peticiones a servidores de
                terceros durante la navegación.
              </li>
            </ul>
            <p className="text-ink-muted">
              Al igual que en cualquier sitio web, el proveedor de alojamiento
              puede registrar datos técnicos mínimos de conexión (como la
              dirección IP o el navegador) en sus registros de servidor
              estándar, exclusivamente por motivos de seguridad y operación.
            </p>
          </div>
        </section>

        {/* 4. Propiedad intelectual y responsabilidad */}
        <section
          aria-labelledby="legal-propiedad"
          className="border-4 border-ink bg-card shadow-[6px_6px_0_var(--color-ink)]"
        >
          <div className="border-b-4 border-ink bg-ink px-5 py-2.5 text-paper">
            <h2
              id="legal-propiedad"
              className="font-heading text-xl uppercase tracking-wide sm:text-2xl"
            >
              4. Propiedad intelectual y enlaces externos
            </h2>
          </div>
          <div className="pretty-copy space-y-3 p-5 text-sm font-medium leading-relaxed text-ink sm:p-6 sm:text-base">
            <p>
              El código de las soluciones en Python, los scripts y datasets
              sintéticos propios, el diseño de la interfaz y las visualizaciones
              interactivas han sido desarrollados por JBDev23 con fines
              divulgativos y se ofrecen &laquo;tal cual&raquo;, sin garantías de
              ningún tipo.
            </p>
            <p>
              Este sitio contiene enlaces a páginas externas (como{" "}
              <span className="font-mono font-bold">adventofcode.com</span> o{" "}
              <span className="font-mono font-bold">jbdev23.com</span>) sobre
              cuyos contenidos y políticas no se asume responsabilidad.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
