import { GONE_WORDS, type GoneLevel } from "@/lib/mock-draft/gone-before";

const CELLS = [1, 2, 3, 4];
const FILLED: Record<GoneLevel, number> = { likely: 4, maybe: 2, safe: 1 };

/** Whether a player is likely gone before the reader's next pick: a four cell meter and the words. */
export function GoneMark({ level, className = "" }: { level: GoneLevel; className?: string }) {
  const filled = FILLED[level];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-ink ${level === "likely" ? "font-bold" : ""} ${className}`}>
      {/* Flex, not a grid of 1fr columns: a table column must count the whole meter. */}
      <span aria-hidden="true" className="flex shrink-0 gap-px">
        {CELLS.map((cell) => (
          <span
            key={cell}
            className={`h-2.5 w-1.5 shrink-0 border border-line ${cell > filled ? "" : level === "likely" ? "bg-lamp" : "bg-ink"}`}
          />
        ))}
      </span>
      {GONE_WORDS[level]}
    </span>
  );
}
