import type { ReactNode } from "react";

interface StatementRendererProps {
  text: string;
}

type Block =
  | { type: "code"; content: string }
  | { type: "list"; items: string[] }
  | { type: "paragraph"; content: string };

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong
          key={index}
          className="font-bold text-ink underline decoration-xmas-red decoration-2 underline-offset-2"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={index}
          className="border-2 border-ink bg-paper-alt px-1.5 py-0.5 font-mono text-xs font-bold text-xmas-red-dark"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function parseStatement(text: string): Block[] {
  const blocks: Block[] = [];
  const segments = text.split(/```(?:\w+)?\n([\s\S]*?)```/g);

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (i % 2 === 1) {
      blocks.push({ type: "code", content: segment.replace(/\n$/, "") });
      continue;
    }

    const rawParagraphs = segment
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const para of rawParagraphs) {
      const lines = para.split("\n");
      const listStartIndex = lines.findIndex((line) => line.startsWith("- "));

      if (listStartIndex === -1) {
        blocks.push({ type: "paragraph", content: para });
      } else {
        if (listStartIndex > 0) {
          blocks.push({
            type: "paragraph",
            content: lines.slice(0, listStartIndex).join("\n"),
          });
        }
        const listLines = lines.slice(listStartIndex);
        const items = listLines
          .filter((line) => line.startsWith("- "))
          .map((line) => line.slice(2).trim());
        if (items.length > 0) {
          blocks.push({ type: "list", items });
        }
      }
    }
  }

  return blocks;
}

export function StatementRenderer({ text }: StatementRendererProps) {
  const blocks = parseStatement(text);

  return (
    <div className="pretty-copy max-w-[75ch] space-y-4 text-sm font-medium leading-relaxed text-ink sm:text-[15px]">
      {blocks.map((block, index) => {
        if (block.type === "code") {
          return (
            <pre
              key={index}
              tabIndex={0}
              className="code-viewport overflow-x-auto border-3 border-ink px-4 py-3 font-mono text-xs leading-5 text-emerald-300 shadow-[4px_4px_0_var(--color-ink)]"
            >
              <code>{block.content}</code>
            </pre>
          );
        }

        if (block.type === "list") {
          return (
            <ul
              key={index}
              className="list-[square] space-y-2 pl-5 text-ink marker:text-xmas-red"
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }

        return <p key={index}>{renderInline(block.content)}</p>;
      })}
    </div>
  );
}
