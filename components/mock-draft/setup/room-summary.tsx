"use client";

import { useId } from "react";
import { Leader } from "@/components/league-blueprint/sheet";

/**
 * The "Your room" panel (design spec 3.4). Not a live region: each control
 * already speaks its own change. Its button submits the setup form.
 */

export interface RoomSummaryProps {
  roomName: string;
  totalPicks: number;
  rows: readonly { label: string; value: string }[];
  busy: boolean;
  /** Width classes the form decides: below lg the panel shows on step 5 only. */
  className?: string;
}

export function RoomSummary({ roomName, totalPicks, rows, busy, className = "" }: RoomSummaryProps) {
  const id = useId();
  return (
    <aside aria-labelledby={`${id}-title`} className={`band self-start p-6 lg:sticky lg:top-4 ${className}`}>
      <h2 id={`${id}-title`} className="ss-kicker">
        Your room
      </h2>
      <p className="ss-display mt-2 break-words text-[32px] text-ink">{roomName.trim() || "No name yet"}</p>
      <p className="mt-5">
        <span className="ss-display block text-[76px] text-accent">{totalPicks}</span>
        <span className="ss-label text-ink-subtle">Picks in this draft</span>
      </p>
      <dl className="mt-4">
        {rows.map((row) => (
          <Leader key={row.label} label={row.label}>
            {row.value}
          </Leader>
        ))}
      </dl>
      <button
        type="submit"
        className="ss-btn ss-btn-lamp mt-6 w-full"
        aria-disabled={busy ? true : undefined}
        aria-describedby={`${id}-help`}
      >
        {busy ? "Creating" : "Create the room"}
      </button>
      <p id={`${id}-help`} className="mt-2 text-sm text-ink-muted">
        You get a link to share on the next screen.
      </p>
    </aside>
  );
}
