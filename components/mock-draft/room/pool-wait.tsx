"use client";

import { useEffect, useState } from "react";
import { useRoomAnnouncer } from "../room-announcer";

const FAILED = "The player list did not load.";
const LOADING = "Loading the player list.";

/**
 * Shown until the player list is here. A failure is said once. The button stays
 * while it tries again, so focus is not lost; once the list arrives this goes and
 * the shell moves focus to the open view.
 */
export function PoolWait({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const announcer = useRoomAnnouncer();
  const [hasFailed, setHasFailed] = useState(failed);
  useEffect(() => {
    if (!failed) return;
    setHasFailed(true);
    announcer.polite(FAILED);
  }, [failed, announcer]);

  if (!failed && !hasFailed) return <p className="text-sm text-ink-muted">{LOADING}</p>;
  return (
    <div className="flex flex-wrap items-center gap-3 border-l-4 border-flare-ink pl-3">
      <p className="text-sm text-ink">{failed ? FAILED : LOADING}</p>
      <button
        type="button"
        className="ss-btn ss-btn-outline ss-btn-sm"
        aria-disabled={failed ? undefined : true}
        onClick={() => {
          if (failed) onRetry();
          else announcer.polite(LOADING);
        }}
      >
        {failed ? "Try again" : "Loading players"}
      </button>
    </div>
  );
}
