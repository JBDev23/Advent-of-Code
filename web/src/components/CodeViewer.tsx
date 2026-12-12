"use client";

import { useId, useState } from "react";
import type { CodeBlockData } from "@/lib/challenges";

interface CodeViewerProps {
  partLabel: string;
  partCode: CodeBlockData | null;
  fullCode: CodeBlockData | null;
  codePath: string;
}

export function CodeViewer({
  partLabel,
  partCode,
  fullCode,
  codePath,
}: CodeViewerProps) {
  const [scope, setScope] = useState<"part" | "full">("part");
  const [copied, setCopied] = useState(false);
  const captionId = useId();

  const activeBlock =
    scope === "part" && partCode ? partCode : (fullCode ?? partCode);

  if (!activeBlock) {
    return (
      <div className="border-4 border-dashed border-ink bg-paper-alt p-6 text-sm font-medium text-ink-muted shadow-[5px_5px_0_var(--color-ink)]">
        Todavía no hay código disponible en{" "}
        <code className="border-2 border-ink bg-card px-1.5 py-0.5 font-mono text-xs font-bold text-ink">
          {codePath}
        </code>
        .
      </div>
    );
  }

  const lineCount = activeBlock.lineCount;
  const canToggleScope = Boolean(partCode && fullCode);

  async function handleCopy() {
    if (!activeBlock) return;
    try {
      await navigator.clipboard.writeText(activeBlock.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="overflow-hidden border-4 border-ink bg-card shadow-[8px_8px_0_var(--color-xmas-gold)]">
      {/* Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-4 border-ink bg-paper px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="border-2 border-ink bg-xmas-gold px-2.5 py-0.5 font-mono text-xs font-black uppercase tracking-wider text-ink shadow-[2px_2px_0_var(--color-ink)]">
            Python
          </span>
          <span className="font-mono text-xs font-bold text-ink">
            {codePath}
          </span>
          <span className="border-2 border-ink bg-card px-2 py-0.5 font-mono text-[11px] font-bold text-ink-muted">
            {lineCount} líneas
          </span>
          <a
            href="https://www.jbdev23.com/es"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 border-2 border-ink bg-ink px-2 py-0.5 font-mono text-[11px] font-black uppercase tracking-wider text-xmas-gold transition-colors hover:bg-xmas-red hover:text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red"
          >
            <span>Por JBDev23</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canToggleScope ? (
            <div
              role="group"
              aria-label="Ámbito del código"
              className="inline-flex border-2 border-ink bg-card p-0.5 font-mono text-xs font-bold shadow-[2px_2px_0_var(--color-ink)]"
            >
              <button
                type="button"
                onClick={() => setScope("part")}
                aria-pressed={scope === "part"}
                className={`min-h-8 cursor-pointer px-3 py-1 uppercase transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red ${
                  scope === "part"
                    ? "bg-xmas-pine text-white"
                    : "text-ink hover:bg-xmas-gold-soft"
                }`}
              >
                Solo {partLabel}
              </button>
              <button
                type="button"
                onClick={() => setScope("full")}
                aria-pressed={scope === "full"}
                className={`min-h-8 cursor-pointer border-l-2 border-ink px-3 py-1 uppercase transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red ${
                  scope === "full"
                    ? "bg-xmas-pine text-white"
                    : "text-ink hover:bg-xmas-gold-soft"
                }`}
              >
                Archivo completo
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleCopy}
            className={`brutalist-lift min-h-9 cursor-pointer border-2 border-ink px-3.5 py-1.5 font-mono text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_var(--color-ink)] hover:-translate-x-0.5 hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-red ${
              copied
                ? "bg-xmas-pine text-white"
                : "bg-xmas-red text-white hover:bg-xmas-red-dark"
            }`}
          >
            {copied ? "Copiado ✓" : "Copiar código"}
          </button>
        </div>
      </div>

      <details className="code-disclosure">
        <summary className="bg-paper-alt px-4 py-3.5 font-mono text-xs font-black uppercase tracking-wider text-ink transition-colors hover:bg-xmas-gold-soft focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-xmas-red sm:text-sm">
          <span>
            Mostrar / ocultar código (
            {scope === "part" && partCode ? partLabel : "solution.py completo"})
          </span>
        </summary>

        <figure className="code-viewport border-t-4 border-ink">
          <figcaption id={captionId} className="sr-only">
            Código fuente en Python de {codePath} ({partLabel})
          </figcaption>
          <pre
            role="region"
            aria-labelledby={captionId}
            tabIndex={0}
            className="max-h-[36rem] overflow-auto py-4 font-mono text-[13px] leading-6 text-[#e6edf3] [tab-size:4]"
          >
            <code className="language-python block min-w-max">
              {activeBlock.lines.map((line, lineIndex) =>
                line.isSeparator ? (
                  <span
                    key={`sep-${lineIndex}`}
                    aria-hidden="true"
                    className="my-1.5 flex items-center px-4 text-slate-500 select-none"
                  >
                    <span className="mr-4 w-9 shrink-0 border-r border-slate-700 pr-3 text-right text-xs leading-5">
                      ···
                    </span>
                    <span className="w-full border-t border-dashed border-slate-700/80" />
                  </span>
                ) : (
                  <span
                    key={line.lineNumber ?? lineIndex}
                    className="flex px-4 transition-colors hover:bg-white/[0.05]"
                  >
                    <span
                      aria-hidden="true"
                      className="mr-4 w-9 shrink-0 select-none border-r border-slate-700 pr-3 text-right text-xs leading-6 text-slate-400"
                    >
                      {line.lineNumber}
                    </span>
                    <span className="whitespace-pre">
                      {line.tokens.length === 0
                        ? " "
                        : line.tokens.map((token, tokenIndex) => (
                            <span
                              key={tokenIndex}
                              style={
                                token.color ? { color: token.color } : undefined
                              }
                              className={
                                token.italic
                                  ? "italic"
                                  : token.bold
                                    ? "font-semibold"
                                    : undefined
                              }
                            >
                              {token.content}
                            </span>
                          ))}
                    </span>
                  </span>
                ),
              )}
            </code>
          </pre>
        </figure>
      </details>
    </div>
  );
}
