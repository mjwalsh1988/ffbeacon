"use client";

import { useEffect } from "react";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * For the room when setup made it but could not save the member's list order
 * (the address carries ?order=failed). It shows the words and says them once.
 */

const WORDS = "Your list order did not change. Try again.";

export function OrderFailedNotice() {
  const announcer = useRoomAnnouncer();
  useEffect(() => {
    announcer.polite(WORDS);
  }, [announcer]);
  return <p className="border-l-4 border-flare-ink pl-3 text-sm text-ink">{WORDS}</p>;
}
