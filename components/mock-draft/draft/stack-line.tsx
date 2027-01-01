import type { Stack } from "@/lib/mock-draft/stacks";

/** The mark and sentence for a player who shares an NFL team with the reader's own. */
export function StackLine({ stack, className = "" }: { stack: Stack | null; className?: string }) {
  if (!stack) return null;
  return (
    <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink ${className}`}>
      <span className="ss-tag ss-tag-lamp">{stack.tag}</span>{" "}
      <span>{stack.words}</span>
    </p>
  );
}
