"use client";

/**
 * Burn-confirmation dialog (plan section 13, decision 10): the server
 * rejects a hint purchase whose cost meets or exceeds the current score with
 * burn_confirmation_required unless the request carries confirmBurn: true.
 * This sheet is the explicit confirmation step that produces that flag.
 *
 * `desktopPlacement="center"` because this is a decision rather than a detail
 * view: covering the page is the point, and a full-height right rail holding two
 * sentences and two buttons would be mostly empty.
 *
 * Built on SlideUpDialog, whose auto-focus targets the FIRST focusable
 * element inside its sheet, which is its own close button (the full-screen
 * backdrop button lives outside that scope, see
 * components/slide-up-dialog.tsx). "Keep my signal" is rendered before "Burn
 * it and reveal the clue" in the DOM specifically so the safe,
 * non-destructive choice comes first. Both of the first two stops cancel; the
 * destructive one is never what focus lands on.
 */

import { Flame } from "lucide-react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import type { SignalTierKey } from "@/lib/signal-scout/scoring";
import { TIER_DISPLAY_NAMES } from "./clue-grid";

export interface BurnConfirmDialogProps {
  open: boolean;
  tier: SignalTierKey | null;
  cost: number;
  score: number;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function BurnConfirmDialog({
  open,
  tier,
  cost,
  score,
  pending,
  onConfirm,
  onClose,
}: BurnConfirmDialogProps) {
  const tierName = tier ? TIER_DISPLAY_NAMES[tier] : "";

  return (
    <SlideUpDialog
      open={open}
      onClose={onClose}
      label="Confirm signal burnout"
      closeLabel="Close without burning your signal"
      desktopPlacement="center"
    >
      <div className="p-6">
        <h3 className="ss-display text-[22px] text-ink sm:text-[24px]">Burn out your signal?</h3>
        <p className="mt-2 text-base text-ink-muted">
          This {tierName} hint costs {cost} points and you only have {score}. Buying it will burn
          out your signal. You can still solve the round, but it cannot score and your Signal
          Streak will reset.
        </p>
        <div className="mt-4 flex items-start gap-2 border-t border-line-soft pt-4 text-sm font-bold text-ink">
          <Flame aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-signal-danger" />
          <span>No points can be earned after burnout.</span>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onClose}
            className="ss-btn ss-btn-outline flex-1"
          >
            Keep my signal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            aria-busy={pending}
            className="ss-btn ss-btn-lamp flex-1"
          >
            {pending ? "Burning..." : "Burn it and reveal the clue"}
          </button>
        </div>
      </div>
    </SlideUpDialog>
  );
}
