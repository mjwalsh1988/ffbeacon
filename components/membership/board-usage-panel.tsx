/**
 * How many ranking boards an account has used, as one sentence and a bar, with
 * the Beacon Plus offer beside it for a free account. Shown only while the
 * ranking board limit is on.
 */

import { useId } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  boardsToDelete,
  canAddBoard,
  createRefusal,
  lockedSentence,
  usageText,
  type BoardUsage,
} from "@/lib/membership/board-usage";
import { GetPlusLink } from "./get-plus-link";

export function BoardUsagePanel({
  usage,
  offer,
  monthlyPrice,
  onBoardList = false,
  className = "",
}: {
  usage: BoardUsage;
  offer: "buy" | "membership" | null;
  /** Already formatted; null when it could not be read. */
  monthlyPrice: string | null;
  /** On My Rankings, where a full account is told its boards still open for editing. */
  onBoardList?: boolean;
  className?: string;
}) {
  const id = useId();
  const used = Math.min(usage.count, usage.limit);
  const locked = boardsToDelete(usage) > 0;
  const full = !canAddBoard(usage);
  const memberFull = full && !locked && usage.plan === "member";
  // Part of the status, so the last delete that unlocks is read out with the count.
  const status =
    onBoardList && full && !locked ? `${usageText(usage)}. You can edit the boards you have.` : usageText(usage);
  return (
    <section aria-labelledby={`${id}-title`} className={`ss-section ${className}`}>
      <div className={`grid gap-6 ${offer === "buy" ? "lg:grid-cols-2 lg:gap-10" : ""}`}>
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-xl font-bold text-ink">
            Your board limit
          </h2>
          {/* A status, so the new count is read out after a board is deleted. */}
          <p role="status" className="mt-2 text-[17px] text-ink">
            {status}
          </p>
          {/* Decoration: the sentence above already says it. */}
          <div
            aria-hidden="true"
            className={`ss-bar mt-2 w-full overflow-hidden ${locked ? "ss-bar-flare" : ""}`}
          >
            <div className="ss-bar-fill" style={{ width: `${(used / usage.limit) * 100}%` }} />
          </div>
          {full && (
            <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-ink">
              {locked
                ? lockedSentence(usage)
                : memberFull
                  ? `This is the most boards an account can have. Delete one to make room for another.`
                  : createRefusal(usage)}
            </p>
          )}
          {offer === "membership" && (
            <Link
              href={"/my-beacon/membership" as Route}
              className="ss-link mt-2 inline-flex min-h-11 items-center text-ink"
            >
              Open your membership
            </Link>
          )}
        </div>
        {offer === "buy" && (
          <div className="min-w-0 border-t border-line pt-6 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
            <h3 className="text-xl font-bold text-ink">Up to {usage.memberLimit} boards with Beacon Plus</h3>
            <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-ink-muted">
              A free account has {usage.freeLimit}. With Beacon Plus you can keep a board for each league format
              and each position you rank, up to {usage.memberLimit}.
              {monthlyPrice ? ` Plans start at ${monthlyPrice} a month.` : ""}
            </p>
            <GetPlusLink className="mt-4 w-full sm:w-auto" />
          </div>
        )}
      </div>
    </section>
  );
}
