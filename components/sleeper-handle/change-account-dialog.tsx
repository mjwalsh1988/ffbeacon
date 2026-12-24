"use client";

import { useId } from "react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { confirmChangeCopy } from "./save-rules-copy";

export type PendingChange = {
  username: string;
  sleeperUserId: string;
  nextChangeAt: string;
};

/**
 * The step before a saved Sleeper account is replaced. It names the new
 * username, says it uses the one change, and gives the date the next one opens.
 * The dialog itself moves focus in, keeps it in, closes on Escape and gives
 * focus back to the button that asked.
 */
export function ChangeAccountDialog({
  change,
  currentUsername,
  onConfirm,
  onCancel,
}: {
  change: PendingChange | null;
  currentUsername: string | null;
  onConfirm: (change: PendingChange) => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  if (!change) return null;
  const copy = confirmChangeCopy({ ...change, currentUsername });

  return (
    <SlideUpDialog
      open
      onClose={onCancel}
      label={copy.title}
      labelledBy={titleId}
      describedBy={bodyId}
      closeLabel="Close without changing"
      desktopPlacement="center"
    >
      <h2 id={titleId} className="ss-display break-words text-[28px] text-ink sm:text-[32px]">
        {copy.title}
      </h2>
      <div id={bodyId} className="mt-4 space-y-3 text-base leading-relaxed text-ink">
        <p>{copy.cost}</p>
        <p>{copy.benefits}</p>
      </div>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button type="button" onClick={() => onConfirm(change)} className="ss-btn w-full sm:w-auto">
          Change to @{change.username}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="ss-btn ss-btn-outline w-full sm:w-auto"
        >
          {currentUsername ? `Keep @${currentUsername}` : "Do not save"}
        </button>
      </div>
    </SlideUpDialog>
  );
}
