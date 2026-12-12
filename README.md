# Advent of Code · JBDev23

Repositorio personal de **[JBDev23](https://www.jbdev23.com/es)** con mis soluciones en Python para **Advent of Code** (ediciones **2024**, **2025** y **2026**) y el **visualizador web interactivo** de la edición **2026**.

## Estructura del repositorio

| Carpeta | Contenido |
| --- | --- |
| [`web/`](./web) | Aplicación web en **Next.js 16 + Tailwind CSS v4** con 24 visualizaciones interactivas paso a paso, enunciados en español y visor de código Python para los 12 retos de 2026. Consulta [`web/README.md`](./web/README.md) para más detalles. |
| [`2026/`](./2026) | Soluciones en Python de los 12 días (`day01`–`day12`), ejemplos y generador de datasets sintéticos propios para las visualizaciones. |
| [`2025/`](./2025) | Soluciones en Python de los retos de 2025 (`Day 1`–`Day 12`). |
| [`2024/`](./2024) | Soluciones en Python de los retos de 2024 (`Day 1`–`Day 10`). |

## Inicio rápido (Web 2026)

```bash
cd web
pnpm install
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000) para acceder al visualizador en `/2026`.

## Privacidad y normas de Advent of Code

Siguiendo las [normas de uso de Advent of Code](https://adventofcode.com/about#faq_copying), este repositorio **no incluye archivos de entrada personales (`input.txt`)**. Los conjuntos de datos grandes usados en la web (`2026/dayXX/synthetic.txt`) son datasets sintéticos generados de forma determinista para este proyecto.
