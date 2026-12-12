# Advent of Code 2026 — Visualizador Interactivo

Aplicación web creada por **[JBDev23](https://www.jbdev23.com/es)** para explorar los **12 retos de Advent of Code 2026** de forma visual e interactiva. Cada día incluye su enunciado resumido en español, visualizaciones paso a paso tanto para la Parte 1 como para la Parte 2, y el código fuente en Python con resaltado de sintaxis.

---

## Qué ofrece la web

- **Calendario completo de 2026 (12 días · 24 estrellas)**: vista general en `/2026` con acceso rápido a cada reto y tarjetas temáticas con estética *Christmas Neo-Brutalist*.
- **24 visualizaciones interactivas paso a paso**: controles de reproducción, velocidad, avance manual y selector de datos (ejemplo oficial reducido o dataset sintético propio) para entender cómo funciona cada algoritmo en tiempo real.
- **Soluciones en Python separadas por parte**: lectura directa de `../2026/dayXX/solution.py`, extracción automática de las funciones y dependencias de `part1` y `part2`, y resaltado en servidor con **Shiki** (`github-dark-default`).
- **Cumplimiento y privacidad**:
  - **Sin inputs personales de Advent of Code**: los datasets grandes de las visualizaciones son conjuntos sintéticos generados de forma determinista (`synthetic.txt`).
  - **Cero cookies y sin rastreadores**: no utiliza analítica externa, scripts de terceros ni almacenamiento de seguimiento (detallado en `/legal`).
- **SEO y metadatos listos para producción**:
  - `sitemap.xml`, `robots.txt` y `manifest.webmanifest` generados estáticamente.
  - Imágenes Open Graph dinámicas (1200×630) para la portada y para cada día (`/2026/[day]/opengraph-image`).
  - Datos estructurados JSON-LD (`WebSite`, `CollectionPage`, `ItemList`, `TechArticle`, `BreadcrumbList`).
  - Favicon SVG, `favicon.ico` multi-resolución, `apple-icon.png` e iconos PWA.
  - Cabeceras de seguridad configuradas en `next.config.ts`.

---

## Stack técnico

- **Framework**: Next.js 16 (App Router, Turbopack, Cache Components y Partial Prefetching)
- **UI y estilos**: React 19 + Tailwind CSS v4 (`@tailwindcss/turbopack`)
- **Tipografías**: Anton, Space Grotesk y Geist Mono autoalojadas con `next/font/google`
- **Resaltado de código**: Shiki v4
- **Gestor de paquetes**: pnpm

---

## Estructura principal

```text
web/
├── public/                     # Iconos PWA (192x192, 512x512)
└── src/
    ├── app/
    │   ├── 2026/
    │   │   ├── page.tsx        # Portada y calendario de los 12 retos
    │   │   └── [day]/
    │   │       ├── page.tsx    # Detalle de cada día (enunciado, viz, código)
    │   │       └── opengraph-image.tsx
    │   ├── legal/page.tsx      # Aviso legal, no afiliación y política de 0 cookies
    │   ├── opengraph-image.tsx # Tarjeta social principal
    │   ├── sitemap.ts          # Sitemap XML estático
    │   ├── robots.ts           # Reglas robots.txt
    │   ├── manifest.ts         # Web App Manifest
    │   ├── not-found.tsx       # Página 404 personalizada
    │   ├── icon.svg / favicon.ico / apple-icon.png
    │   └── layout.tsx
    ├── components/
    │   ├── visualizations/     # 24 componentes interactivos (Day01Viz–Day12Part2Viz)
    │   ├── ChallengePartTabs.tsx
    │   ├── CodeViewer.tsx
    │   ├── StatementRenderer.tsx
    │   ├── SiteHeader.tsx / SiteFooter.tsx
    │   └── FestiveMarquee.tsx / FestiveDivider.tsx
    └── lib/
        ├── challenges.ts       # Carga de soluciones Python, datasets y extracción por parte
        ├── statements-2026.ts  # Títulos y resúmenes en español de los 12 días
        └── site.ts             # Configuración centralizada de SEO y URL canónica
```

---

## Desarrollo local

```bash
cd web
pnpm install
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000) (redirige automáticamente a `/2026`).

### Scripts disponibles

```bash
pnpm dev      # Servidor de desarrollo
pnpm lint     # Comprobación con ESLint
pnpm build    # Compilación y prerenderizado de producción
pnpm start    # Servidor de producción local
```

---

## Variables de entorno

Copia `.env.example` a `.env.local` si quieres fijar la URL canónica de producción:

```bash
NEXT_PUBLIC_SITE_URL=https://aoc.jbdev23.com
```

Si despliegas en Vercel sin definir `NEXT_PUBLIC_SITE_URL`, la aplicación detecta automáticamente `VERCEL_PROJECT_PRODUCTION_URL`.

---

## Despliegue en Vercel

1. Importa el repositorio raíz (`Advent of Code`) en Vercel.
2. Configura **Root Directory** como `web` (mantener la raíz del repo permite que Next.js lea `../2026/dayXX/{solution.py,example.txt,synthetic.txt}` durante el build).
3. Añade la variable de entorno `NEXT_PUBLIC_SITE_URL` con tu dominio final (sin barra al final).
4. Ejecuta el despliegue (Vercel detecta automáticamente `pnpm` y `next build`).

---

## Aviso legal

Proyecto personal y educativo sin afiliación, patrocinio ni respaldo de **Advent of Code** ni de **Eric Wastl**. Todos los enunciados son resúmenes propios en español y no se incluye ningún archivo `input.txt` personal.
