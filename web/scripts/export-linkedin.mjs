#!/usr/bin/env node

/**
 * Automated LinkedIn video exporter for Advent of Code 2026 visualizations.
 *
 * Records clean-mode visualizations via Playwright Chromium and encodes
 * LinkedIn-optimized H.264 MP4 individual clips + a stitched showcase reel
 * using FFmpeg (system PATH first, ffmpeg-static fallback).
 *
 * Usage:
 *   pnpm export:linkedin
 *   pnpm export:linkedin -- --format 1:1 --only 8:1,12:1
 *   pnpm export:linkedin -- --only 8:1 --no-stitch
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, "..");
const DEFAULT_CONFIG_PATH = path.join(__dirname, "export-clips.json");
const EXPORTS_DIR = path.join(WEB_DIR, "exports");
const CLIPS_DIR = path.join(EXPORTS_DIR, "clips");
const RAW_DIR = path.join(EXPORTS_DIR, "raw");

const FORMATS = {
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
};

const LINKEDIN_FFMPEG_FLAGS = [
  "-c:v",
  "libx264",
  "-profile:v",
  "high",
  "-level",
  "4.2",
  "-pix_fmt",
  "yuv420p",
  "-r",
  "30",
  "-crf",
  "18",
  "-preset",
  "slow",
  "-movflags",
  "+faststart",
  "-an",
];

const DEFAULT_URL = "http://localhost:3000";
const DEFAULT_DURATION_SEC = 8;
const DEFAULT_WARMUP_MS = 300;
const DEFAULT_CROSSFADE_SEC = 0.35;
const TAIL_BUFFER_MS = 800;
const STAGE_MARGIN_PX = 32;
const STAGE_SHADOW_PAD_PX = 10;

function pad2(num) {
  return String(num).padStart(2, "0");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function printHelp() {
  console.log(`
Exportador de vídeos para LinkedIn · Advent of Code 2026

Uso:
  node scripts/export-linkedin.mjs [opciones]
  pnpm export:linkedin -- [opciones]

Opciones:
  --url <url>          URL base de la web (por defecto: ${DEFAULT_URL}).
                       Si es local y no responde, levanta Next.js automáticamente.
  --format <16:9|1:1>  Relación de aspecto: 16:9 (1920x1080) o 1:1 (1080x1080).
                       Por defecto: 16:9.
  --only <lista>       Exportar solo clips concretos, ej: --only 8:1,12:1 o --only 8:1.
  --no-stitch          Genera solo los clips individuales sin unir el reel final.
  --crossfade <seg>    Duración del fundido entre clips en el reel (por defecto: ${DEFAULT_CROSSFADE_SEC}; 0 = corte limpio).
  --config <ruta>      Ruta alternativa al JSON de clips (por defecto: scripts/export-clips.json).
  --keep-raw           Conserva los archivos temporales .webm en exports/raw/.
  -h, --help           Muestra esta ayuda.
`);
}

function parseArgs(argv) {
  const options = {
    url: DEFAULT_URL,
    format: "16:9",
    only: null,
    noStitch: false,
    keepRaw: false,
    configPath: DEFAULT_CONFIG_PATH,
    crossfadeSec: DEFAULT_CROSSFADE_SEC,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") continue;

    if (arg === "-h" || arg === "--help") {
      options.help = true;
      continue;
    }

    if (arg === "--no-stitch") {
      options.noStitch = true;
      continue;
    }

    if (arg === "--keep-raw") {
      options.keepRaw = true;
      continue;
    }

    const readValue = (flagName) => {
      if (arg.includes("=")) {
        return arg.slice(arg.indexOf("=") + 1);
      }
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error(`Falta el valor para ${flagName}`);
      }
      i++;
      return next;
    };

    if (arg === "--url" || arg.startsWith("--url=")) {
      options.url = readValue("--url").replace(/\/+$/, "");
    } else if (arg === "--format" || arg.startsWith("--format=")) {
      options.format = readValue("--format");
    } else if (arg === "--only" || arg.startsWith("--only=")) {
      options.only = readValue("--only");
    } else if (arg === "--config" || arg.startsWith("--config=")) {
      options.configPath = path.resolve(process.cwd(), readValue("--config"));
    } else if (arg === "--crossfade" || arg.startsWith("--crossfade=")) {
      const val = Number(readValue("--crossfade"));
      if (!Number.isFinite(val) || val < 0) {
        throw new Error(`Valor inválido para --crossfade: debe ser un número >= 0`);
      }
      options.crossfadeSec = val;
    } else {
      throw new Error(`Flag desconocida: ${arg}. Usa --help para ver las opciones.`);
    }
  }

  if (!(options.format in FORMATS)) {
    throw new Error(
      `Formato inválido "${options.format}". Usa "16:9" (1920x1080) o "1:1" (1080x1080).`,
    );
  }

  return options;
}

function parseOnlySelectors(rawOnly) {
  return rawOnly
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => {
      const match = /^(\d{1,2})(?:[:\-](\d))?$/.exec(token);
      if (!match) {
        throw new Error(
          `Selector inválido en --only: "${token}". Usa formato "dia:parte" (ej. "8:1,12:1").`,
        );
      }
      const day = Number.parseInt(match[1], 10);
      const part = match[2] ? Number.parseInt(match[2], 10) : null;
      if (day < 1 || day > 12) {
        throw new Error(`Día fuera de rango en --only: ${day} (esperado 1-12).`);
      }
      if (part !== null && part !== 1 && part !== 2) {
        throw new Error(`Parte inválida en --only: ${part} (esperado 1 o 2).`);
      }
      return { day, part };
    });
}

function normalizeClip(raw, index) {
  const day = Number(raw.day);
  const part = Number(raw.part ?? 1);
  if (!Number.isInteger(day) || day < 1 || day > 12) {
    throw new Error(`Clip #${index + 1}: "day" inválido (${raw.day}).`);
  }
  if (part !== 1 && part !== 2) {
    throw new Error(`Clip #${index + 1}: "part" inválido (${raw.part}). Usa 1 o 2.`);
  }

  const durationSec = Number(raw.durationSec ?? DEFAULT_DURATION_SEC);
  const warmupMs = Number(raw.warmupMs ?? DEFAULT_WARMUP_MS);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error(`Clip #${index + 1}: "durationSec" debe ser > 0.`);
  }
  if (!Number.isFinite(warmupMs) || warmupMs < 0) {
    throw new Error(`Clip #${index + 1}: "warmupMs" debe ser >= 0.`);
  }

  const clicks = Array.isArray(raw.clicks)
    ? raw.clicks.map((c) => String(c).trim()).filter(Boolean)
    : [];

  return {
    day,
    part,
    label: raw.label || `Día ${pad2(day)} · Parte ${part}`,
    dataset: raw.dataset ? String(raw.dataset) : undefined,
    speed: raw.speed ? String(raw.speed) : undefined,
    clicks,
    durationSec,
    warmupMs,
    autoPlay: raw.autoPlay !== false,
  };
}

async function loadClips(configPath, onlyArg) {
  if (!existsSync(configPath)) {
    throw new Error(`No se encontró el archivo de configuración: ${configPath}`);
  }
  const parsed = JSON.parse(await readFile(configPath, "utf-8"));
  const rawList = Array.isArray(parsed) ? parsed : parsed?.clips;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error(`El archivo ${configPath} debe contener un array no vacío de clips.`);
  }

  const allClips = rawList.map(normalizeClip);
  const configCrossfade =
    !Array.isArray(parsed) && typeof parsed?.crossfadeSec === "number"
      ? parsed.crossfadeSec
      : null;

  if (!onlyArg) {
    return { clips: allClips, configCrossfade };
  }

  const selectors = parseOnlySelectors(onlyArg);
  const selected = [];

  for (const sel of selectors) {
    const matches = allClips.filter(
      (c) => c.day === sel.day && (sel.part === null || c.part === sel.part),
    );
    if (matches.length > 0) {
      for (const m of matches) {
        if (!selected.some((s) => s.day === m.day && s.part === m.part)) {
          selected.push(m);
        }
      }
    } else {
      const part = sel.part ?? 1;
      const synthetic = normalizeClip(
        {
          day: sel.day,
          part,
          label: `Día ${pad2(sel.day)} · Parte ${part}`,
          durationSec: DEFAULT_DURATION_SEC,
          warmupMs: DEFAULT_WARMUP_MS,
          autoPlay: true,
        },
        selected.length,
      );
      console.log(
        `[config] ${sel.day}:${part} no está en export-clips.json; usando valores por defecto (${synthetic.durationSec}s).`,
      );
      selected.push(synthetic);
    }
  }

  return { clips: selected, configCrossfade };
}

async function resolveFfmpegPath() {
  const probeSystem = spawnSync("ffmpeg", ["-version"], {
    stdio: "pipe",
    windowsHide: true,
  });

  if (!probeSystem.error && probeSystem.status === 0) {
    return { binary: "ffmpeg", source: "PATH del sistema" };
  }

  try {
    const mod = await import("ffmpeg-static");
    const staticPath = mod.default;
    if (typeof staticPath === "string" && existsSync(staticPath)) {
      return { binary: staticPath, source: "ffmpeg-static" };
    }
  } catch {
    // Fallback missing; handled below
  }

  throw new Error(
    [
      "No se encontró FFmpeg ni en el PATH del sistema ni mediante 'ffmpeg-static'.",
      "Soluciones:",
      "  1. Instala FFmpeg en el sistema (ej. winget install Gyan.FFmpeg / brew install ffmpeg), o",
      "  2. Instala la dependencia en web/: pnpm add -D ffmpeg-static",
    ].join("\n"),
  );
}

function runFfmpeg(ffmpegBin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stderr);
      } else {
        const tail = stderr.trim().split(/\r?\n/).slice(-15).join("\n");
        reject(new Error(`FFmpeg terminó con código ${code}:\n${tail}`));
      }
    });
  });
}

function probeMediaDurationSec(ffmpegBin, filePath) {
  const result = spawnSync(ffmpegBin, ["-hide_banner", "-i", filePath], {
    encoding: "utf-8",
    windowsHide: true,
  });
  const stderr = result.stderr || "";
  const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  return hours * 3600 + minutes * 60 + seconds;
}

async function isServerReachable(baseUrl, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/2026`, {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
    });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function isLocalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function startLocalNextServer(baseUrl) {
  const parsed = new URL(baseUrl);
  const port = parsed.port || (parsed.protocol === "https:" ? "443" : "3000");
  const hasBuild = existsSync(path.join(WEB_DIR, ".next", "BUILD_ID"));
  const mode = hasBuild ? "start" : "dev";
  const nextCli = path.join(WEB_DIR, "node_modules", "next", "dist", "bin", "next");

  let child;
  if (existsSync(nextCli)) {
    console.log(`[server] Levantando servidor Next.js local ("next ${mode}" en puerto ${port})...`);
    child = spawn(process.execPath, [nextCli, mode, "-p", port], {
      cwd: WEB_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    });
  } else {
    const pnpmCmd = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
    console.log(`[server] Levantando servidor local ("pnpm ${mode}" en puerto ${port})...`);
    child = spawn(pnpmCmd, [mode, "-p", port], {
      cwd: WEB_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      shell: process.platform === "win32",
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    });
  }

  let logs = "";
  const appendLog = (chunk) => {
    logs = (logs + chunk.toString()).slice(-4000);
  };
  child.stdout?.on("data", appendLog);
  child.stderr?.on("data", appendLog);

  const stop = async () => {
    if (child.exitCode === null) {
      if (process.platform === "win32" && child.pid) {
        const res = spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        });
        if (res.error || res.status !== 0) {
          try {
            child.kill();
          } catch {
            // Process already exited
          }
        }
      } else {
        try {
          child.kill("SIGTERM");
        } catch {
          // Process already exited
        }
      }

      if (child.exitCode === null) {
        await Promise.race([
          new Promise((resolve) => child.once("exit", resolve)),
          sleep(2000),
        ]);
      }

      if (child.exitCode === null) {
        try {
          child.kill("SIGKILL");
        } catch {
          // Process already exited
        }
      }
    }

    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  };

  return {
    mode,
    child,
    getLogs: () => logs,
    stop,
  };
}

async function ensureServer(baseUrl) {
  if (await isServerReachable(baseUrl)) {
    console.log(`[server] Usando servidor ya activo en ${baseUrl}`);
    return { stop: async () => {} };
  }

  if (!isLocalUrl(baseUrl)) {
    throw new Error(`El servidor remoto ${baseUrl} no responde.`);
  }

  const server = startLocalNextServer(baseUrl);
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(
        `El servidor Next.js (${server.mode}) se cerró antes de estar listo (código ${server.child.exitCode}):\n${server.getLogs()}`,
      );
    }
    if (await isServerReachable(baseUrl, 1500)) {
      console.log(`[server] Servidor listo en ${baseUrl} (modo ${server.mode}).`);
      return server;
    }
    await sleep(500);
  }

  await server.stop();
  throw new Error(
    `Tiempo de espera agotado (60s) esperando a ${baseUrl}.\nÚltimos logs:\n${server.getLogs()}`,
  );
}

/**
 * Clicks a matching button inside `[data-export-stage="true"]` and returns
 * the matched label (or null if no button matched).
 */
