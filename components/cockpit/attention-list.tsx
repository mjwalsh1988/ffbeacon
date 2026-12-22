"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  LeagueQueuedBadge,
  LeagueSyncButton,
} from "@/components/league-sync-button";
import { LeagueSyncProvider, useLeagueSync } from "@/lib/league-sync-queue";
import type { AttentionItem } from "@/lib/cockpit/attention";
import type { LeagueSyncJobStatus } from "@/lib/league-bulk-sync-types";

/** Items shown before "Show all". */
export const ATTENTION_VISIBLE = 6;

const HEADING_ID = "cockpit-attention-heading";

/**
 * "Needs your attention" on the member home (CK-T431), above the league list.
 * The items and their order come from lib/cockpit/attention.ts. With no item
 * it renders nothing at all.
 *
 * THE SYNC BUTTON has its own LeagueSyncProvider, because the league table's
 * provider is inside the table. The server still allows one sync at a time, so
 * a second press from the other list is answered in words.
 *
 * FOCUS. A league that syncs leaves the list, and takes the button that had
 * focus with it. Focus then goes to this list's heading, or to the league
 * list's heading when this list is gone. The provider stays mounted after the
 * last item leaves, so its "synced" announcement is still spoken.
 */
export function AttentionList({
  items,
  jobStatuses,
}: {
  items: AttentionItem[];
  /** Where each league is in the reader's Sync all batch, if it is in one. */
  jobStatuses?: Record<string, LeagueSyncJobStatus>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [hasHadItems, setHasHadItems] = useState(items.length > 0);
  const listId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedLeague = useRef<string | null>(null);

  if (items.length > 0 && !hasHadItems) setHasHadItems(true);

  useEffect(() => {
    const id = focusedLeague.current;
    if (!id || items.some((item) => item.sleeperLeagueId === id)) return;
    focusedLeague.current = null;
    // Only when the removed item took focus with it.
    if (document.activeElement && document.activeElement !== document.body) {
      return;
    }
    const target =
      headingRef.current ?? document.getElementById("leagues-heading");
    if (!target) return;
    target.setAttribute("tabindex", "-1");
    target.focus();
  }, [items]);

  if (items.length === 0 && !hasHadItems) return null;

  return (
    <LeagueSyncProvider>
      {items.length > 0 && (
        <section aria-labelledby={HEADING_ID}>
          <h2
            id={HEADING_ID}
            ref={headingRef}
            tabIndex={-1}
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Needs your attention
          </h2>
          <ol id={listId} role="list" className="ss-rule-section mt-4">
            {items.map((item, index) => (
              <li
                key={item.sleeperLeagueId}
                hidden={!expanded && index >= ATTENTION_VISIBLE}
                className="ss-rule-row"
                onFocus={() => {
                  focusedLeague.current = item.sleeperLeagueId;
                }}
                onBlur={(event) => {
                  // Focus that moved somewhere else was not lost.
                  if (event.relatedTarget) focusedLeague.current = null;
                }}
              >
                <div className="flex flex-col items-start gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <p className="ss-tag max-w-full break-words leading-snug">
                      {item.leagueName}
                    </p>
                    <p className="mt-2 text-base font-bold text-ink">
                      {item.sentence}
                    </p>
                    <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">
                      {item.detail}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {item.kind === "unchecked" ? (
                      <SyncAction
                        sleeperLeagueId={item.sleeperLeagueId}
                        leagueName={item.leagueName}
                        jobStatus={jobStatuses?.[item.sleeperLeagueId]}
                        hadFocus={() =>
                          focusedLeague.current === item.sleeperLeagueId
                        }
                      />
                    ) : (
                      <Link
                        href={item.href as Route}
                        className="ss-btn ss-btn-sm ss-btn-outline inline-flex min-h-11 items-center"
                      >
                        {item.actionLabel}
                        <span className="sr-only">, {item.leagueName}</span>
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {items.length > ATTENTION_VISIBLE && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((open) => !open)}
              className="ss-btn ss-btn-sm ss-btn-outline mt-3 min-h-11"
            >
              {expanded ? "Show fewer" : `Show all ${items.length}`}
            </button>
          )}
        </section>
      )}
    </LeagueSyncProvider>
  );
}

/** The league table's Sync control, with the same queued and synced states. */
function SyncAction({
  sleeperLeagueId,
  leagueName,
  jobStatus,
  hadFocus,
}: {
  sleeperLeagueId: string;
  leagueName: string;
  jobStatus: LeagueSyncJobStatus | undefined;
  /** Whether focus was in this item, so on the button that is about to go. */
  hadFocus: () => boolean;
}) {
  const sync = useLeagueSync(sleeperLeagueId);
  const syncedRef = useRef<HTMLParagraphElement>(null);

  // The sentence replaces the button, so it takes the button's focus.
  useEffect(() => {
    if (sync.didSucceed && hadFocus()) syncedRef.current?.focus();
    // Once, when the sync succeeds. hadFocus is read at that moment only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.didSucceed]);

  if (jobStatus === "pending" || jobStatus === "processing") {
    return <LeagueQueuedBadge leagueName={leagueName} phase={jobStatus} />;
  }
  if (sync.didSucceed) {
    return (
      <p
        ref={syncedRef}
        tabIndex={-1}
        className="max-w-[16rem] text-[15px] leading-snug text-ink-muted"
      >
        Synced. Nothing to project here yet, usually because the season is over
        or the schedule is not out.
      </p>
    );
  }
  return (
    <LeagueSyncButton
      sleeperLeagueId={sleeperLeagueId}
      leagueName={leagueName}
      // The shared button shrinks on desktop; here it stays a 44 px target.
      className="[&_button]:!h-11 [&_button]:min-w-11"
    />
  );
}
