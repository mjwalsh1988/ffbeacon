"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { PageBody } from "@/components/app-shell/page-body";

/**
 * What stands in for a room that is not on screen (design spec 5.4): it is
 * loading, it did not load, or there is no room here for this reader. The server
 * never says why there is none, so a visitor hears every likely reason. Only
 * someone who was in the room is told more, from what their browser already held.
 */

const H1 = "ss-display text-[clamp(36px,5vw,60px)] text-ink";

/** Puts focus on the h1 inside, for a notice that takes the place of a room. */
export function NoticeFocus({ active, children }: { active: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const heading = active ? ref.current?.querySelector("h1") : null;
    if (!heading) return;
    heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, [active]);
  return <div ref={ref}>{children}</div>;
}

export function RoomLoading() {
  return (
    <PageBody>
      <h1 tabIndex={-1} className={H1}>
        Loading the room
      </h1>
      <div aria-hidden="true" className="mt-6 space-y-4">
        <div className="h-24 bg-wash" />
        <div className="h-12 bg-wash" />
        <div className="h-64 bg-wash" />
      </div>
    </PageBody>
  );
}

export function RoomFailed({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  return (
    <PageBody>
      <h1 tabIndex={-1} className={H1}>
        This room did not load
      </h1>
      <p className="mt-4 text-[17px] text-ink-muted">{message ?? "Check your connection and try again."}</p>
      <button type="button" className="ss-btn ss-btn-lamp mt-6" onClick={onRetry}>
        Try again
      </button>
    </PageBody>
  );
}

/**
 * "closed": the owner closed it. "drafters": it stopped letting this reader watch.
 * "removed": the owner removed this reader, for good.
 */
export type RoomGoneReason = "unknown" | "closed" | "drafters" | "removed";

const GONE: Record<RoomGoneReason, { title: string; text: string }> = {
  unknown: {
    title: "You cannot open this room",
    text: "It may be closed or for drafters only, the room owner may have removed you, or the link may be wrong. Ask the person who invited you.",
  },
  closed: { title: "This room is closed", text: "The room owner closed it." },
  removed: {
    title: "You were removed from this room",
    text: "The room owner did this, and it is permanent. You can still join other rooms or start your own.",
  },
  drafters: { title: "This room is for drafters only", text: "The room owner turned off watching." },
};

export function RoomGone({ reason = "unknown" }: { reason?: RoomGoneReason }) {
  const { title, text } = GONE[reason];
  return (
    <PageBody>
      <h1 tabIndex={-1} className={H1}>
        {title}
      </h1>
      <p className="mt-4 text-[17px] text-ink-muted">{text}</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link href={"/mock-draft/new" as Route} className="ss-btn ss-btn-lamp">
          Start a mock draft
        </Link>
        <Link href={"/tools/mock-draft" as Route} className="ss-btn ss-btn-outline">
          My mock drafts
        </Link>
      </div>
    </PageBody>
  );
}