async function clickStageButton(page, kind, value) {
  const matchInfo = await page.evaluate(
    ({ kind: k, value: v }) => {
      const stage = document.querySelector('[data-export-stage="true"]');
      if (!stage) return { found: false, reason: "missing-stage" };

      const normalize = (text) =>
        text
          .replace(/[▶►▷⏸↻↺✓✕×]/g, (ch) => (ch === "×" ? "x" : " "))
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();

      const buttons = Array.from(stage.querySelectorAll("button")).filter((btn) => {
        if (btn.disabled) return false;
        const rect = btn.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });

      const pickButton = () => {
        if (k === "dataset") {
          const target = normalize(String(v));
          if (target === "example" || target === "ejemplo") {
            return (
              buttons.find((b) => /\bejemplo\b|example\.txt/i.test(normalize(b.textContent || ""))) ??
              buttons.find((b) => /\benunciado\b/i.test(normalize(b.textContent || "")))
            );
          }
          if (target === "input" || target === "sintetico" || target === "sintético") {
            return buttons.find((b) =>
              /sint[eé]tico|\binput\b/i.test(normalize(b.textContent || "")),
            );
          }
          return buttons.find((b) => normalize(b.textContent || "").includes(target));
        }

        if (k === "speed") {
          const target = normalize(String(v));
          return buttons.find((b) => normalize(b.textContent || "") === target);
        }

        if (k === "play") {
          return buttons.find((b) =>
            /^(reproducir|iniciar|reanudar)$/i.test(normalize(b.textContent || "")),
          );
        }

        if (k === "button") {
          const target = normalize(String(v));
          return (
            buttons.find((b) => normalize(b.textContent || "") === target) ??
            buttons.find((b) => normalize(b.textContent || "").includes(target))
          );
        }

        return null;
      };

      const targetBtn = pickButton();
      if (!targetBtn) {
        if (k === "play") {
          const pauseBtn = buttons.find((b) => /^pausar$/i.test(normalize(b.textContent || "")));
          if (pauseBtn) {
            return { found: false, alreadyPlaying: true, text: (pauseBtn.textContent || "").trim() };
          }
        }
        return { found: false, alreadyPlaying: false };
      }

      const alreadyPressed = targetBtn.getAttribute("aria-pressed") === "true";
      const label = (targetBtn.textContent || "").replace(/\s+/g, " ").trim();

      if (k !== "play" && alreadyPressed) {
        return { found: true, clicked: false, alreadyPressed: true, text: label };
      }

      targetBtn.click();
      return { found: true, clicked: true, alreadyPressed: false, text: label };
    },
    { kind, value },
  );

  return matchInfo;
}

