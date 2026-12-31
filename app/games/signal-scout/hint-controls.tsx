/**
 * Buy-a-hint controls: one button per paid signal tier (plan sections 7, 13,
 * 21). Presentational only. The API call and the burn-confirmation dialog
 * both live in signal-scout-client.tsx; this component only reports which
 * tier was clicked via onBuy.
 *
 * ABSORBED THE LOCKED SIGNALS SECTION: there used to be a second, display-only
 * "Locked signals" list above this one, four more rows restating the tier
 * name, the cost, the buys left, and the disabled reason that these buttons
 * already show. The one thing it had that these buttons did not was the
 * locked-clue count, so that folded in here as "x signals left" and the
 * section is gone. See signalsLeft below for why that is a min() rather than
 * either raw count.
 */

import { Flame, Zap } from "lucide-react";
import type { SignalTierKey } from "@/lib/signal-scout/scoring";
import { TIER_DISPLAY_NAMES } from "./clue-grid";
import { ScoutSectionHead } from "./scout-section-head";

const TIER_ORDER: SignalTierKey[] = ["weak", "clear", "ping", "scan"];

export interface HintControlsProps {
  score: number;
  burned: boolean;
  lockedCounts: Record<SignalTierKey, number>;
  purchasesRemaining: Record<SignalTierKey, number>;
  tierCosts: Record<SignalTierKey, number>;
  pendingTier: SignalTierKey | null;
  /** Every tier is off, for a reason that belongs to no one tier. */
  disabled?: boolean;
  onBuy: (tier: SignalTierKey) => void;
}

/**
 * A tier button is an outlined ss-btn (2 px ink border, wash on hover): the
 * tier name in the body face at bold weight, the cost and the signals left
 * under it as supporting text, and tall enough (5rem) to be an obvious target.
 * The burn-warning state is a flat flare fill: it is a warning first, so it
 * must not look like the other three.
 */
const TIER_BUTTON_BASE =
  "ss-btn ss-btn-outline !h-auto min-h-[5rem] w-full flex-col items-stretch justify-between gap-2 px-3 py-3 text-left";

function tierButtonClasses(warning: boolean) {
  return warning ? `${TIER_BUTTON_BASE} ss-btn-flare` : TIER_BUTTON_BASE;
}

export function HintControls({
  score,
  burned,
  lockedCounts,
  purchasesRemaining,
  tierCosts,
  pendingTier,
  disabled: allDisabled = false,
  onBuy,
}: HintControlsProps) {
  return (
    <section
      aria-labelledby="hint-controls-heading"
      className="mt-6"
    >
      <ScoutSectionHead
        icon={Zap}
        eyebrow="Spend score"
        title="Buy a hint"
        id="hint-controls-heading"
        tone="purple"
      />
      <ul role="list" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {TIER_ORDER.map((tier) => {
          const tierName = TIER_DISPLAY_NAMES[tier];
          const cost = tierCosts[tier];
          const locked = lockedCounts[tier];
          const remaining = purchasesRemaining[tier];
          const exhausted = locked === 0;
          const limitReached = remaining === 0;
          const isPending = pendingTier === tier;
          // A purchase in flight for a DIFFERENT tier disables this button too,
          // so a screen reader user can't fire a second concurrent purchase
          // while the first is still resolving (the click would otherwise
          // silently no-op, which reads as broken rather than busy).
          const otherPending = pendingTier !== null && !isPending;

          // Two independent limits gate a tier: how many of its clues are
          // still hidden (lockedCounts) and how many buys the round's frozen
          // tier cap still allows (purchasesRemaining). Neither alone tells
          // the player what they want to know, so what actually gets shown is
          // how many more hints this tier can still yield, which is whichever
          // limit runs out first. It hits 0 exactly when the tier is either
          // exhausted or capped out, and the status line below names which.
          const signalsLeft = Math.min(locked, remaining);
          const signalsLeftText = `${signalsLeft} signal${signalsLeft === 1 ? "" : "s"} left`;

          const disabledReason = burned
            ? "Hints locked"
            : exhausted
              ? "Tier exhausted"
              : limitReached
                ? "Limit reached"
                : null;
          const disabled = Boolean(disabledReason) || isPending || otherPending || allDisabled;
          const isBurnWarning =
            !disabledReason && !isPending && !otherPending && !allDisabled && score > 0 && cost >= score;

          const statusLine = isPending
            ? "Revealing..."
            : isBurnWarning
              ? "Burns out signal"
              : disabledReason;

          // Spelled out on every button rather than only the burn-warning one,
          // so the announcement never depends on how a screen reader chooses
          // to pronounce "pts", and so the count that used to live in the
          // Locked signals list is still spoken now that the list is gone.
          // Leads with the tier name, which is the button's visible label, to
          // keep label-in-name intact.
          const ariaLabel = [
            tierName,
            `${cost} points per reveal`,
            signalsLeftText,
            isBurnWarning
              ? "Warning: this costs your whole remaining signal. Buying it burns your score to zero."
              : null,
            isPending ? "Revealing" : disabledReason,
          ]
            .filter(Boolean)
            .join(", ");

          return (
            <li key={tier}>
              <button
                type="button"
                onClick={() => onBuy(tier)}
                disabled={disabled}
                aria-disabled={disabledReason ? true : undefined}
                aria-busy={isPending}
                aria-label={ariaLabel}
                className={tierButtonClasses(isBurnWarning)}
              >
                <span className="flex w-full items-start justify-between gap-2">
                                    <span className="text-base font-bold">
                    {tierName}
                  </span>
                  {isBurnWarning && <Flame aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />}
                </span>
                {/* Cost and what is left, as supporting text under the label.
                    Wraps rather than squeezing: at the four-across layout these
                    two barely share a line. */}
                <span className="flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span className="ss-fig text-sm font-bold">
                    {cost}
                    <span
                      className="ml-1 font-sans text-xs font-semibold uppercase tracking-wide"
                    >
                      pts
                    </span>
                  </span>
                  <span
                    className="text-xs"
                  >
                    {signalsLeftText}
                  </span>
                </span>
                {statusLine && (
                  <span className="ss-label font-semibold">
                    {statusLine}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-subtle">
        Every hint costs score. Overreach and the signal burns out.
      </p>
    </section>
  );
}
