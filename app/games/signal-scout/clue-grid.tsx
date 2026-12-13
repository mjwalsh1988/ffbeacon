/**
 * Revealed clue grid: every clue the round has unlocked so far, starter
 * clues first (revealOrder null), then purchased clues in reveal order
 * (plan section 21). Each cell is a plain label + mono value pairing with a
 * tier tag that never relies on fill alone (the tier's display name is
 * always printed in the tag).
 */

import { ScanLine } from "lucide-react";
import type { RevealedClueOut } from "@/lib/signal-scout/round-engine";
import { ScoutSectionHead } from "./scout-section-head";

export type ClueTierChipKey = "starter" | "weak" | "clear" | "ping" | "scan";

/** Exported so SS-T026's hint controls can reuse the same tier labels. */
export const TIER_DISPLAY_NAMES: Record<ClueTierChipKey, string> = {
  starter: "Starter",
  weak: "Weak Signal",
  clear: "Clear Signal",
  ping: "Beacon Ping",
  scan: "Full Scan",
};

const TIER_CHIP_TONES: Record<ClueTierChipKey, string> = {
  starter: "ss-tag-dashed",
  weak: "",
  clear: "ss-tag-wash",
  ping: "ss-tag-violet",
  scan: "ss-tag-lamp",
};

function isClueTierChipKey(tier: string): tier is ClueTierChipKey {
  return tier === "starter" || tier === "weak" || tier === "clear" || tier === "ping" || tier === "scan";
}

export interface ClueGridProps {
  clues: RevealedClueOut[];
  newestClueKey?: string | null;
  /** Section heading text. Defaults to "Revealed clues" (active-round usage). */
  heading?: string;
  /** The small line above the heading. */
  eyebrow?: string;
  /** id applied to the heading and referenced by aria-labelledby. Defaults to "clue-grid-heading". */
  headingId?: string;
  /**
   * Clue keys to render with a muted "never revealed" treatment (result-card's
   * full clue sheet, where `clues` is the full sheet but some entries were
   * never purchased before the round ended). Absent for active-round usage.
   */
  unseenKeys?: string[];
  /**
   * Mark the section as the one being read in the active round. It no
   * longer draws a box: the section head's rule and whitespace set it apart,
   * and result-card's full clue sheet already sits under its own rule.
   */
  highlight?: boolean;
}

export function ClueGrid({
  clues,
  newestClueKey,
  heading = "Revealed clues",
  eyebrow = "Intel so far",
  headingId = "clue-grid-heading",
  unseenKeys,
  highlight = false,
}: ClueGridProps) {
  const sorted = [...clues].sort((a, b) => (a.revealOrder ?? -1) - (b.revealOrder ?? -1));
  const unseenSet = new Set(unseenKeys ?? []);

  return (
    <section
      aria-labelledby={headingId}
      className="mt-6"
      data-highlight={highlight ? "true" : undefined}
    >
      <ScoutSectionHead
        icon={ScanLine}
        eyebrow={eyebrow}
        title={heading}
        id={headingId}
      />
      {sorted.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No clues revealed yet.</p>
      ) : (
        // Three across on a wide screen. The game column runs to roughly a
        // thousand pixels now the rail sits on the right, and two columns at
        // that width left each clue cell mostly whitespace.
        <ul role="list" className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
          {sorted.map((clue) => {
            const tierKey = isClueTierChipKey(clue.tier) ? clue.tier : "starter";
            const isNewest = clue.clueKey === newestClueKey;
            const isUnseen = unseenSet.has(clue.clueKey);
            return (
              <li
                key={clue.clueKey}
                id={`clue-cell-${clue.clueKey}`}
                tabIndex={isNewest ? -1 : undefined}
                data-newest={isNewest ? "true" : undefined}
                className={`border-t border-line-soft py-3 ${isUnseen ? "text-ink-subtle" : ""} ${
                  // Static marker, not motion: the newest cell stays marked for
                  // reduced-motion users too, with a 3 px lamp rule on its left.
                  isNewest ? "border-l-[3px] border-l-focus pl-3" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`ss-tag ${TIER_CHIP_TONES[tierKey]}`}
                  >
                    {TIER_DISPLAY_NAMES[tierKey]}
                  </span>
                  <span className="ss-label font-semibold text-ink-subtle">
                    {clue.label}
                  </span>
                </div>
                <p className="ss-fig mt-1.5 text-base text-ink">{clue.displayValue}</p>
                {isUnseen && (
                  <span className="ss-tag ss-tag-dashed mt-1.5 text-ink-subtle">
                    Never revealed
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