/**
 * Measures `[data-export-stage="true"]` and cleanly scales/centers it inside the
 * viewport with margin so nothing is ever clipped or scrolled.
 */
async function autoFrameStage(page) {
  return page.evaluate(
    ({ marginPx, shadowPadPx }) => {
      const stage = document.querySelector('[data-export-stage="true"]');
      if (!stage) return null;

      // Reset any previous transform before measuring natural dimensions
      stage.style.position = "";
      stage.style.left = "";
      stage.style.top = "";
      stage.style.width = "";
      stage.style.minHeight = "";
      stage.style.margin = "";
      stage.style.transform = "";
      stage.style.transformOrigin = "";

      window.scrollTo(0, 0);
      const rect = stage.getBoundingClientRect();

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const availW = Math.max(100, vw - marginPx * 2);
      const availH = Math.max(100, vh - marginPx * 2);

      const totalW = rect.width + shadowPadPx;
      const totalH = rect.height + shadowPadPx;
      const scale = Math.min(1, availW / totalW, availH / totalH);

      document.documentElement.style.overflow = "hidden";
      document.documentElement.style.width = `${vw}px`;
      document.documentElement.style.height = `${vh}px`;
      document.body.style.overflow = "hidden";
      document.body.style.width = `${vw}px`;
      document.body.style.height = `${vh}px`;

      // Anchor top edge in fixed pixels (instead of top: 50% + translateY(-50%))
      // so dynamic content height changes never shift the whole frame vertically.
      const scaledTotalH = totalH * scale;
      const topPx = Math.max(marginPx, Math.round((vh - scaledTotalH) / 2));

      stage.style.position = "fixed";
      // Offset 4px to visually center the 8px right brutalist drop shadow
      stage.style.left = `calc(50% - ${Math.round((shadowPadPx / 2) * scale)}px)`;
      stage.style.top = `${topPx}px`;
      stage.style.margin = "0";
      stage.style.width = `${rect.width}px`;
      stage.style.minHeight = `${rect.height}px`;
      stage.style.transformOrigin = "top center";
      stage.style.transform =
        scale < 0.999
          ? `translateX(-50%) scale(${scale.toFixed(6)})`
          : "translateX(-50%)";

      return {
        naturalWidth: Math.round(rect.width),
        naturalHeight: Math.round(rect.height),
        viewportWidth: vw,
        viewportHeight: vh,
        scale: Number(scale.toFixed(4)),
      };
    },
    { marginPx: STAGE_MARGIN_PX, shadowPadPx: STAGE_SHADOW_PAD_PX },
  );
}

