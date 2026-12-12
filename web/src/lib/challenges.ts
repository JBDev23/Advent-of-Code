import { readFile } from "node:fs/promises";
import path from "node:path";
import { codeToTokens } from "shiki";
import { STATEMENTS_2026 } from "./statements-2026";

export type ChallengeStatus = "available" | "empty";
export type PartKey = "part1" | "part2";

export interface HighlightedToken {
  content: string;
  color?: string;
  italic?: boolean;
  bold?: boolean;
}

export interface CodeLine {
  lineNumber: number | null;
  tokens: HighlightedToken[];
  isSeparator?: boolean;
}

export interface CodeBlockData {
  code: string;
  lines: CodeLine[];
  lineCount: number;
}

export interface ChallengePartMeta {
  statement: string | null;
  hasVisualization: boolean;
}

export interface ChallengePartDetail extends ChallengePartMeta {
  codeBlock: CodeBlockData | null;
}

export interface ChallengeMeta {
  day: number;
  slug: string;
  folder: string;
  title: string;
  shortDescription: string;
  status: ChallengeStatus;
  parts: Record<PartKey, ChallengePartMeta>;
}

export interface ChallengeDatasets {
  example: string | null;
  input: string | null;
}

export interface ChallengeDetail extends Omit<ChallengeMeta, "parts"> {
  codePath: string;
  fullCode: CodeBlockData | null;
  datasets: ChallengeDatasets;
  parts: Record<PartKey, ChallengePartDetail>;
}

const VISUALIZED_PARTS = new Set<string>([
  "1:part1",
  "1:part2",
  "2:part1",
  "2:part2",
  "3:part1",
  "3:part2",
  "4:part1",
  "4:part2",
  "5:part1",
  "5:part2",
  "6:part1",
  "6:part2",
  "7:part1",
  "7:part2",
  "8:part1",
  "8:part2",
  "9:part1",
  "9:part2",
  "10:part1",
  "10:part2",
  "11:part1",
  "11:part2",
  "12:part1",
  "12:part2",
]);

function makeAvailableChallenge(day: number): ChallengeMeta {
  const dayLabel = String(day).padStart(2, "0");
  const data = STATEMENTS_2026[day];
  return {
    day,
    slug: String(day),
    folder: `day${dayLabel}`,
    title: data?.title ?? `Día ${dayLabel}`,
    shortDescription:
      data?.shortDescription ?? `Reto del Día ${dayLabel} de Advent of Code 2026.`,
    status: "available",
    parts: {
      part1: {
        statement: data?.parts.part1 ?? null,
        hasVisualization: VISUALIZED_PARTS.has(`${day}:part1`),
      },
      part2: {
        statement: data?.parts.part2 ?? null,
        hasVisualization: VISUALIZED_PARTS.has(`${day}:part2`),
      },
    },
  };
}

function makeEmptyChallenge(day: number): ChallengeMeta {
  const dayLabel = String(day).padStart(2, "0");
  return {
    day,
    slug: String(day),
    folder: `day${dayLabel}`,
    title: `Día ${dayLabel}`,
    shortDescription: "Reto vacío de momento.",
    status: "empty",
    parts: {
      part1: { statement: null, hasVisualization: false },
      part2: { statement: null, hasVisualization: false },
    },
  };
}

const CHALLENGES_2026: ChallengeMeta[] = [
  makeAvailableChallenge(1),
  makeAvailableChallenge(2),
  makeAvailableChallenge(3),
  makeAvailableChallenge(4),
  makeAvailableChallenge(5),
  makeAvailableChallenge(6),
  makeAvailableChallenge(7),
  makeAvailableChallenge(8),
  makeAvailableChallenge(9),
  makeAvailableChallenge(10),
  makeAvailableChallenge(11),
  makeAvailableChallenge(12),
];

interface LineRange {
  startIndex: number;
  endIndex: number;
}

interface TopLevelDef extends LineRange {
  name: string;
  kind: "function" | "class" | "variable";
}

interface PythonScanState {
  tripleQuote: '"""' | "'''" | null;
  bracketDepth: number;
}