async function recordSingleClip(browser, clip, { baseUrl, dimensions, ffmpegBin }) {
  const { width, height } = dimensions;
  const clipSlug = `day${pad2(clip.day)}-part${clip.part}`;
  const outMp4 = path.join(CLIPS_DIR, `${clipSlug}.mp4`);
  const targetUrl = `${baseUrl}/2026/${clip.day}?clean=1&part=${clip.part}`;

  console.log(`\n▶ [${clipSlug}] ${clip.label}`);
  console.log(`  URL: ${targetUrl} (${width}x${height})`);

  const context = await browser.newContext({
    viewport: { width, height },
    recordVideo: {
      dir: RAW_DIR,
      size: { width, height },
    },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });

  await context.addInitScript(() => {
    const injectStyle = () => {
      if (document.getElementById("__linkedin-export-style")) return;
      const style = document.createElement("style");
      style.id = "__linkedin-export-style";
      style.textContent = `
        *, *::before, *::after {
          cursor: none !important;
        }
        html, body {
          overflow: hidden !important;
          scrollbar-width: none !important;
        }
        ::-webkit-scrollbar {
          display: none !important;
        }
        nextjs-portal,
        [data-nextjs-dialog-overlay],
        [data-nextjs-toast] {
          display: none !important;
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", injectStyle, { once: true });
    } else {
      injectStyle();
    }
  });

  const page = await context.newPage();
  // Trigger initial compositor frame on about:blank to align screencast t=0
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  const recordingStartMs = performance.now();

  let rawVideoPath = null;

  try {
    // Keep cursor outside stage area
    await page.mouse.move(0, 0);

    await page.goto(targetUrl, { waitUntil: "networkidle", timeout: 45_000 });
    await page.waitForSelector('[data-export-stage="true"]', {
      state: "visible",
      timeout: 20_000,
    });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });

    // 1. Dataset selection (before speed, since some vizs reset speed on dataset change)
    if (clip.dataset) {
      const dsRes = await clickStageButton(page, "dataset", clip.dataset);
      if (dsRes.found) {
        console.log(
          `  Dataset: "${dsRes.text}"${dsRes.alreadyPressed ? " (ya activo)" : ""}`,
        );
        if (dsRes.clicked) {
          await sleep(180);
        }
      } else {
        console.log(
          `  Dataset: botón para "${clip.dataset}" no encontrado (continuando con el actual).`,
        );
      }
    }

    // 2. Speed selection
    if (clip.speed) {
      const spdRes = await clickStageButton(page, "speed", clip.speed);
      if (spdRes.found) {
        console.log(
          `  Velocidad: "${spdRes.text}"${spdRes.alreadyPressed ? " (ya activa)" : ""}`,
        );
        if (spdRes.clicked) {
          await sleep(120);
        }
      } else {
        console.log(
          `  Velocidad: botón "${clip.speed}" no encontrado (continuando con la actual).`,
        );
      }
    }

    // 2.5 Extra stage button clicks (e.g. view toggles like "Desenredado")
    for (const btnLabel of clip.clicks ?? []) {
      const btnRes = await clickStageButton(page, "button", btnLabel);
      if (btnRes.found) {
        console.log(
          `  Botón extra: "${btnRes.text}"${btnRes.alreadyPressed ? " (ya activo)" : ""}`,
        );
        if (btnRes.clicked) {
          await sleep(150);
        }
      } else {
        console.log(`  Botón extra: "${btnLabel}" no encontrado.`);
      }
    }

    // 3. Auto-frame stage cleanly inside viewport (after dataset/speed changes)
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    const frameMetrics = await autoFrameStage(page);
    if (frameMetrics) {
      console.log(
        `  Auto-encuadre: ${frameMetrics.naturalWidth}x${frameMetrics.naturalHeight} -> escala ${frameMetrics.scale}x en ${frameMetrics.viewportWidth}x${frameMetrics.viewportHeight}`,
      );
    }

    // 4. Trigger Play (unless autoPlay === false)
    let playMs = performance.now();
    if (clip.autoPlay) {
      const playRes = await clickStageButton(page, "play");
      playMs = performance.now();
      if (playRes.found) {
        console.log(`  Play pulsado: "${playRes.text}"`);
      } else if (playRes.alreadyPlaying) {
        console.log(
          `  Animación ya en marcha automáticamente ("${playRes.text}" visible).`,
        );
      } else {
        console.log("  Aviso: no se encontró botón Reproducir/Iniciar; grabando escena actual.");
      }
    } else {
      console.log("  autoPlay=false: grabando sin pulsar Play.");
    }

    // Remove focus rings and keep pointer parked in the outer corner
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await page.mouse.move(0, 0);

    // Record warmup + desired duration + safety tail buffer
    const recordWaitMs = clip.warmupMs + clip.durationSec * 1000 + TAIL_BUFFER_MS;
    console.log(
      `  Grabando ${clip.durationSec}s (+${clip.warmupMs}ms warmup)...`,
    );
    await sleep(recordWaitMs);

    const recordingEndMs = performance.now();
    const video = page.video();
    await page.close();
    rawVideoPath = await video.path();
    await context.close();

    // Compute exact trimStartSec anchored against actual webm duration
    const naiveTrimStartSec = (playMs - recordingStartMs + clip.warmupMs) / 1000;
    const wallTotalSec = (recordingEndMs - recordingStartMs) / 1000;
    const actualWebmDurationSec = probeMediaDurationSec(ffmpegBin, rawVideoPath);

    let trimStartSec = Math.max(0, naiveTrimStartSec);
    if (actualWebmDurationSec !== null) {
      const startupLagSec = wallTotalSec - actualWebmDurationSec;
      if (startupLagSec >= -0.2 && startupLagSec <= 3.5) {
        trimStartSec = Math.max(0, naiveTrimStartSec - Math.max(0, startupLagSec));
      }
      const maxValidStart = Math.max(0, actualWebmDurationSec - clip.durationSec);
      if (trimStartSec > maxValidStart) {
        trimStartSec = maxValidStart;
      }
    }

    console.log(
      `  Codificando MP4 -> exports/clips/${clipSlug}.mp4 (recorte desde ${trimStartSec.toFixed(2)}s, duración ${clip.durationSec}s)...`,
    );

    const vf = `fps=30,scale=${width}:${height}:flags=lanczos,setsar=1`;
    await runFfmpeg(ffmpegBin, [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      rawVideoPath,
      "-ss",
      trimStartSec.toFixed(3),
      "-t",
      clip.durationSec.toFixed(3),
      "-vf",
      vf,
      ...LINKEDIN_FFMPEG_FLAGS,
      outMp4,
    ]);

    const encodedDuration = probeMediaDurationSec(ffmpegBin, outMp4) ?? clip.durationSec;
    console.log(`  Listo: ${path.relative(WEB_DIR, outMp4)} (${encodedDuration.toFixed(2)}s)`);

    return {
      clip,
      clipSlug,
      mp4Path: outMp4,
      rawVideoPath,
      durationSec: encodedDuration,
    };
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

async function stitchClips(ffmpegBin, recordedClips, outputPath, crossfadeSec) {
  if (recordedClips.length === 0) return;

  if (recordedClips.length === 1) {
    await copyFile(recordedClips[0].mp4Path, outputPath);
    console.log(`\nReel generado (1 clip): ${path.relative(WEB_DIR, outputPath)}`);
    return;
  }

  const minClipDur = Math.min(...recordedClips.map((c) => c.durationSec));
  const effectiveCrossfade =
    crossfadeSec > 0 ? Math.min(crossfadeSec, Math.max(0, minClipDur / 2 - 0.1)) : 0;

  const inputArgs = recordedClips.flatMap((c) => ["-i", c.mp4Path]);

  let filterComplex;
  let outputMap;

  if (effectiveCrossfade > 0.01) {
    console.log(
      `\nUniendo ${recordedClips.length} clips con crossfade de ${effectiveCrossfade.toFixed(2)}s -> ${path.relative(WEB_DIR, outputPath)}...`,
    );
    const prepStreams = recordedClips.map(
      (_, i) => `[${i}:v]fps=30,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[v${i}]`,
    );

    const xfadeSteps = [];
    let prevLabel = "v0";
    let timelineDur = recordedClips[0].durationSec;

    for (let i = 1; i < recordedClips.length; i++) {
      const offset = Math.max(0, timelineDur - effectiveCrossfade);
      const nextLabel = i === recordedClips.length - 1 ? "vout" : `xf${i}`;
      xfadeSteps.push(
        `[${prevLabel}][v${i}]xfade=transition=fade:duration=${effectiveCrossfade.toFixed(3)}:offset=${offset.toFixed(3)}[${nextLabel}]`,
      );
      prevLabel = nextLabel;
      timelineDur = offset + recordedClips[i].durationSec;
    }

    filterComplex = [...prepStreams, ...xfadeSteps].join(";");
    outputMap = "[vout]";
  } else {
    console.log(
      `\nUniendo ${recordedClips.length} clips (corte limpio) -> ${path.relative(WEB_DIR, outputPath)}...`,
    );
    const prepStreams = recordedClips.map(
      (_, i) => `[${i}:v]fps=30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v${i}]`,
    );
    const concatInputs = recordedClips.map((_, i) => `[v${i}]`).join("");
    filterComplex = [
      ...prepStreams,
      `${concatInputs}concat=n=${recordedClips.length}:v=1:a=0[vout]`,
    ].join(";");
    outputMap = "[vout]";
  }

  await runFfmpeg(ffmpegBin, [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...inputArgs,
    "-filter_complex",
    filterComplex,
    "-map",
    outputMap,
    ...LINKEDIN_FFMPEG_FLAGS,
    outputPath,
  ]);

  const reelDuration = probeMediaDurationSec(ffmpegBin, outputPath);
  console.log(
    `Reel generado: ${path.relative(WEB_DIR, outputPath)}${reelDuration ? ` (${reelDuration.toFixed(2)}s)` : ""}`,
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const dimensions = FORMATS[options.format];
  const { clips, configCrossfade } = await loadClips(options.configPath, options.only);
  const crossfadeSec =
    process.argv.some((a) => a === "--crossfade" || a.startsWith("--crossfade="))
      ? options.crossfadeSec
      : (configCrossfade ?? options.crossfadeSec);

  const { binary: ffmpegBin, source: ffmpegSource } = await resolveFfmpegPath();
  console.log(`[ffmpeg] Usando binario desde ${ffmpegSource}: ${ffmpegBin}`);

  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new Error(
      "Playwright no está instalado. Ejecuta en web/: pnpm add -D playwright && pnpm exec playwright install chromium",
    );
  }

  await mkdir(CLIPS_DIR, { recursive: true });
  await mkdir(RAW_DIR, { recursive: true });

  const server = await ensureServer(options.url);
  let browser = null;

  const cleanupOnSignal = async () => {
    if (browser) await browser.close().catch(() => {});
    await server.stop();
    process.exit(130);
  };
  process.once("SIGINT", cleanupOnSignal);
  process.once("SIGTERM", cleanupOnSignal);

  const recordedClips = [];

  try {
    console.log(
      `[export] Formato ${options.format} (${dimensions.width}x${dimensions.height}) · ${clips.length} clip(s) a grabar`,
    );

    browser = await chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage", "--font-render-hinting=none"],
    });

    for (const clip of clips) {
      const result = await recordSingleClip(browser, clip, {
        baseUrl: options.url,
        dimensions,
        ffmpegBin,
      });
      recordedClips.push(result);
    }

    await browser.close();
    browser = null;

    if (!options.noStitch) {
      const reelPath = path.join(EXPORTS_DIR, "linkedin-showcase.mp4");
      await stitchClips(ffmpegBin, recordedClips, reelPath, crossfadeSec);
    } else {
      console.log("\n(--no-stitch activo: omitiendo generación del reel combinado)");
    }
  } finally {
    process.off("SIGINT", cleanupOnSignal);
    process.off("SIGTERM", cleanupOnSignal);

    if (browser) {
      await browser.close().catch(() => {});
    }
    await server.stop();

    if (!options.keepRaw) {
      await rm(RAW_DIR, { recursive: true, force: true }).catch(() => {});
      console.log("[limpieza] Archivos temporales .webm eliminados.");
    } else {
      console.log(`[raw] Conservando .webm originales en ${path.relative(WEB_DIR, RAW_DIR)}`);
    }
  }

  console.log("\nExportación completada con éxito.");
}

main().catch((err) => {
  console.error(`\n[error] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