function advancePythonScanState(
  line: string,
  initial: PythonScanState,
): { state: PythonScanState; lineContinuation: boolean } {
  let tripleQuote = initial.tripleQuote;
  let bracketDepth = initial.bracketDepth;
  let i = 0;

  while (i < line.length) {
    if (tripleQuote) {
      if (line[i] === "\\") {
        i += 2;
        continue;
      }
      if (line.startsWith(tripleQuote, i)) {
        tripleQuote = null;
        i += 3;
        continue;
      }
      i++;
      continue;
    }

    const ch = line[i];

    if (ch === "#") {
      return {
        state: { tripleQuote, bracketDepth },
        lineContinuation: false,
      };
    }

    if (line.startsWith('"""', i)) {
      tripleQuote = '"""';
      i += 3;
      continue;
    }

    if (line.startsWith("'''", i)) {
      tripleQuote = "'''";
      i += 3;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < line.length) {
        if (line[i] === "\\") {
          i += 2;
          continue;
        }
        if (line[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === "(" || ch === "[" || ch === "{") {
      bracketDepth++;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    }

    i++;
  }

  const trimmedEnd = line.trimEnd();
  const lineContinuation =
    tripleQuote === null && trimmedEnd.endsWith("\\");

  return {
    state: { tripleQuote, bracketDepth },
    lineContinuation,
  };
}

function trimTrailingBlankLines(
  lines: string[],
  startIndex: number,
  endIndex: number,
): number {
  let trimmed = endIndex;
  while (trimmed > startIndex + 1 && lines[trimmed - 1].trim() === "") {
    trimmed--;
  }
  return trimmed;
}

function parsePythonTopLevelDefs(lines: string[]): TopLevelDef[] {
  const defs: TopLevelDef[] = [];
  let state: PythonScanState = { tripleQuote: null, bracketDepth: 0 };
  let prevLineContinuation = false;
  let activeBlock: {
    name: string;
    kind: "function" | "class" | "variable";
    startIndex: number;
  } | null = null;
  let decoratorStart: number | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const atTopLevel =
      state.tripleQuote === null &&
      state.bracketDepth === 0 &&
      !prevLineContinuation;

    if (atTopLevel) {
      if (activeBlock) {
        if (activeBlock.kind === "variable") {
          defs.push({
            ...activeBlock,
            endIndex: trimTrailingBlankLines(lines, activeBlock.startIndex, i),
          });
          activeBlock = null;
        } else if (line.trim() !== "" && !/^\s/.test(line)) {
          defs.push({
            ...activeBlock,
            endIndex: trimTrailingBlankLines(lines, activeBlock.startIndex, i),
          });
          activeBlock = null;
        }
      }

      if (!activeBlock) {
        if (/^@\w/.test(line)) {
          decoratorStart ??= i;
        } else {
          const fnMatch = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(line);
          const classMatch = !fnMatch
            ? /^class\s+([A-Za-z_]\w*)\b/.exec(line)
            : null;
          const varMatch =
            !fnMatch && !classMatch
              ? /^([A-Za-z_]\w*)(?:\s*:\s*[^=]+)?\s*=(?!=)/.exec(line)
              : null;

          if (fnMatch) {
            activeBlock = {
              name: fnMatch[1],
              kind: "function",
              startIndex: decoratorStart ?? i,
            };
            decoratorStart = null;
          } else if (classMatch) {
            activeBlock = {
              name: classMatch[1],
              kind: "class",
              startIndex: decoratorStart ?? i,
            };
            decoratorStart = null;
          } else if (varMatch) {
            activeBlock = {
              name: varMatch[1],
              kind: "variable",
              startIndex: i,
            };
            decoratorStart = null;
          } else if (line.trim() !== "") {
            decoratorStart = null;
          }
        }
      }
    }

    const next = advancePythonScanState(line, state);
    state = next.state;
    prevLineContinuation = next.lineContinuation;
  }

  if (activeBlock) {
    defs.push({
      ...activeBlock,
      endIndex: trimTrailingBlankLines(lines, activeBlock.startIndex, lines.length),
    });
  }

  return defs;
}

function isIdentStart(ch: string): boolean {
  return (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || ch === "_";
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function extractReferencedIdentifiers(code: string): Set<string> {
  const refs = new Set<string>();

  function scanSegment(src: string, start: number, end: number) {
    let idx = start;
    while (idx < end) {
      const ch = src[idx];

      // Skip comments
      if (ch === "#") {
        while (idx < end && src[idx] !== "\n") idx++;
        continue;
      }

      // Check for string literals (with optional prefix like f, r, b, u, rf, fr)
      let prefixEnd = idx;
      while (
        prefixEnd < end &&
        prefixEnd - idx < 2 &&
        /[fFrRbBuU]/.test(src[prefixEnd])
      ) {
        prefixEnd++;
      }
      const hasStringQuote =
        prefixEnd < end && (src[prefixEnd] === '"' || src[prefixEnd] === "'");

      if (hasStringQuote && (prefixEnd === idx || !isIdentPart(src[idx - 1] ?? ""))) {
        const prefix = src.slice(idx, prefixEnd).toLowerCase();
        const isFString = prefix.includes("f");
        const quoteChar = src[prefixEnd];
        const isTriple =
          src[prefixEnd + 1] === quoteChar && src[prefixEnd + 2] === quoteChar;
        const delim = isTriple ? quoteChar.repeat(3) : quoteChar;
        idx = prefixEnd + delim.length;

        while (idx < end) {
          if (src[idx] === "\\") {
            idx += 2;
            continue;
          }
          if (src.startsWith(delim, idx)) {
            idx += delim.length;
            break;
          }
          if (isFString && src[idx] === "{") {
            if (src[idx + 1] === "{") {
              idx += 2;
              continue;
            }
            const exprStart = idx + 1;
            let depth = 1;
            idx++;
            while (idx < end && depth > 0) {
              if (src[idx] === "{") depth++;
              else if (src[idx] === "}") depth--;
              idx++;
            }
            scanSegment(src, exprStart, idx - 1);
            continue;
          }
          idx++;
        }
        continue;
      }

      // Identifiers
      if (isIdentStart(ch)) {
        const identStart = idx;
        idx++;
        while (idx < end && isIdentPart(src[idx])) idx++;
        const ident = src.slice(identStart, idx);

        // Ignore attribute accesses (preceded by '.')
        let prev = identStart - 1;
        while (prev >= start && (src[prev] === " " || src[prev] === "\t")) {
          prev--;
        }
        if (prev >= start && src[prev] === ".") {
          continue;
        }

        // Ignore simple assignments and keyword arguments (followed by '=' but not '==')
        let next = idx;
        while (next < end && (src[next] === " " || src[next] === "\t")) {
          next++;
        }
        if (next < end && src[next] === "=" && src[next + 1] !== "=") {
          continue;
        }

        refs.add(ident);
        continue;
      }

      idx++;
    }
  }

  scanSegment(code, 0, code.length);
  return refs;
}

function extractPartRanges(
  lines: string[],
  functionName: "part1" | "part2",
): LineRange[] | null {
  const defs = parsePythonTopLevelDefs(lines);
  const defsByName = new Map<string, TopLevelDef[]>();

  for (const def of defs) {
    const list = defsByName.get(def.name);
    if (list) {
      list.push(def);
    } else {
      defsByName.set(def.name, [def]);
    }
  }

  if (!defsByName.has(functionName)) return null;

  const visited = new Set<string>([functionName]);
  const queue: string[] = [functionName];

  while (queue.length > 0) {
    const currentName = queue.shift()!;
    const matchingDefs = defsByName.get(currentName) ?? [];

    for (const def of matchingDefs) {
      const snippet = lines.slice(def.startIndex, def.endIndex).join("\n");
      const refs = extractReferencedIdentifiers(snippet);

      for (const ref of refs) {
        if (!visited.has(ref) && defsByName.has(ref)) {
          visited.add(ref);
          queue.push(ref);
        }
      }
    }
  }

  const selectedDefs = defs
    .filter((def) => visited.has(def.name))
    .sort((a, b) => a.startIndex - b.startIndex);

  if (selectedDefs.length === 0) return null;

  // Merge adjacent blocks separated only by blank lines
  const merged: LineRange[] = [
    {
      startIndex: selectedDefs[0].startIndex,
      endIndex: selectedDefs[0].endIndex,
    },
  ];

  for (let i = 1; i < selectedDefs.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = selectedDefs[i];

    let onlyBlankBetween = true;
    for (let lineIdx = prev.endIndex; lineIdx < curr.startIndex; lineIdx++) {
      if (lines[lineIdx].trim() !== "") {
        onlyBlankBetween = false;
        break;
      }
    }

    if (onlyBlankBetween) {
      prev.endIndex = Math.max(prev.endIndex, curr.endIndex);
    } else {
      merged.push({ startIndex: curr.startIndex, endIndex: curr.endIndex });
    }
  }

  return merged;
}

function buildCodeBlock(
  rawLines: string[],
  highlightedLines: HighlightedToken[][],
  ranges: LineRange[],
): CodeBlockData {
  const codeLines: CodeLine[] = [];
  const rawChunks: string[] = [];
  let lineCount = 0;

  ranges.forEach((range, rangeIdx) => {
    if (rangeIdx > 0) {
      codeLines.push({
        lineNumber: null,
        tokens: [],
        isSeparator: true,
      });
    }

    rawChunks.push(rawLines.slice(range.startIndex, range.endIndex).join("\n"));

    for (let i = range.startIndex; i < range.endIndex; i++) {
      codeLines.push({
        lineNumber: i + 1,
        tokens: highlightedLines[i] ?? [],
      });
      lineCount++;
    }
  });

  return {
    code: rawChunks.join("\n\n\n"),
    lines: codeLines,
    lineCount,
  };
}

export function getAllChallenges2026(): ChallengeMeta[] {
  return CHALLENGES_2026;
}

export function getChallengeMeta(dayParam: string): ChallengeMeta | null {
  const numericDay = Number.parseInt(dayParam, 10);
  if (!Number.isInteger(numericDay) || numericDay < 1 || numericDay > 12) {
    return null;
  }
  return CHALLENGES_2026.find((c) => c.day === numericDay) ?? null;
}

export async function getChallengeDetail(
  dayParam: string,
): Promise<ChallengeDetail | null> {
  "use cache";
  const meta = getChallengeMeta(dayParam);
  if (!meta) return null;

  const codePath = `2026/${meta.folder}/solution.py`;
  const absolutePath = path.resolve(
    process.cwd(),
    "..",
    "2026",
    meta.folder,
    "solution.py",
  );

  let fullCode: CodeBlockData | null = null;
  let part1Code: CodeBlockData | null = null;
  let part2Code: CodeBlockData | null = null;
  const datasets: ChallengeDatasets = {
    example: null,
    input: null,
  };

  const needsDatasets =
    meta.parts.part1.hasVisualization || meta.parts.part2.hasVisualization;

  if (meta.status === "available") {
    if (needsDatasets) {
      const dayDir = path.resolve(process.cwd(), "..", "2026", meta.folder);
      const [exampleResult, inputResult] = await Promise.allSettled([
        readFile(path.join(dayDir, "example.txt"), "utf-8"),
        readFile(path.join(dayDir, "synthetic.txt"), "utf-8"),
      ]);
      if (exampleResult.status === "fulfilled") {
        datasets.example = exampleResult.value.replace(/\r\n/g, "\n").trim();
      }
      if (inputResult.status === "fulfilled") {
        datasets.input = inputResult.value.replace(/\r\n/g, "\n").trim();
      }
    }

    try {
      const normalized = (await readFile(absolutePath, "utf-8")).replace(
        /\r\n/g,
        "\n",
      );
      const rawLines = normalized.split("\n");
      const { tokens } = await codeToTokens(normalized, {
        lang: "python",
        theme: "github-dark-default",
      });

      const highlightedLines: HighlightedToken[][] = tokens.map((line) =>
        line.map((token) => ({
          content: token.content,
          color: token.color,
          italic: Boolean(token.fontStyle && token.fontStyle & 1),
          bold: Boolean(token.fontStyle && token.fontStyle & 2),
        })),
      );

      fullCode = buildCodeBlock(rawLines, highlightedLines, [
        { startIndex: 0, endIndex: rawLines.length },
      ]);

      const p1Ranges = extractPartRanges(rawLines, "part1");
      if (p1Ranges) {
        part1Code = buildCodeBlock(rawLines, highlightedLines, p1Ranges);
      }

      const p2Ranges = extractPartRanges(rawLines, "part2");
      if (p2Ranges) {
        part2Code = buildCodeBlock(rawLines, highlightedLines, p2Ranges);
      }
    } catch {
      fullCode = null;
      part1Code = null;
      part2Code = null;
    }
  }

  return {
    day: meta.day,
    slug: meta.slug,
    folder: meta.folder,
    title: meta.title,
    shortDescription: meta.shortDescription,
    status: meta.status,
    codePath,
    fullCode,
    datasets,
    parts: {
      part1: {
        ...meta.parts.part1,
        codeBlock: part1Code,
      },
      part2: {
        ...meta.parts.part2,
        codeBlock: part2Code,
      },
    },
  };
}
